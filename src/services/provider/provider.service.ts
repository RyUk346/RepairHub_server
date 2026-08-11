import { Prisma, RequestStatus, UserRole } from '@prisma/client';
import httpStatus from 'http-status';
import { buildMeta, calculatePagination, TPaginationQuery } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { assert } from '../../lib/validate';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Returned on owner/admin-only endpoints. */
const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  avatarUrl: true,
  role: true,
  status: true,
} satisfies Prisma.UserSelect;

/** Returned on the public directory — no email, phone or address. */
const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

export type TProviderFilters = {
  searchTerm?: string;
  isVerified?: string;
  minRating?: string;
  serviceArea?: string;
};

export type TProviderPayload = {
  bio?: string;
  experienceYears?: number;
  hourlyRate?: number;
  serviceArea?: string;
  isVerified?: boolean;
};

const buildWhere = (filters: TProviderFilters): Prisma.ProviderProfileWhereInput => {
  const conditions: Prisma.ProviderProfileWhereInput[] = [
    { isDeleted: false },
    { user: { isDeleted: false } },
  ];

  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { user: { name: { contains: filters.searchTerm, mode: 'insensitive' } } },
        { bio: { contains: filters.searchTerm, mode: 'insensitive' } },
        { serviceArea: { contains: filters.searchTerm, mode: 'insensitive' } },
      ],
    });
  }
  if (filters.serviceArea) {
    conditions.push({ serviceArea: { contains: filters.serviceArea, mode: 'insensitive' } });
  }
  if (filters.isVerified !== undefined) {
    conditions.push({ isVerified: filters.isVerified === 'true' });
  }
  if (filters.minRating) {
    const minRating = Number(filters.minRating);
    assert(Number.isFinite(minRating), 'minRating must be a number');
    conditions.push({ avgRating: { gte: new Prisma.Decimal(minRating) } });
  }

  return { AND: conditions };
};

const getAll = async (filters: TProviderFilters, query: TPaginationQuery) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(query, 'avgRating');
  const where = buildWhere(filters);

  const [data, total] = await Promise.all([
    prisma.providerProfile.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: {
        user: { select: PUBLIC_USER_SELECT },
        _count: { select: { services: { where: { isDeleted: false } }, reviews: true } },
      },
    }),
    prisma.providerProfile.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getById = async (id: string) => {
  const provider = await prisma.providerProfile.findFirst({
    where: { id, isDeleted: false },
    include: {
      user: { select: PUBLIC_USER_SELECT },
      services: {
        where: { isDeleted: false },
        include: { category: { select: { id: true, name: true, slug: true } } },
      },
      reviews: {
        where: { isDeleted: false },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { id: true, name: true, avatarUrl: true } } },
      },
    },
  });
  assert(provider, 'Provider not found', httpStatus.NOT_FOUND);
  return provider;
};

/** Resolves the ProviderProfile that belongs to a logged-in provider user. */
const getByUserId = async (userId: string) => {
  const provider = await prisma.providerProfile.findFirst({
    where: { userId, isDeleted: false },
    include: { user: { select: USER_SELECT } },
  });
  assert(provider, 'Provider profile not found for this account', httpStatus.NOT_FOUND);
  return provider;
};

const update = async (
  id: string,
  payload: TProviderPayload,
  actorId: string,
  actorRole: UserRole,
) => {
  const provider = await getById(id);

  assert(
    actorRole === UserRole.ADMIN || (provider as { userId: string }).userId === actorId,
    'You can only update your own provider profile',
    httpStatus.FORBIDDEN,
  );

  // Verification is an admin-only privilege.
  if (payload.isVerified !== undefined) {
    assert(actorRole === UserRole.ADMIN, 'Only an admin can verify a provider', httpStatus.FORBIDDEN);
  }

  return prisma.providerProfile.update({
    where: { id },
    data: {
      bio: payload.bio,
      serviceArea: payload.serviceArea,
      experienceYears: payload.experienceYears !== undefined ? Number(payload.experienceYears) : undefined,
      hourlyRate: payload.hourlyRate !== undefined ? new Prisma.Decimal(payload.hourlyRate) : undefined,
      isVerified: payload.isVerified,
    },
    include: { user: { select: USER_SELECT } },
  });
};

const softDelete = async (id: string) => {
  await getById(id);

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.service.updateMany({ where: { providerId: id }, data: { isDeleted: true } });
    return tx.providerProfile.update({ where: { id }, data: { isDeleted: true } });
  });
};

/**
 * Timestamps this provider is already committed to, so the booking UI can grey
 * those slots out instead of letting the customer submit and get a 409.
 *
 * Deliberately returns times only — no customer, address or service data — so
 * it is safe to serve publicly.
 */
const getBookedSlots = async (id: string, from?: string, to?: string) => {
  await getById(id);

  const start = from ? new Date(from) : new Date();
  assert(!Number.isNaN(start.getTime()), 'from must be a valid ISO date');

  const end = to ? new Date(to) : new Date(start.getTime() + 60 * DAY_MS);
  assert(!Number.isNaN(end.getTime()), 'to must be a valid ISO date');
  assert(end > start, 'to must be after from');
  assert(end.getTime() - start.getTime() <= 120 * DAY_MS, 'The window cannot exceed 120 days');

  const bookings = await prisma.bookingRequest.findMany({
    where: {
      providerId: id,
      isDeleted: false,
      status: { in: [RequestStatus.PENDING, RequestStatus.ACCEPTED, RequestStatus.IN_PROGRESS] },
      scheduledAt: { gte: start, lte: end },
    },
    select: { scheduledAt: true },
    orderBy: { scheduledAt: 'asc' },
  });

  return {
    providerId: id,
    from: start.toISOString(),
    to: end.toISOString(),
    slots: bookings.map((booking: { scheduledAt: Date }) => booking.scheduledAt.toISOString()),
  };
};

export const ProviderService = { getAll, getById, getByUserId, getBookedSlots, update, softDelete };

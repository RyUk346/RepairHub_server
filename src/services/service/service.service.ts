import { Prisma, ServiceStatus, UserRole } from '@prisma/client';
import httpStatus from 'http-status';
import { buildMeta, calculatePagination, TPaginationQuery } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { assert, assertEnum, requireFields } from '../../lib/validate';

const LIST_INCLUDE = {
  category: { select: { id: true, name: true, slug: true, icon: true } },
  provider: {
    select: {
      id: true,
      avgRating: true,
      totalJobs: true,
      isVerified: true,
      serviceArea: true,
      user: { select: { id: true, name: true, avatarUrl: true } },
    },
  },
  _count: { select: { reviews: { where: { isDeleted: false } } } },
} satisfies Prisma.ServiceInclude;

export type TServicePayload = {
  title: string;
  description: string;
  basePrice: number;
  durationMinutes?: number;
  imageUrl?: string;
  categoryId: string;
  status?: ServiceStatus;
};

export type TServiceFilters = {
  searchTerm?: string;
  categoryId?: string;
  categorySlug?: string;
  providerId?: string;
  status?: string;
  minPrice?: string;
  maxPrice?: string;
};

/**
 * `includeAllStatuses` is only ever set by the provider's own dashboard, so a
 * DRAFT listing is never advertised on the public browse or detail pages.
 */
const buildWhere = (filters: TServiceFilters, includeAllStatuses = false): Prisma.ServiceWhereInput => {
  const conditions: Prisma.ServiceWhereInput[] = [
    { isDeleted: false },
    { category: { isDeleted: false } },
    { provider: { isDeleted: false } },
  ];

  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { title: { contains: filters.searchTerm, mode: 'insensitive' } },
        { description: { contains: filters.searchTerm, mode: 'insensitive' } },
        { category: { name: { contains: filters.searchTerm, mode: 'insensitive' } } },
        { provider: { user: { name: { contains: filters.searchTerm, mode: 'insensitive' } } } },
      ],
    });
  }
  if (filters.categoryId) conditions.push({ categoryId: filters.categoryId });
  if (filters.categorySlug) conditions.push({ category: { slug: filters.categorySlug } });
  if (filters.providerId) conditions.push({ providerId: filters.providerId });

  if (filters.status) {
    assertEnum(filters.status, ServiceStatus, 'status');
    conditions.push({ status: filters.status as ServiceStatus });
  } else if (!includeAllStatuses) {
    conditions.push({ status: ServiceStatus.ACTIVE });
  }

  if (filters.minPrice || filters.maxPrice) {
    const price: Prisma.DecimalFilter = {};
    if (filters.minPrice) {
      const min = Number(filters.minPrice);
      assert(Number.isFinite(min), 'minPrice must be a number');
      price.gte = new Prisma.Decimal(min);
    }
    if (filters.maxPrice) {
      const max = Number(filters.maxPrice);
      assert(Number.isFinite(max), 'maxPrice must be a number');
      price.lte = new Prisma.Decimal(max);
    }
    conditions.push({ basePrice: price });
  }

  return { AND: conditions };
};

/** Every provider action resolves the caller's own profile so one provider can never edit another's listing. */
const resolveProviderId = async (userId: string): Promise<string> => {
  const profile = await prisma.providerProfile.findFirst({
    where: { userId, isDeleted: false },
    select: { id: true },
  });
  assert(profile, 'No provider profile is linked to this account', httpStatus.FORBIDDEN);
  return (profile as { id: string }).id;
};

const create = async (payload: TServicePayload, userId: string) => {
  requireFields(payload as unknown as Record<string, unknown>, [
    'title',
    'description',
    'basePrice',
    'categoryId',
  ]);
  assert(Number(payload.basePrice) > 0, 'basePrice must be greater than 0');
  if (payload.status) assertEnum(payload.status, ServiceStatus, 'status');

  const providerId = await resolveProviderId(userId);

  const category = await prisma.serviceCategory.findFirst({
    where: { id: payload.categoryId, isDeleted: false },
  });
  assert(category, 'Category not found', httpStatus.NOT_FOUND);

  return prisma.service.create({
    data: {
      title: payload.title.trim(),
      description: payload.description.trim(),
      basePrice: new Prisma.Decimal(payload.basePrice),
      durationMinutes: Number(payload.durationMinutes ?? 60),
      imageUrl: payload.imageUrl,
      categoryId: payload.categoryId,
      providerId,
      status: payload.status ?? ServiceStatus.ACTIVE,
    },
    include: LIST_INCLUDE,
  });
};

const getAll = async (
  filters: TServiceFilters,
  query: TPaginationQuery,
  includeAllStatuses = false,
) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(query);
  const where = buildWhere(filters, includeAllStatuses);

  const [data, total] = await Promise.all([
    prisma.service.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: LIST_INCLUDE,
    }),
    prisma.service.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getMyServices = async (userId: string, query: TPaginationQuery) => {
  const providerId = await resolveProviderId(userId);
  return getAll({ providerId }, query, true);
};

const getById = async (id: string) => {
  const service = await prisma.service.findFirst({
    where: {
      id,
      isDeleted: false,
      status: ServiceStatus.ACTIVE,
      category: { isDeleted: false },
      provider: { isDeleted: false },
    },
    include: {
      ...LIST_INCLUDE,
      reviews: {
        where: { isDeleted: false },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { customer: { select: { id: true, name: true, avatarUrl: true } } },
      },
    },
  });
  assert(service, 'Service not found', httpStatus.NOT_FOUND);
  return service;
};

const assertCanManage = async (id: string, userId: string, role: UserRole) => {
  const service = await prisma.service.findFirst({
    where: { id, isDeleted: false },
    select: { id: true, provider: { select: { userId: true } } },
  });
  assert(service, 'Service not found', httpStatus.NOT_FOUND);

  const ownerId = (service as { provider: { userId: string } }).provider.userId;
  assert(
    role === UserRole.ADMIN || ownerId === userId,
    'You can only manage your own services',
    httpStatus.FORBIDDEN,
  );
};

const update = async (
  id: string,
  payload: Partial<TServicePayload>,
  userId: string,
  role: UserRole,
) => {
  await assertCanManage(id, userId, role);
  if (payload.status) assertEnum(payload.status, ServiceStatus, 'status');
  if (payload.basePrice !== undefined) {
    assert(Number(payload.basePrice) > 0, 'basePrice must be greater than 0');
  }

  if (payload.categoryId) {
    const category = await prisma.serviceCategory.findFirst({
      where: { id: payload.categoryId, isDeleted: false },
    });
    assert(category, 'Category not found', httpStatus.NOT_FOUND);
  }

  return prisma.service.update({
    where: { id },
    data: {
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      basePrice: payload.basePrice !== undefined ? new Prisma.Decimal(payload.basePrice) : undefined,
      durationMinutes: payload.durationMinutes !== undefined ? Number(payload.durationMinutes) : undefined,
      imageUrl: payload.imageUrl,
      categoryId: payload.categoryId,
      status: payload.status,
    },
    include: LIST_INCLUDE,
  });
};

const softDelete = async (id: string, userId: string, role: UserRole) => {
  await assertCanManage(id, userId, role);

  const activeBookings = await prisma.bookingRequest.count({
    where: {
      serviceId: id,
      isDeleted: false,
      status: { in: ['PENDING', 'ACCEPTED', 'IN_PROGRESS'] },
    },
  });
  assert(activeBookings === 0, 'This service still has active bookings and cannot be deleted', httpStatus.CONFLICT);

  return prisma.service.update({
    where: { id },
    data: { isDeleted: true, status: ServiceStatus.INACTIVE },
  });
};

export const ServiceService = { create, getAll, getMyServices, getById, update, softDelete };

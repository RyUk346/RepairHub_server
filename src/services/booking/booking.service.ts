import { Prisma, RequestStatus, ServiceStatus, UrgencyLevel, UserRole } from '@prisma/client';
import httpStatus from 'http-status';
import { buildMeta, calculatePagination, TPaginationQuery } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { assert, assertEnum, requireFields } from '../../lib/validate';

const BOOKING_INCLUDE = {
  customer: { select: { id: true, name: true, email: true, phone: true, avatarUrl: true } },
  service: {
    select: {
      id: true,
      title: true,
      basePrice: true,
      durationMinutes: true,
      imageUrl: true,
      category: { select: { id: true, name: true, slug: true } },
    },
  },
  provider: {
    select: {
      id: true,
      avgRating: true,
      isVerified: true,
      user: { select: { id: true, name: true, phone: true, avatarUrl: true } },
    },
  },
  review: { select: { id: true, rating: true, comment: true } },
} satisfies Prisma.BookingRequestInclude;

/**
 * Allowed status moves. Anything not listed here is rejected, which keeps the
 * booking lifecycle honest instead of letting clients set any status they like.
 */
const STATUS_FLOW: Record<RequestStatus, RequestStatus[]> = {
  PENDING: [RequestStatus.ACCEPTED, RequestStatus.REJECTED, RequestStatus.CANCELLED],
  ACCEPTED: [RequestStatus.IN_PROGRESS, RequestStatus.CANCELLED],
  IN_PROGRESS: [RequestStatus.COMPLETED, RequestStatus.CANCELLED],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

export type TBookingPayload = {
  serviceId: string;
  scheduledAt: string;
  address: string;
  notes?: string;
  urgency?: UrgencyLevel;
};

export type TBookingFilters = {
  searchTerm?: string;
  status?: string;
  urgency?: string;
  serviceId?: string;
  providerId?: string;
  customerId?: string;
  fromDate?: string;
  toDate?: string;
};

const parseDate = (value: string, field: string): Date => {
  const date = new Date(value);
  assert(!Number.isNaN(date.getTime()), `${field} must be a valid ISO date`);
  return date;
};

const parseFutureDate = (value: string): Date => {
  const date = parseDate(value, 'scheduledAt');
  assert(date.getTime() > Date.now(), 'scheduledAt must be in the future');
  return date;
};

const buildWhere = (filters: TBookingFilters): Prisma.BookingRequestWhereInput => {
  const conditions: Prisma.BookingRequestWhereInput[] = [{ isDeleted: false }];

  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { address: { contains: filters.searchTerm, mode: 'insensitive' } },
        { notes: { contains: filters.searchTerm, mode: 'insensitive' } },
        { service: { title: { contains: filters.searchTerm, mode: 'insensitive' } } },
        { customer: { name: { contains: filters.searchTerm, mode: 'insensitive' } } },
      ],
    });
  }
  if (filters.status) {
    assertEnum(filters.status, RequestStatus, 'status');
    conditions.push({ status: filters.status as RequestStatus });
  }
  if (filters.urgency) {
    assertEnum(filters.urgency, UrgencyLevel, 'urgency');
    conditions.push({ urgency: filters.urgency as UrgencyLevel });
  }
  if (filters.serviceId) conditions.push({ serviceId: filters.serviceId });
  if (filters.providerId) conditions.push({ providerId: filters.providerId });
  if (filters.customerId) conditions.push({ customerId: filters.customerId });

  if (filters.fromDate || filters.toDate) {
    const scheduledAt: Prisma.DateTimeFilter = {};
    if (filters.fromDate) scheduledAt.gte = parseDate(filters.fromDate, 'fromDate');
    if (filters.toDate) scheduledAt.lte = parseDate(filters.toDate, 'toDate');
    conditions.push({ scheduledAt });
  }

  return { AND: conditions };
};

/** Blocks double-booking a provider on a slot they already hold. */
const assertSlotFree = async (providerId: string, scheduledAt: Date, ignoreBookingId?: string) => {
  const clash = await prisma.bookingRequest.findFirst({
    where: {
      providerId,
      scheduledAt,
      isDeleted: false,
      status: { in: [RequestStatus.PENDING, RequestStatus.ACCEPTED, RequestStatus.IN_PROGRESS] },
      ...(ignoreBookingId ? { id: { not: ignoreBookingId } } : {}),
    },
    select: { id: true },
  });
  assert(!clash, 'This provider is already booked for the selected time slot', httpStatus.CONFLICT);
};

const create = async (payload: TBookingPayload, customerId: string) => {
  requireFields(payload as unknown as Record<string, unknown>, ['serviceId', 'scheduledAt', 'address']);
  if (payload.urgency) assertEnum(payload.urgency, UrgencyLevel, 'urgency');

  const scheduledAt = parseFutureDate(payload.scheduledAt);

  const service = await prisma.service.findFirst({
    where: {
      id: payload.serviceId,
      isDeleted: false,
      status: ServiceStatus.ACTIVE,
      provider: { isDeleted: false },
    },
    select: { id: true, basePrice: true, providerId: true, provider: { select: { userId: true } } },
  });
  assert(service, 'Service not found or is not currently available', httpStatus.NOT_FOUND);

  const found = service as { id: string; basePrice: Prisma.Decimal; providerId: string; provider: { userId: string } };
  assert(found.provider.userId !== customerId, 'You cannot book your own service', httpStatus.BAD_REQUEST);

  await assertSlotFree(found.providerId, scheduledAt);

  return prisma.bookingRequest.create({
    data: {
      customerId,
      serviceId: found.id,
      providerId: found.providerId,
      scheduledAt,
      address: payload.address.trim(),
      notes: payload.notes,
      urgency: payload.urgency ?? UrgencyLevel.NORMAL,
      totalPrice: found.basePrice,
    },
    include: BOOKING_INCLUDE,
  });
};

const getAll = async (filters: TBookingFilters, query: TPaginationQuery) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(query);
  const where = buildWhere(filters);

  const [data, total] = await Promise.all([
    prisma.bookingRequest.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: BOOKING_INCLUDE,
    }),
    prisma.bookingRequest.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

/** Scopes the list to whatever the caller is allowed to see. */
const getMyBookings = async (
  userId: string,
  role: UserRole,
  filters: TBookingFilters,
  query: TPaginationQuery,
) => {
  if (role === UserRole.PROVIDER) {
    const profile = await prisma.providerProfile.findFirst({
      where: { userId, isDeleted: false },
      select: { id: true },
    });
    assert(profile, 'No provider profile is linked to this account', httpStatus.FORBIDDEN);
    return getAll({ ...filters, providerId: (profile as { id: string }).id }, query);
  }
  return getAll({ ...filters, customerId: userId }, query);
};

const findOrThrow = async (id: string) => {
  const booking = await prisma.bookingRequest.findFirst({
    where: { id, isDeleted: false },
    include: { ...BOOKING_INCLUDE, provider: { select: { id: true, userId: true } } },
  });
  assert(booking, 'Booking not found', httpStatus.NOT_FOUND);
  return booking as unknown as {
    id: string;
    customerId: string;
    status: RequestStatus;
    provider: { id: string; userId: string };
  };
};

const assertParticipant = (
  booking: { customerId: string; provider: { userId: string } },
  userId: string,
  role: UserRole,
) => {
  assert(
    role === UserRole.ADMIN || booking.customerId === userId || booking.provider.userId === userId,
    'You do not have access to this booking',
    httpStatus.FORBIDDEN,
  );
};

const getById = async (id: string, userId: string, role: UserRole) => {
  const booking = await findOrThrow(id);
  assertParticipant(booking, userId, role);

  return prisma.bookingRequest.findFirst({ where: { id }, include: BOOKING_INCLUDE });
};

const update = async (
  id: string,
  payload: Partial<TBookingPayload>,
  userId: string,
  role: UserRole,
) => {
  const booking = await findOrThrow(id);
  assert(
    role === UserRole.ADMIN || booking.customerId === userId,
    'Only the customer who created this booking can edit it',
    httpStatus.FORBIDDEN,
  );
  assert(
    booking.status === RequestStatus.PENDING,
    `A booking can only be edited while it is PENDING (current status: ${booking.status})`,
    httpStatus.CONFLICT,
  );
  if (payload.urgency) assertEnum(payload.urgency, UrgencyLevel, 'urgency');

  let scheduledAt: Date | undefined;
  if (payload.scheduledAt) {
    scheduledAt = parseFutureDate(payload.scheduledAt);
    await assertSlotFree(booking.provider.id, scheduledAt, booking.id);
  }

  return prisma.bookingRequest.update({
    where: { id },
    data: {
      scheduledAt,
      address: payload.address?.trim(),
      notes: payload.notes,
      urgency: payload.urgency,
    },
    include: BOOKING_INCLUDE,
  });
};

/**
 * Status transitions.
 *  - Provider  : ACCEPTED, REJECTED, IN_PROGRESS, COMPLETED
 *  - Customer  : CANCELLED
 *  - Admin     : anything the flow allows
 * Completing a booking also bumps the provider's job counter.
 */
const updateStatus = async (id: string, status: RequestStatus, userId: string, role: UserRole) => {
  assert(status, 'status is required');
  assertEnum(status, RequestStatus, 'status');

  const booking = await findOrThrow(id);
  assertParticipant(booking, userId, role);

  const isCustomer = booking.customerId === userId;
  const isProvider = booking.provider.userId === userId;

  if (role !== UserRole.ADMIN) {
    if (status === RequestStatus.CANCELLED) {
      assert(isCustomer || isProvider, 'You cannot cancel this booking', httpStatus.FORBIDDEN);
    } else {
      assert(isProvider, 'Only the assigned provider can change this booking to that status', httpStatus.FORBIDDEN);
    }
  }

  const allowed = STATUS_FLOW[booking.status];
  assert(
    allowed.includes(status),
    `Cannot change status from ${booking.status} to ${status}. Allowed: ${allowed.join(', ') || 'none'}`,
    httpStatus.CONFLICT,
  );

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Conditional on the status we read, so two concurrent requests cannot both
    // land the transition and double-count the provider's job total.
    const { count } = await tx.bookingRequest.updateMany({
      where: { id, status: booking.status },
      data: {
        status,
        completedAt: status === RequestStatus.COMPLETED ? new Date() : undefined,
      },
    });
    assert(count === 1, 'This booking was updated by someone else, please retry', httpStatus.CONFLICT);

    if (status === RequestStatus.COMPLETED) {
      await tx.providerProfile.update({
        where: { id: booking.provider.id },
        data: { totalJobs: { increment: 1 } },
      });
    }

    const updated = await tx.bookingRequest.findUniqueOrThrow({
      where: { id },
      include: BOOKING_INCLUDE,
    });
    return updated;
  });
};

const softDelete = async (id: string, userId: string, role: UserRole) => {
  const booking = await findOrThrow(id);
  assert(
    role === UserRole.ADMIN || booking.customerId === userId,
    'You can only delete your own bookings',
    httpStatus.FORBIDDEN,
  );
  assert(
    booking.status !== RequestStatus.IN_PROGRESS,
    'A booking that is in progress cannot be deleted',
    httpStatus.CONFLICT,
  );

  return prisma.bookingRequest.update({ where: { id }, data: { isDeleted: true } });
};

export const BookingService = { create, getAll, getMyBookings, getById, update, updateStatus, softDelete };

import { Prisma, RequestStatus, UserRole } from '@prisma/client';
import httpStatus from 'http-status';
import { buildMeta, calculatePagination, TPaginationQuery } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { assert, requireFields } from '../../lib/validate';

const REVIEW_INCLUDE = {
  customer: { select: { id: true, name: true, avatarUrl: true } },
  service: { select: { id: true, title: true, imageUrl: true } },
  provider: { select: { id: true, user: { select: { id: true, name: true } } } },
} satisfies Prisma.ReviewInclude;

export type TReviewPayload = { bookingId: string; rating: number; comment?: string };

export type TReviewFilters = {
  searchTerm?: string;
  serviceId?: string;
  providerId?: string;
  customerId?: string;
  rating?: string;
  minRating?: string;
};

const buildWhere = (filters: TReviewFilters): Prisma.ReviewWhereInput => {
  const conditions: Prisma.ReviewWhereInput[] = [{ isDeleted: false }];

  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { comment: { contains: filters.searchTerm, mode: 'insensitive' } },
        { service: { title: { contains: filters.searchTerm, mode: 'insensitive' } } },
        { customer: { name: { contains: filters.searchTerm, mode: 'insensitive' } } },
      ],
    });
  }
  if (filters.serviceId) conditions.push({ serviceId: filters.serviceId });
  if (filters.providerId) conditions.push({ providerId: filters.providerId });
  if (filters.customerId) conditions.push({ customerId: filters.customerId });
  if (filters.rating) {
    const rating = Number(filters.rating);
    assert(Number.isInteger(rating), 'rating filter must be a whole number');
    conditions.push({ rating });
  }
  if (filters.minRating) {
    const minRating = Number(filters.minRating);
    assert(Number.isFinite(minRating), 'minRating must be a number');
    conditions.push({ rating: { gte: minRating } });
  }

  return { AND: conditions };
};

/** Recomputes a provider's average rating from its non-deleted reviews. */
const recalculateProviderRating = async (tx: Prisma.TransactionClient, providerId: string) => {
  const aggregate = await tx.review.aggregate({
    where: { providerId, isDeleted: false },
    _avg: { rating: true },
  });

  await tx.providerProfile.update({
    where: { id: providerId },
    data: { avgRating: new Prisma.Decimal(aggregate._avg.rating ?? 0) },
  });
};

const create = async (payload: TReviewPayload, customerId: string) => {
  requireFields(payload as unknown as Record<string, unknown>, ['bookingId', 'rating']);

  const rating = Number(payload.rating);
  assert(Number.isInteger(rating) && rating >= 1 && rating <= 5, 'rating must be a whole number between 1 and 5');

  const booking = await prisma.bookingRequest.findFirst({
    where: { id: payload.bookingId, isDeleted: false },
    select: { id: true, customerId: true, providerId: true, serviceId: true, status: true },
  });
  assert(booking, 'Booking not found', httpStatus.NOT_FOUND);

  const found = booking as {
    id: string;
    customerId: string;
    providerId: string;
    serviceId: string;
    status: RequestStatus;
  };

  assert(found.customerId === customerId, 'You can only review your own bookings', httpStatus.FORBIDDEN);
  assert(
    found.status === RequestStatus.COMPLETED,
    'You can only review a booking once it has been completed',
    httpStatus.CONFLICT,
  );

  const existing = await prisma.review.findUnique({ where: { bookingId: found.id } });
  assert(!existing, 'This booking has already been reviewed', httpStatus.CONFLICT);

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const review = await tx.review.create({
      data: {
        bookingId: found.id,
        customerId,
        providerId: found.providerId,
        serviceId: found.serviceId,
        rating,
        comment: payload.comment,
      },
      include: REVIEW_INCLUDE,
    });

    await recalculateProviderRating(tx, found.providerId);
    return review;
  });
};

const getAll = async (filters: TReviewFilters, query: TPaginationQuery) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(query);
  const where = buildWhere(filters);

  const [data, total] = await Promise.all([
    prisma.review.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: REVIEW_INCLUDE,
    }),
    prisma.review.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getById = async (id: string) => {
  const review = await prisma.review.findFirst({ where: { id, isDeleted: false }, include: REVIEW_INCLUDE });
  assert(review, 'Review not found', httpStatus.NOT_FOUND);
  return review;
};

const update = async (
  id: string,
  payload: Partial<Pick<TReviewPayload, 'rating' | 'comment'>>,
  userId: string,
  role: UserRole,
) => {
  const review = (await getById(id)) as unknown as { id: string; customerId: string; providerId: string };
  assert(
    role === UserRole.ADMIN || review.customerId === userId,
    'You can only edit your own review',
    httpStatus.FORBIDDEN,
  );

  let rating: number | undefined;
  if (payload.rating !== undefined) {
    rating = Number(payload.rating);
    assert(Number.isInteger(rating) && rating >= 1 && rating <= 5, 'rating must be a whole number between 1 and 5');
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const updated = await tx.review.update({
      where: { id },
      data: { rating, comment: payload.comment },
      include: REVIEW_INCLUDE,
    });

    if (rating !== undefined) await recalculateProviderRating(tx, review.providerId);
    return updated;
  });
};

const softDelete = async (id: string, userId: string, role: UserRole) => {
  const review = (await getById(id)) as unknown as { id: string; customerId: string; providerId: string };
  assert(
    role === UserRole.ADMIN || review.customerId === userId,
    'You can only delete your own review',
    httpStatus.FORBIDDEN,
  );

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const deleted = await tx.review.update({ where: { id }, data: { isDeleted: true } });
    await recalculateProviderRating(tx, review.providerId);
    return deleted;
  });
};

export const ReviewService = { create, getAll, getById, update, softDelete };

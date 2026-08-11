import { Prisma, UserRole, UserStatus } from '@prisma/client';
import httpStatus from 'http-status';
import { buildMeta, calculatePagination, TPaginationQuery } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { assert, assertEnum } from '../../lib/validate';

const SAFE_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  avatarUrl: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

const SEARCHABLE_FIELDS = ['name', 'email', 'phone'];

export type TUserFilters = {
  searchTerm?: string;
  role?: string;
  status?: string;
};

const buildWhere = (filters: TUserFilters): Prisma.UserWhereInput => {
  const { searchTerm, role, status } = filters;
  const conditions: Prisma.UserWhereInput[] = [{ isDeleted: false }];

  if (searchTerm) {
    conditions.push({
      OR: SEARCHABLE_FIELDS.map((field) => ({
        [field]: { contains: searchTerm, mode: 'insensitive' },
      })) as Prisma.UserWhereInput[],
    });
  }
  if (role) {
    assertEnum(role, UserRole, 'role');
    conditions.push({ role: role as UserRole });
  }
  if (status) {
    assertEnum(status, UserStatus, 'status');
    conditions.push({ status: status as UserStatus });
  }

  return { AND: conditions };
};

const getAll = async (filters: TUserFilters, query: TPaginationQuery) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(query);
  const where = buildWhere(filters);

  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: SAFE_SELECT,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
    }),
    prisma.user.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const findOrThrow = async (id: string) => {
  const user = await prisma.user.findFirst({
    where: { id, isDeleted: false },
    select: { ...SAFE_SELECT, providerProfile: true },
  });
  assert(user, 'User not found', httpStatus.NOT_FOUND);
  return user;
};

/**
 * Full contact details are only ever returned to the account holder or an
 * admin — otherwise any signed-in user could scrape every email and address.
 */
const getById = async (id: string, actorId: string, actorRole: UserRole) => {
  assert(
    id === actorId || actorRole === UserRole.ADMIN,
    'You can only view your own profile',
    httpStatus.FORBIDDEN,
  );
  return findOrThrow(id);
};

/**
 * A profile photo is any URL the user pasted in, so it gets checked before it
 * is stored. An empty string clears the photo (the UI then falls back to a
 * generated initials avatar), and `undefined` leaves it untouched.
 */
const normaliseAvatarUrl = (value?: string | null): string | null | undefined => {
  if (value === undefined) return undefined;
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return null;

  assert(trimmed.length <= 500, 'avatarUrl is too long (max 500 characters)');
  assert(
    /^https?:\/\/\S+$/i.test(trimmed),
    'avatarUrl must be a valid http or https URL',
  );
  return trimmed;
};

export type TUpdateUserPayload = {
  name?: string;
  phone?: string;
  address?: string;
  /** Empty string clears the photo; omitted leaves it unchanged. */
  avatarUrl?: string | null;
  status?: UserStatus;
};

const update = async (
  id: string,
  payload: TUpdateUserPayload,
  actorId: string,
  actorRole: UserRole,
) => {
  await findOrThrow(id);

  // A user may only edit their own profile — unless they are an admin.
  assert(
    id === actorId || actorRole === UserRole.ADMIN,
    'You can only update your own profile',
    httpStatus.FORBIDDEN,
  );

  // Only an admin may flip a user's status.
  if (payload.status !== undefined) {
    assert(actorRole === UserRole.ADMIN, 'Only an admin can change account status', httpStatus.FORBIDDEN);
    assertEnum(payload.status, UserStatus, 'status');
  }

  return prisma.user.update({
    where: { id },
    data: {
      name: payload.name,
      phone: payload.phone,
      address: payload.address,
      avatarUrl: normaliseAvatarUrl(payload.avatarUrl),
      status: payload.status,
    },
    select: SAFE_SELECT,
  });
};

/** Soft delete — the row stays for audit/history, it just stops being visible. */
const softDelete = async (id: string) => {
  await findOrThrow(id);

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Cascade through the provider profile to its services, otherwise the
    // listings stay bookable after the account is gone.
    await tx.service.updateMany({ where: { provider: { userId: id } }, data: { isDeleted: true } });
    await tx.providerProfile.updateMany({ where: { userId: id }, data: { isDeleted: true } });
    return tx.user.update({
      where: { id },
      data: { isDeleted: true, status: UserStatus.BLOCKED },
      select: SAFE_SELECT,
    });
  });
};

export const UserService = { getAll, getById, update, softDelete };

import { Prisma, User, UserRole, UserStatus } from '@prisma/client';
import httpStatus from 'http-status';
import { ApiError } from '../../lib/ApiError';
import { config } from '../../lib/config';
import { createAccessToken, createRefreshToken, TJwtPayload, verifyToken } from '../../lib/jwt';
import { comparePassword, hashPassword } from '../../lib/password';
import { prisma } from '../../lib/prisma';
import { assert, assertEmail, assertEnum, assertPassword, requireFields } from '../../lib/validate';

export type TRegisterPayload = {
  name: string;
  email: string;
  password: string;
  phone?: string;
  address?: string;
  role?: UserRole;
  // Provider-only fields
  bio?: string;
  experienceYears?: number;
  hourlyRate?: number;
  serviceArea?: string;
};

export type TLoginPayload = { email: string; password: string };

export type TSafeUser = Omit<User, 'password'>;

const stripPassword = (user: User): TSafeUser => {
  const { password: _password, ...safe } = user;
  return safe;
};

const issueTokens = (user: Pick<User, 'id' | 'email' | 'role'>) => {
  const payload: TJwtPayload = { userId: user.id, email: user.email, role: user.role };
  return {
    accessToken: createAccessToken(payload),
    refreshToken: createRefreshToken(payload),
  };
};

const register = async (payload: TRegisterPayload) => {
  requireFields(payload as unknown as Record<string, unknown>, ['name', 'email', 'password']);
  assertEmail(payload.email);
  assertPassword(payload.password);

  const role = payload.role ?? UserRole.CUSTOMER;
  assertEnum(role, UserRole, 'role');
  assert(role !== UserRole.ADMIN, 'Admin accounts cannot be created through public registration', httpStatus.FORBIDDEN);

  const email = payload.email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email } });
  assert(!existing, 'An account with this email already exists', httpStatus.CONFLICT);

  const hashed = await hashPassword(payload.password);

  const user = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const created = await tx.user.create({
      data: {
        name: payload.name.trim(),
        email,
        password: hashed,
        phone: payload.phone,
        address: payload.address,
        role,
      },
    });

    // A PROVIDER always gets a linked profile so services can hang off it.
    if (role === UserRole.PROVIDER) {
      await tx.providerProfile.create({
        data: {
          userId: created.id,
          bio: payload.bio,
          experienceYears: Number(payload.experienceYears ?? 0),
          hourlyRate: new Prisma.Decimal(payload.hourlyRate ?? 0),
          serviceArea: payload.serviceArea,
        },
      });
    }

    return created;
  });

  return { user: stripPassword(user), ...issueTokens(user) };
};

const login = async (payload: TLoginPayload) => {
  requireFields(payload as unknown as Record<string, unknown>, ['email', 'password']);

  const user = await prisma.user.findFirst({
    where: { email: payload.email.toLowerCase().trim(), isDeleted: false },
  });
  assert(user, 'Invalid email or password', httpStatus.UNAUTHORIZED);

  const matched = await comparePassword(payload.password, user.password);
  assert(matched, 'Invalid email or password', httpStatus.UNAUTHORIZED);
  assert(user.status === UserStatus.ACTIVE, 'This account has been blocked', httpStatus.FORBIDDEN);

  return { user: stripPassword(user), ...issueTokens(user) };
};

const refreshToken = async (token: string) => {
  assert(token, 'Refresh token is required', httpStatus.UNAUTHORIZED);

  let decoded: TJwtPayload;
  try {
    decoded = verifyToken(token, config.jwt.refreshSecret, 'refresh');
  } catch {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid or expired refresh token');
  }

  const user = await prisma.user.findFirst({ where: { id: decoded.userId, isDeleted: false } });
  assert(user, 'User no longer exists', httpStatus.UNAUTHORIZED);
  assert(user.status === UserStatus.ACTIVE, 'This account has been blocked', httpStatus.FORBIDDEN);

  return {
    accessToken: createAccessToken({ userId: user.id, email: user.email, role: user.role }),
  };
};

const getMe = async (userId: string) => {
  const user = await prisma.user.findFirst({
    where: { id: userId, isDeleted: false },
    include: { providerProfile: true },
  });
  assert(user, 'User not found', httpStatus.NOT_FOUND);

  const { password: _password, ...safe } = user;
  return safe;
};

const changePassword = async (userId: string, oldPassword: string, newPassword: string) => {
  requireFields({ oldPassword, newPassword }, ['oldPassword', 'newPassword']);
  assertPassword(newPassword);

  const user = await prisma.user.findFirst({ where: { id: userId, isDeleted: false } });
  assert(user, 'User not found', httpStatus.NOT_FOUND);

  const matched = await comparePassword(oldPassword, user.password);
  assert(matched, 'Current password is incorrect', httpStatus.UNAUTHORIZED);

  await prisma.user.update({
    where: { id: userId },
    data: { password: await hashPassword(newPassword) },
  });

  return { message: 'Password changed successfully' };
};

export const AuthService = { register, login, refreshToken, getMe, changePassword };

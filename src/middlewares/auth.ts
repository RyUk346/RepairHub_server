import { NextFunction, Request, Response } from 'express';
import httpStatus from 'http-status';
import { UserRole, UserStatus } from '@prisma/client';
import { ApiError } from '../lib/ApiError';
import { config } from '../lib/config';
import { TJwtPayload, verifyToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TJwtPayload;
    }
  }
}

const extractToken = (req: Request): string | null => {
  const header = req.headers.authorization;
  if (!header) return null;
  return header.startsWith('Bearer ') ? header.slice(7).trim() : header.trim();
};

/**
 * Verifies the JWT, confirms the user still exists and is active,
 * and — when roles are supplied — enforces role based access.
 */
export const auth =
  (...roles: UserRole[]) =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req);
      if (!token) {
        throw new ApiError(httpStatus.UNAUTHORIZED, 'Authentication token is missing');
      }

      let payload: TJwtPayload;
      try {
        payload = verifyToken(token, config.jwt.accessSecret, 'access');
      } catch {
        throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid or expired token');
      }

      const user = await prisma.user.findFirst({
        where: { id: payload.userId, isDeleted: false },
        select: { id: true, email: true, role: true, status: true },
      });

      if (!user) throw new ApiError(httpStatus.UNAUTHORIZED, 'User no longer exists');
      if (user.status === UserStatus.BLOCKED) {
        throw new ApiError(httpStatus.FORBIDDEN, 'This account has been blocked');
      }
      if (roles.length && !roles.includes(user.role)) {
        throw new ApiError(httpStatus.FORBIDDEN, 'You do not have permission to access this resource');
      }

      req.user = { userId: user.id, email: user.email, role: user.role };
      next();
    } catch (error) {
      next(error);
    }
  };

export default auth;

import jwt, { JsonWebTokenError, JwtPayload, Secret, SignOptions } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { config } from './config';

export type TTokenType = 'access' | 'refresh';

export type TJwtPayload = {
  userId: string;
  email: string;
  role: UserRole;
};

type TTokenClaims = TJwtPayload & { typ: TTokenType };

const sign = (payload: TJwtPayload, secret: Secret, expiresIn: string, typ: TTokenType): string =>
  jwt.sign({ ...payload, typ }, secret, { expiresIn } as SignOptions);

export const createAccessToken = (payload: TJwtPayload): string =>
  sign(payload, config.jwt.accessSecret, config.jwt.accessExpiresIn, 'access');

export const createRefreshToken = (payload: TJwtPayload): string =>
  sign(payload, config.jwt.refreshSecret, config.jwt.refreshExpiresIn, 'refresh');

/**
 * The `typ` claim means a refresh token can never be replayed as an access
 * token, even if both secrets were mistakenly set to the same value.
 */
export const verifyToken = (token: string, secret: Secret, expected: TTokenType): TJwtPayload => {
  const decoded = jwt.verify(token, secret) as JwtPayload & TTokenClaims;
  if (decoded.typ !== expected) {
    throw new JsonWebTokenError(`Expected a ${expected} token`);
  }
  return { userId: decoded.userId, email: decoded.email, role: decoded.role };
};

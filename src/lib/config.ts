import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });

/** Fails fast at boot rather than silently running with an insecure default. */
const required = (key: string): string => {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
};

const numeric = (key: string, fallback: number): number => {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) throw new Error(`Environment variable ${key} must be a number`);
  return parsed;
};

/** CLIENT_URL accepts a comma-separated list, so staging and production can share a build. */
const originList = (raw?: string): string[] =>
  (raw ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: numeric('PORT', 5000),
  clientUrls: originList(process.env.CLIENT_URL ?? 'http://localhost:3000'),
  databaseUrl: required('DATABASE_URL'),
  bcryptSaltRounds: numeric('BCRYPT_SALT_ROUNDS', 12),
  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '7d',
    refreshSecret: required('JWT_REFRESH_SECRET'),
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '30d',
  },
} as const;

import httpStatus from 'http-status';
import { ApiError } from './ApiError';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Small dependency-free validation helpers used by the service layer.
 *
 * `assert` is declared as a TypeScript assertion function, so after
 * `assert(user, 'User not found', 404)` the compiler knows `user` is not null.
 */
export function assert(
  condition: unknown,
  message: string,
  status: number = httpStatus.BAD_REQUEST,
): asserts condition {
  if (!condition) throw new ApiError(status, message);
}

export const requireFields = (body: Record<string, unknown>, fields: string[]): void => {
  const missing = fields.filter(
    (field) => body?.[field] === undefined || body?.[field] === null || body?.[field] === '',
  );
  if (missing.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, `Missing required field(s): ${missing.join(', ')}`);
  }
};

export const assertEmail = (email: string): void => {
  assert(EMAIL_RE.test(email), 'A valid email address is required');
};

export const assertPassword = (password: string): void => {
  assert(
    typeof password === 'string' && password.length >= 6,
    'Password must be at least 6 characters long',
  );
};

export const assertEnum = <T extends Record<string, string>>(
  value: string,
  enumObject: T,
  fieldName: string,
): void => {
  const allowed = Object.values(enumObject);
  assert(allowed.includes(value), `${fieldName} must be one of: ${allowed.join(', ')}`);
};

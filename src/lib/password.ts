// bcryptjs, not bcrypt: pure JavaScript, so the serverless bundle carries no
// native binary. The hash format is identical, so existing hashes still verify.
import bcrypt from 'bcryptjs';
import { config } from './config';

export const hashPassword = (plain: string): Promise<string> =>
  bcrypt.hash(plain, config.bcryptSaltRounds);

export const comparePassword = (plain: string, hashed: string): Promise<boolean> =>
  bcrypt.compare(plain, hashed);

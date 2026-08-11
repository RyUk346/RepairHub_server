import { PrismaClient } from '@prisma/client';
import { config } from './config';

/**
 * A single PrismaClient instance is shared across the whole app.
 * In development the module can be re-evaluated by ts-node-dev, so the
 * client is cached on globalThis to avoid exhausting the connection pool.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: config.env === 'development' ? ['warn', 'error'] : ['error'],
  });

if (config.env !== 'production') globalForPrisma.prisma = prisma;

export default prisma;

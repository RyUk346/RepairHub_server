import { Server } from 'http';
import app from './app';
import { config } from './lib/config';
import { prisma } from './lib/prisma';

let server: Server;

const bootstrap = async (): Promise<void> => {
  try {
    await prisma.$connect();
    console.log('✅  Database connected');

    server = app.listen(config.port, () => {
      console.log(`🚀  RepairHub API listening on http://localhost:${config.port}`);
    });
  } catch (error) {
    console.error('❌  Failed to start server:', error);
    process.exit(1);
  }
};

const shutdown = async (signal: string): Promise<void> => {
  console.log(`\n${signal} received — shutting down gracefully`);
  await prisma.$disconnect();
  if (server) {
    server.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
  void shutdown('unhandledRejection');
});

void bootstrap();

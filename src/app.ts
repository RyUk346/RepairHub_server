import cors from 'cors';
import express, { Application, Request, Response } from 'express';
import httpStatus from 'http-status';
import { config } from './lib/config';
import { globalErrorHandler } from './middlewares/globalErrorHandler';
import { notFound } from './middlewares/notFound';
import router from './routes';

const app: Application = express();

// Behind Vercel's proxy, so client IPs come from X-Forwarded-For.
app.set('trust proxy', 1);

// ── CORS ────────────────────────────────────────────────────
const LOCAL_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];

const allowedOrigins = new Set([
  ...config.clientUrls,
  ...(config.env === 'development' ? LOCAL_ORIGINS : []),
]);

/**
 * Vercel gives every branch and every deployment its own hostname, so an
 * allow-list of exact origins would break preview deploys. Previews are matched
 * by pattern instead; production stays pinned to CLIENT_URL.
 */
const VERCEL_PREVIEW = /^https:\/\/[a-z0-9-]+\.vercel\.app$/i;

app.use(
  cors({
    origin: (origin, callback) => {
      // No Origin header — curl, Postman, server-to-server. Not a browser, so
      // CORS is not the control here; the JWT guard still applies.
      if (!origin) return callback(null, true);

      const normalised = origin.replace(/\/$/, '');
      if (allowedOrigins.has(normalised) || VERCEL_PREVIEW.test(normalised)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
  }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Health check ────────────────────────────────────────────
app.get('/', (_req: Request, res: Response) => {
  res.status(httpStatus.OK).json({
    success: true,
    message: 'RepairHub API is running',
    data: {
      name: 'RepairHub — Home Service Marketplace API',
      version: '1.0.0',
      environment: config.env,
      docs: '/api/v1',
    },
  });
});

/**
 * Probe for uptime monitors, plus a deployment self-check.
 *
 * Reports only whether each variable is present and correctly shaped — never a
 * value — so it is safe to leave public. It exists because the usual
 * deployment failure is a connection string pasted *with its quotes*, which
 * looks fine in the dashboard but breaks Prisma at query time.
 */
app.get('/health', (_req: Request, res: Response) => {
  const describeUrl = (value?: string): string => {
    if (!value) return 'missing';
    if (/^["']/.test(value)) return 'invalid — value is wrapped in quotes, remove them';
    if (!/^postgres(ql)?:\/\//.test(value)) return 'invalid — must start with postgresql://';
    if (!/^\S+$/.test(value)) return 'invalid — contains whitespace';
    return 'ok';
  };

  const present = (key: string): string => (process.env[key] ? 'set' : 'MISSING');

  res.status(httpStatus.OK).json({
    success: true,
    message: 'OK',
    data: {
      uptime: process.uptime(),
      environment: config.env,
      checks: {
        DATABASE_URL: describeUrl(process.env.DATABASE_URL),
        DIRECT_URL: describeUrl(process.env.DIRECT_URL),
        JWT_ACCESS_SECRET: present('JWT_ACCESS_SECRET'),
        JWT_REFRESH_SECRET: present('JWT_REFRESH_SECRET'),
        NODE_ENV: process.env.NODE_ENV ?? 'MISSING (defaults to development)',
        CLIENT_URL: config.clientUrls.join(', ') || 'MISSING',
      },
      // Pooled connections matter on serverless; flag the common mix-up.
      note: process.env.DATABASE_URL?.includes('-pooler')
        ? 'DATABASE_URL uses a pooled connection ✓'
        : 'DATABASE_URL is not a pooled connection — on Neon it should contain "-pooler"',
    },
  });
});

// ── Application routes ──────────────────────────────────────
app.use('/api/v1', router);

// ── Error handling (must stay last) ─────────────────────────
app.use(notFound);
app.use(globalErrorHandler);

export default app;

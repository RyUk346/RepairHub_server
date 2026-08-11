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

/** Lightweight probe for uptime monitors — no database round trip. */
app.get('/health', (_req: Request, res: Response) => {
  res.status(httpStatus.OK).json({ success: true, message: 'OK', data: { uptime: process.uptime() } });
});

// ── Application routes ──────────────────────────────────────
app.use('/api/v1', router);

// ── Error handling (must stay last) ─────────────────────────
app.use(notFound);
app.use(globalErrorHandler);

export default app;

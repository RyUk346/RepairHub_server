/**
 * Vercel serverless entry point.
 *
 * An Express app is itself a `(req, res)` handler, so Vercel's Node runtime can
 * invoke it directly. Everything under `/` is rewritten here by vercel.json.
 *
 * Note this imports `src/app`, never `src/server` — `server.ts` calls
 * `app.listen()`, which must not happen in a serverless function.
 */
import app from '../src/app';

export default app;

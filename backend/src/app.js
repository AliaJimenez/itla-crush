import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { authMiddleware } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { declarationsRouter } from './routes/declarations.js';
import { matchesRouter } from './routes/matches.js';
import { statsRouter } from './routes/stats.js';
import { notificationsRouter } from './routes/notifications.js';
import { chatsRouter } from './routes/chats.js';

const frontendDist = fileURLToPath(new URL('../../frontend/dist', import.meta.url));

export function createApp(db, { limiter = true } = {}) {
  const app = express();
  const auth = authMiddleware(db);

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  // El avatar (imagen reducida en base64) necesita más cuerpo que el resto de rutas.
  app.use('/api/users/me', express.json({ limit: '300kb' }));
  app.use(express.json({ limit: '50kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter(db, { ...auth, limiter }));
  app.use('/api/users', usersRouter(db, auth));
  app.use('/api/declarations', declarationsRouter(db, auth));
  app.use('/api/matches', matchesRouter(db, auth));
  app.use('/api/stats', statsRouter(db, auth));
  app.use('/api/notifications', notificationsRouter(db, auth));
  app.use('/api/chats', chatsRouter(db, auth, { limiter }));

  app.use('/api', (_req, _res, next) => next(Object.assign(new Error('Ruta no encontrada'), { status: 404 })));

  // Si el frontend está compilado (npm run build en /frontend) se sirve desde aquí.
  if (existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile('index.html', { root: frontendDist }));
  }

  app.use((_req, _res, next) => next(Object.assign(new Error('Ruta no encontrada'), { status: 404 })));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    // JSON malformado de body-parser trae status 400.
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({
      error: status >= 500 ? 'Error interno del servidor' : err.message,
      ...(err.details && { details: err.details }),
    });
  });

  return app;
}

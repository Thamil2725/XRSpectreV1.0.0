import express from 'express';
import compression from 'compression';
import cors from 'cors';
import helmet from 'helmet';
import { join } from 'node:path';
import { config } from './config/env.js';
import { prisma } from './config/prisma.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestContext, requireStringQuery } from './middleware/requestContext.js';
import { apiLimiter, loginLimiters, signupLimiter } from './middleware/rateLimits.js';

import authRoutes from './routes/authRoutes.js';
import orgRoutes from './routes/orgRoutes.js';
import testAdminRoutes from './routes/testAdminRoutes.js';
import testStudentRoutes from './routes/testStudentRoutes.js';
import poolRoutes from './routes/poolRoutes.js';
import studentAdminRoutes from './routes/studentAdminRoutes.js';
import adminManagementRoutes from './routes/adminManagementRoutes.js';
import financeRoutes from './routes/financeRoutes.js';
import certificateRoutes from './routes/certificateRoutes.js';
import studentCertificateRoutes from './routes/studentCertificateRoutes.js';
import mentorRoutes from './routes/mentorRoutes.js';
import mentorManagementRoutes from './routes/mentorManagementRoutes.js';
import mentorTestRoutes from './routes/mentorTestRoutes.js';

const JSON_BODY_LIMIT = '2mb';
const ONE_YEAR_SECONDS = 31536000;

const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      baseUri: ["'self'"],
    },
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

async function health(req, res) {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', db: 'connected' });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'disconnected' });
  }
}

function mountApiRoutes(app) {
  app.use('/api/auth', authRoutes);
  app.use('/api/org', orgRoutes);

  app.use('/api/admin/tests', testAdminRoutes);
  app.use('/api/admin/pools', poolRoutes);
  app.use('/api/admin/students', studentAdminRoutes);
  app.use('/api/admin/admins', adminManagementRoutes);
  app.use('/api/admin/finance', financeRoutes);
  app.use('/api/admin/certificates', certificateRoutes);
  app.use('/api/admin/mentors', mentorManagementRoutes);

  app.use('/api/student/tests', testStudentRoutes);
  app.use('/api/student/certificates', studentCertificateRoutes);

  app.use('/api/mentor/tests', mentorTestRoutes);
  app.use('/api/mentor', mentorRoutes);

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
}

// Serves the built single-page app on the same origin as the API.
function mountFrontend(app, staticDir) {
  const assetsDir = join(staticDir, 'assets');
  app.use(express.static(staticDir, {
    index: false,
    setHeaders(res, filePath) {
      // Vite assets are content-hashed, so they can be cached forever.
      if (filePath.startsWith(assetsDir)) {
        res.setHeader('Cache-Control', `public, max-age=${ONE_YEAR_SECONDS}, immutable`);
      }
    },
  }));
  app.get(/^(?!\/api\/).*/, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(staticDir, 'index.html'));
  });
}

export function createApp() {
  const app = express();

  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(compression());
  app.use(securityHeaders);
  if (config.clientOrigin.length > 0) {
    app.use(cors({ origin: config.clientOrigin }));
  }
  app.use(requestContext({ log: config.logRequests }));
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.get('/health', health);
  app.get('/api/health', health);

  app.use('/api/', apiLimiter, requireStringQuery);
  app.use('/api/auth/login', ...loginLimiters);
  app.use('/api/auth/signup', signupLimiter);
  // API responses are per-user and must never be cached by the browser
  // or a shared proxy.
  app.use('/api/', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  mountApiRoutes(app);
  if (config.staticDir) mountFrontend(app, config.staticDir);

  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(errorHandler);

  return app;
}

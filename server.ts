import 'dotenv/config';
import express from 'express';
import path from 'path';
import type Database from 'better-sqlite3';
import { getDb } from './db/connection';
import { seedDatabase } from './db/seed';
import { verifyCsrfProtection, type VerifiedGoogleAdmin } from './server/auth';
import { createAdminRouter } from './server/routes/admin';
import { createAuthRouter } from './server/routes/auth';
import { createBillsRouter } from './server/routes/bills';
import { createProductsRouter } from './server/routes/products';
import { createReportsRouter } from './server/routes/reports';
import { createShopRouter } from './server/routes/shop';
import { createSyncRouter } from './server/routes/sync';
import { createUdhaarRouter } from './server/routes/udhaar';

export function createApp(
  dbProvider: () => Database.Database = () => getDb(),
  options?: { verifyGoogleAdminToken?: (idToken: string) => Promise<VerifiedGoogleAdmin | null> }
) {
  const app = express();
  app.set('trust proxy', 1);

  // Limit JSON payload to 1 MB (compressed product photos & logos are <= 220 KB)
  app.use(express.json({ limit: '1mb' }));

  // Protect cookie-authenticated mutating API requests against CSRF
  app.use('/api', verifyCsrfProtection);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'dukaansathi' });
  });

  app.use('/api/auth', createAuthRouter(dbProvider, options));
  app.use('/api/admin', createAdminRouter(dbProvider, options));
  app.use('/api/shop', createShopRouter(dbProvider));
  app.use('/api/products', createProductsRouter(dbProvider));
  app.use('/api/bills', createBillsRouter(dbProvider));
  app.use('/api/udhaar', createUdhaarRouter(dbProvider));
  app.use('/api/reports', createReportsRouter(dbProvider));
  app.use('/api/sync', createSyncRouter(dbProvider));

  // Explicit API 404 JSON handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}

async function startServer() {
  const db = getDb();
  seedDatabase(db);

  const app = createApp(() => getDb());
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`DukaanSathi running at http://0.0.0.0:${port}`);
  });
}

const isMain = process.argv[1]?.endsWith('server.ts');
if (isMain) {
  startServer().catch((err) => {
    console.error('Failed to start DukaanSathi server:', err);
    process.exit(1);
  });
}

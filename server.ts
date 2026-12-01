import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { getDb } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { ensureDemoSeeded } from './server/seed.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  // Initialize SQLite database & ensure demo flood scenario is seeded
  const db = getDb();
  ensureDemoSeeded(db);

  app.use(express.json({ limit: '5mb' }));

  // Basic request logging for API calls
  app.use('/api', (req, _res, next) => {
    console.log(`[RESQGRID API] ${req.method} ${req.originalUrl}`);
    next();
  });

  // Serve MapLibre GL Web Worker directly so Vite does not inject /@vite/client DOM code into the worker
  app.get('/maplibre-gl-worker.mjs', (_req, res) => {
    res.type('application/javascript; charset=utf-8');
    res.sendFile(path.resolve(process.cwd(), 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'));
  });

  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RESQGRID AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RESQGRID AI server:', err);
  process.exit(1);
});

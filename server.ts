import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createRouterConsoleRouter } from './server/routerConsole.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'uniroute' });
  });

  app.use('/api/router-console', createRouterConsoleRouter());

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(404).send('Build not found. Run npm run build first.');
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[UniRoute] Панель запущена: http://localhost:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[UniRoute] Остановка (${signal})...`);
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 4000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[UniRoute] Ошибка запуска сервера:', err);
  process.exit(1);
});

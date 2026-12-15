#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const ROOT_DIR = path.resolve(process.cwd());
const IS_WIN = process.platform === 'win32';
const PORT = Number(process.env.PORT || 3000);

function checkIsAdmin() {
  if (IS_WIN) {
    const res = spawnSync('net', ['session'], { stdio: 'ignore', timeout: 1500 });
    return res.status === 0;
  }
  return typeof process.getuid === 'function' ? process.getuid() === 0 : false;
}

function ensureNodeModules() {
  if (fs.existsSync(path.join(ROOT_DIR, 'node_modules'))) return;
  console.log('[UniRoute] Установка Node.js зависимостей...');
  const npmCmd = IS_WIN ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmCmd, ['install'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: IS_WIN,
  });
  if (res.status !== 0) {
    console.error(`[UniRoute] Ошибка npm install (код ${res.status ?? 1}).`);
    process.exit(res.status || 1);
  }
}

function waitForHealth(port, timeoutMs = 25000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(
        { host: '127.0.0.1', port, path: '/api/health', timeout: 1500 },
        (res) => {
          res.resume();
          if (res.statusCode === 200) resolve();
          else retry();
        }
      );
      req.on('error', retry);
      req.on('timeout', () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error(`Сервер не ответил на http://127.0.0.1:${port}/api/health`));
        return;
      }
      setTimeout(tick, 350);
    };

    tick();
  });
}

async function main() {
  const isAdmin = checkIsAdmin();
  console.log(
    isAdmin
      ? '[UniRoute] Запущено с правами администратора.'
      : '[UniRoute] Обычный запуск (на Windows используйте start.bat для автозапуска с правами).'
  );

  ensureNodeModules();

  console.log(`[UniRoute] Запуск панели на порту ${PORT}...`);
  const serverProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: { ...process.env, PORT: String(PORT) },
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (!serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
    setTimeout(() => process.exit(0), 300);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  serverProc.on('exit', (code) => {
    if (!shuttingDown) {
      process.exit(code ?? 0);
    }
  });

  try {
    await waitForHealth(PORT);
    const url = `http://localhost:${PORT}`;
    console.log(`[UniRoute] Панель открыта: ${url}`);
    if (IS_WIN && !process.argv.includes('--no-browser')) {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (err) {
    console.error('[UniRoute]', err instanceof Error ? err.message : String(err));
    shutdown();
  }
}

main().catch((err) => {
  console.error('[UniRoute]', err);
  process.exit(1);
});

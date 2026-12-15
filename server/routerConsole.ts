import crypto from 'node:crypto';
import dns from 'node:dns';
import net from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { Router, type Request, type Response } from 'express';

export type LogLevel = 'info' | 'ok' | 'warn' | 'err' | 'cmd';

export interface ServerLogEntry {
  id: string;
  ts: string;
  level: LogLevel;
  source: string;
  message: string;
}

const MAX_LOG_HISTORY = 250;
const logHistory: ServerLogEntry[] = [];

function nowTime(): string {
  return new Date().toLocaleTimeString('ru-RU', { hour12: false });
}

function pushLog(level: LogLevel, source: string, message: string): ServerLogEntry {
  const entry: ServerLogEntry = {
    id: `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    ts: nowTime(),
    level,
    source,
    message,
  };
  logHistory.push(entry);
  if (logHistory.length > MAX_LOG_HISTORY) {
    logHistory.splice(0, logHistory.length - MAX_LOG_HISTORY);
  }
  return entry;
}

function checkIsAdmin(): boolean {
  if (process.platform === 'win32') {
    try {
      execFileSync('net', ['session'], { stdio: 'ignore', timeout: 1500 });
      return true;
    } catch {
      return false;
    }
  }
  return typeof process.getuid === 'function' ? process.getuid() === 0 : false;
}

function hasBinary(cmd: string): boolean {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  try {
    execFileSync(probe, [cmd], { stdio: 'ignore', timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

function isValidHost(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const host = raw.trim();
  if (!host || host.length > 253) return false;
  return /^[a-zA-Z0-9.:-]+$/.test(host) && !host.startsWith('-');
}

function parsePort(raw: unknown, fallback: number): number | null {
  const n = Number(raw ?? fallback);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
  return n;
}

function isValidSshUser(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  return /^[a-zA-Z_][a-zA-Z0-9_.-]{0,31}$/.test(raw.trim());
}

function sanitizeZapretArgs(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 320) return null;
  if (/[;&|`$<>()\n\r\\]/.test(trimmed)) return null;
  return trimmed;
}

function sanitizeDomainList(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split(/[\n,;]+/)
    .map((d) => d.trim().toLowerCase())
    .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d))
    .slice(0, 200);
}

function createUniqueMarker(payloads: string[]): string {
  let marker = `UNIROUTER_EOF_${crypto.randomBytes(6).toString('hex')}`;
  while (payloads.some((p) => p.includes(marker))) {
    marker = `UNIROUTER_EOF_${crypto.randomBytes(6).toString('hex')}`;
  }
  return marker;
}

export function createRouterConsoleRouter(): Router {
  const router = Router();

  router.get('/env', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      isAdmin: checkIsAdmin(),
      tools: {
        ssh: hasBinary('ssh'),
        curl: hasBinary('curl'),
        ping: hasBinary('ping'),
      },
    });
  });

  router.get('/logs', (_req: Request, res: Response) => {
    res.json({ ok: true, logs: logHistory });
  });

  router.delete('/logs', (_req: Request, res: Response) => {
    logHistory.length = 0;
    const entry = pushLog('info', 'console', 'Журнал логов очищен.');
    res.json({ ok: true, logs: [entry] });
  });

  router.post('/execute', async (req: Request, res: Response) => {
    const actionId = typeof req.body?.actionId === 'string' ? req.body.actionId.trim() : '';

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const emit = (level: LogLevel, source: string, message: string) => {
      const entry = pushLog(level, source, message);
      if (!res.writableEnded) {
        res.write(`${JSON.stringify({ type: 'log', entry })}\n`);
      }
    };

    const finish = (ok: boolean, exitCode = ok ? 0 : 1) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify({ type: 'done', ok, exitCode })}\n`);
        res.end();
      }
    };

    const runSshCommand = (
      host: string,
      port: number,
      user: string,
      remoteCommand: string,
      stdinScript?: string
    ): Promise<number> => {
      return new Promise((resolve) => {
        if (!hasBinary('ssh')) {
          emit('err', 'ssh', 'В системе не найден клиент OpenSSH (ssh). Установите OpenSSH Client.');
          resolve(127);
          return;
        }

        const args = [
          '-T',
          '-o',
          'BatchMode=yes',
          '-o',
          'ConnectTimeout=6',
          '-o',
          'StrictHostKeyChecking=accept-new',
          '-p',
          String(port),
          `${user}@${host}`,
          remoteCommand,
        ];

        emit('cmd', 'ssh', `ssh -p ${port} ${user}@${host} "${remoteCommand}"`);

        const child = spawn('ssh', args, {
          shell: false,
          stdio: ['pipe', 'pipe', 'pipe'],
        });

        const pipeLines = (stream: NodeJS.ReadableStream, level: LogLevel) => {
          let buf = '';
          stream.on('data', (chunk: Buffer) => {
            buf += chunk.toString('utf8');
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? '';
            for (const line of lines) {
              if (line.trim()) emit(level, host, line);
            }
          });
          stream.on('end', () => {
            if (buf.trim()) emit(level, host, buf.trim());
          });
        };

        pipeLines(child.stdout, 'info');
        pipeLines(child.stderr, 'warn');

        child.on('error', (err) => {
          emit('err', 'ssh', `Ошибка запуска ssh: ${err.message}`);
          resolve(1);
        });

        child.on('close', (code) => {
          resolve(typeof code === 'number' ? code : 1);
        });

        if (stdinScript) {
          child.stdin.write(stdinScript);
        }
        child.stdin.end();
      });
    };

    try {
      if (actionId === 'check-node') {
        const host = req.body?.serverAddress;
        const port = parsePort(req.body?.serverPort, 443);
        if (!isValidHost(host) || !port) {
          emit('err', 'check-node', 'Некорректный адрес или порт VPN-узла.');
          finish(false, 1);
          return;
        }

        emit('cmd', 'check-node', `DNS + TCP проверка ${host.trim()}:${port}`);
        const t0 = Date.now();
        try {
          const resolved = await dns.promises.lookup(host.trim());
          emit('info', 'dns', `${host.trim()} -> ${resolved.address} (IPv${resolved.family})`);
        } catch (err) {
          emit(
            'err',
            'dns',
            `Не удалось разрешить домен ${host.trim()}: ${err instanceof Error ? err.message : String(err)}`
          );
          finish(false, 1);
          return;
        }

        const connected = await new Promise<boolean>((resolve) => {
          const socket = net.createConnection({ host: host.trim(), port });
          socket.setTimeout(5000);
          socket.on('connect', () => {
            const ms = Date.now() - t0;
            emit('ok', 'tcp', `Узел ${host.trim()}:${port} доступен (handshake ${ms} ms).`);
            socket.destroy();
            resolve(true);
          });
          socket.on('timeout', () => {
            emit('err', 'tcp', `Таймаут подключения к ${host.trim()}:${port} (> 5000 ms).`);
            socket.destroy();
            resolve(false);
          });
          socket.on('error', (err) => {
            emit('err', 'tcp', `Ошибка соединения с ${host.trim()}:${port}: ${err.message}`);
            socket.destroy();
            resolve(false);
          });
        });

        finish(connected, connected ? 0 : 1);
        return;
      }

      if (actionId === 'check-sub') {
        const subUrl = typeof req.body?.subscriptionUrl === 'string' ? req.body.subscriptionUrl.trim() : '';
        let parsed: URL;
        try {
          parsed = new URL(subUrl);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            throw new Error('Unsupported protocol');
          }
        } catch {
          emit('err', 'check-sub', 'Некорректный URL подписки (нужен http:// или https://).');
          finish(false, 1);
          return;
        }

        emit('cmd', 'check-sub', `HTTP GET ${parsed.origin}/...`);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const response = await fetch(parsed.toString(), { signal: controller.signal });
          clearTimeout(timer);
          const text = await response.text();
          if (!response.ok) {
            emit('warn', 'check-sub', `HTTP ${response.status} ${response.statusText}`);
            finish(false, 1);
            return;
          }
          let decoded = text;
          if (!/^(vless|hysteria2|hy2|trojan|vmess):\/\//im.test(text.trim())) {
            try {
              decoded = Buffer.from(text.trim(), 'base64').toString('utf8');
            } catch {
              // keep raw
            }
          }
          const lines = decoded
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => /^(vless|hysteria2|hy2|trojan|vmess|ss):\/\//i.test(l));
          emit(
            lines.length > 0 ? 'ok' : 'warn',
            'check-sub',
            `Ответ HTTP ${response.status}. Найдено узлов в подписке: ${lines.length}.`
          );
          finish(true, 0);
        } catch (err) {
          clearTimeout(timer);
          emit(
            'err',
            'check-sub',
            `Подписка недоступна: ${err instanceof Error ? err.message : String(err)}`
          );
          finish(false, 1);
        }
        return;
      }

      if (
        actionId === 'test-ssh' ||
        actionId === 'detect-router' ||
        actionId === 'apply-zapret' ||
        actionId === 'deploy-router' ||
        actionId === 'restart-vpn'
      ) {
        const sshHost = req.body?.routerSshHost;
        const sshPort = parsePort(req.body?.routerSshPort, 22);
        const sshUser = req.body?.routerSshUser;

        if (!isValidHost(sshHost) || !sshPort || !isValidSshUser(sshUser)) {
          emit('err', 'ssh', 'Некорректные параметры SSH (проверьте IP, порт и имя пользователя).');
          finish(false, 1);
          return;
        }

        const host = sshHost.trim();
        const user = sshUser.trim();

        if (actionId === 'test-ssh') {
          const code = await runSshCommand(host, sshPort, user, 'uname -a && id');
          emit(code === 0 ? 'ok' : 'err', 'ssh', code === 0 ? 'SSH-доступ подтверждён.' : `SSH завершился с кодом ${code}.`);
          finish(code === 0, code);
          return;
        }

        if (actionId === 'detect-router') {
          const probeScript = [
            'echo "ARCH=$(uname -m)"',
            'echo "OS=$(uname -s)"',
            '[ -r /proc/meminfo ] && awk \'/MemTotal/ { printf "RAM_MB=%d\\n", $2 / 1024 }\' /proc/meminfo',
            '[ -f /etc/openwrt_release ] && echo "PLATFORM=openwrt"',
            'command -v ndmc >/dev/null 2>&1 && echo "PLATFORM=keenetic"',
            '[ -d /jffs/scripts ] && echo "PLATFORM=asus-merlin"',
            '[ -f /etc/storage/started_script.sh ] && echo "PLATFORM=padavan"',
          ].join('\n');
          const code = await runSshCommand(host, sshPort, user, 'sh -s', probeScript);
          emit(code === 0 ? 'ok' : 'err', 'detect', code === 0 ? 'Диагностика роутера завершена.' : `Код ошибки: ${code}`);
          finish(code === 0, code);
          return;
        }

        if (actionId === 'apply-zapret') {
          const zapretArgs = sanitizeZapretArgs(req.body?.zapretArgs);
          const domains = sanitizeDomainList(req.body?.zapretDomains);
          if (!zapretArgs) {
            emit('err', 'zapret', 'Некорректные или небезопасные аргументы nfqws.');
            finish(false, 1);
            return;
          }
          const domainsText = domains.length > 0 ? domains.join('\n') : 'youtube.com\ndiscord.com';
          const marker = createUniqueMarker([domainsText, zapretArgs]);
          const script = `set -eu
mkdir -p /opt/unirouter
cat << '${marker}' > /opt/unirouter/zapret-hosts.txt
${domainsText}
${marker}
if [ -f /opt/zapret/config ]; then
  sed -i 's|^NFQWS_OPT=.*|NFQWS_OPT="--hostlist=/opt/unirouter/zapret-hosts.txt ${zapretArgs}"|' /opt/zapret/config || true
fi
[ -x /etc/init.d/zapret ] && /etc/init.d/zapret restart
[ -x /opt/etc/init.d/S90zapret ] && /opt/etc/init.d/S90zapret restart
echo "[zapret] Конфигурация и хост-лист обновлены (${domains.length} доменов)"
`;
          const code = await runSshCommand(host, sshPort, user, 'sh -s', script);
          emit(code === 0 ? 'ok' : 'err', 'zapret', code === 0 ? 'zapret обновлён и перезапущен.' : `Код ошибки: ${code}`);
          finish(code === 0, code);
          return;
        }

        if (actionId === 'deploy-router') {
          const configJson = typeof req.body?.configJson === 'string' ? req.body.configJson : '';
          const subSyncSh = typeof req.body?.subSyncSh === 'string' ? req.body.subSyncSh : '';
          const adapterScript = typeof req.body?.adapterScript === 'string' ? req.body.adapterScript : '';
          if (!configJson || !adapterScript) {
            emit('err', 'deploy', 'Отсутствуют сгенерированные файлы конфигурации для роутера.');
            finish(false, 1);
            return;
          }
          const m1 = createUniqueMarker([configJson]);
          const m2 = createUniqueMarker([subSyncSh]);
          const m3 = createUniqueMarker([adapterScript]);
          const script = `set -eu
mkdir -p /opt/unirouter
cat << '${m1}' > /opt/unirouter/config.json
${configJson}
${m1}
cat << '${m2}' > /opt/unirouter/sub-sync.sh
${subSyncSh}
${m2}
chmod +x /opt/unirouter/sub-sync.sh
cat << '${m3}' > /tmp/unirouter-adapter.sh
${adapterScript}
${m3}
chmod +x /tmp/unirouter-adapter.sh
INSTALL_DIR=/opt/unirouter sh /tmp/unirouter-adapter.sh
rm -f /tmp/unirouter-adapter.sh
`;
          const code = await runSshCommand(host, sshPort, user, 'sh -s', script);
          emit(code === 0 ? 'ok' : 'err', 'deploy', code === 0 ? 'Установка на роутер завершена успешно.' : `Установка завершилась с кодом ${code}.`);
          finish(code === 0, code);
          return;
        }

        if (actionId === 'restart-vpn') {
          const script = `
[ -x /etc/init.d/sing-box ] && /etc/init.d/sing-box restart || true
[ -x /opt/etc/init.d/S99sing-box ] && /opt/etc/init.d/S99sing-box restart || true
[ -x /etc/init.d/zapret ] && /etc/init.d/zapret restart || true
[ -x /opt/etc/init.d/S90zapret ] && /opt/etc/init.d/S90zapret restart || true
echo "[UniRouter] Службы перезапущены."
`;
          const code = await runSshCommand(host, sshPort, user, 'sh -s', script);
          emit(code === 0 ? 'ok' : 'err', 'service', code === 0 ? 'Службы на роутере перезапущены.' : `Код ошибки: ${code}.`);
          finish(code === 0, code);
          return;
        }
      }

      emit('err', 'console', `Неизвестное действие: ${actionId || '(пусто)'}`);
      finish(false, 1);
    } catch (err) {
      emit('err', 'console', err instanceof Error ? err.message : String(err));
      finish(false, 1);
    }
  });

  return router;
}

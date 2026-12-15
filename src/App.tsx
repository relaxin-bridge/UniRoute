import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  FileKey2,
  Moon,
  Server,
  Shield,
  SlidersHorizontal,
  Sun,
  Terminal,
} from 'lucide-react';
import { AdapterPreviewModal } from './components/AdapterPreviewModal';
import { ConfigBuilderView } from './components/ConfigBuilderView';
import { ConfirmCommandModal } from './components/ConfirmCommandModal';
import { ConsoleLogsView } from './components/ConsoleLogsView';
import { DpiAwgView } from './components/DpiAwgView';
import { RouterMatrixView } from './components/RouterMatrixView';
import { TweaksView } from './components/TweaksView';
import { DEFAULT_CONFIG, ROUTER_PLATFORMS } from './data/routerMatrix';
import type {
  ConsoleActionId,
  LogEntry,
  PendingConfirmation,
  StudioSection,
  VpnProjectConfig,
} from './types/vpn';
import { generateRepositoryFiles } from './utils/repoGenerator';
import { createZipBlob } from './utils/zipDownload';

const NAV_ITEMS: Array<{
  id: StudioSection;
  label: string;
  icon: typeof SlidersHorizontal;
}> = [
  { id: 'tweaks', label: 'Параметры и обход', icon: SlidersHorizontal },
  { id: 'connection', label: 'Узлы и подписка', icon: Server },
  { id: 'dpi-awg', label: 'zapret и AmneziaWG', icon: FileKey2 },
  { id: 'routers', label: 'Роутеры', icon: Cpu },
  { id: 'logs', label: 'Консоль и логи', icon: Terminal },
];

const THEME_STORAGE_KEY = 'uniroute_desktop_theme';
const CONFIG_STORAGE_KEY = 'uniroute_config_v3';

function nowTime(): string {
  return new Date().toLocaleTimeString('ru-RU', { hour12: false });
}

function readInitialDark(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

function readInitialConfig(): VpnProjectConfig {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VpnProjectConfig>;
      return { ...DEFAULT_CONFIG, ...parsed };
    }
  } catch {
    // ignore malformed saved state
  }
  return DEFAULT_CONFIG;
}

export default function App() {
  return <UniRouteApp />;
}

function UniRouteApp() {
  const [section, setSection] = useState<StudioSection>('tweaks');
  const [config, setConfig] = useState<VpnProjectConfig>(() => readInitialConfig());
  const [previewAdapterPath, setPreviewAdapterPath] = useState<string | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => readInitialDark());
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isRunningAction, setIsRunningAction] = useState(false);
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore storage errors
    }
  }, [config]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/router-console/logs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.logs) && data.logs.length > 0) {
          setLogs(data.logs);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const repoFiles = useMemo(() => generateRepositoryFiles(config), [config]);

  const previewFile = useMemo(
    () => (previewAdapterPath ? repoFiles.find((f) => f.path === previewAdapterPath) ?? null : null),
    [previewAdapterPath, repoFiles]
  );

  const appendLocalLog = (
    level: LogEntry['level'],
    source: string,
    message: string
  ) => {
    setLogs((prev) =>
      [
        ...prev,
        {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ts: nowTime(),
          level,
          source,
          message,
        },
      ].slice(-250)
    );
  };

  const handleClearLogs = async () => {
    try {
      const res = await fetch('/api/router-console/logs', { method: 'DELETE' });
      const data = await res.json();
      if (Array.isArray(data?.logs)) {
        setLogs(data.logs);
        return;
      }
    } catch {
      // ignore offline error
    }
    setLogs([]);
  };

  const runConsoleAction = async (
    actionId: ConsoleActionId,
    sshOverride?: { host: string; port: number; user: string }
  ) => {
    setIsRunningAction(true);
    setLogDrawerOpen(true);

    const activePlatform =
      ROUTER_PLATFORMS.find((p) => p.id === config.targetPlatformId) ?? ROUTER_PLATFORMS[0];
    const configJsonFile = repoFiles.find((f) => f.path === 'core/config.json')?.content || '';
    const subSyncFile = repoFiles.find((f) => f.path === 'core/sub-sync.sh')?.content || '';
    const adapterFile =
      repoFiles.find((f) => f.path === activePlatform.adapterFile)?.content || '';

    try {
      const response = await fetch('/api/router-console/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionId,
          platformId: config.targetPlatformId,
          routerSshHost: sshOverride?.host || config.routerSshHost,
          routerSshPort: sshOverride?.port || config.routerSshPort,
          routerSshUser: sshOverride?.user || config.routerSshUser,
          serverAddress: config.serverAddress,
          serverPort: config.serverPort,
          subscriptionUrl: config.subscriptionUrl,
          zapretArgs: config.zapretArgs,
          zapretDomains: config.zapretDomains,
          configJson: configJsonFile,
          subSyncSh: subSyncFile,
          adapterScript: adapterFile,
        }),
      });

      if (!response.body) {
        appendLocalLog('err', 'console', `Ошибка ответа сервера (HTTP ${response.status}).`);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          try {
            const msg = JSON.parse(line) as { type: string; entry?: LogEntry };
            if (msg.type === 'log' && msg.entry) {
              setLogs((prev) => [...prev, msg.entry!].slice(-250));
            }
          } catch {
            // ignore malformed stream line
          }
        }
      }
    } catch (err) {
      appendLocalLog(
        'err',
        'console',
        `Не удалось выполнить команду: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsRunningAction(false);
    }
  };

  const handleSelectPlatform = (nextPlatformId: string) => {
    if (nextPlatformId === config.targetPlatformId) return;
    const nextPlatform = ROUTER_PLATFORMS.find((p) => p.id === nextPlatformId);
    if (!nextPlatform) return;

    setPendingConfirm({
      title: `Выбрать прошивку роутера: ${nextPlatform.name}`,
      description: `Переключит установку и генерируемый скрипт на ${nextPlatform.adapterFile}.`,
      commandPreview: `targetPlatformId="${nextPlatform.id}" (${nextPlatform.firewallBackend})`,
      confirmLabel: 'Выбрать роутер',
      onConfirm: () => {
        setConfig((prev) => ({ ...prev, targetPlatformId: nextPlatform.id }));
        appendLocalLog('ok', 'router', `Выбрана платформа: ${nextPlatform.name}`);
      },
    });
  };

  const handleDownloadZip = () => {
    const blob = createZipBlob(
      repoFiles.map((file) => ({
        path: `${config.repoName || 'uniroute'}/${file.path}`,
        content: file.content,
      }))
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${config.repoName || 'uniroute'}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    appendLocalLog(
      'ok',
      'export',
      `Архив ${config.repoName || 'uniroute'}.zip выгружен (${repoFiles.length} файлов).`
    );
  };

  const lastLog = logs[logs.length - 1];

  return (
    <div className="h-screen overflow-hidden bg-[#F4F4F6] dark:bg-[#0E0E11] text-zinc-900 dark:text-zinc-100 flex flex-col">
      {/* Desktop Titlebar / Toolbar */}
      <header className="shrink-0 border-b border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#131317] px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Shield className="w-4 h-4 text-[#EA580C] dark:text-[#FF8A2B] shrink-0" />
          <span className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
            UniRoute
          </span>
          <span className="text-zinc-400 dark:text-zinc-600 text-xs">/</span>
          <select
            aria-label="Целевой роутер"
            value={config.targetPlatformId}
            onChange={(e) => handleSelectPlatform(e.target.value)}
            className="rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#1C1C22] px-2 py-1 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-[#F97316]"
          >
            {ROUTER_PLATFORMS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#1C1C22] px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#24242C] transition-colors whitespace-nowrap"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Светлая' : 'Тёмная'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-1.5 rounded bg-[#EA580C] hover:bg-[#C2410C] px-3 py-1 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Экспорт .zip</span>
          </button>
        </div>
      </header>

      {/* Main Window Split Pane */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <aside className="w-full lg:w-52 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#131317] p-2">
          <nav className="flex lg:flex-col gap-0.5 overflow-x-auto lg:overflow-visible">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 lg:w-full ${
                    active
                      ? 'bg-[#F97316]/12 text-[#C2410C] dark:text-[#FF9E44] border border-[#F97316]/45'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-[#1E1E25] hover:text-zinc-900 dark:hover:text-zinc-100 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-[#EA580C] dark:text-[#FF8A2B]' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'logs' && logs.length > 0 && (
                    <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                      {logs.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 min-w-0 min-h-0 p-4 sm:p-5 overflow-y-auto">
          <div className="mx-auto max-w-6xl">
            {section === 'tweaks' && (
              <TweaksView
                config={config}
                onChange={setConfig}
                onNavigate={setSection}
                onRequestConfirm={setPendingConfirm}
                onRunAction={runConsoleAction}
                onLogLocal={appendLocalLog}
              />
            )}

            {section === 'connection' && (
              <ConfigBuilderView
                config={config}
                onChange={setConfig}
                onReset={() => setConfig(DEFAULT_CONFIG)}
                onOpenLogs={() => setSection('logs')}
                onRequestConfirm={setPendingConfirm}
                onRunAction={runConsoleAction}
                onLogLocal={appendLocalLog}
              />
            )}

            {section === 'dpi-awg' && (
              <DpiAwgView
                config={config}
                onChange={setConfig}
                onRequestConfirm={setPendingConfirm}
                onRunAction={runConsoleAction}
                onLogLocal={appendLocalLog}
              />
            )}

            {section === 'routers' && (
              <RouterMatrixView
                activeProtocol={config.protocol}
                onSelectAdapterFile={(adapterPath) => setPreviewAdapterPath(adapterPath)}
              />
            )}

            {section === 'logs' && (
              <ConsoleLogsView
                config={config}
                onChange={setConfig}
                logs={logs}
                isRunning={isRunningAction}
                onClearLogs={handleClearLogs}
                onTriggerAction={(actionId) => {
                  const descriptions: Record<
                    ConsoleActionId,
                    { title: string; desc: string; cmd: string; ssh: boolean }
                  > = {
                    'check-node': {
                      title: 'Проверить VPN-узел',
                      desc: 'Проверит DNS и TCP-соединение с сервером.',
                      cmd: `check-node ${config.serverAddress}:${config.serverPort}`,
                      ssh: false,
                    },
                    'check-sub': {
                      title: 'Проверить ссылку подписки',
                      desc: 'Загрузит подписку и покажет число доступных узлов.',
                      cmd: `GET ${config.subscriptionUrl}`,
                      ssh: false,
                    },
                    'test-ssh': {
                      title: 'Проверить SSH-доступ',
                      desc: 'Подключится по SSH и проверит uname / id.',
                      cmd: `ssh -p ${config.routerSshPort} ${config.routerSshUser}@${config.routerSshHost} "uname -a && id"`,
                      ssh: true,
                    },
                    'detect-router': {
                      title: 'Определить модель и прошивку роутера',
                      desc: 'Определит процессор, память и прошивку роутера по SSH.',
                      cmd: `ssh -p ${config.routerSshPort} ${config.routerSshUser}@${config.routerSshHost} <detect-script>`,
                      ssh: true,
                    },
                    'apply-zapret': {
                      title: 'Применить zapret (nfqws) на роутер',
                      desc: 'Обновит список доменов и настройки nfqws на роутере.',
                      cmd: `NFQWS_OPT="${config.zapretArgs}" -> restart zapret`,
                      ssh: true,
                    },
                    'deploy-router': {
                      title: 'Установить конфиг и адаптер на роутер',
                      desc: 'Загрузит config.json, sub-sync.sh и скрипт адаптера по SSH.',
                      cmd: `deploy(${config.targetPlatformId}) -> ${config.routerSshUser}@${config.routerSshHost}`,
                      ssh: true,
                    },
                    'restart-vpn': {
                      title: 'Перезапустить службы sing-box и zapret',
                      desc: 'Перезапустит сервисы на роутере по SSH.',
                      cmd: 'restart sing-box && restart zapret',
                      ssh: true,
                    },
                  };
                  const meta = descriptions[actionId];
                  setPendingConfirm({
                    title: meta.title,
                    description: meta.desc,
                    commandPreview: meta.cmd,
                    requiresSsh: meta.ssh,
                    onConfirm: (sshOverride) => runConsoleAction(actionId, sshOverride),
                  });
                }}
              />
            )}
          </div>
        </main>
      </div>

      {/* Collapsible Built-in Live Log Drawer */}
      {section !== 'logs' && (logDrawerOpen || logs.length > 0) && (
        <div className="shrink-0 border-t border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#101014]">
          <div className="px-4 py-1 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setLogDrawerOpen((prev) => !prev)}
              className="flex items-center gap-2 text-[11px] font-mono text-zinc-600 dark:text-zinc-300 min-w-0 truncate"
            >
              {logDrawerOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="font-semibold text-zinc-800 dark:text-zinc-200 shrink-0">
                Логи ({logs.length})
              </span>
              {lastLog && !logDrawerOpen && (
                <span className="truncate text-zinc-500 dark:text-zinc-400">
                  [{lastLog.ts}] [{lastLog.source}] {lastLog.message}
                </span>
              )}
            </button>
            <div className="flex items-center gap-3 shrink-0 text-[11px]">
              <button
                type="button"
                onClick={() => setSection('logs')}
                className="text-[#EA580C] dark:text-[#FF8A2B] hover:underline"
              >
                Полная консоль
              </button>
              <button
                type="button"
                onClick={handleClearLogs}
                className="text-zinc-500 hover:text-rose-500"
              >
                Очистить
              </button>
            </div>
          </div>

          {logDrawerOpen && (
            <div className="max-h-40 overflow-y-auto px-4 pb-2 font-mono text-[11px] space-y-0.5 border-t border-zinc-200/70 dark:border-[#222229] pt-1.5">
              {logs.slice(-25).map((entry) => (
                <div key={entry.id} className="flex items-start gap-2 break-all">
                  <span className="text-zinc-400 tabular-nums shrink-0">[{entry.ts}]</span>
                  <span
                    className={`uppercase w-9 shrink-0 ${
                      entry.level === 'ok'
                        ? 'text-emerald-500'
                        : entry.level === 'err'
                          ? 'text-rose-500'
                          : entry.level === 'warn'
                            ? 'text-amber-500'
                            : entry.level === 'cmd'
                              ? 'text-[#EA580C] dark:text-[#FF8A2B]'
                              : 'text-zinc-400'
                    }`}
                  >
                    {entry.level}
                  </span>
                  <span className="text-zinc-500 shrink-0">[{entry.source}]</span>
                  <span className="text-zinc-800 dark:text-zinc-200">{entry.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Author, GitHub & Telegram Bar */}
      <footer className="shrink-0 border-t border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#131317] px-4 py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-zinc-700 dark:text-zinc-300">
            {config.authorName.trim() || 'RelaxinVPN'}
          </span>
          <span>·</span>
          <a
            href={`https://github.com/${config.githubOwner.trim() || 'RelaxinVPN'}/${config.repoName.trim() || 'uniroute'}`}
            target="_blank"
            rel="noreferrer"
            className="text-zinc-700 dark:text-zinc-300 hover:text-[#EA580C] dark:hover:text-[#FF8A2B] hover:underline whitespace-nowrap"
          >
            GitHub: {config.githubOwner.trim() || 'RelaxinVPN'}/{config.repoName.trim() || 'uniroute'}
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={config.authorLink.trim() || 'https://t.me/RelaxinVPN'}
            target="_blank"
            rel="noreferrer"
            className="text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap"
          >
            {config.authorSupportLabel.trim() || 'Telegram @RelaxinVPN'} →
          </a>
          <span className="text-zinc-400 dark:text-zinc-600">·</span>
          <a
            href="https://t.me/Relaxinsupp"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-600 dark:text-zinc-400 hover:text-[#EA580C] dark:hover:text-[#FF8A2B] hover:underline whitespace-nowrap"
          >
            Поддержка: @Relaxinsupp
          </a>
        </div>
      </footer>

      <ConfirmCommandModal
        pending={pendingConfirm}
        defaultSsh={{
          host: config.routerSshHost,
          port: config.routerSshPort,
          user: config.routerSshUser,
        }}
        onCancel={() => setPendingConfirm(null)}
        onUpdateSsh={(ssh) =>
          setConfig((prev) => ({
            ...prev,
            routerSshHost: ssh.host,
            routerSshPort: ssh.port,
            routerSshUser: ssh.user,
          }))
        }
      />

      <AdapterPreviewModal file={previewFile} onClose={() => setPreviewAdapterPath(null)} />
    </div>
  );
}

import {
  Activity,
  Check,
  Copy,
  Play,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ConsoleActionId, LogEntry, VpnProjectConfig } from '../types/vpn';
import { GroupBox } from './DesktopControls';

interface ConsoleLogsViewProps {
  config: VpnProjectConfig;
  onChange: (next: VpnProjectConfig) => void;
  logs: LogEntry[];
  isRunning: boolean;
  onClearLogs: () => void;
  onTriggerAction: (actionId: ConsoleActionId) => void;
}

export function ConsoleLogsView({
  config,
  onChange,
  logs,
  isRunning,
  onClearLogs,
  onTriggerAction,
}: ConsoleLogsViewProps) {
  const [filterLevel, setFilterLevel] = useState<'all' | LogEntry['level']>('all');
  const [copied, setCopied] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length]);

  const filteredLogs =
    filterLevel === 'all' ? logs : logs.filter((entry) => entry.level === filterLevel);

  const handleCopyAll = async () => {
    const text = filteredLogs
      .map((l) => `[${l.ts}] [${l.level.toUpperCase()}] [${l.source}] ${l.message}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const levelColor = (level: LogEntry['level']) => {
    if (level === 'ok') return 'text-emerald-600 dark:text-emerald-400';
    if (level === 'warn') return 'text-amber-600 dark:text-amber-400';
    if (level === 'err') return 'text-rose-600 dark:text-rose-400';
    if (level === 'cmd') return 'text-[#EA580C] dark:text-[#FF8A2B] font-semibold';
    return 'text-zinc-500 dark:text-zinc-400';
  };

  const inputCls =
    'w-full rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]';
  const btnCls =
    'inline-flex items-center gap-1.5 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1E1E25] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0';

  return (
    <div className="space-y-4">
      <GroupBox title="Подключение к роутеру по SSH">
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              IP / Host роутера
            </span>
            <input
              type="text"
              value={config.routerSshHost}
              onChange={(e) => onChange({ ...config, routerSshHost: e.target.value })}
              placeholder="192.168.1.1"
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              Порт SSH
            </span>
            <input
              type="number"
              min={1}
              max={65535}
              value={config.routerSshPort}
              onChange={(e) =>
                onChange({ ...config, routerSshPort: Number(e.target.value) || 22 })
              }
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              Пользователь SSH
            </span>
            <input
              type="text"
              value={config.routerSshUser}
              onChange={(e) => onChange({ ...config, routerSshUser: e.target.value })}
              placeholder="root"
              className={inputCls}
            />
          </label>
        </div>

        <div className="px-3.5 py-2.5 bg-zinc-50/70 dark:bg-[#131318] flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onTriggerAction('check-node')}
            className={btnCls}
          >
            <Activity className="w-3.5 h-3.5" />
            Проверить VPN-узел
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onTriggerAction('check-sub')}
            className={btnCls}
          >
            Проверить подписку
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onTriggerAction('test-ssh')}
            className={btnCls}
          >
            Тест SSH
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onTriggerAction('detect-router')}
            className={btnCls}
          >
            Определить роутер
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onTriggerAction('restart-vpn')}
            className={btnCls}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Перезапустить службы
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onTriggerAction('deploy-router')}
            className="inline-flex items-center gap-1.5 rounded bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 px-3 py-1 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 ml-auto"
          >
            <Play className="w-3.5 h-3.5" />
            Установить на роутер
          </button>
        </div>
      </GroupBox>

      <GroupBox
        title="Логи выполнения"
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterLevel}
              onChange={(e) => setFilterLevel(e.target.value as 'all' | LogEntry['level'])}
              className="rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2 py-0.5 text-[11px] text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-[#F97316]"
            >
              <option value="all">Все события</option>
              <option value="cmd">Команды</option>
              <option value="ok">Успешно</option>
              <option value="warn">Предупреждения</option>
              <option value="err">Ошибки</option>
            </select>
            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Скопировано' : 'Копировать лог'}
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-rose-500"
            >
              <Trash2 className="w-3 h-3" />
              Очистить
            </button>
          </div>
        }
      >
        <div className="h-[420px] overflow-y-auto bg-zinc-50 dark:bg-[#0D0D10] p-3 font-mono text-xs leading-relaxed space-y-1">
          {filteredLogs.length === 0 ? (
            <div className="h-full flex items-center justify-center text-zinc-400 dark:text-zinc-500">
              <Terminal className="w-5 h-5" />
            </div>
          ) : (
            filteredLogs.map((entry) => (
              <div key={entry.id} className="flex items-start gap-2.5 break-all">
                <span className="text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                  [{entry.ts}]
                </span>
                <span className={`uppercase w-10 shrink-0 ${levelColor(entry.level)}`}>
                  {entry.level}
                </span>
                <span className="text-zinc-500 dark:text-zinc-400 shrink-0">[{entry.source}]</span>
                <span className="text-zinc-900 dark:text-zinc-100 whitespace-pre-wrap">
                  {entry.message}
                </span>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>
      </GroupBox>
    </div>
  );
}

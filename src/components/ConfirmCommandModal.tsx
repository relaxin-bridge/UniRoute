import { ShieldAlert, Terminal, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PendingConfirmation } from '../types/vpn';

interface ConfirmCommandModalProps {
  pending: PendingConfirmation | null;
  defaultSsh: { host: string; port: number; user: string };
  onCancel: () => void;
  onUpdateSsh?: (next: { host: string; port: number; user: string }) => void;
}

export function ConfirmCommandModal({
  pending,
  defaultSsh,
  onCancel,
  onUpdateSsh,
}: ConfirmCommandModalProps) {
  const [host, setHost] = useState(defaultSsh.host);
  const [port, setPort] = useState(defaultSsh.port);
  const [user, setUser] = useState(defaultSsh.user);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (pending) {
      setHost(defaultSsh.host);
      setPort(defaultSsh.port);
      setUser(defaultSsh.user);
      setSubmitting(false);
    }
  }, [pending, defaultSsh.host, defaultSsh.port, defaultSsh.user]);

  if (!pending) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    const sshOverride = pending.requiresSsh
      ? { host: host.trim() || defaultSsh.host, port: port || 22, user: user.trim() || 'root' }
      : undefined;
    if (sshOverride && onUpdateSsh) {
      onUpdateSsh(sshOverride);
    }
    try {
      await pending.onConfirm(sshOverride);
    } finally {
      setSubmitting(false);
      onCancel();
    }
  };

  const inputCls =
    'w-full rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-lg border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#17171C] shadow-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#1C1C22] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            <ShieldAlert className="w-4 h-4 text-[#EA580C] dark:text-[#FF8A2B] shrink-0" />
            <span>Подтверждение действия</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <div className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
              {pending.title}
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
              {pending.description}
            </p>
          </div>

          {pending.requiresSsh && (
            <div className="rounded border border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#131317] p-3 space-y-2">
              <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                Целевой роутер (SSH):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-[10px] text-zinc-500">IP / Host</span>
                  <input
                    type="text"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-zinc-500">Порт</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={port}
                    onChange={(e) => setPort(Number(e.target.value) || 22)}
                    className={`${inputCls} tabular-nums`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-zinc-500">Логин</span>
                  <input
                    type="text"
                    value={user}
                    onChange={(e) => setUser(e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>
            </div>
          )}

          <div className="rounded border border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#101014] p-2.5 flex items-start gap-2">
            <Terminal className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
            <pre className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-all leading-relaxed">
              {pending.commandPreview}
            </pre>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#131317] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-3 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1E1E25] transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirm}
            className="rounded bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 px-3.5 py-1 text-xs font-medium text-white transition-colors"
          >
            {submitting ? 'Выполнение...' : pending.confirmLabel || 'Подтвердить и выполнить'}
          </button>
        </div>
      </div>
    </div>
  );
}

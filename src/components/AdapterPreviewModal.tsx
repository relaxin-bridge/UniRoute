import { Check, Copy, Download, FileCode2, X } from 'lucide-react';
import { useState } from 'react';
import type { GeneratedRepoFile } from '../types/vpn';

interface AdapterPreviewModalProps {
  file: GeneratedRepoFile | null;
  onClose: () => void;
}

export function AdapterPreviewModal({ file, onClose }: AdapterPreviewModalProps) {
  const [copied, setCopied] = useState(false);

  if (!file) return null;

  const lines = file.content.split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const handleDownload = () => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.path.split('/').pop() || 'script.sh';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-lg border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#17171C] shadow-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#1C1C22] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 text-[#EA580C] dark:text-[#FF8A2B] shrink-0" />
            <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {file.path}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1E1E25]"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Скопировано' : 'Копировать'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1 rounded bg-[#EA580C] hover:bg-[#C2410C] px-2.5 py-1 text-[11px] font-medium text-white"
            >
              <Download className="w-3 h-3" />
              Скачать
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 ml-1"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-4 py-2 border-b border-zinc-100 dark:border-[#222229] text-[11px] text-zinc-500 dark:text-zinc-400">
          {file.summary} · {lines.length} строк
        </div>

        <div className="flex-1 overflow-auto bg-zinc-50 dark:bg-[#101014] p-3 font-mono text-xs leading-relaxed">
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, index) => (
                <tr key={index}>
                  <td className="select-none pr-3 text-right text-zinc-400 tabular-nums align-top w-9">
                    {index + 1}
                  </td>
                  <td className="text-zinc-900 dark:text-zinc-100 whitespace-pre break-normal">
                    {line || ' '}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { type ReactNode, useState } from 'react';

interface GroupBoxProps {
  title: string;
  rightSlot?: ReactNode;
  children: ReactNode;
}

export function GroupBox({ title, rightSlot, children }: GroupBoxProps) {
  return (
    <section className="rounded-lg border border-zinc-200 dark:border-[#27272E] bg-white dark:bg-[#17171C] overflow-hidden">
      <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#1C1C22] flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">{title}</h2>
        {rightSlot}
      </div>
      <div className="divide-y divide-zinc-100 dark:divide-[#222229]">{children}</div>
    </section>
  );
}

interface CollapsibleGroupBoxProps {
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  rightSlot?: ReactNode;
  children: ReactNode;
}

export function CollapsibleGroupBox({
  title,
  summary,
  defaultOpen = false,
  rightSlot,
  children,
}: CollapsibleGroupBoxProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="rounded-lg border border-zinc-200 dark:border-[#27272E] bg-white dark:bg-[#17171C] overflow-hidden">
      <div
        className={`px-3.5 py-2 bg-zinc-50 dark:bg-[#1C1C22] flex flex-wrap items-center justify-between gap-2 ${
          open ? 'border-b border-zinc-200 dark:border-[#27272E]' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex items-center gap-2 text-left min-w-0 flex-1 group cursor-pointer"
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
          )}
          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 group-hover:text-[#EA580C] dark:group-hover:text-[#FF8A2B] transition-colors truncate">
            {title}
          </span>
          {!open && summary && (
            <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate hidden sm:inline">
              — {summary}
            </span>
          )}
        </button>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
      {open && <div className="divide-y divide-zinc-100 dark:divide-[#222229]">{children}</div>}
    </section>
  );
}

interface DesktopCheckRowProps {
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function DesktopCheckRow({
  title,
  subtitle,
  checked,
  onChange,
}: DesktopCheckRowProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full text-left px-3.5 py-2.5 flex items-start gap-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-[#1E1E25] transition-colors select-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#F97316]"
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
          checked
            ? 'bg-[#EA580C] border-[#EA580C] text-white'
            : 'bg-white dark:bg-[#101014] border-zinc-300 dark:border-[#3A3A44] text-transparent'
        }`}
      >
        <Check className="w-3 h-3 stroke-[2.5]" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
          {title}
        </div>
        {subtitle && (
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
            {subtitle}
          </div>
        )}
      </div>
    </button>
  );
}

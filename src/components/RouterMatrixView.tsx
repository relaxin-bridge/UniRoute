import { AlertTriangle, CheckCircle2, ListFilter, Search, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ROUTER_PLATFORMS } from '../data/routerMatrix';
import type { PlatformCategory, VpnProtocol } from '../types/vpn';
import { GroupBox } from './DesktopControls';

interface RouterMatrixViewProps {
  activeProtocol: VpnProtocol;
  onSelectAdapterFile: (adapterPath: string) => void;
}

const CATEGORY_TABS: Array<{ id: 'all' | PlatformCategory; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'linux-native', label: 'Native Linux' },
  { id: 'entware', label: 'Entware' },
  { id: 'vendor-cli', label: 'RouterOS' },
  { id: 'bsd', label: 'FreeBSD' },
  { id: 'sidecar', label: 'Sidecar' },
];

const TIER_LABELS: Record<string, string> = {
  native: 'Нативно',
  entware: 'Entware',
  container: 'Контейнер',
  sidecar: 'Sidecar',
};

export function RouterMatrixView({ activeProtocol, onSelectAdapterFile }: RouterMatrixViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | PlatformCategory>('all');
  const [showAllModels, setShowAllModels] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const [ramMb, setRamMb] = useState<number>(128);
  const [flashMb, setFlashMb] = useState<number>(32);
  const [hasSsh, setHasSsh] = useState<boolean>(true);
  const [cpuArch, setCpuArch] = useState<string>('arm64');

  const filteredPlatforms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ROUTER_PLATFORMS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.family.toLowerCase().includes(q) ||
        item.popularModels.some((m) => m.toLowerCase().includes(q)) ||
        item.firewallBackend.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  const totalModelsCount = useMemo(
    () => filteredPlatforms.reduce((acc, p) => acc + p.popularModels.length, 0),
    [filteredPlatforms]
  );

  const sizingAdvice = useMemo(() => {
    if (!hasSsh) {
      return {
        status: 'warn' as const,
        title: 'Стоковый роутер без SSH — нужен Sidecar Gateway',
        detail:
          'Разверните adapters/sidecar-compose.yml на Raspberry Pi или мини-ПК и укажите его IP шлюзом в DHCP.',
      };
    }

    if (ramMb < 64) {
      return {
        status: 'error' as const,
        title: 'Мало RAM (< 64 MB) — риск нехватки памяти',
        detail: 'Используйте чистый WireGuard или вынесите sing-box на внешний Sidecar-шлюз.',
      };
    }

    if (ramMb < 128 || flashMb < 16) {
      return {
        status: 'warn' as const,
        title: 'Ограниченная память — включите лёгкие .srs-списки',
        detail: `На ${ramMb} MB RAM / ${flashMb} MB Flash (${cpuArch}) отключите тяжёлую GeoIP-базу в памяти.`,
      };
    }

    return {
      status: 'ok' as const,
      title: 'Полная совместимость — подойдёт любой протокол',
      detail: `${ramMb} MB RAM / ${flashMb} MB Flash (${cpuArch}) хватит для sing-box, zapret и автообновления подписки.`,
    };
  }, [ramMb, flashMb, hasSsh, cpuArch]);

  const selectCls =
    'w-full rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]';

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      <GroupBox title="Диагностика ресурсов роутера">
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">RAM (MB)</span>
            <select
              value={ramMb}
              onChange={(e) => setRamMb(Number(e.target.value))}
              className={`${selectCls} tabular-nums`}
            >
              <option value={32}>32 MB</option>
              <option value={64}>64 MB</option>
              <option value={128}>128 MB</option>
              <option value={256}>256 MB</option>
              <option value={512}>512 MB+</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Flash (MB)</span>
            <select
              value={flashMb}
              onChange={(e) => setFlashMb(Number(e.target.value))}
              className={`${selectCls} tabular-nums`}
            >
              <option value={8}>8 MB</option>
              <option value={16}>16 MB</option>
              <option value={32}>32 MB</option>
              <option value={128}>128 MB+ / USB</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">CPU</span>
            <select value={cpuArch} onChange={(e) => setCpuArch(e.target.value)} className={selectCls}>
              <option value="arm64">ARM64</option>
              <option value="armv7">ARMv7</option>
              <option value="mipsle">MIPSLE</option>
              <option value="mips">MIPS</option>
              <option value="amd64">x86_64</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Доступ SSH</span>
            <select
              value={hasSsh ? 'yes' : 'no'}
              onChange={(e) => setHasSsh(e.target.value === 'yes')}
              className={selectCls}
            >
              <option value="yes">Есть</option>
              <option value="no">Нет (стоковый)</option>
            </select>
          </label>
        </div>

        <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-[#131318] flex items-start gap-2.5">
          {sizingAdvice.status === 'ok' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          )}
          {sizingAdvice.status === 'warn' && (
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          )}
          {sizingAdvice.status === 'error' && (
            <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{sizingAdvice.title}</div>
            <div className="text-zinc-500 dark:text-zinc-400">{sizingAdvice.detail}</div>
          </div>
        </div>
      </GroupBox>

      <GroupBox
        title={`Поддерживаемые прошивки (${filteredPlatforms.length})`}
        rightSlot={
          <button
            type="button"
            onClick={() => setShowAllModels((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              showAllModels
                ? 'bg-[#EA580C] border-[#EA580C] text-white'
                : 'border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1E1E25]'
            }`}
          >
            <ListFilter className="w-3 h-3" />
            {showAllModels
              ? `Свернуть список (${totalModelsCount})`
              : `Полный список моделей (${totalModelsCount})`}
          </button>
        }
      >
        <div className="p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-zinc-50/70 dark:bg-[#131318]">
          <div className="inline-flex rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] p-0.5 gap-0.5 overflow-x-auto">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 ${
                  category === tab.id
                    ? 'bg-[#EA580C] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск модели или прошивки..."
              className="w-full pl-8 pr-2.5 py-1 text-xs rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#F97316]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-[#27272E] bg-zinc-50/60 dark:bg-[#131318] text-[11px] text-zinc-500 dark:text-zinc-400">
                <th className="py-2 px-3.5 font-medium">Прошивка и модели</th>
                <th className="py-2 px-3.5 font-medium">Тип</th>
                <th className="py-2 px-3.5 font-medium">Фаервол</th>
                <th className="py-2 px-3.5 font-medium text-right">Мин. RAM</th>
                <th className="py-2 px-3.5 font-medium">{activeProtocol}</th>
                <th className="py-2 px-3.5 font-medium text-right">Скрипт</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-[#222229]">
              {filteredPlatforms.map((platform) => {
                const supportsCurrent = platform.supportedProtocols.includes(activeProtocol);
                const isExpanded = showAllModels || Boolean(expandedRows[platform.id]);
                const visibleModels = isExpanded
                  ? platform.popularModels
                  : platform.popularModels.slice(0, 3);
                const hiddenCount = platform.popularModels.length - visibleModels.length;

                return (
                  <tr
                    key={platform.id}
                    className="hover:bg-zinc-50 dark:hover:bg-[#1E1E25] transition-colors"
                  >
                    <td className="py-2.5 px-3.5 align-top max-w-md">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">
                        {platform.name}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                        {visibleModels.join(' · ')}
                        {!showAllModels && (
                          <button
                            type="button"
                            onClick={() => toggleRow(platform.id)}
                            className="ml-2 text-[#EA580C] dark:text-[#FF8A2B] hover:underline font-medium"
                          >
                            {isExpanded ? 'свернуть' : `ещё +${hiddenCount}`}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 align-top text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {TIER_LABELS[platform.supportTier]}
                    </td>
                    <td className="py-2.5 px-3.5 align-top text-zinc-600 dark:text-zinc-300">
                      {platform.firewallBackend}
                    </td>
                    <td className="py-2.5 px-3.5 align-top text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {platform.minRamMb} MB
                    </td>
                    <td className="py-2.5 px-3.5 align-top whitespace-nowrap">
                      {supportsCurrent ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">Да</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                          Через контейнер
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectAdapterFile(platform.adapterFile)}
                        className="font-mono font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline"
                      >
                        {platform.adapterFile}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </GroupBox>

      {showAllModels && (
        <GroupBox title={`Полный каталог поддерживаемых моделей (${totalModelsCount})`}>
          <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPlatforms.map((platform) => (
              <div
                key={platform.id}
                className="rounded border border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#131318] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-[#27272E] pb-1.5">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {platform.name}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                    {platform.popularModels.length} мод.
                  </span>
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                  {platform.popularModels.map((model) => (
                    <li key={model} className="truncate">
                      • {model}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </GroupBox>
      )}
    </div>
  );
}

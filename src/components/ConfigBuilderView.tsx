import { Activity, RotateCcw } from 'lucide-react';
import type {
  ConsoleActionId,
  DnsStrategy,
  InterceptMode,
  PendingConfirmation,
  VpnProjectConfig,
  VpnProtocol,
} from '../types/vpn';
import { DesktopCheckRow, GroupBox } from './DesktopControls';

interface ConfigBuilderViewProps {
  config: VpnProjectConfig;
  onChange: (next: VpnProjectConfig) => void;
  onReset: () => void;
  onOpenLogs: () => void;
  onRequestConfirm: (req: PendingConfirmation) => void;
  onRunAction: (
    actionId: ConsoleActionId,
    sshOverride?: { host: string; port: number; user: string }
  ) => void;
  onLogLocal: (level: 'info' | 'ok' | 'warn' | 'err' | 'cmd', source: string, message: string) => void;
}

const PROTOCOLS: Array<{ id: VpnProtocol; name: string; subtitle: string }> = [
  { id: 'vless-reality', name: 'VLESS + Reality', subtitle: 'Маскировка под HTTPS' },
  { id: 'amneziawg', name: 'AmneziaWG', subtitle: 'WireGuard с обфускацией' },
  { id: 'wireguard', name: 'WireGuard', subtitle: 'Быстрый, минимум нагрузки' },
  { id: 'hysteria2', name: 'Hysteria2', subtitle: 'QUIC для нестабильных сетей' },
];

export function ConfigBuilderView({
  config,
  onChange,
  onReset,
  onOpenLogs,
  onRequestConfirm,
  onRunAction,
  onLogLocal,
}: ConfigBuilderViewProps) {
  const update = <K extends keyof VpnProjectConfig>(key: K, value: VpnProjectConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleSelectProtocol = (proto: (typeof PROTOCOLS)[number]) => {
    if (proto.id === config.protocol) return;
    onRequestConfirm({
      title: `Сменить протокол туннеля на ${proto.name}`,
      description: `Перестроит core/config.json и адаптеры роутера под ${proto.name}.`,
      commandPreview: `protocol: "${config.protocol}" -> "${proto.id}"`,
      confirmLabel: 'Сменить протокол',
      onConfirm: () => {
        onChange({
          ...config,
          protocol: proto.id,
          ...(proto.id === 'amneziawg' ? { enableAmneziaWg: true } : {}),
        });
        onLogLocal('ok', 'protocol', `Основной протокол изменён на ${proto.name}.`);
      },
    });
  };

  const handleResetConfirm = () => {
    onRequestConfirm({
      title: 'Сбросить настройки профиля по умолчанию?',
      description:
        'Вернёт адреса узлов, протокол, zapret и правила маршрутизации к исходным значениям.',
      commandPreview: 'reset_config(DEFAULT_CONFIG)',
      confirmLabel: 'Сбросить',
      onConfirm: () => {
        onReset();
        onLogLocal('warn', 'config', 'Настройки профиля сброшены к значениям по умолчанию.');
      },
    });
  };

  const inputCls =
    'w-full rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1.5 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]';
  const selectCls =
    'w-full rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]';
  const labelCls = 'text-[11px] font-medium text-zinc-600 dark:text-zinc-400';

  return (
    <div className="space-y-4">
      <GroupBox
        title="Протокол и основной сервер"
        rightSlot={
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onRequestConfirm({
                  title: 'Проверить доступность узла',
                  description:
                    'Запустит DNS + TCP проверку до выбранного сервера и выведет результат в журнал.',
                  commandPreview: `check-node ${config.serverAddress}:${config.serverPort}`,
                  confirmLabel: 'Проверить',
                  onConfirm: () => onRunAction('check-node'),
                })
              }
              className="inline-flex items-center gap-1 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1E1E25] transition-colors whitespace-nowrap shrink-0"
            >
              <Activity className="w-3 h-3" />
              Проверить узел
            </button>
            <button
              type="button"
              onClick={handleResetConfirm}
              className="inline-flex items-center gap-1 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1E1E25] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Сбросить
            </button>
            <button
              type="button"
              onClick={onOpenLogs}
              className="rounded bg-[#EA580C] hover:bg-[#C2410C] px-2.5 py-1 text-[11px] font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              Консоль и логи →
            </button>
          </div>
        }
      >
        <div className="p-3.5 space-y-3.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PROTOCOLS.map((proto) => {
              const active = config.protocol === proto.id;
              return (
                <button
                  key={proto.id}
                  type="button"
                  onClick={() => handleSelectProtocol(proto)}
                  className={`px-3 py-2 rounded border text-left transition-colors ${
                    active
                      ? 'bg-[#F97316]/12 border-[#F97316]/50 text-[#C2410C] dark:text-[#FF9E44]'
                      : 'border-zinc-200 dark:border-[#27272E] bg-zinc-50 dark:bg-[#131318] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1E1E25]'
                  }`}
                >
                  <div className="text-xs font-semibold">{proto.name}</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {proto.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1 sm:col-span-2">
              <span className={labelCls}>Основной сервер (IP или домен)</span>
              <input
                type="text"
                value={config.serverAddress}
                onChange={(e) => update('serverAddress', e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="block space-y-1">
              <span className={labelCls}>Порт</span>
              <input
                type="number"
                min={1}
                max={65535}
                value={config.serverPort}
                onChange={(e) => update('serverPort', Number(e.target.value) || 443)}
                className={`${inputCls} tabular-nums`}
              />
            </label>
          </div>

          {config.protocol === 'vless-reality' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-zinc-100 dark:border-[#222229]">
              <label className="block space-y-1">
                <span className={labelCls}>VLESS UUID</span>
                <input
                  type="text"
                  value={config.vlessUuid}
                  onChange={(e) => update('vlessUuid', e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelCls}>Reality SNI</span>
                <input
                  type="text"
                  value={config.realitySni}
                  onChange={(e) => update('realitySni', e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelCls}>Reality Public Key (pbk)</span>
                <input
                  type="text"
                  value={config.realityPublicKey}
                  onChange={(e) => update('realityPublicKey', e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelCls}>Short ID (sid)</span>
                <input
                  type="text"
                  value={config.realityShortId}
                  onChange={(e) => update('realityShortId', e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
          )}

          {(config.protocol === 'wireguard' || config.protocol === 'amneziawg') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2.5 border-t border-zinc-100 dark:border-[#222229]">
              <label className="block space-y-1">
                <span className={labelCls}>Private Key клиента</span>
                <input
                  type="text"
                  value={config.wgPrivateKey}
                  onChange={(e) => update('wgPrivateKey', e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelCls}>Public Key сервера</span>
                <input
                  type="text"
                  value={config.wgPeerPublicKey}
                  onChange={(e) => update('wgPeerPublicKey', e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelCls}>Адрес интерфейса</span>
                <input
                  type="text"
                  value={config.wgEndpointSubnet}
                  onChange={(e) => update('wgEndpointSubnet', e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
          )}

          {config.protocol === 'hysteria2' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2.5 border-t border-zinc-100 dark:border-[#222229]">
              <label className="block space-y-1">
                <span className={labelCls}>Пароль Hysteria2</span>
                <input
                  type="text"
                  value={config.hy2Password}
                  onChange={(e) => update('hy2Password', e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelCls}>Upload (Mbps)</span>
                <input
                  type="number"
                  value={config.hy2UpMbps}
                  onChange={(e) => update('hy2UpMbps', Number(e.target.value) || 50)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelCls}>Download (Mbps)</span>
                <input
                  type="number"
                  value={config.hy2DownMbps}
                  onChange={(e) => update('hy2DownMbps', Number(e.target.value) || 200)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
            </div>
          )}
        </div>

        <div className="p-3.5 bg-zinc-50/70 dark:bg-[#131318]">
          <label className="block space-y-1">
            <span className={labelCls}>
              Резервные серверы для urltest (формат: host:port:тег, по строке)
            </span>
            <textarea
              rows={2}
              value={config.backupServersRaw}
              onChange={(e) => update('backupServersRaw', e.target.value)}
              placeholder="backup.example.com:443:Backup-1"
              className={inputCls}
            />
          </label>
        </div>
      </GroupBox>

      <GroupBox title="Движок перехвата, DNS и списки исключений">
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className={labelCls}>Перехват трафика</span>
            <select
              value={config.interceptMode}
              onChange={(e) => update('interceptMode', e.target.value as InterceptMode)}
              className={selectCls}
            >
              <option value="tproxy">TPROXY (минимум CPU)</option>
              <option value="tun">TUN (универсально для UDP)</option>
              <option value="dual">Dual (TUN + TPROXY)</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>Стратегия DNS</span>
            <select
              value={config.dnsStrategy}
              onChange={(e) => update('dnsStrategy', e.target.value as DnsStrategy)}
              className={selectCls}
            >
              <option value="remote-doh">DoH через VPN</option>
              <option value="fakeip">FakeIP</option>
              <option value="local-passthrough">Локальный DNS</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>DoH-сервер</span>
            <input
              type="text"
              value={config.remoteDnsUrl}
              onChange={(e) => update('remoteDnsUrl', e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        <div className="p-3.5 grid grid-cols-1 lg:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className={labelCls}>Доп. домены через VPN</span>
            <textarea
              rows={3}
              value={config.customProxyDomains}
              onChange={(e) => update('customProxyDomains', e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>
              {config.pbrDeviceScope === 'selected-ips'
                ? 'Устройства для VPN (IP)'
                : 'Исключённые IP в LAN'}
            </span>
            <textarea
              rows={3}
              value={
                config.pbrDeviceScope === 'selected-ips'
                  ? config.selectedDeviceIps
                  : config.bypassLanIps
              }
              onChange={(e) =>
                update(
                  config.pbrDeviceScope === 'selected-ips' ? 'selectedDeviceIps' : 'bypassLanIps',
                  e.target.value
                )
              }
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>Прямые подсети (RFC1918)</span>
            <textarea
              rows={3}
              value={config.directBypassSubnets}
              onChange={(e) => update('directBypassSubnets', e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        <DesktopCheckRow
          title="Жёсткий Kill-Switch в режиме Global"
          subtitle="Блокирует весь остальной трафик при разрыве туннеля"
          checked={config.enableKillSwitch}
          onChange={(checked) => update('enableKillSwitch', checked)}
        />
      </GroupBox>

      <GroupBox title="Параметры SSH роутера и блок автора внизу">
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className={labelCls}>IP / Host роутера</span>
            <input
              type="text"
              value={config.routerSshHost}
              onChange={(e) => update('routerSshHost', e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>Порт SSH</span>
            <input
              type="number"
              min={1}
              max={65535}
              value={config.routerSshPort}
              onChange={(e) => update('routerSshPort', Number(e.target.value) || 22)}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>Пользователь SSH</span>
            <input
              type="text"
              value={config.routerSshUser}
              onChange={(e) => update('routerSshUser', e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-zinc-50/70 dark:bg-[#131318]">
          <label className="block space-y-1">
            <span className={labelCls}>GitHub (логин / орг.)</span>
            <input
              type="text"
              value={config.githubOwner}
              onChange={(e) => update('githubOwner', e.target.value)}
              placeholder="RelaxinVPN"
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>Имя / проект</span>
            <input
              type="text"
              value={config.authorName}
              onChange={(e) => update('authorName', e.target.value)}
              placeholder="RelaxinVPN"
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>Подпись Telegram</span>
            <input
              type="text"
              value={config.authorSupportLabel}
              onChange={(e) => update('authorSupportLabel', e.target.value)}
              placeholder="Telegram @RelaxinVPN"
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className={labelCls}>Ссылка Telegram / сайт</span>
            <input
              type="url"
              value={config.authorLink}
              onChange={(e) => update('authorLink', e.target.value)}
              placeholder="https://t.me/RelaxinVPN"
              className={inputCls}
            />
          </label>
        </div>
      </GroupBox>
    </div>
  );
}

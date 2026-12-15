import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Play,
  Terminal,
} from 'lucide-react';
import { useState } from 'react';
import { ROUTER_PLATFORMS, SPLIT_PRESETS } from '../data/routerMatrix';
import type {
  ConsoleActionId,
  PendingConfirmation,
  StudioSection,
  VpnProjectConfig,
} from '../types/vpn';
import { DesktopCheckRow, GroupBox } from './DesktopControls';

interface TweaksViewProps {
  config: VpnProjectConfig;
  onChange: (next: VpnProjectConfig) => void;
  onNavigate: (section: StudioSection) => void;
  onRequestConfirm: (req: PendingConfirmation) => void;
  onRunAction: (
    actionId: ConsoleActionId,
    sshOverride?: { host: string; port: number; user: string }
  ) => void;
  onLogLocal: (level: 'info' | 'ok' | 'warn' | 'err' | 'cmd', source: string, message: string) => void;
}

type SecurityProfileId = 'standard' | 'balanced' | 'strict';

export function TweaksView({
  config,
  onChange,
  onNavigate,
  onRequestConfirm,
  onRunAction,
  onLogLocal,
}: TweaksViewProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showManualCmd, setShowManualCmd] = useState(false);

  const update = <K extends keyof VpnProjectConfig>(key: K, value: VpnProjectConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const togglePreset = (presetId: string, enabled: boolean) => {
    const exists = config.enabledPresets.includes(presetId);
    if (enabled && !exists) {
      update('enabledPresets', [...config.enabledPresets, presetId]);
    } else if (!enabled && exists) {
      update(
        'enabledPresets',
        config.enabledPresets.filter((id) => id !== presetId)
      );
    }
  };

  const activeProfile: SecurityProfileId =
    config.outageBehavior === 'killswitch-block' || config.enableKillSwitch
      ? 'strict'
      : config.enableZapret
        ? 'balanced'
        : 'standard';

  const applySecurityProfile = (profile: SecurityProfileId) => {
    const labels: Record<SecurityProfileId, { title: string; desc: string; preview: string }> = {
      standard: {
        title: 'Переключить на «Базовый»',
        desc: 'Отключит zapret, блокировку QUIC и Kill-Switch.',
        preview: 'enableZapret=false, blockQuic=false, outageBehavior=direct-fallback',
      },
      balanced: {
        title: 'Переключить на «VPN + zapret»',
        desc: 'YouTube и Discord пойдут через zapret напрямую, остальные сайты — в VPN.',
        preview: 'enableZapret=true, dpiBypassCoexist=true, blockQuic=true, disableHwOffload=true',
      },
      strict: {
        title: 'Переключить на «Строгий Kill-Switch»',
        desc: 'Блокирует доступ в сеть при разрыве VPN-туннеля.',
        preview: 'enableZapret=true, outageBehavior=killswitch-block, enableKillSwitch=true',
      },
    };

    const meta = labels[profile];
    onRequestConfirm({
      title: meta.title,
      description: meta.desc,
      commandPreview: meta.preview,
      confirmLabel: 'Применить профиль',
      onConfirm: () => {
        if (profile === 'standard') {
          onChange({
            ...config,
            enableZapret: false,
            outageBehavior: 'direct-fallback',
            enableKillSwitch: false,
            blockQuic: false,
          });
        } else if (profile === 'balanced') {
          onChange({
            ...config,
            enableZapret: true,
            dpiBypassCoexist: true,
            outageBehavior: 'direct-fallback',
            enableKillSwitch: false,
            blockQuic: true,
            disableHwOffload: true,
          });
        } else {
          onChange({
            ...config,
            enableZapret: true,
            dpiBypassCoexist: true,
            outageBehavior: 'killswitch-block',
            enableKillSwitch: true,
            blockQuic: true,
            disableHwOffload: true,
          });
        }
        onLogLocal('ok', 'profile', `Применён профиль безопасности: ${profile}`);
      },
    });
  };

  const selectedPlatform =
    ROUTER_PLATFORMS.find((p) => p.id === config.targetPlatformId) ?? ROUTER_PLATFORMS[0];

  const baseCurl = `curl -fsSL https://raw.githubusercontent.com/${config.githubOwner || 'RelaxinVPN'}/${config.repoName || 'uniroute'}/main/install.sh | sh`;
  const oneLiner =
    selectedPlatform.id === 'mikrotik'
      ? `/tool fetch url="https://raw.githubusercontent.com/${config.githubOwner || 'RelaxinVPN'}/${config.repoName || 'uniroute'}/main/adapters/mikrotik.rsc" mode=https; /import file-name=mikrotik.rsc`
      : config.configSourceMode === 'subscription'
        ? `UNIROUTER_SUB_URL="${config.subscriptionUrl}" ${baseCurl}`
        : baseCurl;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(oneLiner);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const requestAction = (
    actionId: ConsoleActionId,
    title: string,
    description: string,
    commandPreview: string,
    requiresSsh = false
  ) => {
    onRequestConfirm({
      title,
      description,
      commandPreview,
      confirmLabel: 'Подтвердить и выполнить',
      requiresSsh,
      onConfirm: (sshOverride) => {
        onRunAction(actionId, sshOverride);
      },
    });
  };

  const actionBtnCls =
    'inline-flex items-center gap-1.5 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1E1E25] transition-colors whitespace-nowrap shrink-0';

  return (
    <div className="space-y-4">
      <GroupBox
        title="Цепочка маршрута и режим защиты"
        rightSlot={
          <button
            type="button"
            onClick={() => onNavigate('connection')}
            className="text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap"
          >
            Настроить серверы →
          </button>
        }
      >
        <div className="px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-700 dark:text-zinc-300">
          <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C22] border border-zinc-200 dark:border-[#32323B]">
            {config.pbrDeviceScope === 'selected-ips' ? 'Выбранные IP' : 'Весь LAN'}
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C22] border border-zinc-200 dark:border-[#32323B]">
            {selectedPlatform.id} · {config.interceptMode.toUpperCase()}
            {config.enableZapret ? ' + zapret' : ''}
            {config.enableAmneziaWg ? ' + AWG' : ''}
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span className="px-2 py-0.5 rounded bg-[#F97316]/12 border border-[#F97316]/45 text-[#C2410C] dark:text-[#FF9E44]">
            {config.protocol} ({config.enableUrlTestFailover ? 'urltest' : 'single'})
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C22] border border-zinc-200 dark:border-[#32323B] truncate max-w-xs">
            {config.serverAddress}:{config.serverPort}
          </span>
        </div>

        <div className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-zinc-50/70 dark:bg-[#131318]">
          <span className="text-xs text-zinc-600 dark:text-zinc-400">
            Профиль безопасности:
          </span>
          <div className="inline-flex rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] p-0.5 gap-0.5">
            {(
              [
                { id: 'standard', label: 'Базовый' },
                { id: 'balanced', label: 'VPN + zapret' },
                { id: 'strict', label: 'Строгий Kill-Switch' },
              ] as const
            ).map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => applySecurityProfile(lvl.id)}
                className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                  activeProfile === lvl.id
                    ? 'bg-[#EA580C] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>
        </div>
      </GroupBox>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div className="space-y-4">
          <GroupBox title="Подписка и отказоустойчивость">
            <DesktopCheckRow
              title="Автосинхронизация подписки (cron)"
              subtitle={`Обновляет список серверов по ссылке каждые ${config.subscriptionSyncHours} ч`}
              checked={config.configSourceMode === 'subscription'}
              onChange={(checked) => update('configSourceMode', checked ? 'subscription' : 'manual')}
            />
            {config.configSourceMode === 'subscription' && (
              <div className="px-3.5 py-2 bg-zinc-50/80 dark:bg-[#131318] flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={config.subscriptionUrl}
                  onChange={(e) => update('subscriptionUrl', e.target.value)}
                  placeholder="https://example.com/sub/token"
                  className="flex-1 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 font-mono text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]"
                />
                <select
                  value={config.subscriptionSyncHours}
                  onChange={(e) =>
                    update('subscriptionSyncHours', Number(e.target.value) as 6 | 12 | 24)
                  }
                  className="rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2 py-1 text-xs tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]"
                >
                  <option value={24}>24 ч</option>
                  <option value={12}>12 ч</option>
                  <option value={6}>6 ч</option>
                </select>
              </div>
            )}
            <DesktopCheckRow
              title="Авто-переключение серверов (urltest)"
              subtitle="Проверка узлов каждые 3 мин и переход на рабочий при сбое"
              checked={config.enableUrlTestFailover}
              onChange={(checked) => update('enableUrlTestFailover', checked)}
            />
            <DesktopCheckRow
              title="Прямой интернет при падении VPS"
              subtitle="Пускает трафик напрямую, если все серверы недоступны"
              checked={config.outageBehavior === 'direct-fallback'}
              onChange={(checked) =>
                update('outageBehavior', checked ? 'direct-fallback' : 'killswitch-block')
              }
            />
          </GroupBox>

          <GroupBox
            title="DPI-обход (zapret) и пакетная фильтрация"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigate('dpi-awg')}
                className="text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap"
              >
                Стратегии и AWG →
              </button>
            }
          >
            <DesktopCheckRow
              title="Установить zapret (nfqws) на роутер"
              subtitle="YouTube и Discord работают напрямую без нагрузки на VPN"
              checked={config.enableZapret}
              onChange={(checked) => update('enableZapret', checked)}
            />
            <DesktopCheckRow
              title="Обход метки 0x2 в фаерволе"
              subtitle="Исключает пакеты zapret из туннеля sing-box"
              checked={config.dpiBypassCoexist}
              onChange={(checked) => update('dpiBypassCoexist', checked)}
            />
            <DesktopCheckRow
              title="Блокировать QUIC (UDP 443)"
              subtitle="Переводит браузеры с HTTP/3 на TCP для работы правил"
              checked={config.blockQuic}
              onChange={(checked) => update('blockQuic', checked)}
            />
            <DesktopCheckRow
              title="Отключить Hardware Flow Offloading"
              subtitle="На OpenWrt без этого первые пакеты минуют очередь nfqws"
              checked={config.disableHwOffload}
              onChange={(checked) => update('disableHwOffload', checked)}
            />
          </GroupBox>
        </div>

        <div className="space-y-4">
          <GroupBox title="Списки доменов и Split-Tunneling">
            <DesktopCheckRow
              title="Лёгкие .srs-списки"
              subtitle="Бинарные списки доменов — экономят оперативную память роутера"
              checked={config.ruleSetMode === 'remote-srs'}
              onChange={(checked) =>
                update('ruleSetMode', checked ? 'remote-srs' : 'embedded-domains')
              }
            />
            {SPLIT_PRESETS.map((preset) => (
              <DesktopCheckRow
                key={preset.id}
                title={preset.label}
                subtitle={preset.description}
                checked={config.enabledPresets.includes(preset.id)}
                onChange={(checked) => togglePreset(preset.id, checked)}
              />
            ))}
          </GroupBox>

          <GroupBox title="Сеть роутера и сервис">
            <DesktopCheckRow
              title="PBR: только выбранные устройства LAN"
              subtitle="Отправлять в VPN только указанные IP (ТВ, ПК, приставка)"
              checked={config.pbrDeviceScope === 'selected-ips'}
              onChange={(checked) =>
                update('pbrDeviceScope', checked ? 'selected-ips' : 'all-lan')
              }
            />
            <DesktopCheckRow
              title="DoH DNS через туннель"
              subtitle={`Запросы идут через ${config.remoteDnsUrl}, мимо провайдера`}
              checked={config.dnsStrategy !== 'local-passthrough'}
              onChange={(checked) =>
                update('dnsStrategy', checked ? 'remote-doh' : 'local-passthrough')
              }
            />
            <DesktopCheckRow
              title="Веб-дашборд на роутере (:9090/ui)"
              subtitle="Локальная панель для выбора узлов и проверки задержки"
              checked={config.enableWebDashboard}
              onChange={(checked) => update('enableWebDashboard', checked)}
            />
          </GroupBox>
        </div>
      </div>

      {/* Direct Panel Execution Bar */}
      <GroupBox
        title={`Запуск команд прямо из панели (${selectedPlatform.name})`}
        rightSlot={
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap"
          >
            Открыть журнал логов →
          </button>
        }
      >
        <div className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                requestAction(
                  'check-node',
                  'Проверить доступность VPN-узла',
                  'Проверит DNS и TCP-соединение с сервером.',
                  `dns + tcp -> ${config.serverAddress}:${config.serverPort}`
                )
              }
              className={actionBtnCls}
            >
              <Activity className="w-3.5 h-3.5" />
              Проверить узел
            </button>
            <button
              type="button"
              onClick={() =>
                requestAction(
                  'check-sub',
                  'Проверить ссылку подписки',
                  'Загрузит подписку и покажет число доступных узлов.',
                  `GET ${config.subscriptionUrl}`
                )
              }
              className={actionBtnCls}
            >
              Проверить подписку
            </button>
            <button
              type="button"
              onClick={() =>
                requestAction(
                  'test-ssh',
                  'Проверить SSH-доступ к роутеру',
                  'Подключится по SSH и проверит систему без внесения изменений.',
                  `ssh -p ${config.routerSshPort} ${config.routerSshUser}@${config.routerSshHost} "uname -a && id"`,
                  true
                )
              }
              className={actionBtnCls}
            >
              Тест SSH
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              requestAction(
                'deploy-router',
                `Установить конфиг и адаптер на ${selectedPlatform.name}`,
                'Загрузит config.json, sub-sync.sh и скрипт адаптера по SSH с выводом логов.',
                `ssh ${config.routerSshUser}@${config.routerSshHost} -> install /opt/unirouter + ${selectedPlatform.adapterFile}`,
                true
              )
            }
            className="inline-flex items-center gap-1.5 rounded bg-[#EA580C] hover:bg-[#C2410C] px-3 py-1 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Установить на роутер
          </button>
        </div>

        <div className="px-3.5 py-2 bg-zinc-50 dark:bg-[#131318]">
          <button
            type="button"
            onClick={() => setShowManualCmd((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
          >
            {showManualCmd ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
            <span>Показать команду для ручной установки по SSH</span>
          </button>

          {showManualCmd && (
            <div className="mt-2 flex items-center justify-between gap-2.5 pt-2 border-t border-zinc-200 dark:border-[#27272E]">
              <div className="flex items-center gap-2 min-w-0">
                <Terminal className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <code className="font-mono text-xs text-zinc-800 dark:text-zinc-200 break-all">
                  {oneLiner}
                </code>
              </div>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap shrink-0"
              >
                {copiedCmd ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-500" />
                    Скопировано
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Копировать
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </GroupBox>
    </div>
  );
}

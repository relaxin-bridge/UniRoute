import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  KeyRound,
  Play,
  Shuffle,
} from 'lucide-react';
import { type ChangeEvent, useMemo, useState } from 'react';
import { ZAPRET_PRESETS } from '../data/routerMatrix';
import type {
  ConsoleActionId,
  PendingConfirmation,
  VpnProjectConfig,
  ZapretPreset,
} from '../types/vpn';
import {
  buildAmneziaWgClientConf,
  buildAmneziaWgServerPeer,
  parseAwgConfText,
  validateAwgConfig,
} from '../utils/awgConfBuilder';
import {
  derivePublicKey,
  generateCurve25519Keypair,
  generatePresharedKey,
  generateRandomAwgParams,
} from '../utils/wireguardCrypto';
import { DesktopCheckRow, GroupBox } from './DesktopControls';

interface DpiAwgViewProps {
  config: VpnProjectConfig;
  onChange: (next: VpnProjectConfig) => void;
  onRequestConfirm: (req: PendingConfirmation) => void;
  onRunAction: (
    actionId: ConsoleActionId,
    sshOverride?: { host: string; port: number; user: string }
  ) => void;
  onLogLocal: (level: 'info' | 'ok' | 'warn' | 'err' | 'cmd', source: string, message: string) => void;
}

const ALLOWED_IP_PRESETS = [
  { label: 'IPv4 (0.0.0.0/0)', value: '0.0.0.0/0' },
  { label: 'IPv4 + IPv6', value: '0.0.0.0/0, ::/0' },
  { label: 'Без LAN', value: '0.0.0.0/1, 128.0.0.0/1' },
];

export function DpiAwgView({
  config,
  onChange,
  onRequestConfirm,
  onRunAction,
  onLogLocal,
}: DpiAwgViewProps) {
  const [copiedConf, setCopiedConf] = useState(false);
  const [copiedPeer, setCopiedPeer] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importDraft, setImportDraft] = useState('');

  const update = <K extends keyof VpnProjectConfig>(key: K, value: VpnProjectConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const isAwgEnabled = config.enableAmneziaWg;

  const clientConf = useMemo(() => buildAmneziaWgClientConf(config), [config]);
  const serverPeer = useMemo(() => buildAmneziaWgServerPeer(config), [config]);
  const issues = useMemo(() => validateAwgConfig(config), [config]);
  const derivedClientPub = useMemo(
    () => derivePublicKey(config.wgPrivateKey),
    [config.wgPrivateKey]
  );

  const handleToggleAmnezia = (checked: boolean) => {
    onChange({
      ...config,
      enableAmneziaWg: checked,
    });
    onLogLocal(
      checked ? 'ok' : 'info',
      'amneziawg',
      checked ? 'Секция AmneziaWG (.conf) включена.' : 'Секция AmneziaWG (.conf) отключена.'
    );
  };

  const handleSelectZapretPreset = (preset: ZapretPreset) => {
    onRequestConfirm({
      title: `Выбрать стратегию zapret: ${preset.label}`,
      description: preset.description,
      commandPreview: `NFQWS_OPT="--hostlist=/opt/unirouter/zapret-hosts.txt ${preset.args}"`,
      confirmLabel: 'Выбрать стратегию',
      onConfirm: () => {
        onChange({
          ...config,
          enableZapret: true,
          zapretPreset: preset.id,
          zapretArgs: preset.id === 'custom' ? config.zapretArgs : preset.args,
        });
        onLogLocal('ok', 'zapret', `Выбрана стратегия DPI: ${preset.label}`);
      },
    });
  };

  const handleApplyZapretRouter = () => {
    onRequestConfirm({
      title: 'Применить zapret (nfqws) на роутер',
      description:
        'Обновит список доменов, запишет аргументы nfqws и перезапустит zapret на роутере по SSH.',
      commandPreview: `NFQWS_OPT="--hostlist=/opt/unirouter/zapret-hosts.txt ${config.zapretArgs}"\n/etc/init.d/zapret restart`,
      confirmLabel: 'Применить на роутер',
      requiresSsh: true,
      onConfirm: (sshOverride) => {
        onRunAction('apply-zapret', sshOverride);
      },
    });
  };

  const handleGenerateKeys = () => {
    const { privateKey } = generateCurve25519Keypair();
    update('wgPrivateKey', privateKey);
    onLogLocal('info', 'amneziawg', 'Сгенерирована новая пара ключей Curve25519.');
  };

  const handleGeneratePsk = () => {
    update('wgPresharedKey', generatePresharedKey());
    onLogLocal('info', 'amneziawg', 'Сгенерирован новый PresharedKey.');
  };

  const handleRandomizeAwg = () => {
    const params = generateRandomAwgParams();
    onChange({
      ...config,
      awgJc: params.jc,
      awgJmin: params.jmin,
      awgJmax: params.jmax,
      awgS1: params.s1,
      awgS2: params.s2,
      awgH1: params.h1,
      awgH2: params.h2,
      awgH3: params.h3,
      awgH4: params.h4,
    });
    onLogLocal(
      'info',
      'amneziawg',
      `Случайные заголовки: Jc=${params.jc}, S1=${params.s1}, S2=${params.s2}`
    );
  };

  const handleApplyRouterPreset = () => {
    onRequestConfirm({
      title: 'Переключить AmneziaWG на AWG 1.0',
      description:
        'Установит Jc=4, S1=15, S2=25 и очистит поля CPS I1–I5.',
      commandPreview: 'Jc = 4, Jmin = 40, Jmax = 70, S1 = 15, S2 = 25, MTU = 1280',
      confirmLabel: 'Применить AWG 1.0',
      onConfirm: () => {
        onChange({
          ...config,
          enableAmneziaWg: true,
          wgMtu: 1280,
          wgDns: '1.1.1.1, 1.0.0.1',
          wgAllowedIps: '0.0.0.0/0',
          wgPersistentKeepalive: 25,
          awgJc: 4,
          awgJmin: 40,
          awgJmax: 70,
          awgS1: 15,
          awgS2: 25,
          awgI1: '',
          awgI2: '',
          awgI3: '',
          awgI4: '',
          awgI5: '',
        });
        onLogLocal('ok', 'amneziawg', 'Применён профиль AWG 1.0.');
      },
    });
  };

  const handleApplyAwg15Preset = () => {
    onRequestConfirm({
      title: 'Переключить AmneziaWG на AWG 1.5 (CPS)',
      description: 'Включит CPS-пакет I1 и параметры Jc=120, H1..H4=1..4.',
      commandPreview: 'Jc = 120, Jmin = 23, Jmax = 911, H1..H4 = 1..4, I1 = <r 64><c>',
      confirmLabel: 'Применить AWG 1.5',
      onConfirm: () => {
        onChange({
          ...config,
          enableAmneziaWg: true,
          wgMtu: 1280,
          awgJc: 120,
          awgJmin: 23,
          awgJmax: 911,
          awgS1: 0,
          awgS2: 0,
          awgH1: 1,
          awgH2: 2,
          awgH3: 3,
          awgH4: 4,
          awgI1: config.awgI1.trim() || '<r 64><c>',
        });
        onLogLocal('ok', 'amneziawg', 'Применён профиль AWG 1.5 (CPS).');
      },
    });
  };

  const handleDownloadConf = () => {
    const blob = new Blob([clientConf], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'amneziawg-router.conf';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onLogLocal('ok', 'amneziawg', 'Файл amneziawg-router.conf сохранён на диск.');
  };

  const handleCopyConf = async () => {
    try {
      await navigator.clipboard.writeText(clientConf);
      setCopiedConf(true);
      window.setTimeout(() => setCopiedConf(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyPeer = async () => {
    try {
      await navigator.clipboard.writeText(serverPeer);
      setCopiedPeer(true);
      window.setTimeout(() => setCopiedPeer(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleImportApply = () => {
    if (!importDraft.trim()) return;
    const patch = parseAwgConfText(importDraft);
    onChange({ ...config, ...patch, enableAmneziaWg: true });
    setShowImport(false);
    setImportDraft('');
    onLogLocal('ok', 'amneziawg', 'Параметры из .conf успешно импортированы.');
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const patch = parseAwgConfText(reader.result);
        onChange({ ...config, ...patch, enableAmneziaWg: true });
        setShowImport(false);
        onLogLocal('ok', 'amneziawg', `Загружен файл ${file.name}.`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const confLines = clientConf.split('\n');

  const inputCls =
    'w-full rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1.5 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]';
  const numInputCls =
    'w-full rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2 py-1 text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#F97316]';
  const labelCls = 'text-[11px] font-medium text-zinc-600 dark:text-zinc-400';
  const secondaryBtnCls =
    'rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1E1E25] transition-colors whitespace-nowrap shrink-0';

  return (
    <div className="space-y-4">
      {/* Unified zapret GroupBox */}
      <GroupBox
        title="zapret (nfqws) — прямой обход DPI на роутере"
        rightSlot={
          config.enableZapret ? (
            <button
              type="button"
              onClick={handleApplyZapretRouter}
              className="inline-flex items-center gap-1.5 rounded bg-[#EA580C] hover:bg-[#C2410C] px-2.5 py-1 text-[11px] font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3 h-3" />
              Применить zapret на роутер
            </button>
          ) : undefined
        }
      >
        <DesktopCheckRow
          title="Включить zapret (nfqws)"
          subtitle="Обход блокировок YouTube и Discord напрямую без VPN"
          checked={config.enableZapret}
          onChange={(checked) => update('enableZapret', checked)}
        />

        {config.enableZapret && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-zinc-100 dark:divide-[#222229]">
              <DesktopCheckRow
                title="Обход метки 0x2 (TPROXY)"
                subtitle="Исключает пакеты zapret из VPN-туннеля"
                checked={config.dpiBypassCoexist}
                onChange={(checked) => update('dpiBypassCoexist', checked)}
              />
              <DesktopCheckRow
                title="Блокировать QUIC (UDP 443)"
                subtitle="Переводит браузеры с HTTP/3 на TCP"
                checked={config.blockQuic}
                onChange={(checked) => update('blockQuic', checked)}
              />
              <DesktopCheckRow
                title="Откл. Flow Offloading"
                subtitle="Чтобы пакеты не шли мимо очереди nfqws"
                checked={config.disableHwOffload}
                onChange={(checked) => update('disableHwOffload', checked)}
              />
            </div>

            <div className="p-3.5 space-y-3 bg-zinc-50/70 dark:bg-[#131318]">
              <div className="space-y-1.5">
                <span className={labelCls}>Стратегия nfqws:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {ZAPRET_PRESETS.map((preset) => {
                    const active = config.zapretPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectZapretPreset(preset)}
                        className={`px-3 py-2 rounded border text-left transition-colors ${
                          active
                            ? 'bg-[#F97316]/12 border-[#F97316]/50 text-[#C2410C] dark:text-[#FF9E44]'
                            : 'border-zinc-200 dark:border-[#27272E] bg-white dark:bg-[#17171C] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1E1E25]'
                        }`}
                      >
                        <div className="text-xs font-semibold">{preset.label}</div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                          {preset.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className={labelCls}>Аргументы запуска (NFQWS_OPT)</span>
                  <input
                    type="text"
                    value={config.zapretArgs}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        zapretPreset: 'custom',
                        zapretArgs: e.target.value,
                      })
                    }
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className={labelCls}>Домены для zapret</span>
                  <textarea
                    rows={2}
                    value={config.zapretDomains}
                    onChange={(e) => update('zapretDomains', e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>
            </div>
          </>
        )}
      </GroupBox>

      {/* Single Unified AmneziaWG GroupBox */}
      <GroupBox
        title="AmneziaWG (.conf) — параметры туннеля и обфускации"
        rightSlot={
          isAwgEnabled ? (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowImport((prev) => !prev)}
                className={`inline-flex items-center gap-1 ${secondaryBtnCls}`}
              >
                <FileUp className="w-3 h-3" />
                Импорт .conf
              </button>
              <button type="button" onClick={handleApplyRouterPreset} className={secondaryBtnCls}>
                AWG 1.0
              </button>
              <button type="button" onClick={handleApplyAwg15Preset} className={secondaryBtnCls}>
                AWG 1.5 (CPS)
              </button>
              <button
                type="button"
                onClick={handleDownloadConf}
                className="inline-flex items-center gap-1.5 rounded bg-[#EA580C] hover:bg-[#C2410C] px-2.5 py-1 text-[11px] font-medium text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                Скачать .conf
              </button>
            </div>
          ) : undefined
        }
      >
        <DesktopCheckRow
          title="Включить AmneziaWG (.conf)"
          subtitle="Настройка [Interface], [Peer], Jc/S1/S2/H1–H4 и экспорт .conf"
          checked={isAwgEnabled}
          onChange={handleToggleAmnezia}
        />

        {isAwgEnabled && (
          <>
            {/* Validation status */}
            <div className="px-3.5 py-2 flex items-center gap-2 text-xs bg-zinc-50/70 dark:bg-[#131318]">
              {issues.length > 0 ? (
                <div className="flex items-start gap-2 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{issues.join(' · ')}</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Ключи Curve25519 и заголовки S1/S2/H1–H4 валидны для AmneziaWG.</span>
                </div>
              )}
            </div>

            {/* Inline Import Block */}
            {showImport && (
              <div className="p-3.5 space-y-2.5 bg-zinc-50 dark:bg-[#131318]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Импорт существующего конфига .conf
                  </span>
                  <label className="inline-flex items-center gap-1.5 rounded border border-zinc-300 dark:border-[#32323B] bg-white dark:bg-[#101014] px-2.5 py-1 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer whitespace-nowrap shrink-0">
                    Выбрать файл
                    <input
                      type="file"
                      accept=".conf,.txt"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={importDraft}
                  onChange={(e) => setImportDraft(e.target.value)}
                  placeholder="[Interface]&#10;PrivateKey = ...&#10;Jc = 4"
                  className={inputCls}
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImport(false)}
                    className={secondaryBtnCls}
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={handleImportApply}
                    className="rounded bg-[#EA580C] hover:bg-[#C2410C] px-3 py-1 text-[11px] font-medium text-white transition-colors"
                  >
                    Подставить
                  </button>
                </div>
              </div>
            )}

            {/* [Interface] + [Peer] + Obfuscation all inside this single unified GroupBox */}
            <div className="p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  [Interface] Ключи и сеть
                </span>
                <button
                  type="button"
                  onClick={handleGenerateKeys}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap"
                >
                  <KeyRound className="w-3 h-3" />
                  Новые ключи Curve25519
                </button>
              </div>

              <label className="block space-y-1">
                <span className={labelCls}>PrivateKey клиента</span>
                <input
                  type="text"
                  value={config.wgPrivateKey}
                  onChange={(e) => update('wgPrivateKey', e.target.value)}
                  className={inputCls}
                />
              </label>
              {derivedClientPub && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono truncate">
                  PublicKey клиента: {derivedClientPub}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className={labelCls}>Address</span>
                  <input
                    type="text"
                    value={config.wgEndpointSubnet}
                    onChange={(e) => update('wgEndpointSubnet', e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className={labelCls}>DNS</span>
                  <input
                    type="text"
                    value={config.wgDns}
                    onChange={(e) => update('wgDns', e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className={labelCls}>MTU</span>
                  <input
                    type="number"
                    min={1200}
                    max={1500}
                    value={config.wgMtu}
                    onChange={(e) => update('wgMtu', Number(e.target.value) || 1280)}
                    className={numInputCls}
                  />
                </label>
              </div>
            </div>

            <div className="p-3.5 space-y-3">
              <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                [Peer] Сервер и AllowedIPs
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-2">
                  <span className={labelCls}>Endpoint</span>
                  <input
                    type="text"
                    value={config.serverAddress}
                    onChange={(e) => update('serverAddress', e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className={labelCls}>Порт UDP</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={config.serverPort}
                    onChange={(e) => update('serverPort', Number(e.target.value) || 51820)}
                    className={numInputCls}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className={labelCls}>PublicKey сервера</span>
                  <input
                    type="text"
                    value={config.wgPeerPublicKey}
                    onChange={(e) => update('wgPeerPublicKey', e.target.value)}
                    className={inputCls}
                  />
                </label>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className={labelCls}>PresharedKey</span>
                    <button
                      type="button"
                      onClick={handleGeneratePsk}
                      className="text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline"
                    >
                      Сгенерировать PSK
                    </button>
                  </div>
                  <input
                    type="text"
                    value={config.wgPresharedKey}
                    onChange={(e) => update('wgPresharedKey', e.target.value)}
                    placeholder="Опционально"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={labelCls}>AllowedIPs</span>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLOWED_IP_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => update('wgAllowedIps', preset.value)}
                        className="px-2 py-0.5 rounded border border-zinc-200 dark:border-[#32323B] bg-zinc-50 dark:bg-[#101014] text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1E1E25]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={config.wgAllowedIps}
                    onChange={(e) => update('wgAllowedIps', e.target.value)}
                    className={`sm:col-span-3 ${inputCls}`}
                  />
                  <label className="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <span>Keepalive:</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={config.wgPersistentKeepalive}
                      onChange={(e) => update('wgPersistentKeepalive', Number(e.target.value) || 0)}
                      className={numInputCls}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Обфускация Jc / S1 / S2 / H1–H4 и CPS 1.5
                </span>
                <button
                  type="button"
                  onClick={handleRandomizeAwg}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap shrink-0"
                >
                  <Shuffle className="w-3 h-3" />
                  Случайные
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {(
                  [
                    ['Jc', 'awgJc'],
                    ['Jmin', 'awgJmin'],
                    ['Jmax', 'awgJmax'],
                    ['S1', 'awgS1'],
                    ['S2', 'awgS2'],
                  ] as const
                ).map(([label, key]) => (
                  <label key={key} className="block space-y-1">
                    <span className={labelCls}>{label}</span>
                    <input
                      type="number"
                      value={config[key]}
                      onChange={(e) => update(key, Number(e.target.value))}
                      className={numInputCls}
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    ['H1', 'awgH1'],
                    ['H2', 'awgH2'],
                    ['H3', 'awgH3'],
                    ['H4', 'awgH4'],
                  ] as const
                ).map(([label, key]) => (
                  <label key={key} className="block space-y-1">
                    <span className={labelCls}>{label}</span>
                    <input
                      type="number"
                      value={config[key]}
                      onChange={(e) => update(key, Number(e.target.value))}
                      className={numInputCls}
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
                <label className="block space-y-1 lg:col-span-1">
                  <span className={labelCls}>I1 (CPS-пакет 1.5)</span>
                  <input
                    type="text"
                    value={config.awgI1}
                    onChange={(e) => update('awgI1', e.target.value)}
                    placeholder="<b 0xc1000000...>"
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className={labelCls}>I2</span>
                  <input
                    type="text"
                    value={config.awgI2}
                    onChange={(e) => update('awgI2', e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className={labelCls}>I3</span>
                  <input
                    type="text"
                    value={config.awgI3}
                    onChange={(e) => update('awgI3', e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>
            </div>

            {/* Unified Preview inside the same GroupBox */}
            <div className="bg-zinc-50 dark:bg-[#101014]">
              <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-[#222229] flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                  amneziawg-router.conf ({confLines.length - 1} строк) и блок [Peer]
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleCopyConf}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap"
                  >
                    {copiedConf ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedConf ? 'Скопировано' : 'Копировать .conf'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPeer}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#EA580C] dark:text-[#FF8A2B] hover:underline whitespace-nowrap"
                  >
                    {copiedPeer ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedPeer ? 'Peer скопирован' : 'Копировать [Peer]'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-[#222229]">
                <div className="p-3 font-mono text-xs leading-relaxed overflow-x-auto">
                  <table className="w-full border-collapse">
                    <tbody>
                      {confLines.slice(0, -1).map((line, index) => (
                        <tr key={index}>
                          <td className="select-none pr-3 text-right text-zinc-400 tabular-nums align-top w-7">
                            {index + 1}
                          </td>
                          <td className="text-zinc-900 dark:text-zinc-100 whitespace-pre">
                            {line || ' '}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <pre className="p-3 font-mono text-xs text-zinc-900 dark:text-zinc-100 overflow-x-auto leading-relaxed">
                  {serverPeer}
                </pre>
              </div>
            </div>
          </>
        )}
      </GroupBox>
    </div>
  );
}

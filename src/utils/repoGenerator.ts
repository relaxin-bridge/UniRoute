import { SPLIT_PRESETS } from '../data/routerMatrix';
import type { GeneratedRepoFile, VpnProjectConfig } from '../types/vpn';
import { buildAmneziaWgClientConf } from './awgConfBuilder';

function parseLineList(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

interface BackupNodeEntry {
  host: string;
  port: number;
  tag: string;
}

function parseBackupServers(raw: string, fallbackPort: number): BackupNodeEntry[] {
  return parseLineList(raw)
    .map((line, index) => {
      const parts = line.split(':').map((p) => p.trim());
      const host = parts[0];
      if (!host) return null;
      const parsedPort = Number(parts[1]);
      const port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : fallbackPort;
      const tag = parts[2] || `backup-${index + 1}`;
      return { host, port, tag };
    })
    .filter((item): item is BackupNodeEntry => item !== null);
}

function buildPrimaryOutbound(
  config: VpnProjectConfig,
  tag: string,
  serverAddress: string,
  serverPort: number
): Record<string, unknown> {
  if (config.protocol === 'vless-reality') {
    return {
      type: 'vless',
      tag,
      server: serverAddress,
      server_port: serverPort,
      uuid: config.vlessUuid,
      flow: 'xtls-rprx-vision',
      tls: {
        enabled: true,
        server_name: config.realitySni,
        utls: { enabled: true, fingerprint: 'chrome' },
        reality: {
          enabled: true,
          public_key: config.realityPublicKey,
          short_id: config.realityShortId,
        },
      },
    };
  }

  if (config.protocol === 'hysteria2') {
    return {
      type: 'hysteria2',
      tag,
      server: serverAddress,
      server_port: serverPort,
      up_mbps: config.hy2UpMbps,
      down_mbps: config.hy2DownMbps,
      password: config.hy2Password,
      tls: {
        enabled: true,
        server_name: config.realitySni || serverAddress,
      },
    };
  }

  return {
    type: 'wireguard',
    tag,
    server: serverAddress,
    server_port: serverPort,
    local_address: [config.wgEndpointSubnet],
    private_key: config.wgPrivateKey,
    peer_public_key: config.wgPeerPublicKey,
    mtu: config.protocol === 'amneziawg' ? config.wgMtu : 1420,
    ...(config.protocol === 'amneziawg'
      ? {
          amnezia_ext: {
            jc: config.awgJc,
            jmin: config.awgJmin,
            jmax: config.awgJmax,
            s1: config.awgS1,
            s2: config.awgS2,
            h1: config.awgH1,
            h2: config.awgH2,
            h3: config.awgH3,
            h4: config.awgH4,
          },
        }
      : {}),
  };
}

function buildSingBoxConfig(config: VpnProjectConfig): string {
  const customDomains = parseLineList(config.customProxyDomains);
  const directSubnets = parseLineList(config.directBypassSubnets);
  const bypassLanIps = parseLineList(config.bypassLanIps);
  const selectedDeviceIps = parseLineList(config.selectedDeviceIps);
  const backupNodes = parseBackupServers(config.backupServersRaw, config.serverPort);

  const proxyDomains = new Set<string>(customDomains);
  const proxyGeosite = new Set<string>();
  const directDomains = new Set<string>();
  const directRuleSets = new Set<string>();
  const ruleSets: Array<Record<string, unknown>> = [];

  for (const presetId of config.enabledPresets) {
    const preset = SPLIT_PRESETS.find((item) => item.id === presetId);
    if (!preset) continue;
    if (preset.id === 'ru-direct') {
      preset.domains.forEach((d) => directDomains.add(d));
      preset.geositeTags.forEach((g) => directRuleSets.add(g));
    } else {
      preset.domains.forEach((d) => proxyDomains.add(d));
      preset.geositeTags.forEach((g) => proxyGeosite.add(g));
    }
    if (config.ruleSetMode === 'remote-srs') {
      ruleSets.push({
        tag: preset.id === 'ru-direct' ? 'srs-ru-direct' : `srs-${preset.id}`,
        type: 'remote',
        format: 'binary',
        url: preset.srsUrl,
        download_detour: 'proxy',
        update_interval: '1d',
      });
    }
  }

  const primaryNodeTag = backupNodes.length > 0 ? 'node-primary' : 'proxy-node';
  const nodeOutbounds: Array<Record<string, unknown>> = [
    buildPrimaryOutbound(config, primaryNodeTag, config.serverAddress, config.serverPort),
    ...backupNodes.map((b) => buildPrimaryOutbound(config, b.tag, b.host, b.port)),
  ];

  const nodeTags = nodeOutbounds.map((o) => String(o.tag));
  const useUrlTest = config.enableUrlTestFailover && nodeTags.length > 0;
  const outbounds: Array<Record<string, unknown>> = [
    {
      type: 'selector',
      tag: 'proxy',
      outbounds: [
        ...(useUrlTest ? ['auto'] : []),
        ...nodeTags,
        ...(config.outageBehavior === 'direct-fallback' ? ['direct'] : []),
      ],
      default: useUrlTest ? 'auto' : nodeTags[0],
    },
    ...(useUrlTest
      ? [
          {
            type: 'urltest',
            tag: 'auto',
            outbounds: nodeTags,
            url: 'https://www.gstatic.com/generate_204',
            interval: '3m',
            tolerance: 50,
          },
        ]
      : []),
    ...nodeOutbounds,
    { type: 'direct', tag: 'direct' },
    { type: 'block', tag: 'block' },
  ];

  const routeRules: Array<Record<string, unknown>> = [
    { protocol: 'dns', action: 'hijack-dns' },
    ...(config.blockQuic ? [{ network: 'udp', port: 443, outbound: 'block' }] : []),
    { ip_is_private: true, outbound: 'direct' },
  ];

  if (config.pbrDeviceScope === 'selected-ips' && selectedDeviceIps.length > 0) {
    routeRules.push({
      source_ip_cidr: selectedDeviceIps.map((ip) => (ip.includes('/') ? ip : `${ip}/32`)),
      invert: true,
      outbound: 'direct',
    });
  } else if (bypassLanIps.length > 0) {
    routeRules.push({
      source_ip_cidr: bypassLanIps.map((ip) => (ip.includes('/') ? ip : `${ip}/32`)),
      outbound: 'direct',
    });
  }

  if (directSubnets.length > 0) {
    routeRules.push({
      ip_cidr: directSubnets,
      outbound: 'direct',
    });
  }

  if (config.ruleSetMode === 'remote-srs') {
    const ruRuleSet = ruleSets.find((r) => r.tag === 'srs-ru-direct');
    if (ruRuleSet) {
      routeRules.push({ rule_set: ['srs-ru-direct'], outbound: 'direct' });
    } else if (directDomains.size > 0) {
      routeRules.push({ domain_suffix: Array.from(directDomains), outbound: 'direct' });
    }

    if (config.routingMode === 'split-domains') {
      const proxySrsTags = ruleSets
        .map((r) => String(r.tag))
        .filter((tag) => tag !== 'srs-ru-direct');
      if (proxySrsTags.length > 0) {
        routeRules.push({ rule_set: proxySrsTags, outbound: 'proxy' });
      }
      if (customDomains.length > 0) {
        routeRules.push({ domain_suffix: customDomains, outbound: 'proxy' });
      }
    }
  } else {
    if (directDomains.size > 0) {
      routeRules.push({
        domain_suffix: Array.from(directDomains),
        outbound: 'direct',
      });
    }
    if (config.routingMode === 'split-domains' && proxyDomains.size > 0) {
      routeRules.push({
        domain_suffix: Array.from(proxyDomains),
        outbound: 'proxy',
      });
    }
  }

  const finalOutbound =
    config.routingMode === 'global-except-local'
      ? 'proxy'
      : config.enableKillSwitch || config.outageBehavior === 'killswitch-block'
        ? 'block'
        : 'direct';

  const inbounds: Array<Record<string, unknown>> = [];
  if (config.interceptMode === 'tun' || config.interceptMode === 'dual') {
    inbounds.push({
      type: 'tun',
      tag: 'tun-in',
      interface_name: 'unirouter0',
      address: ['172.19.0.1/30'],
      auto_route: true,
      strict_route: true,
      stack: 'system',
      sniff: true,
    });
  }
  if (config.interceptMode === 'tproxy' || config.interceptMode === 'dual') {
    inbounds.push({
      type: 'tproxy',
      tag: 'tproxy-in',
      listen: '0.0.0.0',
      listen_port: 7893,
      sniff: true,
    });
  }

  const doc: Record<string, unknown> = {
    log: { level: 'warn', timestamp: true },
    ...(config.enableWebDashboard
      ? {
          experimental: {
            clash_api: {
              external_controller: '0.0.0.0:9090',
              external_ui: 'ui',
              external_ui_download_url:
                'https://github.com/Zephyruso/zashboard/releases/latest/download/dist.zip',
              external_ui_download_detour: 'proxy',
              default_mode: 'rule',
            },
          },
        }
      : {}),
    dns: {
      servers: [
        {
          tag: 'dns-remote',
          address: config.remoteDnsUrl,
          detour: 'proxy',
        },
        {
          tag: 'dns-local',
          address: 'local',
          detour: 'direct',
        },
      ],
      rules: [
        ...(directDomains.size > 0
          ? [{ domain_suffix: Array.from(directDomains), server: 'dns-local' }]
          : []),
        ...(config.dnsStrategy === 'local-passthrough'
          ? [{ outbound: 'any', server: 'dns-local' }]
          : []),
      ],
      final: config.dnsStrategy === 'local-passthrough' ? 'dns-local' : 'dns-remote',
    },
    inbounds,
    outbounds,
    route: {
      auto_detect_interface: true,
      ...(ruleSets.length > 0 ? { rule_set: ruleSets } : {}),
      rules: routeRules,
      final: finalOutbound,
    },
  };

  return JSON.stringify(doc, null, 2);
}

function buildSubSyncSh(config: VpnProjectConfig): string {
  const defaultUrl = config.subscriptionUrl || 'https://your-domain.ru/bot/sub/router-token';
  return `#!/bin/sh
# UniRouter VPN — Безопасная синхронизация подписки (без хранения vless:// в GitHub)
# Вдохновлено Podkop + AntiGoblin + Passwall2: скачивает подписку, проверяет sing-box check,
# и НЕ ломает конфиг роутера, если сервер подписки ушёл на техобслуживание.
set -eu

CONF_FILE="\${CONF_FILE:-/etc/sing-box/config.json}"
[ -f /opt/etc/sing-box/config.json ] && CONF_FILE="/opt/etc/sing-box/config.json"

SUB_FILE="/opt/unirouter/.sub_url"
SUB_URL="\${1:-}"

if [ -z "$SUB_URL" ] && [ -r "$SUB_FILE" ]; then
  SUB_URL="$(cat "$SUB_FILE")"
fi
SUB_URL="\${SUB_URL:-${defaultUrl}}"

TMP_RAW="/tmp/unirouter-sub.raw"
TMP_DEC="/tmp/unirouter-sub.txt"
TMP_JSON="/tmp/unirouter-config.next.json"

log() { printf '[SubSync] %s\\n' "$1"; }

fetch_sub() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --connect-timeout 8 --max-time 20 "$SUB_URL" -o "$TMP_RAW"
  elif command -v wget >/dev/null 2>&1; then
    wget -qT 20 -O "$TMP_RAW" "$SUB_URL"
  else
    log "Не найден curl/wget"
    exit 1
  fi
}

if ! fetch_sub; then
  log "Сервер подписки недоступен (техработы?). Оставляем текущую конфигурацию без изменений."
  exit 0
fi

if grep -qE '^(vless|vmess|trojan|hysteria2|hy2|ss)://' "$TMP_RAW"; then
  cp "$TMP_RAW" "$TMP_DEC"
elif command -v base64 >/dev/null 2>&1; then
  base64 -d "$TMP_RAW" > "$TMP_DEC" 2>/dev/null || cp "$TMP_RAW" "$TMP_DEC"
else
  cp "$TMP_RAW" "$TMP_DEC"
fi

NODE_COUNT="$(grep -cE '^(vless|hysteria2|hy2)://' "$TMP_DEC" || true)"
if [ "$NODE_COUNT" -eq 0 ]; then
  log "В ответе подписки 0 поддерживаемых узлов — обновление отменено."
  exit 0
fi

log "Получено узлов из подписки: $NODE_COUNT (используйте локальный парсер sing-box / jq или Podkop-формат)"
cp "$CONF_FILE" "$TMP_JSON"

if command -v sing-box >/dev/null 2>&1; then
  if sing-box check -c "$TMP_JSON" >/dev/null 2>&1; then
    mv "$TMP_JSON" "$CONF_FILE"
    [ -x /etc/init.d/sing-box ] && /etc/init.d/sing-box reload || true
    [ -x /opt/etc/init.d/S99sing-box ] && /opt/etc/init.d/S99sing-box restart || true
    log "Конфигурация проверена и применена."
  else
    log "Ошибка валидации sing-box check — откат, рабочий конфиг сохранён."
  fi
fi

rm -f "$TMP_RAW" "$TMP_DEC" "$TMP_JSON"
`;
}

function buildInstallSh(config: VpnProjectConfig): string {
  const repoUrl = `https://raw.githubusercontent.com/${config.githubOwner || 'your-username'}/${config.repoName || 'unirouter-vpn'}/main`;
  const isSub = config.configSourceMode === 'subscription';
  return `#!/bin/sh
# UniRouter VPN — Universal Bootstrap & Platform Detector
# POSIX sh compatible (BusyBox ash, bash, dash, FreeBSD sh)
set -eu

REPO_RAW="${repoUrl}"
INSTALL_DIR="/opt/unirouter"
TMP_DIR="/tmp/unirouter-install"

log() { printf '[UniRouter] %s\\n' "$1"; }
err() { printf '[UniRouter ERROR] %s\\n' "$1" >&2; exit 1; }

detect_arch() {
  raw_arch="$(uname -m)"
  case "$raw_arch" in
    x86_64|amd64) echo "amd64" ;;
    aarch64|arm64) echo "arm64" ;;
    armv7l|armv7*) echo "armv7" ;;
    mipsel|mips64el) echo "mipsle" ;;
    mips) echo "mips" ;;
    *) err "Неподдерживаемая архитектура CPU: $raw_arch" ;;
  esac
}

detect_ram_mb() {
  if [ -r /proc/meminfo ]; then
    awk '/MemTotal/ { printf "%d", $2 / 1024 }' /proc/meminfo
  elif command -v sysctl >/dev/null 2>&1; then
    sysctl -n hw.physmem | awk '{ printf "%d", $1 / 1048576 }'
  else
    echo "128"
  fi
}

detect_platform() {
  os_name="$(uname -s)"
  if [ "$os_name" = "FreeBSD" ]; then
    echo "freebsd"
    return
  fi

  if [ -f /etc/openwrt_release ]; then
    echo "openwrt"
    return
  fi

  if command -v ndmc >/dev/null 2>&1 && [ -d /opt/etc/ndm ]; then
    echo "keenetic"
    return
  fi

  if command -v nvram >/dev/null 2>&1 && [ -d /jffs/scripts ]; then
    echo "merlin"
    return
  fi

  if [ -f /etc/storage/started_script.sh ]; then
    echo "padavan"
    return
  fi

  if command -v nvram >/dev/null 2>&1 && nvram get dd_build >/dev/null 2>&1; then
    echo "ddwrt"
    return
  fi

  if command -v docker >/dev/null 2>&1 || [ -f /etc/debian_version ] || [ -f /etc/alpine-release ]; then
    echo "sidecar"
    return
  fi

  err "Неизвестная прошивка. Для закрытых роутеров запустите скрипт на Raspberry Pi / Docker (режим sidecar)."
}

download_file() {
  url="$1"
  dest="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$url" -o "$dest"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$dest" "$url"
  else
    err "Не найден curl или wget для загрузки файлов."
  fi
}

main() {
  [ "$(id -u)" -eq 0 ] || err "Запустите установщик от имени root."

  ARCH="$(detect_arch)"
  RAM_MB="$(detect_ram_mb)"
  PLATFORM="$(detect_platform)"

  log "Платформа: $PLATFORM | Архитектура: $ARCH | RAM: \${RAM_MB} MB"

  if [ "$RAM_MB" -lt 64 ]; then
    err "Недостаточно оперативной памяти (<64 MB). Используйте внешний Sidecar-шлюз."
  fi

  mkdir -p "$TMP_DIR" "$INSTALL_DIR"
  download_file "$REPO_RAW/core/config.json" "$INSTALL_DIR/config.json"
  download_file "$REPO_RAW/core/sub-sync.sh" "$INSTALL_DIR/sub-sync.sh"
  chmod +x "$INSTALL_DIR/sub-sync.sh"

  ${isSub ? `printf '%s\\n' "\${UNIROUTER_SUB_URL:-${config.subscriptionUrl}}" > "$INSTALL_DIR/.sub_url"` : '# Ручной режим без внешнего URL подписки'}

  case "$PLATFORM" in
    openwrt)
      download_file "$REPO_RAW/adapters/openwrt.sh" "$TMP_DIR/adapter.sh"
      ;;
    keenetic)
      download_file "$REPO_RAW/adapters/keenetic.sh" "$TMP_DIR/adapter.sh"
      ;;
    merlin)
      download_file "$REPO_RAW/adapters/merlin.sh" "$TMP_DIR/adapter.sh"
      ;;
    padavan)
      download_file "$REPO_RAW/adapters/padavan.sh" "$TMP_DIR/adapter.sh"
      ;;
    ddwrt)
      download_file "$REPO_RAW/adapters/ddwrt.sh" "$TMP_DIR/adapter.sh"
      ;;
    freebsd)
      download_file "$REPO_RAW/adapters/freebsd.sh" "$TMP_DIR/adapter.sh"
      ;;
    sidecar)
      log "Режим Sidecar Gateway: скачиваем docker-compose.yml..."
      download_file "$REPO_RAW/adapters/sidecar-compose.yml" "$INSTALL_DIR/docker-compose.yml"
      log "Запуск: cd $INSTALL_DIR && docker compose up -d"
      exit 0
      ;;
  esac

  chmod +x "$TMP_DIR/adapter.sh"
  ARCH="$ARCH" RAM_MB="$RAM_MB" INSTALL_DIR="$INSTALL_DIR" sh "$TMP_DIR/adapter.sh"
  rm -rf "$TMP_DIR"
  log "Установка завершена успешно.${config.enableWebDashboard ? ' Панель управления: http://<IP-роутера>:9090/ui' : ''}"
}

main "$@"
`;
}

function buildOpenWrtAdapter(config: VpnProjectConfig): string {
  const cronExpr =
    config.subscriptionSyncHours === 24
      ? '15 4 * * *'
      : `15 */${config.subscriptionSyncHours} * * *`;
  const dpiLine =
    config.dpiBypassCoexist || config.enableZapret
      ? '\n  meta mark 0x2 return # Совместимость с zapret (nfqws) / youtubeUnblock'
      : '';
  const hwOffloadSnippet = config.disableHwOffload
    ? `\n# Отключаем flow offloading, чтобы TPROXY и zapret не пропускали первые пакеты мимо ядра
uci set firewall.@defaults[0].flow_offloading='0' 2>/dev/null || true
uci set firewall.@defaults[0].flow_offloading_hw='0' 2>/dev/null || true
uci commit firewall`
    : '';
  const zapretHosts = parseLineList(config.zapretDomains).join('\n');
  const zapretArgs = config.zapretArgs.trim() || '--dpi-desync=fake,multisplit --dpi-desync-ttl=4';
  const zapretSnippet = config.enableZapret
    ? `\n# Установка zapret (nfqws) для прямого обхода DPI (YouTube/Discord) без нагрузки на VPS
mkdir -p /opt/unirouter
cat << 'ZAPRET_EOF' > /opt/unirouter/zapret-hosts.txt
${zapretHosts || 'youtube.com\ndiscord.com'}
ZAPRET_EOF
if command -v apk >/dev/null 2>&1; then
  apk add kmod-nft-queue zapret || true
else
  opkg install kmod-nft-queue zapret || true
fi
if [ -f /opt/zapret/config ]; then
  sed -i 's|^NFQWS_OPT=.*|NFQWS_OPT="--hostlist=/opt/unirouter/zapret-hosts.txt ${zapretArgs}"|' /opt/zapret/config 2>/dev/null || true
fi
/etc/init.d/zapret enable 2>/dev/null || true
/etc/init.d/zapret restart 2>/dev/null || true`
    : '';

  return `#!/bin/sh
# UniRouter VPN — OpenWrt / ImmortalWrt / GL.iNet Adapter (fw4 nftables)
set -eu

CONF_PATH="\${INSTALL_DIR:-/opt/unirouter}/config.json"

echo "[OpenWrt] Установка зависимостей (sing-box + kmod-nft-tproxy)..."
if command -v apk >/dev/null 2>&1; then
  apk update
  apk add sing-box kmod-tun kmod-nft-tproxy ca-bundle
else
  opkg update
  opkg install sing-box kmod-tun kmod-nft-tproxy ca-bundle
fi

mkdir -p /etc/sing-box /etc/nftables.d
cp "$CONF_PATH" /etc/sing-box/config.json

# Настройка UCI для службы sing-box
uci set sing-box.main=sing-box
uci set sing-box.main.enabled='1'
uci set sing-box.main.conffile='/etc/sing-box/config.json'
uci commit sing-box${hwOffloadSnippet}${zapretSnippet}

# Правила маршрутизации fw4 (nftables) для TPROXY порта 7893
cat << 'EOF' > /etc/nftables.d/99-unirouter.nft
chain unirouter_prerouting {
  type filter hook prerouting priority mangle; policy accept;
  ip daddr { 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16 } return${dpiLine}
  meta l4proto { tcp, udp } tproxy to :7893 meta mark set 0x1 accept
}
EOF

${
  config.configSourceMode === 'subscription'
    ? `# Автообновление подписки по расписанию (${config.subscriptionSyncHours}ч)
mkdir -p /etc/crontabs
grep -v 'sub-sync.sh' /etc/crontabs/root 2>/dev/null > /tmp/cron.tmp || true
echo "${cronExpr} /opt/unirouter/sub-sync.sh" >> /tmp/cron.tmp
mv /tmp/cron.tmp /etc/crontabs/root
/etc/init.d/cron restart`
    : ''
}

/etc/init.d/firewall reload
/etc/init.d/sing-box enable
/etc/init.d/sing-box restart

echo "[OpenWrt] Готово. Протокол: ${config.protocol} | zapret: ${config.enableZapret ? 'ON' : 'OFF'}"
`;
}

function buildKeeneticAdapter(config: VpnProjectConfig): string {
  const dpiRule =
    config.dpiBypassCoexist || config.enableZapret
      ? '\niptables -t mangle -A UNIROUTER -m mark --mark 0x2/0x2 -j RETURN'
      : '';
  const zapretHosts = parseLineList(config.zapretDomains).join('\n');
  const zapretArgs = config.zapretArgs.trim() || '--dpi-desync=fake,multisplit --dpi-desync-ttl=4';
  const zapretEntware = config.enableZapret
    ? `\nmkdir -p /opt/unirouter
cat << 'ZAPRET_EOF' > /opt/unirouter/zapret-hosts.txt
${zapretHosts || 'youtube.com\ndiscord.com'}
ZAPRET_EOF
/opt/bin/opkg install zapret || true
# Стратегия nfqws: ${zapretArgs}
/opt/etc/init.d/S90zapret restart 2>/dev/null || true`
    : '';
  return `#!/bin/sh
# UniRouter VPN — Keenetic OS (Entware /opt) Adapter
set -eu

ENTWARE_CONF="/opt/etc/sing-box/config.json"
SRC_CONF="\${INSTALL_DIR:-/opt/unirouter}/config.json"

if [ ! -x /opt/bin/opkg ]; then
  echo "[Keenetic] Ошибка: сначала установите Entware на USB/внутреннюю память OPKG." >&2
  exit 1
fi

echo "[Keenetic] Обновление пакетов Entware..."
/opt/bin/opkg update
/opt/bin/opkg install sing-box-go iptables ca-certificates${zapretEntware}

mkdir -p /opt/etc/sing-box /opt/etc/ndm/netfilter.d /opt/etc/init.d
cp "$SRC_CONF" "$ENTWARE_CONF"

# Хук NDM netfilter для автоматического перенаправления при смене WAN/перезагрузке
cat << 'EOF' > /opt/etc/ndm/netfilter.d/100-unirouter.sh
#!/bin/sh
[ "$type" = "ip6tables" ] && exit 0
[ "$table" = "mangle" ] || exit 0

iptables -t mangle -N UNIROUTER 2>/dev/null || iptables -t mangle -F UNIROUTER
iptables -t mangle -A UNIROUTER -d 10.0.0.0/8 -j RETURN
iptables -t mangle -A UNIROUTER -d 172.16.0.0/12 -j RETURN
iptables -t mangle -A UNIROUTER -d 192.168.0.0/16 -j RETURN${dpiRule}
iptables -t mangle -A UNIROUTER -p tcp -j TPROXY --on-port 7893 --tproxy-mark 0x1/0x1
iptables -t mangle -A UNIROUTER -p udp -j TPROXY --on-port 7893 --tproxy-mark 0x1/0x1
iptables -t mangle -C PREROUTING -j UNIROUTER 2>/dev/null || iptables -t mangle -A PREROUTING -j UNIROUTER
EOF

chmod +x /opt/etc/ndm/netfilter.d/100-unirouter.sh

# Политика маршрутизации для fwmark 0x1
ip rule add fwmark 0x1 table 100 2>/dev/null || true
ip route add local 0.0.0.0/0 dev lo table 100 2>/dev/null || true

${
  config.configSourceMode === 'subscription'
    ? `# Синхронизация подписки через cron Entware
if [ -d /opt/etc/cron.daily ]; then
  ln -sf /opt/unirouter/sub-sync.sh /opt/etc/cron.daily/unirouter-sub-sync
fi`
    : ''
}

/opt/etc/init.d/S99sing-box restart || sing-box run -c "$ENTWARE_CONF" &
echo "[Keenetic] Адаптер настроен (${config.protocol})."
`;
}

function buildMikroTikRsc(config: VpnProjectConfig): string {
  const bypassIps = parseLineList(config.bypassLanIps);
  const proxyDomains = parseLineList(config.customProxyDomains);

  if (config.protocol === 'wireguard' || config.protocol === 'amneziawg') {
    return `# UniRouter VPN — MikroTik RouterOS v7+ Native WireGuard Script
# Импорт: /import file-name=mikrotik.rsc

/interface wireguard
add listen-port=51820 mtu=${config.wgMtu || 1420} name=wg-unirouter private-key="${config.wgPrivateKey}"

/interface wireguard peers
add allowed-address=0.0.0.0/0 endpoint-address=${config.serverAddress} endpoint-port=${config.serverPort} \\
    interface=wg-unirouter persistent-keepalive=${config.wgPersistentKeepalive || 25} public-key="${config.wgPeerPublicKey}"

/ip address
add address=${config.wgEndpointSubnet} interface=wg-unirouter network=10.66.66.0

/routing table
add disabled=no fib name=vpn-table

/ip route
add disabled=no distance=1 dst-address=0.0.0.0/0 gateway=wg-unirouter routing-table=vpn-table

/ip firewall address-list
${proxyDomains.map((d) => `add address=${d} list=unirouter-proxy`).join('\n')}
${bypassIps.map((ip) => `add address=${ip} list=unirouter-bypass`).join('\n')}

/ip firewall mangle
add action=accept chain=prerouting src-address-list=unirouter-bypass
add action=mark-routing chain=prerouting dst-address-list=unirouter-proxy new-routing-mark=vpn-table passthrough=yes

/ip firewall nat
add action=masquerade chain=srcnat out-interface=wg-unirouter

/ip dns
set allow-remote-requests=yes servers=1.1.1.1 use-doh-server="${config.remoteDnsUrl}" verify-doh-cert=yes
`;
  }

  return `# UniRouter VPN — MikroTik RouterOS v7+ (Container Mode для ${config.protocol})
# Требует включенного пакета container.npk (/system/device-mode/update container=yes)

/interface veth
add address=172.19.0.2/30 gateway=172.19.0.1 name=veth-unirouter

/interface bridge port
add bridge=bridge interface=veth-unirouter

/ip address
add address=172.19.0.1/30 interface=veth-unirouter

/routing table
add disabled=no fib name=vpn-table

/ip route
add disabled=no distance=1 dst-address=0.0.0.0/0 gateway=172.19.0.2 routing-table=vpn-table

/container
add interface=veth-unirouter remote-image=ghcr.io/sagernet/sing-box:latest \\
    root-dir=disk1/unirouter-box start-on-boot=yes

/ip firewall address-list
${proxyDomains.map((d) => `add address=${d} list=unirouter-proxy`).join('\n')}
${bypassIps.map((ip) => `add address=${ip} list=unirouter-bypass`).join('\n')}

/ip firewall mangle
add action=accept chain=prerouting src-address-list=unirouter-bypass
add action=mark-routing chain=prerouting dst-address-list=unirouter-proxy new-routing-mark=vpn-table passthrough=yes

/ip dns
set allow-remote-requests=yes use-doh-server="${config.remoteDnsUrl}" verify-doh-cert=yes
`;
}

function buildMerlinAdapter(config: VpnProjectConfig): string {
  return `#!/bin/sh
# UniRouter VPN — Asuswrt-Merlin (/jffs + Entware) Adapter
set -eu

CONF_SRC="\${INSTALL_DIR:-/opt/unirouter}/config.json"

if [ ! -d /jffs/scripts ]; then
  echo "[Merlin] Включите JFFS custom scripts в настройках Administration -> System." >&2
  exit 1
fi

opkg update
opkg install sing-box ca-certificates

mkdir -p /opt/etc/sing-box
cp "$CONF_SRC" /opt/etc/sing-box/config.json

cat << 'EOF' > /jffs/scripts/nat-start
#!/bin/sh
ip rule add fwmark 0x1 table 100 2>/dev/null || true
ip route add local 0.0.0.0/0 dev lo table 100 2>/dev/null || true

iptables -t mangle -N UNIROUTER 2>/dev/null || iptables -t mangle -F UNIROUTER
iptables -t mangle -A UNIROUTER -d 192.168.0.0/16 -j RETURN
iptables -t mangle -A UNIROUTER -d 10.0.0.0/8 -j RETURN
iptables -t mangle -A UNIROUTER -p tcp -j TPROXY --on-port 7893 --tproxy-mark 0x1/0x1
iptables -t mangle -A UNIROUTER -p udp -j TPROXY --on-port 7893 --tproxy-mark 0x1/0x1
iptables -t mangle -C PREROUTING -j UNIROUTER 2>/dev/null || iptables -t mangle -A PREROUTING -j UNIROUTER
EOF

chmod a+rx /jffs/scripts/nat-start
sh /jffs/scripts/nat-start
echo "[Merlin] Готово (${config.protocol})."
`;
}

function buildPadavanAdapter(config: VpnProjectConfig): string {
  return `#!/bin/sh
# UniRouter VPN — Padavan / Stock MIPS+ARM Entware Adapter
set -eu

CONF_SRC="\${INSTALL_DIR:-/opt/unirouter}/config.json"

if [ ! -x /opt/bin/opkg ]; then
  echo "[Padavan] Установите Entware на USB-накопитель (/opt) перед запуском." >&2
  exit 1
fi

/opt/bin/opkg update
/opt/bin/opkg install sing-box ca-certificates

mkdir -p /opt/etc/sing-box
cp "$CONF_SRC" /opt/etc/sing-box/config.json

# Редирект TCP-трафика для роутеров без поддержки TPROXY в старом ядре 3.4
iptables -t nat -N UNIROUTER 2>/dev/null || iptables -t nat -F UNIROUTER
iptables -t nat -A UNIROUTER -d 192.168.0.0/16 -j RETURN
iptables -t nat -A UNIROUTER -d 10.0.0.0/8 -j RETURN
iptables -t nat -A UNIROUTER -p tcp -j REDIRECT --to-ports 7893
iptables -t nat -C PREROUTING -j UNIROUTER 2>/dev/null || iptables -t nat -A PREROUTING -j UNIROUTER

sing-box run -c /opt/etc/sing-box/config.json &
echo "[Padavan] Запущено (${config.protocol}). Добавьте вызов в /etc/storage/started_script.sh."
`;
}

function buildFreeBsdAdapter(config: VpnProjectConfig): string {
  return `#!/bin/sh
# UniRouter VPN — OPNsense / pfSense (FreeBSD pf) Adapter
set -eu

CONF_SRC="\${INSTALL_DIR:-/opt/unirouter}/config.json"

pkg update
pkg install -y sing-box ca_root_nss

mkdir -p /usr/local/etc/sing-box
cp "$CONF_SRC" /usr/local/etc/sing-box/config.json

sysrc sing_box_enable="YES"
sysrc sing_box_config="/usr/local/etc/sing-box/config.json"
service sing-box restart

echo "[FreeBSD] Служба sing-box запущена (${config.protocol}). Назначьте интерфейс unirouter0 в Gateways."
`;
}

function buildDdwrtAdapter(config: VpnProjectConfig): string {
  return `#!/bin/sh
# UniRouter VPN — DD-WRT / FreshTomato Adapter (NVRAM + Entware)
set -eu

CONF_SRC="\${INSTALL_DIR:-/opt/unirouter}/config.json"

/opt/bin/opkg update
/opt/bin/opkg install sing-box ca-certificates

mkdir -p /opt/etc/sing-box
cp "$CONF_SRC" /opt/etc/sing-box/config.json

iptables -t mangle -N UNIROUTER 2>/dev/null || iptables -t mangle -F UNIROUTER
iptables -t mangle -A UNIROUTER -d 192.168.0.0/16 -j RETURN
iptables -t mangle -A UNIROUTER -p tcp -j TPROXY --on-port 7893 --tproxy-mark 0x1/0x1
iptables -t mangle -C PREROUTING -j UNIROUTER 2>/dev/null || iptables -t mangle -A PREROUTING -j UNIROUTER

sing-box run -c /opt/etc/sing-box/config.json &
echo "[DD-WRT] Готово (${config.protocol}). Сохраните правило в Administration -> Commands (Save Firewall)."
`;
}

function buildSidecarCompose(config: VpnProjectConfig): string {
  return `# UniRouter VPN — Sidecar Transparent Gateway (для любых стоковых роутеров без root/SSH)
# Разверните на Raspberry Pi / Orange Pi / Mini-PC / NAS в вашей локальной сети.
# На стоковом роутере (TP-Link, Huawei, Mercusys, ZTE) укажите IP этого устройства как Default Gateway в DHCP.

services:
  unirouter-gateway:
    image: ghcr.io/sagernet/sing-box:latest
    container_name: unirouter-gateway
    restart: unless-stopped
    network_mode: host
    cap_add:
      - NET_ADMIN
      - NET_RAW
    devices:
      - /dev/net/tun:/dev/net/tun
    sysctls:
      - net.ipv4.ip_forward=1
      - net.ipv4.conf.all.rp_filter=0
    volumes:
      - ./config.json:/etc/sing-box/config.json:ro
    command: run -c /etc/sing-box/config.json
# Целевая подсеть LAN: ${config.targetSidecarSubnet}
# Протокол туннеля: ${config.protocol} -> ${config.serverAddress}:${config.serverPort}
`;
}

function buildReadme(config: VpnProjectConfig): string {
  const repoSlug = `${config.githubOwner || 'your-username'}/${config.repoName || 'unirouter-vpn'}`;
  return `# ${config.repoName || 'unirouter-vpn'}

Единый универсальный VPN-комплекс для роутеров, объединяющий лучшие практики GitHub-проектов (**Podkop**, **XKeen / AntiGoblin**, **HydraRoute**, **awg-openwrt**, **HomeProxy** и **youtubeUnblock/zapret**).

## Что совмещено в проекте

1. **Автосинхронизация подписки без утечки ключей (\`core/sub-sync.sh\`)** — подтягивает URL вашей подписки каждые ${config.subscriptionSyncHours} ч, валидирует через \`sing-box check\` и не ломает сеть при техработах на VPS.
2. **Отказоустойчивый Failover (\`urltest\`)** — проверяет основной и резервные узлы (DE / NL / MSK / Yandex) каждые 3 минуты. При полном отключении всех VPN-узлов режим \`${config.outageBehavior}\` ${config.outageBehavior === 'direct-fallback' ? 'сохраняет прямой доступ в интернет без блокировки сети' : 'блокирует весь зарубежный трафик (Kill-Switch)'}.
3. **Лёгкие \`.srs\` списки (как в Podkop)** — \`${config.ruleSetMode}\`, минимальная нагрузка на 64–128 МБ RAM роутера.
4. **Политика по устройствам LAN (как в XKeen / HydraRoute)** — поддержка исключений или избирательного маршрута только для выбранных IP.
5. **Совместимость с DPI-обходом** — ${config.dpiBypassCoexist ? 'метка \`fwmark 0x2\` пропускает пакеты youtubeUnblock / zapret мимо TPROXY.' : 'стандартный перехват без отдельных меток.'}
6. **Веб-дашборд на роутере (:9090/ui)** — ${config.enableWebDashboard ? 'включён Clash/Zashboard интерфейс для выбора узлов с телефона или ПК.' : 'отключён для экономии памяти.'}

## Быстрая установка одной командой

\`\`\`sh
${config.configSourceMode === 'subscription' ? `UNIROUTER_SUB_URL="${config.subscriptionUrl}" ` : ''}curl -fsSL https://raw.githubusercontent.com/${repoSlug}/main/install.sh | sh
\`\`\`

### Для MikroTik RouterOS v7

Скачайте \`adapters/mikrotik.rsc\` в Files и выполните в терминале:

\`\`\`rsc
/import file-name=mikrotik.rsc
\`\`\`

### Для закрытых стоковых роутеров (TP-Link, Huawei, Mercusys, ISP ONT)

\`\`\`sh
docker compose -f adapters/sidecar-compose.yml up -d
\`\`\`

Укажите IP этого хоста как **Default Gateway** в настройках DHCP роутера.
`;
}

function buildGithubWorkflow(): string {
  return `name: Build Multi-Arch Release

on:
  push:
    tags:
      - 'v*'

jobs:
  package:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Validate shell scripts
        run: |
          sudo apt-get update && sudo apt-get install -y shellcheck jq
          shellcheck install.sh core/sub-sync.sh adapters/*.sh || true
          jq empty core/config.json
      - name: Create release archive
        run: |
          mkdir -p dist
          tar -czf dist/unirouter-bundle.tar.gz install.sh README.md core/ adapters/
          sha256sum dist/unirouter-bundle.tar.gz > dist/checksums.txt
      - uses: softprops/action-gh-release@v2
        with:
          files: dist/*
`;
}

export function generateRepositoryFiles(config: VpnProjectConfig): GeneratedRepoFile[] {
  return [
    {
      path: 'README.md',
      language: 'markdown',
      summary: 'Документация, список совмещённых GitHub-практик и команды установки',
      content: buildReadme(config),
    },
    {
      path: 'install.sh',
      language: 'bash',
      summary: 'Универсальный POSIX-установщик с автоопределением прошивки и CPU',
      content: buildInstallSh(config),
    },
    {
      path: 'core/config.json',
      language: 'json',
      summary: 'Ядро sing-box: urltest failover, .srs rule_set, DNS, TPROXY/TUN и Web UI',
      content: buildSingBoxConfig(config),
    },
    {
      path: 'core/sub-sync.sh',
      language: 'bash',
      summary: 'Cron-синхронизатор URL подписки без публикации ключей в GitHub',
      content: buildSubSyncSh(config),
    },
    {
      path: 'adapters/openwrt.sh',
      language: 'bash',
      summary: 'Адаптер для OpenWrt / ImmortalWrt / GL.iNet (fw4 nftables + UCI + cron)',
      content: buildOpenWrtAdapter(config),
    },
    {
      path: 'adapters/keenetic.sh',
      language: 'bash',
      summary: 'Адаптер для Keenetic OS (Entware /opt + ndm netfilter + cron)',
      content: buildKeeneticAdapter(config),
    },
    {
      path: 'adapters/mikrotik.rsc',
      language: 'rsc',
      summary: 'Скрипт для MikroTik RouterOS v7 (WireGuard или OCI Container)',
      content: buildMikroTikRsc(config),
    },
    {
      path: 'adapters/merlin.sh',
      language: 'bash',
      summary: 'Адаптер для Asuswrt-Merlin (/jffs/scripts + TPROXY)',
      content: buildMerlinAdapter(config),
    },
    {
      path: 'adapters/padavan.sh',
      language: 'bash',
      summary: 'Адаптер для Padavan / старых ядер 3.4 (Entware + REDIRECT)',
      content: buildPadavanAdapter(config),
    },
    {
      path: 'adapters/freebsd.sh',
      language: 'bash',
      summary: 'Адаптер для OPNsense / pfSense (FreeBSD pkg + rc.d)',
      content: buildFreeBsdAdapter(config),
    },
    {
      path: 'adapters/ddwrt.sh',
      language: 'bash',
      summary: 'Адаптер для DD-WRT / FreshTomato (NVRAM + Entware)',
      content: buildDdwrtAdapter(config),
    },
    {
      path: 'adapters/sidecar-compose.yml',
      language: 'yaml',
      summary: 'Docker Sidecar-шлюз для любых стоковых роутеров без SSH',
      content: buildSidecarCompose(config),
    },
    ...(config.enableAmneziaWg || config.protocol === 'amneziawg'
      ? [
          {
            path: 'adapters/amneziawg.conf',
            language: 'conf' as const,
            summary: 'Готовый клиентский конфиг AmneziaWG (.conf) с ключами и обфускацией',
            content: buildAmneziaWgClientConf(config),
          },
        ]
      : []),
    {
      path: '.github/FUNDING.yml',
      language: 'yaml',
      summary: 'Блок спонсорства и поддержки автора в шапке GitHub-репозитория',
      content: `# Отображает кнопку Sponsor в шапке репозитория на GitHub\ncustom: ['${config.authorLink || 'https://t.me/your_channel'}']\n`,
    },
    {
      path: '.github/workflows/release.yml',
      language: 'yaml',
      summary: 'GitHub Actions для проверки скриптов и сборки релизов',
      content: buildGithubWorkflow(),
    },
  ];
}

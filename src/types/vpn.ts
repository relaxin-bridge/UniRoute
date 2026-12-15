export type StudioSection = 'tweaks' | 'connection' | 'dpi-awg' | 'routers' | 'logs';

export type PlatformCategory = 'linux-native' | 'entware' | 'vendor-cli' | 'bsd' | 'sidecar';

export type SupportTier = 'native' | 'entware' | 'container' | 'sidecar';

export type VpnProtocol = 'vless-reality' | 'amneziawg' | 'wireguard' | 'hysteria2';

export type RoutingMode = 'split-domains' | 'global-except-local' | 'subnet-list';

export type DnsStrategy = 'remote-doh' | 'fakeip' | 'local-passthrough';

export type ConfigSourceMode = 'subscription' | 'manual';

export type OutageBehavior = 'direct-fallback' | 'killswitch-block';

export type RuleSetMode = 'remote-srs' | 'embedded-domains';

export type InterceptMode = 'tproxy' | 'tun' | 'dual';

export type PbrDeviceScope = 'all-lan' | 'selected-ips';

export type ZapretPresetId = 'alt-youtube-discord' | 'discord-only' | 'russia-general' | 'custom';

export type ConsoleActionId =
  | 'check-node'
  | 'check-sub'
  | 'test-ssh'
  | 'detect-router'
  | 'apply-zapret'
  | 'deploy-router'
  | 'restart-vpn';

export interface LogEntry {
  id: string;
  ts: string;
  level: 'info' | 'ok' | 'warn' | 'err' | 'cmd';
  source: string;
  message: string;
}

export interface PendingConfirmation {
  title: string;
  description: string;
  commandPreview: string;
  confirmLabel?: string;
  requiresSsh?: boolean;
  onConfirm: (sshOverride?: { host: string; port: number; user: string }) => void | Promise<void>;
}

export interface RouterPlatform {
  id: string;
  name: string;
  family: string;
  category: PlatformCategory;
  supportTier: SupportTier;
  architectures: string[];
  minRamMb: number;
  minFlashMb: number;
  firewallBackend: string;
  packageManager: string;
  adapterFile: string;
  detectionSignature: string;
  supportedProtocols: VpnProtocol[];
  notes: string;
  popularModels: string[];
}

export interface SplitPreset {
  id: string;
  label: string;
  description: string;
  domains: string[];
  geositeTags: string[];
  srsUrl: string;
}

export interface ZapretPreset {
  id: ZapretPresetId;
  label: string;
  description: string;
  args: string;
}

export interface VpnProjectConfig {
  repoName: string;
  githubOwner: string;
  targetPlatformId: string;
  // Router SSH Deployment
  routerSshHost: string;
  routerSshPort: number;
  routerSshUser: string;
  // Source & Failover
  configSourceMode: ConfigSourceMode;
  subscriptionUrl: string;
  subscriptionSyncHours: 6 | 12 | 24;
  backupServersRaw: string;
  enableUrlTestFailover: boolean;
  outageBehavior: OutageBehavior;
  // Protocol
  protocol: VpnProtocol;
  serverAddress: string;
  serverPort: number;
  // VLESS Reality
  vlessUuid: string;
  realitySni: string;
  realityPublicKey: string;
  realityShortId: string;
  // WireGuard / AmneziaWG
  wgPrivateKey: string;
  wgPeerPublicKey: string;
  wgPresharedKey: string;
  wgEndpointSubnet: string;
  wgDns: string;
  wgMtu: number;
  wgAllowedIps: string;
  wgPersistentKeepalive: number;
  awgJc: number;
  awgJmin: number;
  awgJmax: number;
  awgS1: number;
  awgS2: number;
  awgH1: number;
  awgH2: number;
  awgH3: number;
  awgH4: number;
  awgI1: string;
  awgI2: string;
  awgI3: string;
  awgI4: string;
  awgI5: string;
  // Hysteria2
  hy2Password: string;
  hy2UpMbps: number;
  hy2DownMbps: number;
  // Routing, RuleSets, Engine, Zapret & DNS
  routingMode: RoutingMode;
  ruleSetMode: RuleSetMode;
  interceptMode: InterceptMode;
  dnsStrategy: DnsStrategy;
  remoteDnsUrl: string;
  enabledPresets: string[];
  customProxyDomains: string;
  directBypassSubnets: string;
  bypassLanIps: string;
  pbrDeviceScope: PbrDeviceScope;
  selectedDeviceIps: string;
  enableKillSwitch: boolean;
  enableWebDashboard: boolean;
  enableAmneziaWg: boolean;
  enableZapret: boolean;
  zapretPreset: ZapretPresetId;
  zapretArgs: string;
  zapretDomains: string;
  dpiBypassCoexist: boolean;
  blockQuic: boolean;
  disableHwOffload: boolean;
  targetSidecarSubnet: string;
  // Author & Sponsor Footer
  authorName: string;
  authorLink: string;
  authorSupportLabel: string;
}

export interface GeneratedRepoFile {
  path: string;
  language: 'markdown' | 'bash' | 'json' | 'yaml' | 'rsc' | 'conf';
  summary: string;
  content: string;
}

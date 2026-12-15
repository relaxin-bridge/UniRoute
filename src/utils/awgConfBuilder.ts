import { VpnProjectConfig } from '../types/vpn';
import { derivePublicKey, isValidWgKey } from './wireguardCrypto';

export function buildAmneziaWgClientConf(config: VpnProjectConfig): string {
  const lines: string[] = [
    '[Interface]',
    `PrivateKey = ${config.wgPrivateKey.trim()}`,
    `Address = ${config.wgEndpointSubnet.trim()}`,
  ];

  if (config.wgDns.trim()) {
    lines.push(`DNS = ${config.wgDns.trim()}`);
  }

  lines.push(
    `MTU = ${config.wgMtu}`,
    `Jc = ${config.awgJc}`,
    `Jmin = ${config.awgJmin}`,
    `Jmax = ${config.awgJmax}`
  );

  if (config.awgS1 > 0 || config.awgS2 > 0) {
    lines.push(`S1 = ${config.awgS1}`, `S2 = ${config.awgS2}`);
  }

  lines.push(
    `H1 = ${config.awgH1}`,
    `H2 = ${config.awgH2}`,
    `H3 = ${config.awgH3}`,
    `H4 = ${config.awgH4}`
  );

  const cpsTags: Array<[string, string]> = [
    ['I1', config.awgI1],
    ['I2', config.awgI2],
    ['I3', config.awgI3],
    ['I4', config.awgI4],
    ['I5', config.awgI5],
  ];

  for (const [label, val] of cpsTags) {
    if (val.trim()) {
      lines.push(`${label} = ${val.trim()}`);
    }
  }

  lines.push('', '[Peer]', `PublicKey = ${config.wgPeerPublicKey.trim()}`);

  if (config.wgPresharedKey.trim()) {
    lines.push(`PresharedKey = ${config.wgPresharedKey.trim()}`);
  }

  lines.push(
    `AllowedIPs = ${config.wgAllowedIps.trim() || '0.0.0.0/0'}`,
    `Endpoint = ${config.serverAddress.trim()}:${config.serverPort}`
  );

  if (config.wgPersistentKeepalive > 0) {
    lines.push(`PersistentKeepalive = ${config.wgPersistentKeepalive}`);
  }

  return `${lines.join('\n')}\n`;
}

export function buildAmneziaWgServerPeer(config: VpnProjectConfig): string {
  const clientPub = derivePublicKey(config.wgPrivateKey) || '<Укажите валидный PrivateKey клиента>';
  const clientIp = config.wgEndpointSubnet.split(',')[0].trim();
  const lines = [
    '# Добавьте этот блок в /etc/amnezia/amneziawg/awg0.conf на сервере',
    '[Peer]',
    `PublicKey = ${clientPub}`,
  ];
  if (config.wgPresharedKey.trim()) {
    lines.push(`PresharedKey = ${config.wgPresharedKey.trim()}`);
  }
  lines.push(`AllowedIPs = ${clientIp}`);
  return `${lines.join('\n')}\n`;
}

export function validateAwgConfig(config: VpnProjectConfig): string[] {
  const issues: string[] = [];

  if (!isValidWgKey(config.wgPrivateKey)) {
    issues.push('PrivateKey клиента должен быть валидным 32-байтным Base64-ключом (44 символа).');
  }
  if (!isValidWgKey(config.wgPeerPublicKey)) {
    issues.push('PublicKey сервера должен быть валидным 32-байтным Base64-ключом (44 символа).');
  }
  if (config.wgPresharedKey.trim() && !isValidWgKey(config.wgPresharedKey)) {
    issues.push('PresharedKey должен быть валидным 32-байтным Base64-ключом или пустым.');
  }
  if (config.awgJc < 0 || config.awgJc > 128) {
    issues.push('Jc должен быть в диапазоне от 0 до 128.');
  }
  if (config.awgJmin >= config.awgJmax || config.awgJmax > 1280) {
    issues.push('Должно выполняться условие: Jmin < Jmax <= 1280.');
  }
  if (config.awgS1 < 0 || config.awgS1 > 1132 || config.awgS2 < 0 || config.awgS2 > 1132) {
    issues.push('S1 и S2 должны находиться в диапазоне 0..1132.');
  }
  if ((config.awgS1 > 0 || config.awgS2 > 0) && config.awgS1 + 56 === config.awgS2) {
    issues.push('Запрещено S1 + 56 = S2 — пакеты рукопожатия совпадут по длине, AmneziaWG отклонит конфиг.');
  }
  const headers = [config.awgH1, config.awgH2, config.awgH3, config.awgH4];
  if (new Set(headers).size !== 4 || headers.some((h) => h < 1)) {
    issues.push('Заголовки H1, H2, H3 и H4 должны быть >= 1 (1..4 для AWG 1.5/WARP или уникальные случайные числа).');
  }
  if (config.wgMtu < 1200 || config.wgMtu > 1500) {
    issues.push('Рекомендуемый MTU для роутера с AmneziaWG: от 1200 до 1500 (оптимально 1280–1360).');
  }

  const cpsList = [config.awgI1, config.awgI2, config.awgI3, config.awgI4, config.awgI5];
  for (let i = 0; i < cpsList.length; i++) {
    const tag = cpsList[i].trim();
    if (tag && !/<[brct][0-9a-fA-Fx\s]*>/.test(tag)) {
      issues.push(`I${i + 1} должен содержать валидные CPS-теги AmneziaWG 1.5 (например, <b 0x...>, <r 64>, <c>, <t>).`);
    }
  }

  return issues;
}

export function parseAwgConfText(raw: string): Partial<VpnProjectConfig> {
  const patch: Partial<VpnProjectConfig> = {
    awgS1: 0,
    awgS2: 0,
    awgI1: '',
    awgI2: '',
    awgI3: '',
    awgI4: '',
    awgI5: '',
    wgPresharedKey: '',
  };
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#') || clean.startsWith('[')) continue;
    const eqIndex = clean.indexOf('=');
    if (eqIndex === -1) continue;

    const key = clean.slice(0, eqIndex).trim().toLowerCase();
    const val = clean.slice(eqIndex + 1).trim();

    switch (key) {
      case 'privatekey':
        patch.wgPrivateKey = val;
        break;
      case 'address':
        patch.wgEndpointSubnet = val;
        break;
      case 'dns':
        patch.wgDns = val;
        break;
      case 'mtu':
        if (Number(val)) patch.wgMtu = Number(val);
        break;
      case 'jc':
        if (!Number.isNaN(Number(val))) patch.awgJc = Number(val);
        break;
      case 'jmin':
        if (!Number.isNaN(Number(val))) patch.awgJmin = Number(val);
        break;
      case 'jmax':
        if (!Number.isNaN(Number(val))) patch.awgJmax = Number(val);
        break;
      case 's1':
        if (!Number.isNaN(Number(val))) patch.awgS1 = Number(val);
        break;
      case 's2':
        if (!Number.isNaN(Number(val))) patch.awgS2 = Number(val);
        break;
      case 'h1':
        if (!Number.isNaN(Number(val))) patch.awgH1 = Number(val);
        break;
      case 'h2':
        if (!Number.isNaN(Number(val))) patch.awgH2 = Number(val);
        break;
      case 'h3':
        if (!Number.isNaN(Number(val))) patch.awgH3 = Number(val);
        break;
      case 'h4':
        if (!Number.isNaN(Number(val))) patch.awgH4 = Number(val);
        break;
      case 'i1':
        patch.awgI1 = val;
        break;
      case 'i2':
        patch.awgI2 = val;
        break;
      case 'i3':
        patch.awgI3 = val;
        break;
      case 'i4':
        patch.awgI4 = val;
        break;
      case 'i5':
        patch.awgI5 = val;
        break;
      case 'publickey':
        patch.wgPeerPublicKey = val;
        break;
      case 'presharedkey':
        patch.wgPresharedKey = val;
        break;
      case 'allowedips':
        patch.wgAllowedIps = val;
        break;
      case 'persistentkeepalive':
        if (!Number.isNaN(Number(val))) patch.wgPersistentKeepalive = Number(val);
        break;
      case 'endpoint': {
        const lastColon = val.lastIndexOf(':');
        if (lastColon > 0) {
          patch.serverAddress = val.slice(0, lastColon).replace(/^\[|\]$/g, '');
          const portNum = Number(val.slice(lastColon + 1));
          if (portNum) patch.serverPort = portNum;
        }
        break;
      }
    }
  }

  return patch;
}

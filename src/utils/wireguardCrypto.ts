// Pure TypeScript RFC 7748 Curve25519 (X25519) key generation for WireGuard / AmneziaWG

const P = (1n << 255n) - 19n;
const A24 = 121665n;

function mod(x: bigint): bigint {
  const r = x % P;
  return r >= 0n ? r : r + P;
}

function modPow(base: bigint, exp: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) {
      result = mod(result * b);
    }
    b = mod(b * b);
    e >>= 1n;
  }
  return result;
}

function decodeLittleEndian(bytes: Uint8Array): bigint {
  let result = 0n;
  for (let i = 0; i < 32; i++) {
    result += BigInt(bytes[i]) << (8n * BigInt(i));
  }
  return result;
}

function encodeLittleEndian(value: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let v = mod(value);
  for (let i = 0; i < 32; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function clampScalar(bytes: Uint8Array): Uint8Array {
  const clamped = new Uint8Array(bytes);
  clamped[0] &= 248;
  clamped[31] &= 127;
  clamped[31] |= 64;
  return clamped;
}

function x25519(scalarBytes: Uint8Array, uBytes: Uint8Array): Uint8Array {
  const k = decodeLittleEndian(clampScalar(scalarBytes));
  const uMasked = new Uint8Array(uBytes);
  uMasked[31] &= 127;
  const x1 = decodeLittleEndian(uMasked);

  let x2 = 1n;
  let z2 = 0n;
  let x3 = x1;
  let z3 = 1n;
  let swap = 0n;

  for (let t = 254; t >= 0; t--) {
    const kt = (k >> BigInt(t)) & 1n;
    swap ^= kt;
    if (swap === 1n) {
      [x2, x3] = [x3, x2];
      [z2, z3] = [z3, z2];
    }
    swap = kt;

    const A = mod(x2 + z2);
    const AA = mod(A * A);
    const B = mod(x2 - z2);
    const BB = mod(B * B);
    const E = mod(AA - BB);
    const C = mod(x3 + z3);
    const D = mod(x3 - z3);
    const DA = mod(D * A);
    const CB = mod(C * B);

    const daPlusCb = mod(DA + CB);
    const daMinusCb = mod(DA - CB);

    x3 = mod(daPlusCb * daPlusCb);
    z3 = mod(x1 * mod(daMinusCb * daMinusCb));
    x2 = mod(AA * BB);
    z2 = mod(E * mod(AA + mod(A24 * E)));
  }

  if (swap === 1n) {
    [x2, x3] = [x3, x2];
    [z2, z3] = [z3, z2];
  }

  const invZ2 = modPow(z2, P - 2n);
  return encodeLittleEndian(mod(x2 * invZ2));
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64.trim());
    if (bin.length !== 32) return null;
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function isValidWgKey(b64: string): boolean {
  return fromBase64(b64) !== null;
}

export function derivePublicKey(privateKeyB64: string): string | null {
  const priv = fromBase64(privateKeyB64);
  if (!priv) return null;
  const basepoint = new Uint8Array(32);
  basepoint[0] = 9;
  const pub = x25519(priv, basepoint);
  return toBase64(pub);
}

export function generateCurve25519Keypair(): { privateKey: string; publicKey: string } {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const clamped = clampScalar(randomBytes);
  const basepoint = new Uint8Array(32);
  basepoint[0] = 9;
  const pub = x25519(clamped, basepoint);
  return {
    privateKey: toBase64(clamped),
    publicKey: toBase64(pub),
  };
}

export function generatePresharedKey(): string {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  return toBase64(randomBytes);
}

function randomInt(min: number, max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return min + (arr[0] % (max - min + 1));
}

export function generateRandomAwgParams() {
  const jc = randomInt(3, 8);
  const jmin = randomInt(15, 50);
  const jmax = jmin + randomInt(30, 120);
  const s1 = randomInt(15, 140);
  let s2 = randomInt(15, 140);
  if (s1 + 56 === s2) {
    s2 += 1;
  }

  const headers = new Set<number>();
  while (headers.size < 4) {
    headers.add(randomInt(100000000, 2147483640));
  }
  const [h1, h2, h3, h4] = Array.from(headers);

  return { jc, jmin, jmax, s1, s2, h1, h2, h3, h4 };
}

import crypto from 'crypto';
import { hashPassword, verifyPassword } from '../auth';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Generates a 160-bit RFC 6238 TOTP secret encoded as Base32 (32 chars).
 */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function formatTotpSecretForManualEntry(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

export function buildOtpAuthUri(
  secret: string,
  accountEmail: string,
  issuer: string = 'Digital Dorji'
): string {
  const encIssuer = encodeURIComponent(issuer);
  const encAccount = encodeURIComponent(accountEmail);
  return `otpauth://totp/${encIssuer}:${encAccount}?secret=${encodeURIComponent(secret)}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Computes a 6-digit RFC 6238 TOTP code for a given time step counter.
 */
export function computeTotpAtStep(secret: string, stepCounter: number): string {
  const key = base32Decode(secret);
  const buf = Buffer.alloc(8);
  const high = Math.floor(stepCounter / 0x100000000);
  const low = stepCounter >>> 0;
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function generateCurrentTotp(secret: string, nowMs: number = Date.now()): string {
  const step = Math.floor(nowMs / 30_000);
  return computeTotpAtStep(secret, step);
}

/**
 * Verifies a 6-digit TOTP code with ±1 time-step clock skew tolerance and replay protection.
 */
export function verifyTotpCode(
  secret: string,
  rawCode: string,
  lastUsedStep?: number | null,
  nowMs: number = Date.now()
): { valid: boolean; matchedStep?: number } {
  const code = String(rawCode || '').replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(code) || !secret) {
    return { valid: false };
  }
  const currentStep = Math.floor(nowMs / 30_000);
  const codeBuf = Buffer.from(code, 'utf8');

  for (let delta = -1; delta <= 1; delta++) {
    const step = currentStep + delta;
    if (typeof lastUsedStep === 'number' && step <= lastUsedStep) {
      continue;
    }
    const expected = computeTotpAtStep(secret, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (expectedBuf.length === codeBuf.length && crypto.timingSafeEqual(expectedBuf, codeBuf)) {
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false };
}

/**
 * Generates 8 single-use recovery codes and their salted scrypt hashes.
 */
export function generateMfaRecoveryCodes(): { plainCodes: string[]; hashedCodes: string[] } {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const partA = crypto.randomBytes(2).toString('hex').toUpperCase();
    const partB = crypto.randomBytes(2).toString('hex').toUpperCase();
    const code = `${partA}-${partB}`;
    plainCodes.push(code);
    hashedCodes.push(hashPassword(code));
  }
  return { plainCodes, hashedCodes };
}

/**
 * Consumes a matching one-time recovery code (returns remaining hashes if matched).
 */
export function consumeMfaRecoveryCode(
  rawCode: string,
  storedHashes?: string[]
): { valid: boolean; remainingHashes: string[] } {
  const normalized = String(rawCode || '').trim().toUpperCase();
  if (!normalized || !Array.isArray(storedHashes) || storedHashes.length === 0) {
    return { valid: false, remainingHashes: storedHashes || [] };
  }
  for (let i = 0; i < storedHashes.length; i++) {
    if (verifyPassword(normalized, storedHashes[i]).valid) {
      const remainingHashes = [...storedHashes.slice(0, i), ...storedHashes.slice(i + 1)];
      return { valid: true, remainingHashes };
    }
  }
  return { valid: false, remainingHashes: storedHashes };
}

import { StrKey } from '@stellar/stellar-sdk';

/** Anything Prisma hands back for a Decimal(39,0) column. */
type DecimalLike = { toFixed(dp?: number): string };

/** i128 amounts travel as decimal strings so JSON never loses precision. */
export function amount(
  value: DecimalLike | bigint | number | string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint' || typeof value === 'number' || typeof value === 'string') {
    return value.toString();
  }
  return value.toFixed(0);
}

export function amountOrZero(
  value: DecimalLike | bigint | number | string | null | undefined,
): string {
  return amount(value) ?? '0';
}

export function iso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}

/** Recursively converts bigint values so the structure can be stored as JSON. */
export function toJsonSafe(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString('hex');
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toJsonSafe(v)]));
  }
  return value;
}

export function isStellarAccount(value: string): boolean {
  return StrKey.isValidEd25519PublicKey(value);
}

export function isStellarAddress(value: string): boolean {
  return StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value);
}

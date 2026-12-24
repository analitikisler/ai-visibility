// The two keys of the API for other tools (docs/api.md). They come from the environment only: never stored, never shown.
import { createHash, timingSafeEqual } from 'node:crypto';

export type ApiAccess = 'read' | 'manage';

const MIN_LENGTH = 32;
const warned = new Set<string>();

function keyOf(name: 'API_READ_KEY' | 'API_MANAGE_KEY'): string | null {
  const value = process.env[name]?.trim() ?? '';
  if (!value) return null;
  if (value.length >= MIN_LENGTH) return value;
  if (!warned.has(name)) {
    warned.add(name);
    console.warn(`[api] ${name} is shorter than ${MIN_LENGTH} characters and is ignored. Make one with: openssl rand -hex 32`);
  }
  return null;
}

export const apiIsOn = (): boolean => keyOf('API_READ_KEY') !== null || keyOf('API_MANAGE_KEY') !== null;

/** Compares digests, so neither the length nor the first wrong character shows in the time it takes. */
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/** What an Authorization header opens, or null. */
export function accessFor(header: string | undefined): ApiAccess | null {
  const token = /^Bearer\s+(\S+)$/i.exec(header ?? '')?.[1];
  if (!token) return null;
  const manage = keyOf('API_MANAGE_KEY');
  if (manage && same(token, manage)) return 'manage';
  const read = keyOf('API_READ_KEY');
  return read && same(token, read) ? 'read' : null;
}

// Who gets past the Worker with a valid Cloudflare Access token. Kept apart from worker.ts so it can be tested in Node.

/**
 * A person's token names an e-mail address. A service token (a machine) has none, and carries the same audience, so
 * without this check it would open the whole workspace: engine keys, deletes, paid checks. It opens /api/v1 only.
 */
export function mayEnter(path: string, claims: Record<string, unknown>): boolean {
  if (typeof claims.email === 'string' && claims.email !== '') return true;
  return path === '/api/v1' || path.startsWith('/api/v1/');
}

/** `over` laid on top of `base`, key by key (lists by position). Keys only `base` has are kept. */
export function overlay(base: unknown, over: unknown): unknown {
  if (over === undefined) return base;
  if (Array.isArray(base) && Array.isArray(over)) return base.map((v, i) => overlay(v, over[i]));
  if (base && over && typeof base === 'object' && typeof over === 'object') {
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, overlay(v, (over as Record<string, unknown>)[k])]));
  }
  return over;
}

const memo = new Map<string, { at: number; value: unknown }>();

// Small in-memory request cache so navigating back to a page is instant.
export async function cached<T>(key: string, loader: () => Promise<T>, ttlMs = 10 * 60 * 1000): Promise<T> {
  const hit = memo.get(key) as { at: number; value: T } | undefined;
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await loader();
  if (value != null) memo.set(key, { at: Date.now(), value });
  return value;
}

export function dropCached(prefix: string): void {
  for (const k of [...memo.keys()]) {
    if (k.startsWith(prefix)) memo.delete(k);
  }
}

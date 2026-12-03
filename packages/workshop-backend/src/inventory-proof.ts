export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const timestamp = (value: unknown): number =>
  typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ? Date.parse(value) : NaN;

export const validHash = (value: unknown, length: number): boolean =>
  typeof value === "string" && value.length === length && /^[a-f0-9]+$/.test(value);

export async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Read the unique newest observation whose content matches its timestamped KV key. */
export async function latestProof(kv: KVNamespace, prefix: string) {
  const { keys } = await kv.list({ prefix, limit: 2 });
  const first = keys[0]?.name;
  if (!first?.startsWith(prefix)) return null;
  const ref = /^(\d{13})-([a-f0-9]{64})$/.exec(first.slice(prefix.length));
  if (!ref || keys[1]?.name.startsWith(prefix + ref[1] + "-")) return null;
  const raw = await kv.get(first);
  if (!raw || raw.length > 65536 || await digest(raw) !== ref[2]) return null;
  const value: unknown = JSON.parse(raw);
  return isRecord(value) ? { value, observedMillis: 9999999999999 - Number(ref[1]) } : null;
}

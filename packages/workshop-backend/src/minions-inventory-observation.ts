const account = "5c607dfb7e9c7662ae6f4f021bc4d6a6";
const zone = "8d9d3f6f17c81d4a20a01874c09e152b";
const id = "0de679e29d404dadb8c0dd58af2adfba";
const pattern = "audit.bily.ai/bily*";
const source = "c430641c7b8ce050379b559a5d4adf533e5a54bb";
// Each reviewed descendant keeps its own complete allocation. An earlier proof keeps its original expiry.
const successors = new Map([
  ["f0aedf588acebc53656fc991c6dd7ae27e5e436f", {
    build: "18102402-a345-49f5-b8d9-99bf5949da5b", version: "61e1365c-c6d5-40ed-8d38-279795caab94",
    deployment: "717167e0-8f88-4e0b-b31f-95aa0157af8b", etag: "ef8d3f4b178de36b8c146dcf31e5a13d77e2228aa71412f7ce32bd58d22b8426",
  }],
  ["95dcc1047d066b6456aba6def9882563a6758706", {
    build: "d5f1cb95-e0fd-445d-86da-6cabb4802afe", version: "82b10ddc-4141-42a5-9c14-da740e1f40ef",
    deployment: "cf1b1d16-7481-45c5-b22f-958a0777aad8", etag: "fddf7a509f6e18354ea430cd1e48a5aab5629002a5301f9e019ecf390feb3ed7",
  }],
  ["ca97a5e62e481ea301cc8563f88729c1dc2b36fd", {
    build: "aeae1c55-31d4-4f9a-a697-7141ff609cec", version: "93268b7b-abe7-45f8-a9eb-c26cd1a94da7",
    deployment: "fb7c34e7-3476-4494-9390-90c1b42702f1", etag: "ef8d3f4b178de36b8c146dcf31e5a13d77e2228aa71412f7ce32bd58d22b8426",
  }],
]);
const committedAt = "2026-12-02T19:04:51.951Z";
const prefix = "inventory/route-proofs/v1/minions/";
const scopeHash = "a935b2b5cd3575de51fb8e24e38c1fe4d4eb3bcf8d1d6b73cd503d56ccc19f3e";
const anchorHash = "5c2b81e5a9e89edc8bda71a9fdc940fa31997ddd5fdffbf426de17b6db254491";
const digest = async (text: string) => {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
};
const is = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const timestamp = (x: unknown): number => typeof x === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x) ? Date.parse(x) : NaN;
const matches = (x: unknown): boolean => is(x) && x.id === id && x.pattern === pattern && x.script === "minions" && x.request_limit_fail_open === false;
const validHead = (x: unknown, length: number) => typeof x === "string" && x.length === length && /^[a-f0-9]+$/.test(x);
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (is(value)) return "{" + Object.keys(value).toSorted().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  return JSON.stringify(value);
}

async function censusSummary(census: unknown, now: number, publisher: string) {
  if (!is(census) || !Array.isArray(census.observations) || census.observations.length !== 86) return null;
  const first = timestamp(census.startedAt), last = timestamp(census.completedAt);
  if (!(first <= last && last <= now + 60000 && now - first < 6 * 3600000)) return null;
  const names: string[] = [];
  for (const row of census.observations) {
    if (!is(row) || typeof row.repo !== "string" || typeof row.ref !== "string" || !/^refs\/heads\/\S+$/.test(row.ref) ||
        !validHead(row.revision, 40) || !(timestamp(row.checkedAt) >= first && timestamp(row.checkedAt) <= last)) return null;
    if (row.repo === "minions" && (row.ref !== "refs/heads/main" || row.revision !== publisher)) return null;
    names.push(row.repo);
  }
  if (await digest(names.toSorted().join("\n")) !== scopeHash) return null;
  return { reviewed: names.length, inScope: 86, startedAt: census.startedAt, completedAt: census.completedAt };
}

async function routeVerified(proof: Record<string, unknown>, now: number) {
  const daily = proof.daily;
  if (proof.schemaVersion !== 1 || !Number.isSafeInteger(proof.generation) || Number(proof.generation) < 3 ||
      !validHead(proof.commit, 40) || !validHead(proof.treeSha256, 64) || !validHead(proof.stateSha256, 64) || !is(daily)) return null;
  const at = timestamp(daily.observedAt);
  if (!(at >= Date.parse(committedAt) && at <= now + 60000 && now - at < 6 * 3600000) || daily.schemaVersion !== 1 ||
      daily.unexpectedFiles !== 0 || !is(daily.original) || !is(daily.source) || !is(daily.state) || !is(daily.current)) return null;
  const current = daily.current, owner = daily.source;
  const file = "Route" + id + ".json";
  if (await digest(canonical(daily.original)) !== anchorHash ||
      Object.keys(daily.state).length !== 2 || daily.state[file] !== "matches" || daily.state["__stack_output__.json"] !== "matches" ||
      owner.status !== "matches" || owner.repository !== "minions" || owner.branch !== "main" ||
      typeof owner.current !== "string" ||
      owner.source !== source || owner.manifest !== "infra/alchemy/minions-routes.json" || current.unavailable ||
      current.accountId !== account || current.zoneId !== zone || current.script !== "minions" || current.observedAt !== daily.observedAt) return null;
  if (!is(current.listed) || current.listed.status !== "ok" || !Array.isArray(current.listed.result) ||
      current.listed.result.length !== 1 || !matches(current.listed.result[0]) || !is(current.byId) ||
      Object.keys(current.byId).length !== 1 || !is(current.byId[id]) || current.byId[id].status !== "ok" ||
      !matches(current.byId[id].result)) return null;
  if (owner.current !== source) {
    const expected = successors.get(owner.current), serving = daily.serving;
    if (!expected || !is(serving) || serving.publisher !== owner.current || serving.build !== expected.build ||
        serving.version !== expected.version || serving.deployment !== expected.deployment || serving.etag !== expected.etag ||
        !(timestamp(serving.checkedAt) >= at && timestamp(serving.checkedAt) <= now + 60000)) return null;
    return { checkedAt: new Date(at).toISOString(), publisher: owner.current, version: serving.version };
  }
  return { checkedAt: new Date(at).toISOString(), publisher: owner.current, version: undefined };
}

/** Add the independently dated Minions check across the gap before the full collector first observed its adoption. */
export async function includeMinionsObservation(raw: string, kv: KVNamespace, now = Date.now()): Promise<string> {
  try {
    const snapshot: unknown = JSON.parse(raw);
    if (!is(snapshot) || snapshot.schemaVersion !== 1 || !is(snapshot.coverage) || !Array.isArray(snapshot.coverage.pending) ||
        !Array.isArray(snapshot.resources) || !(timestamp(snapshot.checkedAt) <= timestamp(snapshot.collectedThrough)) ||
        timestamp(snapshot.collectedThrough) >= Date.parse(committedAt) ||
        snapshot.resources.some(row => is(row) && row.environment === "Production" && (row.nativeId === id || (row.kind === "Worker route" && row.name === pattern)))) return raw;
    const { keys } = await kv.list({ prefix, limit: 2 });
    const first = keys[0]?.name;
    if (!first?.startsWith(prefix)) return raw;
    const ref = /^([0-9]{13})-([a-f0-9]{64})$/.exec(first.slice(prefix.length));
    if (!ref || keys[1]?.name.startsWith(prefix + ref[1] + "-")) return raw;
    const value = await kv.get(first);
    if (!value || value.length > 65536 || await digest(value) !== ref[2]) return raw;
    const proof: unknown = JSON.parse(value);
    if (!is(proof)) return raw;
    const route = await routeVerified(proof, now);
    if (!route || 9999999999999 - Date.parse(route.checkedAt) !== Number(ref[1])) return raw;
    const { checkedAt, publisher } = route;
    const census = await censusSummary(proof.sourceCensus, now, publisher);
    if (!census) return raw;
    const detail = "Alchemy retains the original route to minions. Its ID, zone, pattern, serving Worker and fail-open setting were checked independently at " + checkedAt + ".";
    const row = { environment: "Production", kind: "Worker route", name: pattern, manager: "Alchemy", drift: "Matches",
      nativeId: id, lifecycleStack: "BilyClassicRoutesMinions", lastCheckedAt: checkedAt, detail, differences: [] };
    const note = "The full inventory collected evidence through " + snapshot.collectedThrough + ". The Minions route was checked separately at " +
      checkedAt + ". A separate review of all 86 canonical source branches completed at " + census.completedAt + ".";
    return JSON.stringify({ ...snapshot, resources: [...snapshot.resources, row],
      coverage: { ...snapshot.coverage, pending: [...snapshot.coverage.pending, note] },
      independentChecks: { minionsRoute: { checkedAt, generation: proof.generation, commit: proof.commit,
        originalSource: source, publisherSource: publisher, servingVersion: route.version }, sourceCensus: census } });
  } catch {
    // A missing, malformed, expired or still propagating optional proof never changes the full inventory.
    return raw;
  }
}

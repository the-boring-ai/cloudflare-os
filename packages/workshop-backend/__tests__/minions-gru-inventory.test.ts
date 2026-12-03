import { afterEach, expect, it, vi } from "vitest";
import { serveAlchemyInventory } from "../src/alchemy-inventory";
import { includeMinionsGruObservation } from "../src/minions-gru-inventory-observation";
import { digest } from "../src/inventory-proof";

const id = "0ab782657c5e4e5a9573144985aa4616";
const namespace = { id, title: "minions-gru", supports_url_encoding: true };
const binding = { name: "KV", type: "kv_namespace", namespace_id: id };
const stack = "BilyStorageKV8915b4d445ec12db759c770e76205dfd";
const start = Date.parse("2026-12-04T01:00:00.000Z");
const iso = (offset: number) => new Date(start + offset).toISOString();
const now = start + 120000;
const prefix = "inventory/kv-proofs/v1/minions-gru/";
const unverified = { environment: "Production", kind: "KV namespace", name: "minions-gru",
  manager: "Unverified", drift: "Unchecked", detail: "Referenced by a Wrangler binding; provisioning owner is unverified. " +
    "minions-sentron/wrangler.jsonc @ 8a6ab8cf. Live resource found. Full configuration comparison pending." };
const route = { environment: "Production", kind: "Worker route", name: "audit.bily.ai/bily*",
  nativeId: "0de679e29d404dadb8c0dd58af2adfba", manager: "Alchemy", drift: "Matches" };
const sandbox = { ...unverified, environment: "Sandbox" };
const priorChecks = { minionsRoute: { generation: 3, checkedAt: iso(-1000) }, sourceCensus: { reviewed: 86 } };
const baseline = { schemaVersion: 1, checkedAt: "2026-12-02T01:00:13.217Z", collectedThrough: "2026-12-02T01:45:38.385Z",
  coverage: { sourcesReviewed: 86, pending: ["Existing dated check"] }, resources: [route, unverified, sandbox],
  independentChecks: priorChecks };

function observation() {
  return { schemaVersion: 1, accountId: "5c607dfb7e9c7662ae6f4f021bc4d6a6", generation: 5,
    commit: "a".repeat(40), treeSha256: "b".repeat(64), stateSha256: "c".repeat(64), observedAt: iso(65000),
    sourceCensus: { startedAt: iso(0), completedAt: iso(60000), reviewed: 86 },
    source: { repo: "minions-sentron", ref: "refs/heads/main", revision: "8a6ab8cf93441e5e2354ba1386250e4a4bd0c456",
      file: "wrangler.jsonc", gitBlob: "b423189c871ea71b727e1a3257bf453fe3a4a412", binding: "KV", checkedAt: iso(15000) },
    native: { listed: { ...namespace }, byId: { ...namespace },
      configurationSha256: "8529d471099a54fc2712b3f8176bdb3e91cdd974e39334eaa945b7f491d5a315", checkedAt: iso(61000) },
    serving: { worker: "minions-sentron", deployment: "584805da-5043-4ba3-8887-d2a814c90d32",
      version: "2d257672-b0f4-4a7c-b5f5-3a9dd7998e44", number: 2, percentage: 100,
      mutableBinding: { ...binding }, allocatedBinding: { ...binding }, checkedAt: iso(63000) },
    retained: { stack, resourceType: "Cloudflare.KV.Namespace", removalPolicy: "retain", providerMode: "live", namespaceId: id,
      snapshotSha256: "7c6e4c4c71f92337f60f8947376b8491efebca42ce583394b4ac88e0ee144d23",
      resourceSha256: "ca0f44e3fde9a56c6f6afeb4bfaaa7252c0313272ff5290371709994e135e5f1",
      outputSha256: "416d75408c63e9c47a62610d327f49871df080da56924b86bf6d9e704c213164" } };
}

async function proofKey(raw: string, at: string) {
  return prefix + String(9999999999999 - Date.parse(at)).padStart(13, "0") + "-" + await digest(raw);
}
async function storage(proof = observation()) {
  const raw = JSON.stringify(proof), key = await proofKey(raw, proof.observedAt);
  const entries = new Map([["inventory/v1", JSON.stringify(baseline)], [key, raw]]);
  const get = vi.fn(async (name: string) => entries.get(name) ?? null);
  const list = vi.fn(async (options: { prefix: string; limit: number }) => ({
    keys: [...entries.keys()].filter(name => name.startsWith(options.prefix)).toSorted().slice(0, options.limit).map(name => ({ name })),
  }));
  return { entries, get, list, key, kv: { get, list } as unknown as KVNamespace };
}
afterEach(() => vi.useRealTimers());

it("serves only the verified production KV through the administrator report and preserves the route, sandbox and collector", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const s = await storage(), raw = s.entries.get("inventory/v1")!;
  const env = { ADMINS: ["admin@example.invalid"], ALCHEMY_INVENTORY: s.kv } as Cloudflare.Env;
  const req = new Request("https://os.example.invalid/api/alchemy/inventory");
  expect((await serveAlchemyInventory(req, env, async () => null)).status).toBe(403);
  expect(s.get).not.toHaveBeenCalled();
  const response = await serveAlchemyInventory(req, env, async () => ({ email: "admin@example.invalid" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const result = await response.json() as typeof baseline & { independentChecks: { minionsGruKv: Record<string, unknown> } };
  expect(result.checkedAt).toBe(baseline.checkedAt);
  expect(result.collectedThrough).toBe(baseline.collectedThrough);
  expect(result.resources).toHaveLength(baseline.resources.length);
  expect(result.resources[0]).toEqual(route);
  expect(result.resources[2]).toEqual(sandbox);
  expect(result.resources[1]).toMatchObject({ name: "minions-gru", manager: "Alchemy", drift: "Matches", nativeId: id,
    lifecycleStack: stack, lastCheckedAt: iso(65000), differences: [] });
  expect(result.independentChecks).toMatchObject({ ...priorChecks, minionsGruKv: { generation: 5,
    commit: "a".repeat(40), checkedAt: iso(65000), expiresAt: iso(6 * 3600000) } });
  expect(result.coverage.pending).toEqual([baseline.coverage.pending[0], expect.stringContaining(iso(65000))]);
  expect(s.entries.get("inventory/v1")).toBe(raw);
  expect(s.list).toHaveBeenCalledWith({ prefix, limit: 2 });

  const withoutRoute = { ...baseline, independentChecks: undefined, resources: [unverified, sandbox] };
  s.entries.set("inventory/v1", JSON.stringify(withoutRoute));
  const separate = await serveAlchemyInventory(req, env, async () => ({ email: "admin@example.invalid" }));
  const separateReport = await separate.json() as typeof result;
  expect(Object.keys(separateReport.independentChecks)).toEqual(["minionsGruKv"]);
  expect(separateReport.resources[0]).toMatchObject({ name: "minions-gru", nativeId: id, drift: "Matches" });
});

it("requires matching authority, retained bytes, namespace reads, source and serving allocation", async () => {
  const mutations: Array<(p: ReturnType<typeof observation>) => void> = [
    p => { p.accountId = "wrong"; }, p => { p.generation = 3; }, p => { p.generation = 4; },
    p => { p.treeSha256 = ""; }, p => { p.stateSha256 = ""; }, p => { p.commit = "wrong"; },
    p => { p.retained.resourceSha256 = "1".repeat(64); }, p => { p.retained.outputSha256 = "1".repeat(64); },
    p => { p.retained.snapshotSha256 = "1".repeat(64); }, p => { p.retained.namespaceId = "other"; },
    p => { p.retained.stack = "wrong"; }, p => { p.retained.removalPolicy = "delete"; }, p => { p.retained.providerMode = "mock"; },
    p => { p.native.byId.id = "other"; }, p => { p.native.listed.title = "other"; }, p => { p.native.byId.supports_url_encoding = false; },
    p => { p.native.configurationSha256 = "1".repeat(64); }, p => { p.source.repo = "other"; }, p => { p.source.ref = "refs/heads/feature"; },
    p => { p.source.revision = "f".repeat(40); }, p => { p.source.gitBlob = "f".repeat(40); }, p => { p.sourceCensus.reviewed = 85; },
    p => { p.source.checkedAt = iso(60500); }, p => { p.native.checkedAt = iso(59000); }, p => { p.serving.checkedAt = iso(66000); },
    p => { p.sourceCensus.startedAt = iso(-6 * 3600000); }, p => { p.observedAt = iso(600000); },
    p => { p.serving.percentage = 99; }, p => { p.serving.version = "other"; }, p => { p.serving.deployment = "other"; },
    p => { p.serving.mutableBinding.name = "OTHER"; }, p => { p.serving.allocatedBinding.namespace_id = "other"; },
  ];
  const raw = JSON.stringify(baseline);
  for (const change of mutations) {
    const proof = observation(); change(proof);
    expect(await includeMinionsGruObservation(raw, (await storage(proof)).kv, now), change.toString()).toBe(raw);
  }
});

it("identifies the original generation by all three immutable hashes", async () => {
  const original = { ...observation(), generation: 4,
    commit: "8ec0c916ed97a9d7dcd99881388b19ff5c241fb8",
    treeSha256: "5d395ac3f330c35db5c762db8434b37d3195e4d92bab5f4e7aea999e4226d405",
    stateSha256: "0af4cbd4e9bc88f77a9dbd36b22be9ed2c4a96b1c6665093606a380e46a43f6e" };
  const raw = JSON.stringify(baseline);
  const checked = JSON.parse(await includeMinionsGruObservation(raw, (await storage(original)).kv, now));
  expect(checked.independentChecks.minionsGruKv).toMatchObject({ generation: 4, commit: original.commit });
  for (const field of ["commit", "treeSha256", "stateSha256"] as const) {
    const different = { ...original, [field]: "1".repeat(original[field].length) };
    expect(await includeMinionsGruObservation(raw, (await storage(different)).kv, now)).toBe(raw);
  }
  expect(await includeMinionsGruObservation(raw, (await storage({ ...original, generation: 5 })).kv, now)).toBe(raw);
});

it("keeps ambiguous, expired, mismatched, and superseded observations out of the report", async () => {
  const p = observation(), s = await storage(p), base = JSON.stringify(baseline);
  const present = await includeMinionsGruObservation(base, s.kv, start + 6 * 3600000 - 1);
  expect(present).not.toBe(base);
  expect(await includeMinionsGruObservation(base, s.kv, start + 6 * 3600000)).toBe(base);
  for (const resources of [[route, sandbox], [unverified, { ...unverified }], [unverified, { ...route, nativeId: id }],
    [{ ...unverified, manager: "Alchemy" }], [{ ...unverified, nativeId: "different" }], [{ ...unverified, detail: "Different owner" }]]) {
    const raw = JSON.stringify({ ...baseline, resources });
    expect(await includeMinionsGruObservation(raw, s.kv, now)).toBe(raw);
  }
  const superseded = JSON.stringify({ ...baseline, collectedThrough: iso(0) });
  expect(await includeMinionsGruObservation(superseded, s.kv, now)).toBe(superseded);
  const value = JSON.stringify(p);
  s.entries.set(await proofKey(value + " ", p.observedAt), value + " ");
  expect(await includeMinionsGruObservation(base, s.kv, now)).toBe(base);
  s.entries.delete(s.key);
  s.entries.set(await proofKey(value + " ", p.observedAt), value);
  expect(await includeMinionsGruObservation(base, s.kv, now)).toBe(base);
  s.entries.clear();
  s.entries.set(await proofKey(value, iso(64000)), value);
  expect(await includeMinionsGruObservation(base, s.kv, now)).toBe(base);
});

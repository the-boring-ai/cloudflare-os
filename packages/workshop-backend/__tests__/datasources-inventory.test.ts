import { afterEach, expect, it, vi } from "vitest";
import { serveAlchemyInventory } from "../src/alchemy-inventory";
import { includeDatasourcesObservation } from "../src/datasources-inventory-observation";
import { digest } from "../src/inventory-proof";

const prefix = "inventory/r2-proofs/v1/datasources/";
const start = Date.parse("2026-12-05T01:00:00.000Z");
const iso = (offset: number) => new Date(start + offset).toISOString();
const now = start + 120000;
const stack = "BilyStorageR2e4d3987471a7f28521f8610ff29a954c";
const bucket = { environment: "Production", kind: "R2 bucket", name: "datasources", manager: "Unverified", drift: "Unchecked",
  detail: "Referenced by a Wrangler binding; provisioning owner is unverified. app-workers-dispatcher/wrangler.jsonc @ ad781ee1. " +
    "Live resource found. Full configuration comparison pending." };
const notification = { environment: "Production", kind: "R2 notification", name: "datasources → ads-pipeline-insights-updated",
  manager: "Unverified", drift: "Matches", detail: "Independent rule", differences: [] };
const sandbox = { ...bucket, environment: "Sandbox" };
const unrelated = { environment: "Production", kind: "KV namespace", name: "existing", manager: "Alchemy", drift: "Matches" };
const baseline = { schemaVersion: 1, checkedAt: "2026-12-02T01:00:13.217Z", collectedThrough: "2026-12-02T01:45:38.385Z",
  coverage: { sourcesReviewed: 86, pending: ["Earlier check"] }, resources: [unrelated, bucket, notification, sandbox],
  independentChecks: { minionsRoute: { generation: 3 }, minionsGruKv: { generation: 4 }, sourceCensus: { reviewed: 86 } } };
const raw = JSON.stringify(baseline);

function workerProof(worker: string, name: string, deployment: string, versions: [string, number, number][]) {
  const binding = { name, type: "r2_bucket", bucket: "datasources", jurisdiction: "default" };
  return { worker, deployment, mutableBinding: { ...binding },
    allocations: versions.map(([version, number, percentage]) => ({ version, number, percentage, binding: { ...binding } })) };
}

function observation() {
  const listed = { name: "datasources", creation_date: "2024-05-05T17:58:01.168Z" };
  return {
    schemaVersion: 1, accountId: "5c607dfb7e9c7662ae6f4f021bc4d6a6", generation: 5,
    commit: "a787647f459150967a5c3b466971e9ee9697b54c",
    treeSha256: "431decfc0b239dd7ab4250994afb9f1063376f30c8316ef654d4c7ca8750406d",
    stateSha256: "c6e8a365684223e41f64abc25017a16f9f1fdc08c44f78e676d2ac97842c461a",
    observedAt: iso(90000), sourceCensus: { startedAt: iso(0), completedAt: iso(80000), reviewed: 86 },
    sources: [
      { repo: "app-workers-dispatcher", ref: "refs/heads/main", file: "wrangler.jsonc",
        revision: "a7ca4c649e4a8aa913253e4840605a72b79d0bbc", gitBlob: "b8186906fb31e589ad87589059e38f99f2c95d16",
        binding: "CREATIVE_MEDIA", environments: ["default", "dev", "preview"], checkedAt: iso(12000) },
      { repo: "pipe-platfoms-ads-extraction", ref: "refs/heads/main", file: "wrangler.jsonc",
        revision: "3c32ec6a040ce3b228df982940431121e573596e", gitBlob: "3a8617054f0c4530024816a6ff36ceab9ea9eb6a",
        binding: "DATASOURCES", environments: ["default"], checkedAt: iso(61000) },
    ],
    lifecyclePublisher: { repo: "pipe-platfoms-ads-extraction", ref: "refs/heads/main",
      revision: "3c32ec6a040ce3b228df982940431121e573596e", packageBlob: "bd58c366a6e153046413865f9020a94d280d9c37",
      scriptBlob: "559d3df6ad35cc5cc6ff1b57320de78d59a78c38", checkedAt: iso(81000) },
    native: {
      listed, byName: { ...listed, location: "WEUR", storage_class: "Standard", jurisdiction: "default" },
      bucketId: "ea04bb31af0f4a958a80364ed1019dd1",
      configurationSha256: "7670d9dcbae1f1d9f0caf59302f675255521c697ef50da3a84d3b9383165508e",
      publicAccess: false, customDomains: 0, corsRules: 0, locks: 0, localUploads: true, sippyEnabled: false,
      catalogAbsentCode: 40401, lifecycleRules: 3,
      lifecycleSha256: "359a161205a322e5338033d7b3e6778b3b93b1a116cff185d5f0906973344ce3",
      notification: { configurationSha256: "11d0c4bc6f44ae12e89705e772599e80d88f01fc9a485712a7549622ee54de68",
        rulesSha256: "109243a777d49704a89d04e205a38c827b10fe924062134ce03837815a026486",
        ruleId: "63b0068c-ac73-4be8-9e87-2b8e1b9f2f01", actions: ["PutObject", "CompleteMultipartUpload", "CopyObject"],
        prefixLength: 0, suffixLength: 0, queue: "ads-pipeline-insights-updated", queueId: "57eb249cbfaa4ddcaa70f0de429033a3",
        consumerId: "c08944dd83884860b5f530e9f5c9f0f6", worker: "pipe-platforms-ads-extraction" },
      dormant: { worker: "app-workers-dispatcher-dev", deployments: 0, settingsAbsentCode: 10222 }, checkedAt: iso(90000),
    },
    serving: [
      workerProof("app-workers-dispatcher", "CREATIVE_MEDIA", "e31e4134-e64d-40fd-b8c2-bb64ace2e6ae",
        [["67b57b7f-6bc4-4408-8a0b-4886e4944b14", 3183, 100], ["cd8516b4-53c8-46ae-9194-7461f7a9cd18", 3184, 0]]),
      workerProof("app-workers-dispatcher-preview", "CREATIVE_MEDIA", "43774ec8-824f-4537-a5e1-082332424f5c",
        [["945b2bfc-29d1-431e-88e2-b4c8eb9b5552", 242, 0], ["ca5d5f86-64bf-4716-a2b0-caada951f5e9", 262, 100]]),
      workerProof("pipe-platforms-ads-extraction", "DATASOURCES", "77eb2e3c-39e3-40cc-96b6-6aec18592b5d",
        [["f1ff2223-a2be-4fbd-b0d2-832082f930f7", 410, 100]]),
    ],
    retained: { stack, resourceType: "Cloudflare.R2.Bucket", removalPolicy: "retain", providerMode: "live",
      bucketName: "datasources", jurisdiction: "default", forceDestroy: false,
      snapshotSha256: "25f4d1e82637519b95ec63225af62047208b695566e8a27a3db318569c2dc830",
      resourceSha256: "be5f2aafb0c69c8f96dc3dfb392848ce24d0f5c172a2d4688e7d7f137a48c345",
      outputSha256: "2ecf3478195b5a258d6a2a2030566b38a329c7ffe355100a844f2f84c2a842c2" },
  };
}

async function storage(proof = observation()) {
  const bytes = JSON.stringify(proof), key = prefix + (9999999999999 - Date.parse(proof.observedAt)) + "-" + await digest(bytes);
  const entries = new Map([["inventory/v1", raw], [key, bytes]]);
  const get = vi.fn(async (name: string) => entries.get(name) ?? null);
  const list = vi.fn(async (options: { prefix: string; limit: number }) => ({
    keys: [...entries.keys()].filter(name => name.startsWith(options.prefix)).toSorted().slice(0, options.limit).map(name => ({ name })),
  }));
  return { entries, key, get, list, kv: { get, list } as unknown as KVNamespace };
}
afterEach(() => vi.useRealTimers());

it("updates one physical bucket in the private report and preserves other rows, independent checks and full collector times", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const s = await storage(), request = new Request("https://example.invalid/api/alchemy/inventory");
  const env = { ADMINS: ["admin@example.invalid"], ALCHEMY_INVENTORY: s.kv } as Cloudflare.Env;
  expect((await serveAlchemyInventory(request, env, async () => null)).status).toBe(403);
  expect(s.get).not.toHaveBeenCalled();
  const response = await serveAlchemyInventory(request, env, async () => ({ email: "admin@example.invalid" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const proof = observation();
  expect(await response.json()).toEqual({ ...baseline,
    resources: [unrelated, { ...bucket, manager: "Alchemy", drift: "Matches", nativeId: "datasources", lifecycleStack: stack,
      lastCheckedAt: iso(90000), differences: [], detail: expect.stringContaining(iso(90000)) }, notification, sandbox],
    coverage: { ...baseline.coverage, pending: ["Earlier check", expect.stringContaining(baseline.collectedThrough)] },
    independentChecks: { ...baseline.independentChecks, datasourcesR2: { checkedAt: iso(90000), expiresAt: iso(21600000),
      generation: 5, commit: proof.commit, treeSha256: proof.treeSha256, stateSha256: proof.stateSha256,
      bucketId: proof.native.bucketId, configurationSha256: proof.native.configurationSha256,
      sourceCensus: proof.sourceCensus, lifecyclePublisherCheckedAt: proof.lifecyclePublisher.checkedAt,
      sources: proof.sources.map(({ repo, revision, gitBlob }) => ({ repo, revision, gitBlob })),
      deployments: proof.serving.map(({ worker, deployment }) => ({ worker, deployment })) } } });
  expect(s.list).toHaveBeenCalledWith({ prefix, limit: 2 });
  expect(s.entries.get("inventory/v1")).toBe(raw);
});

it("allows changed source heads with the reviewed blobs and rolling traffic only when all retained checks still match", async () => {
  const proof = { ...observation(), generation: 6, commit: "1".repeat(40), treeSha256: "2".repeat(64), stateSha256: "3".repeat(64) };
  proof.sources[1].revision = "4".repeat(40);
  proof.lifecyclePublisher.revision = proof.sources[1].revision;
  const next = proof.serving[0];
  next.deployment = "f7777777-1111-4111-9222-777777777777";
  next.allocations[0].percentage = 75;
  next.allocations[1].percentage = 25;
  const { kv } = await storage(proof);
  for (const independentChecks of [undefined, baseline.independentChecks, { existing: { generation: 6, commit: proof.commit } }]) {
    const input = JSON.stringify({ ...baseline, independentChecks });
    const result = JSON.parse(await includeDatasourcesObservation(input, kv, now));
    expect(result.independentChecks.datasourcesR2).toMatchObject({ generation: 6, commit: proof.commit });
  }
  for (const key of ["commit", "treeSha256", "stateSha256"] as const) {
    const mixed = { ...proof, [key]: observation()[key] };
    expect(await includeDatasourcesObservation(raw, (await storage(mixed)).kv, now)).toBe(raw);
  }
  proof.retained.outputSha256 = "5".repeat(64);
  expect(await includeDatasourcesObservation(raw, (await storage(proof)).kv, now)).toBe(raw);
});

async function rejectChanges(changes: Array<(p: ReturnType<typeof observation>) => void>) {
  for (const change of changes) {
    const p = observation();
    change(p);
    expect(await includeDatasourcesObservation(raw, (await storage(p)).kv, now), change.toString()).toBe(raw);
  }
}

it("reports only the reviewed file for each owner and preserves the original observation deadline", async () => {
  const original = observation();
  const successor = "a48edb0ad0f56d38fd3d441396a56a9e356b3d06";
  const queryRedaction = "fed0429ff3d92dfa9459e02d4e2182c926914a95";
  const sdkConsumers = "87971cc57444054b392e14ece8f406fa3bede9e9";
  const retiredTail = "0f8eda64362c7032634ed2ecc412a219cc6711bf";
  const storedRange = "7be1d5beb6402848b0ec233cf364fc001d1bddcd";
  for (const blob of [original.sources[0].gitBlob, successor, queryRedaction, storedRange, retiredTail, sdkConsumers]) {
    const p = observation();
    p.sources[0].gitBlob = blob;
    const { kv } = await storage(p);
    const report = JSON.parse(await includeDatasourcesObservation(raw, kv, start + 21600000 - 1));
    expect(report.independentChecks.datasourcesR2.sources).toEqual(p.sources.map(({ repo, revision, gitBlob }) => ({ repo, revision, gitBlob })));
    expect(report.resources[2]).toEqual(notification);
    expect(report.independentChecks.datasourcesR2.expiresAt).toBe(iso(21600000));
    expect(await includeDatasourcesObservation(raw, kv, start + 21600000)).toBe(raw);
  }
  await rejectChanges([
    p => p.sources[0].gitBlob = successor.slice(0, -1) + "7",
    p => p.sources[0].gitBlob = queryRedaction.slice(0, -1) + "4",
    p => p.sources[0].gitBlob = storedRange.slice(0, -1) + "c",
    p => p.sources[0].gitBlob = retiredTail.slice(0, -1) + "e",
    p => p.sources[0].gitBlob = sdkConsumers.slice(0, -1) + "a",
    p => p.sources[1].gitBlob = sdkConsumers,
    p => p.sources[1].gitBlob = retiredTail,
    p => p.sources[1].gitBlob = storedRange,
    p => p.sources[1].gitBlob = queryRedaction,
    p => { p.sources[0].gitBlob = queryRedaction; p.sources[0].binding = "OTHER"; },
    p => p.sources[0].gitBlob = p.sources[1].gitBlob,
    p => p.sources[1].gitBlob = successor,
    p => p.sources[1].gitBlob = p.sources[0].gitBlob,
    p => p.sources[0].gitBlob = successor.toUpperCase(),
    p => Reflect.deleteProperty(p.sources[0], "gitBlob"),
    p => { p.sources[0].gitBlob = successor; p.sources[0].binding = "OTHER"; },
  ]);
});

it("requires the exact state head, retained files, native bucket identity, unchanged notification and source evidence", async () => {
  await rejectChanges([
    p => p.schemaVersion++, p => p.accountId = "another", p => p.generation--, p => p.generation++,
    p => p.commit = "1".repeat(40), p => p.treeSha256 = "2".repeat(64), p => p.stateSha256 = "3".repeat(64),
    p => p.retained.resourceSha256 = "4".repeat(64), p => p.retained.snapshotSha256 = "5".repeat(64),
    p => p.retained.outputSha256 = "6".repeat(64), p => p.retained.bucketName = "another", p => p.retained.stack = "another",
    p => p.retained.forceDestroy = true, p => p.retained.removalPolicy = "delete", p => p.retained.providerMode = "mock",
    p => p.native.bucketId = "another", p => p.native.listed.creation_date = iso(0), p => p.native.byName.jurisdiction = "eu",
    p => p.native.configurationSha256 = "7".repeat(64), p => p.native.lifecycleRules--, p => p.native.publicAccess = true,
    p => p.native.notification.queueId = "another", p => p.native.notification.actions.pop(), p => p.native.dormant.deployments++,
    p => Object.assign(p.native, { unreviewed: true }), p => Object.assign(p, { extra: true }), p => p.sourceCensus.reviewed--,
    p => p.sources.pop(), p => p.sources.reverse(), p => p.sources[0].ref = "refs/heads/dev", p => p.sources[0].gitBlob = "8".repeat(40),
    p => p.sources[1].repo = "another", p => p.sources[1].revision = "A".repeat(40), p => p.sources[0].environments.pop(),
  ]);
});

it("requires the retired lifecycle publisher at the exact same extractor revision as the reviewed binding", async () => {
  await rejectChanges([
    p => Reflect.deleteProperty(p, "lifecyclePublisher"), p => p.lifecyclePublisher.ref = "refs/heads/rollback",
    p => p.lifecyclePublisher.repo = "other", p => p.lifecyclePublisher.revision = "7".repeat(40),
    p => p.lifecyclePublisher.packageBlob = "8".repeat(40), p => p.lifecyclePublisher.scriptBlob = "9".repeat(40),
    p => p.lifecyclePublisher.checkedAt = iso(79999), p => p.lifecyclePublisher.checkedAt = iso(90001),
  ]);
});

it("checks each mutable and allocated binding including zero percent versions and rejects incomplete or ambiguous traffic", async () => {
  await rejectChanges([
    p => p.serving.pop(), p => p.serving.reverse(), p => p.serving[2].deployment = "unknown",
    p => p.serving[1].deployment = p.serving[0].deployment,
    p => p.serving[2].allocations[0].version = p.serving[0].allocations[0].version,
    p => p.serving[0].mutableBinding.bucket = "other", p => p.serving[1].allocations[0].binding.jurisdiction = "eu",
    p => p.serving[2].allocations[0].binding.name = "OTHER", p => p.serving[1].allocations.reverse(),
    p => p.serving[0].allocations[1].version = p.serving[0].allocations[0].version,
    p => p.serving[0].allocations[1].number = p.serving[0].allocations[0].number,
    p => p.serving[0].allocations[1].version = "bad", p => p.serving[0].allocations[0].percentage = 99,
    p => { p.serving[1].allocations[0].percentage = -1; p.serving[1].allocations[1].percentage = 101; },
    p => p.serving[2].allocations.pop(), p => p.serving[0].allocations.push(p.serving[1].allocations[0]),
  ]);
});

it("expires six hours after census start and rejects invalid chronology", async () => {
  const { kv } = await storage();
  expect(await includeDatasourcesObservation(raw, kv, start + 21600000 - 1)).not.toBe(raw);
  expect(await includeDatasourcesObservation(raw, kv, start + 21600000)).toBe(raw);
  await rejectChanges([
    p => p.sourceCensus.startedAt = "2026-12-02T00:00:00.000Z", p => p.sourceCensus.startedAt = "invalid",
    p => p.sources[0].checkedAt = iso(-1), p => p.sources[1].checkedAt = iso(80001),
    p => p.sourceCensus.completedAt = iso(90001), p => p.native.checkedAt = iso(89999),
    p => { p.observedAt = iso(200000); p.native.checkedAt = p.observedAt; },
  ]);
});

it("does not certify a census that started before the state publication, even when the proof is fresh", async () => {
  const at = Date.parse("2026-12-03T20:58:20.720Z");
  const p = observation();
  p.sourceCensus.startedAt = new Date(at).toISOString();
  p.sourceCensus.completedAt = p.sourceCensus.startedAt;
  for (const source of p.sources) source.checkedAt = p.sourceCensus.startedAt;
  p.observedAt = new Date(at + 1000).toISOString();
  p.lifecyclePublisher.checkedAt = p.observedAt;
  p.native.checkedAt = p.observedAt;
  expect(await includeDatasourcesObservation(raw, (await storage(p)).kv, at + 2000)).not.toBe(raw);
  p.sourceCensus.startedAt = new Date(at - 1).toISOString();
  expect(await includeDatasourcesObservation(raw, (await storage(p)).kv, at + 2000)).toBe(raw);
});

it("never overrides a collector update, ambiguous identity, conflicting head or existing bucket result", async () => {
  const { kv } = await storage(), { commit, native } = observation();
  const other = (extra: object) => ({ resources: [bucket, { ...unrelated, ...extra }] });
  for (const change of [
    { resources: [notification, sandbox] }, { resources: [bucket, bucket] }, other({ nativeId: "datasources" }),
    other({ nativeId: native.bucketId }), other({ lifecycleStack: stack }), { resources: [{ ...bucket, detail: "New source" }] },
    { resources: [{ ...bucket, drift: "Differs" }] }, { resources: [{ ...bucket, manager: "Wrangler" }] },
    { resources: [{ ...bucket, differences: ["new"] }] }, { collectedThrough: iso(0) }, { checkedAt: iso(0) },
    { independentChecks: { datasourcesR2: {} } }, { independentChecks: { existing: { generation: 5, commit: "7".repeat(40) } } },
    { independentChecks: { existing: { generation: 5, commit, stateSha256: "8".repeat(64) } } },
    { independentChecks: { existing: { generation: 6, commit: "9".repeat(40) } } },
  ]) {
    const input = JSON.stringify({ ...baseline, ...change }, null, 2);
    expect(await includeDatasourcesObservation(input, kv, now)).toBe(input);
  }
});

it("keeps the original bytes if the newest proof is missing, corrupt, tied, misdated, unavailable or invalid", async () => {
  const { kv, key, entries, list } = await storage();
  const original = entries.get(key)!;
  entries.clear();
  expect(await includeDatasourcesObservation(raw, kv, now)).toBe(raw);
  entries.set(key, original + " ");
  expect(await includeDatasourcesObservation(raw, kv, now)).toBe(raw);
  entries.set(key, original);
  const tied = key.slice(0, -64) + await digest(original + " ");
  entries.set(tied, original + " ");
  expect(await includeDatasourcesObservation(raw, kv, now)).toBe(raw);
  entries.delete(tied);
  entries.set(prefix + (9999999999999 - now) + "-" + await digest(original), original);
  expect(await includeDatasourcesObservation(raw, kv, now)).toBe(raw);
  entries.set(prefix + (9999999999999 - now - 1) + "-" + await digest("{}"), "{}");
  expect(await includeDatasourcesObservation(raw, kv, now)).toBe(raw);
  list.mockRejectedValueOnce(new Error("KV unavailable"));
  expect(await includeDatasourcesObservation(raw, kv, now)).toBe(raw);
});

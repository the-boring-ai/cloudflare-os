import { isRecord, latestProof, timestamp, validHash } from "./inventory-proof";

const account = "5c607dfb7e9c7662ae6f4f021bc4d6a6";
const bucket = "datasources";
const bucketId = "ea04bb31af0f4a958a80364ed1019dd1";
const stack = "BilyStorageR2e4d3987471a7f28521f8610ff29a954c";
const prefix = "inventory/r2-proofs/v1/datasources/";
const sixHours = 6 * 3600000;
const baseline = {
  environment: "Production", kind: "R2 bucket", name: bucket, manager: "Unverified", drift: "Unchecked",
  detail: "Referenced by a Wrangler binding; provisioning owner is unverified. app-workers-dispatcher/wrangler.jsonc @ ad781ee1. " +
    "Live resource found. Full configuration comparison pending.",
};

// Pin the adoption itself. Later restored generations must preserve both files and the original metadata.
const adoption = {
  committedAt: "2026-12-03T20:58:20.720Z",
  commit: "a787647f459150967a5c3b466971e9ee9697b54c",
  treeSha256: "431decfc0b239dd7ab4250994afb9f1063376f30c8316ef654d4c7ca8750406d",
  stateSha256: "c6e8a365684223e41f64abc25017a16f9f1fdc08c44f78e676d2ac97842c461a",
};
const retained = {
  stack, resourceType: "Cloudflare.R2.Bucket", removalPolicy: "retain", providerMode: "live",
  bucketName: bucket, jurisdiction: "default", forceDestroy: false,
  snapshotSha256: "25f4d1e82637519b95ec63225af62047208b695566e8a27a3db318569c2dc830",
  resourceSha256: "be5f2aafb0c69c8f96dc3dfb392848ce24d0f5c172a2d4688e7d7f137a48c345",
  outputSha256: "2ecf3478195b5a258d6a2a2030566b38a329c7ffe355100a844f2f84c2a842c2",
};
const listed = { name: bucket, creation_date: "2024-05-05T17:58:01.168Z" };
const native = {
  listed, byName: { ...listed, location: "WEUR", storage_class: "Standard", jurisdiction: "default" }, bucketId,
  configurationSha256: "7670d9dcbae1f1d9f0caf59302f675255521c697ef50da3a84d3b9383165508e",
  publicAccess: false, customDomains: 0, corsRules: 0, locks: 0, localUploads: true, sippyEnabled: false,
  catalogAbsentCode: 40401, lifecycleRules: 3,
  lifecycleSha256: "359a161205a322e5338033d7b3e6778b3b93b1a116cff185d5f0906973344ce3",
  notification: {
    configurationSha256: "11d0c4bc6f44ae12e89705e772599e80d88f01fc9a485712a7549622ee54de68",
    rulesSha256: "109243a777d49704a89d04e205a38c827b10fe924062134ce03837815a026486",
    ruleId: "63b0068c-ac73-4be8-9e87-2b8e1b9f2f01", actions: ["PutObject", "CompleteMultipartUpload", "CopyObject"],
    prefixLength: 0, suffixLength: 0, queue: "ads-pipeline-insights-updated", queueId: "57eb249cbfaa4ddcaa70f0de429033a3",
    consumerId: "c08944dd83884860b5f530e9f5c9f0f6", worker: "pipe-platforms-ads-extraction",
  },
  dormant: { worker: "app-workers-dispatcher-dev", deployments: 0, settingsAbsentCode: 10222 },
};
const owners = [
  { repo: "app-workers-dispatcher", blobs: [
      "b8186906fb31e589ad87589059e38f99f2c95d16",
      "a48edb0ad0f56d38fd3d441396a56a9e356b3d06",
      "fed0429ff3d92dfa9459e02d4e2182c926914a95",
      "7be1d5beb6402848b0ec233cf364fc001d1bddcd",
      "0f8eda64362c7032634ed2ecc412a219cc6711bf", // Retired Taily forwarding removed.
      "87971cc57444054b392e14ece8f406fa3bede9e9", // Alchemy retains both SDK installation consumers.
    ],
    binding: "CREATIVE_MEDIA", environments: ["default", "dev", "preview"] },
  { repo: "pipe-platfoms-ads-extraction", blobs: ["3a8617054f0c4530024816a6ff36ceab9ea9eb6a"],
    binding: "DATASOURCES", environments: ["default"] },
];
// The extractor's package.json and scripts/ensure-creative-media-r2-lifecycle.mjs must still retire the old writer.
const retirement = {
  repo: "pipe-platfoms-ads-extraction", ref: "refs/heads/main",
  packageBlob: "bd58c366a6e153046413865f9020a94d280d9c37", scriptBlob: "559d3df6ad35cc5cc6ff1b57320de78d59a78c38",
};
const workers = [
  ["app-workers-dispatcher", "CREATIVE_MEDIA"],
  ["app-workers-dispatcher-preview", "CREATIVE_MEDIA"],
  ["pipe-platforms-ads-extraction", "DATASOURCES"],
] as const;

function exact(value: unknown, expected: unknown): boolean {
  if (value === expected) return true;
  if (Array.isArray(expected)) return Array.isArray(value) && expected.length === value.length &&
    expected.every((item, i) => exact(value[i], item));
  return isRecord(expected) && isRecord(value) && Object.keys(expected).length === Object.keys(value).length &&
    Object.entries(expected).every(([key, item]) => Object.hasOwn(value, key) && exact(value[key], item));
}

function time(value: unknown): number {
  const ms = timestamp(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN;
}

const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);

// A rollout can move without changing ownership. Check even the allocated versions receiving zero traffic.
function verifiedDeployments(rows: unknown) {
  if (!Array.isArray(rows) || rows.length !== workers.length) return null;
  const deployments = new Set<string>(), versions = new Set<string>();
  const result = [];
  for (const [i, [worker, name]] of workers.entries()) {
    const row = rows[i];
    if (!isRecord(row)) return null;
    const { deployment, allocations } = row;
    const binding = { name, type: "r2_bucket", bucket, jurisdiction: "default" };
    if (!uuid(deployment) || deployments.has(deployment) || !Array.isArray(allocations) ||
        allocations.length < 1 || allocations.length > 2 || !exact(row, { worker, deployment, mutableBinding: binding, allocations })) return null;
    let previous = 0, total = 0;
    for (const item of allocations) {
      if (!isRecord(item)) return null;
      const { version, number, percentage } = item;
      if (!uuid(version) || versions.has(version) || typeof number !== "number" || !Number.isSafeInteger(number) ||
          number <= previous || typeof percentage !== "number" || !Number.isFinite(percentage) || percentage < 0 ||
          percentage > 100 || !exact(item, { version, number, percentage, binding })) return null;
      versions.add(version);
      previous = number;
      total += percentage;
    }
    if (total !== 100) return null;
    deployments.add(deployment);
    result.push({ worker, deployment });
  }
  return result;
}

function verified(proof: Record<string, unknown>, keyTime: number, now: number) {
  const { generation, commit, treeSha256, stateSha256, sourceCensus, sources, lifecyclePublisher, serving, observedAt } = proof;
  if (typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 5 ||
      !validHash(commit, 40) || !validHash(treeSha256, 64) || !validHash(stateSha256, 64) ||
      !isRecord(sourceCensus) || !Array.isArray(sources) || sources.length !== owners.length || !isRecord(lifecyclePublisher)) return null;
  const deployments = verifiedDeployments(serving);
  if (!deployments) return null;
  const original = [commit === adoption.commit, treeSha256 === adoption.treeSha256, stateSha256 === adoption.stateSha256];
  if (generation === 5 ? !original.every(Boolean) : original.some(Boolean)) return null;

  const { startedAt, completedAt } = sourceCensus;
  const first = time(startedAt), last = time(completedAt), observed = time(observedAt);
  const retiredAt = time(lifecyclePublisher.checkedAt);
  if (!(time(adoption.committedAt) <= first && first <= last && last <= retiredAt && retiredAt <= observed && observed === keyTime &&
      observed <= now + 60000 && now - first < sixHours)) return null;
  if (!sources.every((source, i) => {
    const { blobs, ...owner } = owners[i];
    return isRecord(source) && validHash(source.revision, 40) && typeof source.gitBlob === "string" && blobs.includes(source.gitBlob) &&
      first <= time(source.checkedAt) && time(source.checkedAt) <= last &&
      exact(source, { ...owner, ref: "refs/heads/main", file: "wrangler.jsonc", gitBlob: source.gitBlob,
        revision: source.revision, checkedAt: source.checkedAt });
  })) return null;
  if (!exact(proof, { schemaVersion: 1, accountId: account, generation, commit, treeSha256, stateSha256,
    observedAt, sourceCensus: { startedAt, completedAt, reviewed: 86 }, sources,
    lifecyclePublisher: { ...retirement, revision: sources[1].revision, checkedAt: lifecyclePublisher.checkedAt },
    native: { ...native, checkedAt: observedAt },
    serving, retained })) return null;
  return { checkedAt: new Date(observed).toISOString(), expiresAt: new Date(first + sixHours).toISOString(),
    generation, commit, treeSha256, stateSha256, bucketId, configurationSha256: native.configurationSha256,
    sourceCensus, lifecyclePublisherCheckedAt: lifecyclePublisher.checkedAt,
    deployments, sources: sources.map(({ repo, revision, gitBlob }) => ({ repo, revision, gitBlob })) };
}

function agreesWithHead(other: unknown, check: NonNullable<ReturnType<typeof verified>>): boolean {
  if (!isRecord(other) || typeof other.generation !== "number") return true;
  if (other.generation < check.generation) return other.commit !== check.commit;
  return other.generation === check.generation && other.commit === check.commit &&
    (other.treeSha256 === undefined || other.treeSha256 === check.treeSha256) &&
    (other.stateSha256 === undefined || other.stateSha256 === check.stateSha256);
}

/** Only the retained physical bucket changes. Its notification keeps the full collector's result. */
export async function includeDatasourcesObservation(raw: string, kv: KVNamespace, now = Date.now()): Promise<string> {
  try {
    const snapshot: unknown = JSON.parse(raw);
    if (!isRecord(snapshot) || snapshot.schemaVersion !== 1 || !isRecord(snapshot.coverage) ||
        !Array.isArray(snapshot.coverage.pending) || !Array.isArray(snapshot.resources)) return raw;
    const checks = snapshot.independentChecks === undefined ? {} : snapshot.independentChecks;
    const through = time(snapshot.collectedThrough);
    if (!isRecord(checks) || Object.hasOwn(checks, "datasourcesR2") ||
        !(time(snapshot.checkedAt) <= through && through < time(adoption.committedAt))) return raw;
    const rows = snapshot.resources.filter(row => isRecord(row) && row.environment === "Production" &&
      (row.nativeId === bucket || row.nativeId === bucketId || row.lifecycleStack === stack ||
        (row.kind === "R2 bucket" && row.name === bucket)));
    if (rows.length !== 1 || !exact(rows[0], baseline)) return raw;

    const latest = await latestProof(kv, prefix);
    const check = latest && verified(latest.value, latest.observedMillis, now);
    if (!check || !Object.values(checks).every(other => agreesWithHead(other, check))) return raw;

    const detail = "Alchemy retains the original bucket. Cloudflare verified its settings and the R2 bindings on three Workers at " +
      check.checkedAt + ". The reviewed extractor code blocks lifecycle writes to this bucket. The notification is tracked separately.";
    const updated = { ...baseline, manager: "Alchemy", drift: "Matches", nativeId: bucket, lifecycleStack: stack,
      lastCheckedAt: check.checkedAt, detail, differences: [] };
    const note = "The separate datasources bucket check ran at " + check.checkedAt + " and expires at " + check.expiresAt +
      ". The full inventory collected evidence through " + snapshot.collectedThrough + ".";
    return JSON.stringify({ ...snapshot, resources: snapshot.resources.map(row => row === rows[0] ? updated : row),
      coverage: { ...snapshot.coverage, pending: [...snapshot.coverage.pending, note] },
      independentChecks: { ...checks, datasourcesR2: check } });
  } catch {
    return raw;
  }
}

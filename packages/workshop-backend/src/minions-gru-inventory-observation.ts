import { isRecord, latestProof, timestamp, validHash } from "./inventory-proof";

const account = "5c607dfb7e9c7662ae6f4f021bc4d6a6";
const id = "0ab782657c5e4e5a9573144985aa4616";
const name = "minions-gru";
const worker = "minions-sentron";
const stack = "BilyStorageKV8915b4d445ec12db759c770e76205dfd";
const revision = "8a6ab8cf93441e5e2354ba1386250e4a4bd0c456";
const version = "2d257672-b0f4-4a7c-b5f5-3a9dd7998e44";
const prefix = "inventory/kv-proofs/v1/minions-gru/";
const sixHours = 6 * 3600000;

// A later restored head must still contain the original retained resource and output bytes.
const adoption = {
  committedAt: "2026-12-03T12:43:50.186Z",
  commit: "8ec0c916ed97a9d7dcd99881388b19ff5c241fb8",
  treeSha256: "5d395ac3f330c35db5c762db8434b37d3195e4d92bab5f4e7aea999e4226d405",
  stateSha256: "0af4cbd4e9bc88f77a9dbd36b22be9ed2c4a96b1c6665093606a380e46a43f6e",
};
const retained = {
  stack, resourceType: "Cloudflare.KV.Namespace", removalPolicy: "retain", providerMode: "live", namespaceId: id,
  snapshotSha256: "7c6e4c4c71f92337f60f8947376b8491efebca42ce583394b4ac88e0ee144d23",
  resourceSha256: "ca0f44e3fde9a56c6f6afeb4bfaaa7252c0313272ff5290371709994e135e5f1",
  outputSha256: "416d75408c63e9c47a62610d327f49871df080da56924b86bf6d9e704c213164",
};
const namespace = { id, title: name, supports_url_encoding: true };
const binding = { name: "KV", type: "kv_namespace", namespace_id: id };
const sourceReference = "minions-sentron/wrangler.jsonc @ 8a6ab8cf.";
const proofFields = ["schemaVersion", "accountId", "generation", "commit", "treeSha256", "stateSha256", "observedAt",
  "sourceCensus", "source", "native", "serving", "retained"];

function exactFields(value: unknown, fields: Record<string, unknown>): boolean {
  return isRecord(value) && Object.keys(value).length === Object.keys(fields).length &&
    Object.entries(fields).every(([key, field]) => Object.hasOwn(value, key) && value[key] === field);
}

function verified(proof: Record<string, unknown>, keyTime: number, now: number) {
  const { sourceCensus, source, native, serving, generation, commit } = proof;
  if (Object.keys(proof).length !== proofFields.length || !proofFields.every(field => Object.hasOwn(proof, field)) ||
      proof.schemaVersion !== 1 || proof.accountId !== account || typeof generation !== "number" ||
      !Number.isSafeInteger(generation) || generation < 4 || !validHash(commit, 40) ||
      !validHash(proof.treeSha256, 64) || !validHash(proof.stateSha256, 64) || !exactFields(proof.retained, retained) ||
      !isRecord(sourceCensus) || !isRecord(source) || !isRecord(native) || !isRecord(serving)) return null;
  if (generation === 4 && (commit !== adoption.commit || proof.treeSha256 !== adoption.treeSha256 ||
      proof.stateSha256 !== adoption.stateSha256)) return null;
  if (generation > 4 && commit === adoption.commit) return null;
  if (!exactFields(sourceCensus, { startedAt: sourceCensus.startedAt, completedAt: sourceCensus.completedAt, reviewed: 86 }) ||
      !exactFields(source, {
    repo: worker, ref: "refs/heads/main", revision, file: "wrangler.jsonc", gitBlob: "b423189c871ea71b727e1a3257bf453fe3a4a412",
    binding: "KV", checkedAt: source.checkedAt,
  })) return null;
  if (!exactFields(native, { listed: native.listed, byId: native.byId, checkedAt: native.checkedAt,
    configurationSha256: "8529d471099a54fc2712b3f8176bdb3e91cdd974e39334eaa945b7f491d5a315" }) ||
      !exactFields(native.listed, namespace) || !exactFields(native.byId, namespace)) return null;
  if (!exactFields(serving, { worker, deployment: "584805da-5043-4ba3-8887-d2a814c90d32", version, number: 2, percentage: 100,
    mutableBinding: serving.mutableBinding, allocatedBinding: serving.allocatedBinding, checkedAt: serving.checkedAt }) ||
      !exactFields(serving.mutableBinding, binding) || !exactFields(serving.allocatedBinding, binding)) return null;

  const first = timestamp(sourceCensus.startedAt), sourceAt = timestamp(source.checkedAt), last = timestamp(sourceCensus.completedAt);
  const nativeAt = timestamp(native.checkedAt), servingAt = timestamp(serving.checkedAt), observed = timestamp(proof.observedAt);
  if (!(timestamp(adoption.committedAt) <= first && first <= sourceAt && sourceAt <= last &&
      last <= Math.min(nativeAt, servingAt) && Math.max(nativeAt, servingAt) <= observed && observed === keyTime &&
      now - first < sixHours && observed <= now + 60000)) return null;
  return { checkedAt: new Date(observed).toISOString(), expiresAt: new Date(first + sixHours).toISOString(),
    generation, commit, sourceRevision: revision, servingVersion: version };
}

/** Replace the one unverified baseline row while its separate retained-namespace proof is current. */
export async function includeMinionsGruObservation(raw: string, kv: KVNamespace, now = Date.now()): Promise<string> {
  try {
    const snapshot: unknown = JSON.parse(raw);
    if (!isRecord(snapshot) || snapshot.schemaVersion !== 1 || !isRecord(snapshot.coverage) ||
        !Array.isArray(snapshot.coverage.pending) || !Array.isArray(snapshot.resources) ||
        (snapshot.independentChecks !== undefined && !isRecord(snapshot.independentChecks))) return raw;
    const through = timestamp(snapshot.collectedThrough);
    if (!(timestamp(snapshot.checkedAt) <= through && through < timestamp(adoption.committedAt))) return raw;
    const candidates = snapshot.resources.filter(row => isRecord(row) && row.environment === "Production" &&
      (row.nativeId === id || (row.kind === "KV namespace" && row.name === name)));
    const [row] = candidates;
    if (candidates.length !== 1 || row.kind !== "KV namespace" || row.name !== name || row.manager !== "Unverified" ||
        row.drift !== "Unchecked" || row.nativeId != null || row.lifecycleStack != null || row.lastCheckedAt != null ||
        typeof row.detail !== "string" || !row.detail.includes(sourceReference)) return raw;

    const latest = await latestProof(kv, prefix);
    const check = latest && verified(latest.value, latest.observedMillis, now);
    if (!check) return raw;
    const detail = "Alchemy retains the original KV namespace. Cloudflare verified its metadata and the KV binding on " +
      "the serving minions-sentron Worker at " + check.checkedAt + ".";
    const updated = { ...row, manager: "Alchemy", drift: "Matches", nativeId: id, lifecycleStack: stack,
      lastCheckedAt: check.checkedAt, detail, differences: [] };
    const note = "The minions-gru KV namespace was checked separately at " + check.checkedAt +
      ". The full inventory collected evidence through " + snapshot.collectedThrough + ".";
    return JSON.stringify({ ...snapshot, resources: snapshot.resources.map(item => item === row ? updated : item),
      coverage: { ...snapshot.coverage, pending: [...snapshot.coverage.pending, note] },
      independentChecks: { ...snapshot.independentChecks, minionsGruKv: check } });
  } catch {
    return raw;
  }
}

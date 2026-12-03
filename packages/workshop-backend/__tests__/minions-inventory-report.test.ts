import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, expect, it, vi } from "vitest";
import worker from "../src/server";
import fixture from "./fixtures/minions-inventory.json";

const now = Date.parse("2026-12-03T06:00:00.000Z");
const path = "https://os.example/api/alchemy/inventory";
const issuer = "https://inventory-access.invalid";
const audience = "inventory-test";
const admin = "verified@example.invalid";
const prefix = "inventory/route-proofs/v1/minions/";
const id = fixture.original.routes[0].id;
const baseline = { schemaVersion: 1, checkedAt: "2026-12-02T01:00:13.217Z", collectedThrough: "2026-12-02T01:45:38.385Z",
  coverage: { sourcesReviewed: 86, sourcesInScope: 86, pending: ["Existing dated follow-up"] },
  resources: [{ environment: "Sandbox", name: "isolated fixture" }] };

function observation(at: string) {
  const original = fixture.original, native = { id, script: "minions", pattern: original.routes[0].pattern, request_limit_fail_open: false };
  return { schemaVersion: 1, generation: 3, commit: "a".repeat(40), treeSha256: "b".repeat(64), stateSha256: "c".repeat(64),
    daily: { schemaVersion: 1, observedAt: at, original, unexpectedFiles: 0, state: Object.fromEntries(Object.keys(original.state).map(k => [k, "matches"])),
      source: { status: "matches", repository: "minions", branch: "main", source: original.ownerSource, current: original.ownerSource, manifest: "infra/alchemy/minions-routes.json" },
      current: { accountId: original.accountId, zoneId: original.zoneId, script: original.script, observedAt: at,
        listed: { status: "ok", result: [native] }, byId: { [id]: { status: "ok", result: native } } } },
    sourceCensus: { startedAt: at, completedAt: at, observations: fixture.repositories.map(repo => ({
      repo, ref: "refs/heads/main", revision: repo === "minions" ? original.ownerSource : "d".repeat(40), checkedAt: at,
    })) } };
}
async function proofKey(value: string, at: string) {
  const sha = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return prefix + String(9999999999999 - Date.parse(at)).padStart(13, "0") + "-" + new Uint8Array(sha).toHex();
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("serves the dated route through the signed administrator path while preserving and superseding complete collections", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const keys = await generateKeyPair("RS256");
  const publicKey = { ...await exportJWK(keys.publicKey), kid: "inventory-test", alg: "RS256" };
  vi.stubGlobal("fetch", async (req: RequestInfo | URL) => {
    expect(String(req instanceof Request ? req.url : req)).toBe(issuer + "/cdn-cgi/access/certs");
    return Response.json({ keys: [publicKey] });
  });
  const assertions = async (email: string) => new SignJWT({ email }).setProtectedHeader({ alg: "RS256", kid: publicKey.kid })
    .setIssuer(issuer).setAudience(audience).setIssuedAt(now / 1000).setExpirationTime(now / 1000 + 300).sign(keys.privateKey);
  const token = await assertions(admin);
  const base = JSON.stringify(baseline), data = new Map<string, string>([["inventory/v1", base]]);
  const storage = { get: vi.fn(async (key: string) => data.get(key) ?? null),
    list: vi.fn(async ({ prefix: requestedPrefix, limit }: { prefix: string; limit: number }) => ({
      keys: [...data.keys()].filter(k => k.startsWith(requestedPrefix)).toSorted().slice(0, limit).map(name => ({ name })),
    })) };
  const runtime = { ADMINS: [admin], CF_ACCESS_ISS: issuer, CF_ACCESS_AUD: audience, ALCHEMY_INVENTORY: storage };
  const request = (jwt: string, method = "GET") => worker.fetch(new Request(path, { method, headers: { "cf-access-jwt-assertion": jwt } }),
    runtime as unknown as Parameters<typeof worker.fetch>[1], {} as ExecutionContext);
  expect((await request("invalid")).status).toBe(403);
  expect((await request(await assertions("outsider@example.invalid"))).status).toBe(403);
  expect((await request(token, "POST")).status).toBe(405);
  expect(storage.get).not.toHaveBeenCalled();
  expect(await (await request(token)).text()).toBe(base);

  const at = new Date(now - 60_000).toISOString();
  const good = observation(at), raw = JSON.stringify(good), key = await proofKey(raw, at);
  data.set(key, raw);
  const response = await request(token);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const result = await response.json() as typeof baseline & { independentChecks: { sourceCensus: { reviewed: number } } };
  expect(result.checkedAt).toBe(baseline.checkedAt); expect(result.collectedThrough).toBe(baseline.collectedThrough);
  expect(result.resources[0]).toEqual(baseline.resources[0]);
  expect(result.resources[1]).toMatchObject({ name: fixture.original.routes[0].pattern, drift: "Matches", nativeId: id, lastCheckedAt: at });
  expect(result.independentChecks.sourceCensus.reviewed).toBe(86);
  expect(data.get("inventory/v1")).toBe(base);

  const next = observation(at);
  const publisher = next.sourceCensus.observations.find(row => row.repo === "minions")!;
  const readObserved = async () => {
    const value = JSON.stringify(next), nextKey = await proofKey(value, at);
    data.delete(key);
    data.set(nextKey, value);
    const body = await (await request(token)).text();
    data.delete(nextKey);
    data.set(key, raw);
    return body;
  };
  next.daily.source.current = "f0aedf588acebc53656fc991c6dd7ae27e5e436f";
  expect(await readObserved()).toBe(base);
  publisher.revision = next.daily.source.current;
  expect(await readObserved()).toBe(base);
  const serving = { publisher: next.daily.source.current, build: "18102402-a345-49f5-b8d9-99bf5949da5b",
    version: "61e1365c-c6d5-40ed-8d38-279795caab94", deployment: "717167e0-8f88-4e0b-b31f-95aa0157af8b",
    etag: "ef8d3f4b178de36b8c146dcf31e5a13d77e2228aa71412f7ce32bd58d22b8426", checkedAt: at };
  Object.assign(next.daily, { serving: { ...serving, version: "different" } });
  expect(await readObserved()).toBe(base);
  Object.assign(next.daily, { serving });
  expect(JSON.parse(await readObserved()).independentChecks.minionsRoute).toMatchObject({
    originalSource: fixture.original.ownerSource, publisherSource: next.daily.source.current, servingVersion: serving.version,
  });
  publisher.ref = "refs/heads/other";
  expect(await readObserved()).toBe(base);
  publisher.ref = "refs/heads/main";
  const latest = { publisher: "95dcc1047d066b6456aba6def9882563a6758706", build: "d5f1cb95-e0fd-445d-86da-6cabb4802afe",
    version: "82b10ddc-4141-42a5-9c14-da740e1f40ef", deployment: "cf1b1d16-7481-45c5-b22f-958a0777aad8",
    etag: "fddf7a509f6e18354ea430cd1e48a5aab5629002a5301f9e019ecf390feb3ed7", checkedAt: at };
  next.daily.source.current = latest.publisher;
  Object.assign(next.daily, { serving: latest });
  expect(await readObserved()).toBe(base);
  publisher.revision = latest.publisher;
  expect(JSON.parse(await readObserved()).independentChecks.minionsRoute).toMatchObject({
    originalSource: fixture.original.ownerSource, publisherSource: latest.publisher, servingVersion: latest.version,
  });
  for (const field of ["publisher", "build", "version", "deployment", "etag"] as const) {
    Object.assign(next.daily, { serving: { ...latest, [field]: serving[field] } });
    expect(await readObserved()).toBe(base);
  }
  Object.assign(next.daily, { serving: { ...latest, checkedAt: "2026-12-02T06:00:00.000Z" } });
  expect(await readObserved()).toBe(base);
  // The revert serves the earlier bytes under a distinct revision, Build, version and allocation.
  const revert = { ...serving, publisher: "ca97a5e62e481ea301cc8563f88729c1dc2b36fd",
    build: "aeae1c55-31d4-4f9a-a697-7141ff609cec", version: "93268b7b-abe7-45f8-a9eb-c26cd1a94da7",
    deployment: "fb7c34e7-3476-4494-9390-90c1b42702f1" };
  next.daily.source.current = revert.publisher;
  Object.assign(next.daily, { serving: revert });
  expect(await readObserved()).toBe(base);
  publisher.revision = revert.publisher;
  expect(JSON.parse(await readObserved()).independentChecks.minionsRoute).toMatchObject({
    originalSource: fixture.original.ownerSource, publisherSource: revert.publisher, servingVersion: revert.version,
  });
  for (const field of ["build", "version", "deployment"] as const) {
    Object.assign(next.daily, { serving: { ...revert, [field]: serving[field] } });
    expect(await readObserved()).toBe(base);
  }
  publisher.revision = next.daily.source.current = "e".repeat(40);
  Object.assign(next.daily, { serving: { ...latest, publisher: publisher.revision } });
  expect(await readObserved()).toBe(base);

  data.set(key, raw + " ");
  expect(await (await request(token)).text()).toBe(base);
  data.delete(key);
  const malformed = structuredClone(good); malformed.daily.state["__stack_output__.json"] = "missing";
  const bad = JSON.stringify(malformed), badKey = await proofKey(bad, at);
  data.set(badKey, bad); expect(await (await request(token)).text()).toBe(base);
  data.set(key, raw); expect(await (await request(token)).text()).toBe(base);
  data.delete(badKey); data.delete(key);
  const expired = new Date(now - 7 * 3600000).toISOString(), old = JSON.stringify(observation(expired));
  data.set(await proofKey(old, expired), old); expect(await (await request(token)).text()).toBe(base);
  data.set(key, raw);
  const complete = JSON.stringify({ ...baseline, checkedAt: at, collectedThrough: at, resources: [...baseline.resources, { environment: "Production", nativeId: id }] });
  data.set("inventory/v1", complete); expect(await (await request(token)).text()).toBe(complete);
});

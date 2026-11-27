import { describe, expect, it, vi } from "vitest";
import { serveAlchemyInventory } from "../src/alchemy-inventory";

describe("Bily OS infrastructure inventory", () => {
  const get = vi.fn(async () => '{"schemaVersion":1}');
  const env = { ADMINS: ["operator@example.com"], ALCHEMY_INVENTORY: { get } } as unknown as Cloudflare.Env;
  const req = new Request("https://os.example.com/api/alchemy/inventory");
  it("requires a signed administrator before reading private inventory", async () => {
    get.mockClear();
    expect((await serveAlchemyInventory(req, env, async () => null)).status).toBe(403);
    expect((await serveAlchemyInventory(req, env, async () => ({ email: "other@example.com" }))).status).toBe(403);
    expect(get).not.toHaveBeenCalled();
    const res = await serveAlchemyInventory(req, env, async () => ({ email: "operator@example.com" }));
    expect(await res.json()).toEqual({ schemaVersion: 1 });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(get).toHaveBeenCalledWith("inventory/v1");
  });
  it("denies writes and reports missing data", async () => {
    const verify = async () => ({ email: "operator@example.com" });
    expect((await serveAlchemyInventory(new Request(req, { method: "POST" }), env, verify)).status).toBe(405);
    expect((await serveAlchemyInventory(req, { ADMINS: env.ADMINS } as Cloudflare.Env, verify)).status).toBe(503);
  });
});

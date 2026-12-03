import { verifyCfAccessJwt } from "./access";
import { includeMinionsObservation } from "./minions-inventory-observation";

export function deploymentAdmin(name: string | undefined, configured: unknown): boolean {
  if (!name || !configured) return false;
  const admins: unknown = typeof configured === "string" ? JSON.parse(configured) : configured;
  if (!Array.isArray(admins)) throw new TypeError("ADMINS must be an array of usernames.");
  return admins.includes(name);
}

/** Read the private rollout snapshot for a verified Bily OS administrator. */
export async function serveAlchemyInventory(request: Request, env: Cloudflare.Env & {
  CF_ACCESS_ISS?: string; CF_ACCESS_AUD?: string;
}, verify = verifyCfAccessJwt): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store", "Content-Type": "application/json", "X-Content-Type-Options": "nosniff" };
  const error = (status: number, message: string) => Response.json({ error: message }, { status, headers });
  const identity = await verify(request, env);
  if (typeof identity?.email !== "string" || !deploymentAdmin(identity.email, env.ADMINS)) return error(403, "Administrator access is required.");
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
  const inventory = env.ALCHEMY_INVENTORY;
  const snapshot = await inventory?.get("inventory/v1");
  return snapshot && inventory ? new Response(await includeMinionsObservation(snapshot, inventory), { headers })
    : error(503, "The first infrastructure check has not been published.");
}

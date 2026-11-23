// Admin guard: the admin console must be reachable only on the real hostname
// and only with a valid Cloudflare Access token. Fails closed (404/401/403).
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Context, Next } from "hono";

const ADMIN_HOSTS = new Set(["sky.incitat.io", "localhost", "127.0.0.1"]);
const DEFAULT_TEAM = "incitatio.cloudflareaccess.com";

type Verify = (token: string, env: GuardEnv) => Promise<{ email: string } | null>;
export interface GuardEnv {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ADMIN_EMAILS?: string;
}

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export const verifyAccessToken: Verify = async (token, env) => {
  const domain = (env.ACCESS_TEAM_DOMAIN || DEFAULT_TEAM)
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain)) return null;
  const issuer = `https://${domain}`;
  if (!keySets.has(issuer)) {
    keySets.set(issuer, createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)));
  }
  try {
    const { payload } = await jwtVerify(token, keySets.get(issuer)!, {
      issuer,
      algorithms: ["RS256"],
      ...(env.ACCESS_AUD ? { audience: env.ACCESS_AUD } : {}),
    });
    const email = String(payload.email || "").toLowerCase();
    return email ? { email } : null;
  } catch {
    return null;
  }
};

export function adminGuard(verifyFn: Verify = verifyAccessToken) {
  return async (c: Context, next: Next) => {
    const host = new URL(c.req.url).hostname;
    if (!ADMIN_HOSTS.has(host)) return c.notFound();
    const env = (c.env ?? {}) as GuardEnv;
    const token = c.req.header("Cf-Access-Jwt-Assertion");
    if (!token) return c.json({ ok: false, error: "unauthorized" }, 401);
    const who = await verifyFn(token, env);
    if (!who) return c.json({ ok: false, error: "unauthorized" }, 401);
    const allow = (env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allow.length && !allow.includes(who.email)) {
      return c.json({ ok: false, error: "forbidden" }, 403);
    }
    c.set("adminEmail", who.email);
    await next();
  };
}

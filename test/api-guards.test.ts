import test from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import api from "../functions/api/handler.ts";
import { signJWT } from "../functions/middleware/auth.ts";

const SECRET = "test-secret-test-secret-test-secret";

// Tiny fake D1: users table reports "active"; observations keep an owner per id.
function fakeEnv() {
  const owners = new Map<string, string>();
  const prefs = new Map<string, string>();
  const DB = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) { args = a; return stmt; },
        async first() { return { status: "active" }; },
        async run() {
          if (/INSERT INTO observations/.test(sql)) {
            const id = String(args[0]); const user = String(args[1]);
            if (owners.has(id) && owners.get(id) !== user) return { meta: { changes: 0 } };
            owners.set(id, user);
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 1 } };
        },
      };
      return stmt;
    },
  };
  const USER_PREFS = { put: async (k: string, v: string) => { prefs.set(k, v); }, get: async (k: string) => prefs.get(k) ?? null };
  return { DB, USER_PREFS, JWT_SECRET: SECRET };
}
async function app(sub: string) {
  const a = new Hono();
  a.route("/api", api);
  const session = await signJWT({ sub, email: sub + "@example.com", name: sub, provider: "google" }, SECRET);
  return { a, headers: { Cookie: `session=${session}`, "Content-Type": "application/json" } as Record<string, string> };
}
const obs = (id: string) => JSON.stringify({ id, startedAt: "2026-11-24T00:00:00Z", endedAt: "2026-11-24T01:00:00Z", entries: [] });

test("cross-origin cookie writes are refused; own origin is fine", async () => {
  const env = fakeEnv();
  const { a, headers } = await app("u1");
  const bad = await a.request("https://sky.incitat.io/api/prefs", { method: "PUT", headers: { ...headers, Origin: "https://ride.incitat.io" }, body: "{}" }, env);
  assert.equal(bad.status, 403);
  const good = await a.request("https://sky.incitat.io/api/prefs", { method: "PUT", headers: { ...headers, Origin: "https://sky.incitat.io" }, body: "{}" }, env);
  assert.equal(good.status, 200);
});
test("preferences must be a small object", async () => {
  const env = fakeEnv();
  const { a, headers } = await app("u1");
  const put = (body: string) => a.request("https://sky.incitat.io/api/prefs", { method: "PUT", headers, body }, env);
  assert.equal((await put("[1,2]")).status, 400);
  assert.equal((await put("not json")).status, 400);
  assert.equal((await put(JSON.stringify({ x: "a".repeat(20000) }))).status, 413);
  assert.equal((await put(JSON.stringify({ lang: "en" }))).status, 200);
});
test("an observation id owned by another user is never overwritten", async () => {
  const env = fakeEnv();
  const one = await app("u1");
  const two = await app("u2");
  const post = (c: Awaited<ReturnType<typeof app>>, id: string) => c.a.request("https://sky.incitat.io/api/observations", { method: "POST", headers: c.headers, body: obs(id) }, env);
  assert.equal((await post(one, "abc-123")).status, 201);
  assert.equal((await post(one, "abc-123")).status, 201);
  assert.equal((await post(two, "abc-123")).status, 409);
});
test("the anonymous event route is gone", async () => {
  const { readFileSync } = await import("node:fs");
  assert.ok(!/\/api\/event/.test(readFileSync(new URL("../functions/[[path]].ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "")));
});

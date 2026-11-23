import test from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { adminGuard } from "../functions/middleware/admin-guard.ts";

const ok = async (t: string) => (t === "good" ? { email: "rob@example.com" } : null);
function app(env: Record<string, string> = {}) {
  const a = new Hono();
  a.use("*", adminGuard(ok));
  a.get("/", (c) => c.text("secret"));
  return (url: string, headers: Record<string, string> = {}) => a.request(url, { headers }, env);
}

test("pages.dev host gets 404 even with a good token", async () => {
  const r = await app()("https://heavenward.pages.dev/", { "Cf-Access-Jwt-Assertion": "good" });
  assert.equal(r.status, 404);
});
test("preview host gets 404", async () => {
  assert.equal((await app()("https://abc123.heavenward.pages.dev/")).status, 404);
});
test("no token on the real host gets 401", async () => {
  assert.equal((await app()("https://sky.incitat.io/")).status, 401);
});
test("bad token gets 401", async () => {
  const r = await app()("https://sky.incitat.io/", { "Cf-Access-Jwt-Assertion": "bad" });
  assert.equal(r.status, 401);
});
test("good token on the real host passes", async () => {
  const r = await app()("https://sky.incitat.io/", { "Cf-Access-Jwt-Assertion": "good" });
  assert.equal(r.status, 200);
});
test("email not on ADMIN_EMAILS gets 403", async () => {
  const r = await app({ ADMIN_EMAILS: "other@example.com" })("https://sky.incitat.io/", { "Cf-Access-Jwt-Assertion": "good" });
  assert.equal(r.status, 403);
});
test("the Access email header alone is not trusted", async () => {
  const r = await app()("https://sky.incitat.io/", { "Cf-Access-Authenticated-User-Email": "rob@example.com" });
  assert.equal(r.status, 401);
});

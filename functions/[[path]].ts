import { Hono } from "hono";
import { handle } from "hono/cloudflare-pages";
import auth from "./auth/handler.js";
import api from "./api/handler.js";
import admin from "./admin/handler.js";
import mcp, { handleRpc, wellKnown } from "./mcp/handler.ts";
import { handleWeather, type CacheLike } from "./weather/core.ts";

interface Env {
  DB: D1Database;
  USER_PREFS: KVNamespace;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  MICROSOFT_CLIENT_ID: string;
  MICROSOFT_CLIENT_SECRET: string;
  JWT_SECRET: string;
  ASSETS: Fetcher;
}

const app = new Hono<{ Bindings: Env }>();

// ── Public cloud forecast (no auth): one Open-Meteo call per 0.1° cell per
// hour, kept in the Cache API. Registered before the /api sub-app so its
// auth middleware never runs for it. ──
app.get("/api/weather", (c) =>
  handleWeather(c.req.raw, {
    // DOM typings shadow the Workers CacheStorage, which adds `default`.
    cache: typeof caches !== "undefined" ? (caches as unknown as { default: CacheLike }).default : null,
    fetch: (url) => fetch(url, { headers: { Accept: "application/json" } }),
    now: () => Date.now(),
    waitUntil: (p) => c.executionCtx.waitUntil(p),
  }),
);

app.route("/auth", auth);
app.route("/api", api);
app.route("/admin", admin);
app.post("/mcp/", (c) => handleRpc(c as never)); // trailing slash, same endpoint
app.route("/mcp", mcp);
app.route("/.well-known", wellKnown);

export const onRequest = handle(app);

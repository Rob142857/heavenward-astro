import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { resolve } from "path";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "package.json"), "utf8"),
) as { version: string };

function gitShortSha(): string {
  try {
    return execSync("git rev-parse --short HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    return "local";
  }
}

const APP_VERSION = pkg.version;
const APP_BUILD = `${gitShortSha()}.${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;

export default defineConfig({
  root: ".",
  publicDir: "public",
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_BUILD__: JSON.stringify(APP_BUILD),
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "src"),
      "@engine": resolve(import.meta.dirname, "src/engine"),
      "@catalog": resolve(import.meta.dirname, "src/catalog"),
      "@ui": resolve(import.meta.dirname, "src/ui"),
      "@api": resolve(import.meta.dirname, "src/api"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    target: "es2022",
    rollupOptions: {
      input: resolve(import.meta.dirname, "index.html"),
      output: {
        // Content hashes normally make chunks immutable, but a custom-domain
        // edge once cached the SPA's HTML fallback at a not-yet-propagated
        // chunk URL. When that same content hash appeared in a later deploy,
        // the poisoned HTML response survived for a year. Including the
        // release id makes every deployment's lazy chunks a new namespace.
        chunkFileNames: `assets/[name]-${APP_BUILD}-[hash].js`,
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "icons/*.png"],
      manifest: {
        name: "Heavenward — Tonight's Sky",
        short_name: "Heavenward",
        description:
          "Dusk-till-dawn astronomical event report for your location",
        theme_color: "#0a0e1a",
        background_color: "#0a0e1a",
        display: "standalone",
        orientation: "portrait-primary",
        scope: "/",
        start_url: "/",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            // Full-bleed background, artwork inside the 80% safe zone, so the
            // OS can crop it to a circle or squircle without clipping.
            src: "/icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,json}"],
        // Cloudflare Pages config files are never served (404). One 404 in the
        // precache list fails the whole service-worker install.
        // The AI sky guide's runtime and worker (~12 MB, used only after a person
        // opts in) are cached on first use (see runtimeCaching), not downloaded on
        // every first visit and every update.
        globIgnores: ["**/node_modules/**", "_routes.json", "_headers", "_redirects", "assets/lib-*.js", "assets/webllm-worker-*.js", "data/darkness/**"],
        maximumFileSizeToCacheInBytes: 7 * 1024 * 1024, // WebLLM worker/runtime chunks are large
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/auth\//,
          /^\/admin(?:\/|$)/,
          /^\/cdn-cgi\/access(?:\/|$)/,
        ],
        runtimeCaching: [
          {
            // Sky-darkness grid (index + 40 KB tiles): fetched only for the places a person looks at,
            // then served from cache, also offline. Refreshed in the background when the grid is rebuilt.
            urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
              sameOrigin && url.pathname.startsWith("/data/darkness/"),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "darkness-grid",
              expiration: { maxEntries: 120, maxAgeSeconds: 86400 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // WebLLM runtime and its worker; fetched on first use of the AI
            // sky guide, then served from cache (also offline).
            urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
              sameOrigin &&
              /^\/assets\/(?:lib|webllm-worker)-[^/]+\.js$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "ai-runtime",
              expiration: { maxEntries: 4, maxAgeSeconds: 86400 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Cloud forecast from our own Function (which caches Open-Meteo
            // per cell per hour). The browser never calls Open-Meteo itself.
            // Offline, the last answer (up to 3 h old) still shades tonight.
            urlPattern: /^https?:\/\/[^/]+\/api\/weather(?:\?|$)/i,
            handler: "NetworkFirst",
            options: {
              cacheName: "weather-cache",
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 10, maxAgeSeconds: 3 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /^https:\/\/skyview\.gsfc\.nasa\.gov\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "skyview-images",
              expiration: { maxEntries: 50, maxAgeSeconds: 86400 * 7 },
            },
          },
          {
            // LiteRT's ~30 MB WASM file is larger than Cloudflare Pages'
            // per-file limit, so the package loads it from jsDelivr. Cache
            // that versioned runtime after the first successful use; a user
            // who already saved 2 GB of model weights should not lose Gemma
            // merely because the CDN is unavailable on their next visit.
            urlPattern:
              /^https:\/\/cdn\.jsdelivr\.net\/npm\/@litert-lm\/core@.*\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "litert-runtime",
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 86400 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
  },
});

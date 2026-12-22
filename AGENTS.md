# Heavenward: notes for agents

"What is worth going outside for tonight?" PWA at https://sky.incitat.io. TypeScript, Vite, vanilla DOM; Cloudflare Pages Functions (Hono) with D1 and KV. The app computes its astronomy in the browser. The `/mcp` tools are the exception: they compute on the server, from the location the caller sends.

## Layout
- `src/engine/` astronomy (pure functions) · `src/catalog/` shipped data · `src/services/` · `src/ui/` · `src/chart/`
- `functions/[[path]].ts` routes `/api` (incl. public `/api/weather`), `/auth`, `/admin`, `/mcp`, `/.well-known`
- `schema.sql` D1 tables · `scripts/` catalog and data checks · `test/` unit · `e2e/mobile/` Playwright
- More rules: `.github/copilot-instructions.md` and `.github/instructions/`

## Test and check (pnpm 11, Node 24)
- `pnpm install`, then `pnpm test` (Node test runner; needs dependencies installed). The tests are TypeScript run directly by Node, so use Node 24, even though `engines` says 20.18+
- `pnpm typecheck` (tsc, i18n and sky-data checks). There is no lint script.
- `pnpm build` (typecheck, Vite build, MCP catalog) · `pnpm dev` for local work
- `pnpm test:mobile` runs Playwright browsers. First time: `pnpm exec playwright install chromium webkit`.
  Refresh baselines (`pnpm test:mobile:update`) only after an intended UI change.

## Deploy (only when your task says to)
- Live is the Pages **`production`** branch, not `main`: `pnpm run deploy` (builds, then deploys `dist`).
- `pnpm run deploy:preview` publishes the `preview` branch and does not change the live site.
- After: `pnpm exec wrangler pages deployment list --project-name heavenward` (expect Production, `production`),
  then a no-cache request to `https://sky.incitat.io/about` (and `/sw.js` if PWA freshness is in doubt).
- **Before:** deploy only reviewed code that is merged and matches `origin/main`, and write down the current production deployment id.
- **Undo:** Cloudflare dashboard, Workers & Pages, `heavenward`, Deployments, the three dots beside the id you wrote down,
  "Rollback to this deployment". Preview deployments cannot be rollback targets. This does not undo database changes.

## Red lines
- Location is private. Precise coordinates stay on the device; anything sent to the server is coarsened
  (about 11 km). Do not log or store raw GPS.
- Tests, screenshots and commits use invented or public example places only: no real person's
  coordinates, address, email or other personal data.
- D1 holds user accounts and analytics (emails, IPs, places). Never commit exports or copies of it.
- **Any database change (schema, migration, data edit, delete) needs the owner's yes first.**
- Secrets (OAuth client secrets, `JWT_SECRET`) go in `.dev.vars` locally or Cloudflare, never in git.
- Keep D1 queries parameterised; `/admin` must stay behind the Cloudflare Access check.
- Catalog data has its own licences (CC BY-SA 4.0): keep attributions (`NOTICE`, `README.md`).

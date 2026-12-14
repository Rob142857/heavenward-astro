import test from "node:test";
import assert from "node:assert/strict";
import { createDarknessLookup, DARKNESS_SOURCE, type FetchFn } from "../src/services/darkness.ts";

// Fake grid: 0.05 degree cells, 2 x 2 cell tiles (tile 0-0 covers lat 89.9..90, lon -180..-179.9).
const index = { v: 2, cell: 0.05, tileCells: 2, tileDeg: 0.1, qMin: -3.3, qSpan: 5.3, tiles: ["0-0"] };
const ok = (body: unknown, bytes?: number[]) => ({
  ok: true,
  json: async () => body,
  arrayBuffer: async () => new Uint8Array(bytes ?? []).buffer,
});
const bad = { ok: false, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
function fake(tile: number[] | null, calls: string[] = []): FetchFn {
  return async (url) => {
    calls.push(url);
    if (url.endsWith("index.json")) return ok(index);
    if (url.includes("/t0-0.bin") && tile) return ok({}, tile);
    return bad;
  };
}
const NW = [89.99, -179.99] as const; // row 0, col 0

test("reads brightness from the cell on the log scale", async () => {
  const v = await createDarknessLookup(fake([130, 1, 1, 1]))(...NW);
  const expected = 10 ** (((130 - 2) / 253) * 5.3 - 3.3);
  assert.ok(v !== null && Math.abs(v - expected) < 1e-9);
});

test("byte 1 is land with no artificial light (0); byte 0 is no coverage (null)", async () => {
  assert.equal(await createDarknessLookup(fake([1, 0, 0, 0]))(...NW), 0);
  assert.equal(await createDarknessLookup(fake([0, 1, 1, 1]))(...NW), null);
});

test("a spot in an unlisted tile (open water, no data) gives null, never class 1", async () => {
  assert.equal(await createDarknessLookup(fake([1, 1, 1, 1]))(50, -40), null);
  assert.equal(await createDarknessLookup(fake([1, 1, 1, 1]))(0, 0), null);
});

test("a listed tile that fails to load, or is the wrong size, gives null (a fault, not dark)", async () => {
  assert.equal(await createDarknessLookup(fake(null))(...NW), null);
  assert.equal(await createDarknessLookup(fake([5, 5, 5]))(...NW), null); // 3 bytes, not 4
});

test("bad input and a missing or malformed index give null", async () => {
  const lk = createDarknessLookup(fake([5, 5, 5, 5]));
  assert.equal(await lk(Number.NaN, 0), null);
  assert.equal(await lk(95, 0), null);
  assert.equal(await createDarknessLookup(async () => bad)(...NW), null);
  const html: FetchFn = async () => ({ ok: true, json: async () => { throw new Error("not json"); }, arrayBuffer: async () => new ArrayBuffer(0) });
  assert.equal(await createDarknessLookup(html)(...NW), null);
  assert.equal(await createDarknessLookup(async () => ok({ nope: true }))(...NW), null);
});

test("edges: lat 90, lat -90, lon 180 and the antimeridian never throw and wrap correctly", async () => {
  const lk = createDarknessLookup(fake([9, 9, 9, 9]));
  assert.ok((await lk(90, -180)) !== null); // top-left cell
  assert.equal(await lk(-90, 0), null); // bottom row, tile not listed
  // lon 180 is the same place as -180
  assert.equal(await lk(89.99, 180), await lk(89.99, -180));
});

test("index and tiles are fetched once, then cached", async () => {
  const calls: string[] = [];
  const lk = createDarknessLookup(fake([9, 9, 9, 9], calls));
  await lk(...NW);
  await lk(89.96, -179.96);
  assert.equal(calls.filter((c) => c.endsWith("index.json")).length, 1);
  assert.equal(calls.filter((c) => c.endsWith(".bin")).length, 1);
});

test("a failed fetch is not cached: the next lookup retries and succeeds", async () => {
  let up = false;
  const f: FetchFn = async (url) => {
    if (!up) return bad;
    if (url.endsWith("index.json")) return ok(index);
    return ok({}, [77, 1, 1, 1]);
  };
  const lk = createDarknessLookup(f);
  assert.equal(await lk(...NW), null); // offline blip
  up = true;
  assert.notEqual(await lk(...NW), null); // back online: works without a reload
});

test("the credit names the Earth Observation Group and CC BY 4.0", () => {
  assert.match(DARKNESS_SOURCE.credit, /Earth Observation Group/);
  assert.equal(DARKNESS_SOURCE.licence, "CC BY 4.0");
});

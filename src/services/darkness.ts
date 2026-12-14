/**
 * Artificial sky brightness at a spot, estimated from satellite night-light radiance.
 *
 * Data: VIIRS Nighttime Lights 2024, Earth Observation Group, Payne Institute for Public Policy, Colorado
 * School of Mines (CC BY 4.0), as processed to 0.5 km points by "Radiance GeoJSON" (Ignacio de Miguel Diaz,
 * CC BY 4.0). scripts/build-darkness-grid.py turns it into a small sampled grid (0.05 degree cells, 10 degree
 * tiles under public/data/darkness/v1/): each cell holds the estimated artificial zenith brightness, from a
 * distance-weighted mean of the night-light radiance within 195 km, calibrated at one point. It is an
 * ESTIMATE, not a measurement and not the Falchi et al. (2016) atlas; the Falchi values replace this grid if
 * its authors supply them (requested 10 Dec 2026).
 *
 * Where the grid has no coverage (open water, or land with no night-light data within 250 km such as a country
 * missing from the source) the lookup returns null and the screen shows nothing: a class is never guessed.
 * Cell byte: 0 = no coverage, 1 = land with no artificial light, 2..255 = log-scaled brightness.
 */
export const DARKNESS_DATA_READY = true;

export const DARKNESS_SOURCE = {
  name: "VIIRS Nighttime Lights 2024",
  credit: "Earth Observation Group, Payne Institute for Public Policy, Colorado School of Mines; processed by I. de Miguel Diaz",
  licence: "CC BY 4.0",
} as const;

/** Artificial zenith brightness in mcd/m2 at the spot, or null when there is no data (never a guess). */
export type DarknessLookup = (lat: number, lon: number) => Promise<number | null>;

interface GridIndex {
  cell: number;
  tileCells: number;
  tileDeg: number;
  qMin: number;
  qSpan: number;
  tiles: string[];
}

export type FetchFn = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }>;

export function createDarknessLookup(fetchFn: FetchFn, base = "/data/darkness/v1"): DarknessLookup {
  let indexP: Promise<GridIndex | null> | null = null;
  const tileCache = new Map<string, Promise<Uint8Array | null>>();

  // A failed fetch is never cached: the next lookup tries again (an offline blip must not switch the chip off).
  const validIndex = (x: unknown): GridIndex | null => {
    const g = x as Partial<GridIndex> | null;
    return g && typeof g.cell === "number" && typeof g.tileCells === "number" && typeof g.qMin === "number" &&
      typeof g.qSpan === "number" && Array.isArray(g.tiles) && g.cell > 0 && g.tileCells > 0
      ? (g as GridIndex)
      : null;
  };
  const getIndex = (): Promise<GridIndex | null> => {
    if (!indexP) {
      const p: Promise<GridIndex | null> = fetchFn(`${base}/index.json`)
        .then((r) => (r.ok ? r.json().then(validIndex) : null))
        .catch(() => null);
      indexP = p;
      void p.then((v) => {
        if (v === null && indexP === p) indexP = null;
      });
    }
    return indexP;
  };
  const getTile = (key: string, cells: number): Promise<Uint8Array | null> => {
    let p = tileCache.get(key);
    if (!p) {
      const mine: Promise<Uint8Array | null> = fetchFn(`${base}/t${key}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer().then((b) => (b.byteLength === cells * cells ? new Uint8Array(b) : null)) : null))
        .catch(() => null);
      p = mine;
      tileCache.set(key, mine);
      void mine.then((v) => {
        if (v === null && tileCache.get(key) === mine) tileCache.delete(key);
      });
    }
    return p;
  };

  return async (lat, lon) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat > 90 || lat < -90) return null;
    const idx = await getIndex();
    if (!idx) return null;
    const lonN = ((((lon + 180) % 360) + 360) % 360) - 180;
    const row = Math.min(Math.floor((90 - lat) / idx.cell), Math.round(180 / idx.cell) - 1);
    const col = Math.min(Math.floor((lonN + 180) / idx.cell), Math.round(360 / idx.cell) - 1);
    const ty = Math.floor(row / idx.tileCells);
    const tx = Math.floor(col / idx.tileCells);
    const key = `${ty}-${tx}`;
    if (!idx.tiles.includes(key)) return null; // a tile with no covered cell is not listed: open water or no data
    const tile = await getTile(key, idx.tileCells);
    if (!tile) return null; // a listed tile that fails to load or is the wrong size is a fault, not "dark"
    const q = tile[(row % idx.tileCells) * idx.tileCells + (col % idx.tileCells)];
    if (q === undefined || q === 0) return null; // 0 = no coverage here
    if (q === 1) return 0; // land with no artificial light
    return 10 ** (((q - 2) / 253) * idx.qSpan + idx.qMin);
  };
}

export const lookupArtificial: DarknessLookup = (lat, lon) => {
  if (!DARKNESS_DATA_READY || typeof fetch === "undefined") return Promise.resolve(null);
  shared ??= createDarknessLookup((u) => fetch(u));
  return shared(lat, lon);
};
let shared: DarknessLookup | undefined;

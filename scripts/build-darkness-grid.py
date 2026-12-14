#!/usr/bin/env python3
"""
Builds the sampled sky-darkness grid used by Heavenward ("estimated dark-sky class").

Input : per-country VIIRS night-light radiance points (0.5 km, 2024), from the open dataset
        "Radiance GeoJSON - Global Night Light Pollution Data 2024" (CC BY 4.0, Ignacio de Miguel Diaz,
        archive.org item radiance-geojson-data-2025), which is built on the VIIRS Nighttime Lights annual
        composite by the Earth Observation Group, Payne Institute, Colorado School of Mines (CC BY 4.0).
Output: public/data/darkness/index.json and tiles t<row>-<col>.bin (200 x 200 bytes each, 10 deg tiles, 0.05 deg cells).

Method (an estimate, NOT the Falchi 2016 atlas, and not a measurement):
  1. Sum the radiance of the 0.5 km points into 0.05 degree cells (mean radiance of the cell).
  2. Skyglow at a cell = C * weighted mean of the radiance of all cells within 195 km, weights proportional to
     d^-2.5 (Walker's law; 195 km is the radius Falchi et al. 2016 integrate to), softened at short range.
  3. C is set so that a wide, uniformly lit suburb of 25 nW/cm2/sr gives a sky of 18.65 mag/arcsec2
     (middle of Bortle class 7, 18.38 to 18.94). One calibration point, stated as a limit in the app.
  Output byte: 0 = no coverage (open water, or land with no night-light data within 250 km, e.g. a country missing
  from the source: the app shows nothing); 1 = land with no artificial light (under 0.0005 mcd/m2);
  2..255 = 2 + round((log10(artificial mcd/m2) + 3.3) / 5.3 * 253).
  Land comes from Natural Earth 50m land (public domain), given as a third argument (GeoJSON).
Replace this whole grid with the Falchi atlas values if the authors supply them.

Usage: python build-darkness-grid.py RAW_DIR OUT_DIR NE_LAND_GEOJSON [L_CACHE.npy]
"""
import gzip, json, math, os, re, sys
import numpy as np
from PIL import Image, ImageDraw

CELL = 0.05
NY, NX = 3600, 7200
KM_PER_DEG = 111.32
CELL_KM = CELL * KM_PER_DEG            # 5.566 km
RADIUS_KM = 195.0
D0_KM = 2.8                              # softening: about half a cell
NATURAL = 0.171168465                    # mcd/m2, 22.00 mag/arcsec2
PT_PER_CELL = (CELL / (15.0 / 3600.0)) ** 2   # 144 points of 15 arc-seconds per cell
# calibration: uniform 25 nW/cm2/sr -> 18.65 mag/arcsec2
_total = 108000000 * 10 ** (-0.4 * 18.65)
C_CAL = (_total - NATURAL) / 25.0
TILE_CELLS = 200
RX = re.compile(rb'"lat":\s*(-?[\d.eE+-]+),\s*"lon":\s*(-?[\d.eE+-]+),\s*"radiance":\s*(-?[\d.eE+-]+)')


def read_country(path):
    lat_l, lon_l, rad_l = [], [], []
    carry = b""
    with gzip.open(path, "rb") as f:
        while True:
            chunk = f.read(16 << 20)
            if not chunk:
                break
            buf = carry + chunk
            cut = buf.rfind(b"}")
            if cut < 0:
                carry = buf
                continue
            carry = buf[cut + 1:]
            m = RX.findall(buf[:cut + 1])
            if m:
                a = np.array(m, dtype=np.float64)
                lat_l.append(a[:, 0]); lon_l.append(a[:, 1]); rad_l.append(a[:, 2])
    if not lat_l:
        return None
    return np.concatenate(lat_l), np.concatenate(lon_l), np.concatenate(rad_l)


def land_mask(geojson_path):
    """1 where a 0.05 degree cell touches land (Natural Earth 50m land), dilated by one cell for coasts."""
    gj = json.load(open(geojson_path, encoding="utf8"))
    img = Image.new("L", (NX, NY), 0)
    dr = ImageDraw.Draw(img)
    def px(ring):
        return [((lon + 180.0) / CELL, (90.0 - lat) / CELL) for lon, lat in ring]
    for ft in gj["features"]:
        g = ft["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            dr.polygon(px(poly[0]), fill=1, outline=1)
            for hole in poly[1:]:
                dr.polygon(px(hole), fill=0)
    m = np.asarray(img, dtype=bool)
    d = m.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            d |= np.roll(np.roll(m, dy, 0), dx, 1)
    return d


def near_data(L, cells=6):
    """True within about 250 km (6 half-degree steps) of any cell that has night-light data."""
    CS = 10
    coarse = (L > 0).reshape(NY // CS, CS, NX // CS, CS).any(axis=(1, 3))
    d = coarse.copy()
    for dy in range(-cells, cells + 1):
        for dx in range(-cells, cells + 1):
            if dy or dx:
                d |= np.roll(np.roll(coarse, dy, 0), dx, 1)
    return np.repeat(np.repeat(d, CS, 0), CS, 1)


def main(raw, out, land_path, cache=None):
    os.makedirs(out, exist_ok=True)
    if cache and os.path.exists(cache):
        L = np.load(cache)
        print("loaded cached radiance grid", cache)
    else:
        L = load_radiance(raw)
        if cache:
            np.save(cache, L)
    build(L, out, land_path)


def load_radiance(raw):
    grid = np.zeros(NY * NX, dtype=np.float64)
    files = sorted(f for f in os.listdir(raw) if f.endswith(".json.gz"))
    for i, fn in enumerate(files):
        r = read_country(os.path.join(raw, fn))
        if r is None:
            print("empty", fn); continue
        lat, lon, rad = r
        rad = np.clip(rad, 0, None)
        row = np.clip(((90.0 - lat) / CELL).astype(np.int64), 0, NY - 1)
        col = np.clip(((lon + 180.0) / CELL).astype(np.int64) % NX, 0, NX - 1)
        grid += np.bincount(row * NX + col, weights=rad, minlength=NY * NX)
        print(f"[{i + 1}/{len(files)}] {fn} points={len(lat)}", flush=True)
    return (grid / PT_PER_CELL).reshape(NY, NX).astype(np.float32)   # mean radiance of each cell


def build(L, out, land_path):

    art = np.zeros((NY, NX), dtype=np.float32)
    pad_r = int(math.ceil(RADIUS_KM / CELL_KM)) + 1
    BAND = 50
    for r0 in range(0, NY, BAND):
        r1 = min(r0 + BAND, NY)
        a0, a1 = max(0, r0 - pad_r), min(NY, r1 + pad_r)
        if not L[a0:a1].any():
            continue
        lat_c = 90.0 - (0.5 * (r0 + r1)) * CELL
        cosf = max(math.cos(math.radians(min(abs(lat_c) + 1.5, 85))), 0.05)
        hx = int(math.ceil(RADIUS_KM / (CELL_KM * cosf))) + 1
        hx = min(hx, NX // 2 - 1)
        ys = np.arange(-pad_r, pad_r + 1) * CELL_KM
        xs = np.arange(-hx, hx + 1) * CELL_KM * cosf
        d2 = ys[:, None] ** 2 + xs[None, :] ** 2
        K = np.where(d2 <= RADIUS_KM ** 2, (d2 + D0_KM ** 2) ** -1.25, 0.0)
        K /= K.sum()
        block = np.concatenate([L[a0:a1, -hx:], L[a0:a1], L[a0:a1, :hx]], axis=1).astype(np.float64)
        sh = (block.shape[0] + K.shape[0] - 1, block.shape[1] + K.shape[1] - 1)
        fs = (1 << (sh[0] - 1).bit_length(), 1 << (sh[1] - 1).bit_length())
        conv = np.fft.irfft2(np.fft.rfft2(block, fs) * np.fft.rfft2(K, fs), fs)
        # 'same' region aligned to the block, then drop the longitude padding and the row padding
        cy, cx = K.shape[0] // 2, K.shape[1] // 2
        same = conv[cy:cy + block.shape[0], cx:cx + block.shape[1]]
        res = same[:, hx:hx + NX]
        art[r0:r1] = (C_CAL * res[(r0 - a0):(r0 - a0) + (r1 - r0)]).astype(np.float32)
        print(f"band {r0}", flush=True)
    art = np.clip(art, 0, None)

    covered = land_mask(land_path) & near_data(L)
    q = np.zeros((NY, NX), dtype=np.uint8)
    q[covered] = 1
    pos = covered & (art >= 0.0005)
    q[pos] = np.clip(2 + np.rint((np.log10(art[pos]) + 3.3) / 5.3 * 253), 2, 255).astype(np.uint8)

    tiles = []
    for ty in range(NY // TILE_CELLS):
        for tx in range(NX // TILE_CELLS):
            t = q[ty * TILE_CELLS:(ty + 1) * TILE_CELLS, tx * TILE_CELLS:(tx + 1) * TILE_CELLS]
            if t.any():
                with open(os.path.join(out, f"t{ty}-{tx}.bin"), "wb") as f:
                    f.write(t.tobytes())
                tiles.append(f"{ty}-{tx}")
    index = {
        "v": 2, "cell": CELL, "tileCells": TILE_CELLS, "tileDeg": 10, "qMin": -3.3, "qSpan": 5.3,
        "unit": "mcd/m2 artificial zenith brightness (estimate)", "tiles": tiles,
    }
    with open(os.path.join(out, "index.json"), "w") as f:
        json.dump(index, f, separators=(",", ":"))
    total = sum(os.path.getsize(os.path.join(out, x)) for x in os.listdir(out))
    print("tiles", len(tiles), "bytes", total)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None)

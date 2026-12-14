#!/usr/bin/env python3
"""Prints the estimated class for well-known places from a built grid (sanity check). Usage: check-darkness-grid.py GRID_DIR"""
import json, math, os, sys
d = sys.argv[1]
idx = json.load(open(os.path.join(d, "index.json")))
PLACES = [
 ("Sydney CBD", -33.8688, 151.2093), ("Sydney Parramatta", -33.815, 151.001), ("Sydney Penrith", -33.751, 150.694),
 ("Katoomba (Blue Mts)", -33.713, 150.312), ("Lithgow", -33.484, 150.158), ("Siding Spring Obs.", -31.273, 149.064),
 ("Parkes", -33.137, 148.177), ("Uluru", -25.344, 131.036), ("Melbourne CBD", -37.8136, 144.9631),
 ("Canberra Civic", -35.2809, 149.13), ("Mt Stromlo", -35.32, 149.0), ("Perth CBD", -31.9505, 115.8605),
 ("Hobart CBD", -42.8821, 147.3272), ("Brisbane CBD", -27.4698, 153.0251), ("Alice Springs", -23.698, 133.8807),
 ("London", 51.5074, -0.1278), ("New York Times Sq", 40.758, -73.9855), ("Tokyo Shinjuku", 35.6895, 139.6917),
 ("Mojave NP", 35.0, -115.5), ("Mauna Kea summit", 19.82, -155.47), ("Mid-Atlantic (sea)", 50.0, -40.0), ("Sea east of Sydney", -33.9, 153.5), ("Honolulu", 21.31, -157.86), ("Antimeridian Fiji", -17.8, 179.9), ("Sahara (Algeria)", 25.0, 5.0),
]
def art(lat, lon):
    row = min(int((90 - lat) / idx["cell"]), 3599); col = min(int((lon + 180) / idx["cell"]), 7199)
    ty, tx = row // idx["tileCells"], col // idx["tileCells"]
    k = f"{ty}-{tx}"
    if k not in idx["tiles"]: return None
    t = open(os.path.join(d, f"t{k}.bin"), "rb").read()
    q = t[(row % idx["tileCells"]) * idx["tileCells"] + (col % idx["tileCells"])]
    if q == 0: return None
    return 0.0 if q == 1 else 10 ** ((q - 2) / 253 * idx["qSpan"] + idx["qMin"])
def cls(s):
    for n, lim in [(1, 21.99), (2, 21.89), (3, 21.69), (4, 20.49), (5, 19.5), (6, 18.94), (7, 18.38)]:
        if s >= lim: return str(n)
    return "8/9"
for name, lat, lon in PLACES:
    a = art(lat, lon)
    if a is None: print(f"{name:22s} no coverage"); continue
    s = math.log10((a + 0.171168465) / 108000000) / -0.4
    print(f"{name:22s} art={a:9.3f} mcd/m2  SQM={s:5.2f}  class {cls(s)}")

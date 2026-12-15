"""Export the runtime geographic data to public/geo (Stage 3).

Everything is in local metres from the Beni Khiar port node: x east, z south
(the game's -z is north), y up. All grids are little-endian Int16 and row-major
with rows along +z.

  index.json              layout of every grid, the chunk list, landmarks, route
  terrain/{i}_{j}.bin     1 km land chunks: 33 x 33 samples at 30 m, decimetres
  outer.bin               the whole outer box at 120 m, decimetres (far ring)
  depth.bin               EMODnet depth at 100 m over the data box, decimetres (+down)
  shore.bin               signed distance to land at 40 m, metres (+ water, - land)
  route.json              harbour exit, legs, waypoints, spawn (local metres)

Run:  tools/geo/.venv/Scripts/python -I -X utf8 -W ignore tools/geo/export.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import geopandas as gpd
import numpy as np
import rasterio
import shapely
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import Affine
from rasterio.warp import Resampling, reproject
from scipy.ndimage import distance_transform_edt
from shapely.ops import unary_union

from config import BBOX, CRS_LOCAL, CRS_WGS84, LANDMARKS, ORIGIN_LAT, ORIGIN_LON, OUTER_BBOX, ROOT, WORK

OUT = ROOT / "public" / "geo"
CHUNK = 960  # metres
STEP = 30  # metres, Copernicus DEM native
CELLS = CHUNK // STEP  # 32 cells, 33 samples
OUTER_STEP = 120
DEPTH_STEP = 100
SHORE_STEP = 40
SHORE_CLAMP = 3000

to_utm = Transformer.from_crs(CRS_WGS84, CRS_LOCAL, always_xy=True)
to_wgs = Transformer.from_crs(CRS_LOCAL, CRS_WGS84, always_xy=True)
OX, OY = to_utm.transform(ORIGIN_LON, ORIGIN_LAT)


def local_bounds(bbox: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    """lon/lat box -> local (x0, z0, x1, z1), z south positive."""
    xs, ys = to_utm.transform([bbox[0], bbox[2], bbox[0], bbox[2]], [bbox[1], bbox[1], bbox[3], bbox[3]])
    return min(xs) - OX, OY - max(ys), max(xs) - OX, OY - min(ys)


def sample_grid(src: Path, x0: float, z0: float, nx: int, nz: int, step: float, resampling=Resampling.bilinear) -> np.ndarray:
    """Resample a local-CRS raster onto an aligned grid. NaN where there is no data."""
    transform = Affine(step, 0, OX + x0, 0, -step, OY - z0)
    out = np.full((nz, nx), np.nan, np.float32)
    with rasterio.open(src) as ds:
        reproject(
            rasterio.band(ds, 1), out, dst_transform=transform, dst_crs=CRS_LOCAL,
            src_nodata=ds.nodata, dst_nodata=np.nan, resampling=resampling,
        )
    return out


def to_int16(a: np.ndarray, scale: float, fill: float) -> np.ndarray:
    v = np.where(np.isnan(a), fill, a) * scale
    return np.clip(np.round(v), -32000, 32000).astype("<i2")


def local_geom(g):
    """UTM geometry -> local metres (x east, z south)."""
    g = shapely.affinity.translate(g, -OX, -OY)
    return shapely.affinity.scale(g, 1, -1, origin=(0, 0))


# Copernicus DEM GLO-30 reports the sea surface as 0 m (0.5-1 m where it is noisy
# near the coast), the same level as the water surface in the game, so the raw
# DEM hides the sea. Sink every water cell (outside the OSM land polygons of
# coast.gpkg) below the surface: the EMODnet depth where it knows the seabed,
# else a gentle 1 % shelf from the shore, never shallower than SEA_SHELF.
# Inside the mapped harbour polygon the basin is BASIN_DEPTH (features.md §12,
# tier 3). Land cells are kept at least LAND_LIP above the water. Tier 1 data
# with a tier 5 nearshore shelf where the 100 m bathymetry has no detail.
SEA_SHELF = 1.5
SHELF_SLOPE = 0.01
SHELF_MAX = 6.0
BASIN_DEPTH = 2.0
LAND_LIP = 0.4


def with_seabed(grid: np.ndarray, x0: float, z0: float, nx: int, nz: int, step: float, depth_src: Path) -> np.ndarray:
    transform = Affine(step, 0, OX + x0 - step / 2, 0, -step, OY - z0 + step / 2)  # cell centres on the samples
    land = gpd.read_file(WORK / "coast.gpkg", layer="land").to_crs(CRS_LOCAL)
    land_mask = rasterize([(g, 1) for g in land.geometry], out_shape=(nz, nx), transform=transform, fill=0, dtype="uint8").astype(bool)
    harbour = gpd.read_file(WORK / "osm.gpkg", layer="harbour").to_crs(CRS_LOCAL)
    basins = [g for g in harbour[harbour.get("landuse", "") == "harbour"].geometry if g.geom_type in ("Polygon", "MultiPolygon")]
    basin_mask = rasterize([(g, 1) for g in basins], out_shape=(nz, nx), transform=transform, fill=0, dtype="uint8").astype(bool) if basins else np.zeros((nz, nx), bool)
    depth = np.nan_to_num(sample_grid(depth_src, x0, z0, nx, nz, step), nan=0.0)
    shore_dist = distance_transform_edt(~land_mask) * step
    shelf = np.minimum(SEA_SHELF + SHELF_SLOPE * shore_dist, SHELF_MAX)
    floor = -np.maximum.reduce([np.full_like(depth, SEA_SHELF), depth, shelf])
    floor = np.where(basin_mask & ~land_mask, -BASIN_DEPTH, floor)
    land_h = np.maximum(grid, LAND_LIP)
    out = np.where(land_mask, land_h, floor).astype(np.float32)
    water = ~land_mask
    print(f"  seabed: {water.mean() * 100:.0f}% water cells, basin {(basin_mask & water).sum()} cells at {BASIN_DEPTH} m, "
          f"water floor {out[water].min():.0f} .. {out[water].max():.1f} m, land {np.nanmin(out[land_mask]):.1f} .. {np.nanmax(out[land_mask]):.0f} m")
    return out


def export_terrain(index: dict) -> None:
    x0, z0, x1, z1 = local_bounds(BBOX)
    i0, i1 = int(np.floor(x0 / CHUNK)), int(np.ceil(x1 / CHUNK)) - 1
    j0, j1 = int(np.floor(z0 / CHUNK)), int(np.ceil(z1 / CHUNK)) - 1
    nx, nz = (i1 - i0 + 1) * CELLS + 1, (j1 - j0 + 1) * CELLS + 1
    grid = sample_grid(WORK / "dem_local.tif", i0 * CHUNK, j0 * CHUNK, nx, nz, STEP)
    grid = with_seabed(grid, i0 * CHUNK, j0 * CHUNK, nx, nz, STEP, WORK / "depth_local.tif")
    data = to_int16(grid, 10, -10)  # decimetres; no data = -1 m (sea)
    (OUT / "terrain").mkdir(parents=True, exist_ok=True)
    chunks = []
    for j in range(j0, j1 + 1):
        for i in range(i0, i1 + 1):
            a, b = (i - i0) * CELLS, (j - j0) * CELLS
            tile = data[b : b + CELLS + 1, a : a + CELLS + 1]
            if tile.max() < 3:  # no land cell (land is at least LAND_LIP): the sea covers it
                continue
            (OUT / "terrain" / f"{i}_{j}.bin").write_bytes(tile.tobytes())
            chunks.append([i, j, int(tile.min()), int(tile.max())])
    index["terrain"] = {"chunk": CHUNK, "step": STEP, "n": CELLS + 1, "scale": 0.1, "chunks": chunks,
                        "range": [i0, j0, i1, j1]}
    print(f"terrain: {len(chunks)} land chunks of {(i1 - i0 + 1) * (j1 - j0 + 1)}, {sum(c[3] for c in chunks) and max(c[3] for c in chunks) / 10:.0f} m max")


def export_outer(index: dict) -> None:
    x0, z0, x1, z1 = local_bounds(OUTER_BBOX)
    x0, z0 = np.floor(x0 / OUTER_STEP) * OUTER_STEP, np.floor(z0 / OUTER_STEP) * OUTER_STEP
    nx, nz = int(np.ceil((x1 - x0) / OUTER_STEP)) + 1, int(np.ceil((z1 - z0) / OUTER_STEP)) + 1
    grid = sample_grid(WORK / "dem_outer.tif", x0, z0, nx, nz, OUTER_STEP)
    grid = with_seabed(grid, x0, z0, nx, nz, OUTER_STEP, WORK / "depth_outer.tif")
    (OUT / "outer.bin").write_bytes(to_int16(grid, 10, -10).tobytes())
    index["outer"] = {"file": "outer.bin", "x0": float(x0), "z0": float(z0), "nx": nx, "nz": nz, "step": OUTER_STEP, "scale": 0.1}
    print(f"outer: {nx} x {nz} at {OUTER_STEP} m, {np.nanmax(grid):.0f} m max")


def export_depth(index: dict) -> tuple[np.ndarray, dict]:
    x0, z0, x1, z1 = local_bounds(BBOX)
    x0, z0 = np.floor(x0 / DEPTH_STEP) * DEPTH_STEP, np.floor(z0 / DEPTH_STEP) * DEPTH_STEP
    nx, nz = int(np.ceil((x1 - x0) / DEPTH_STEP)) + 1, int(np.ceil((z1 - z0) / DEPTH_STEP)) + 1
    grid = sample_grid(WORK / "depth_local.tif", x0, z0, nx, nz, DEPTH_STEP)
    (OUT / "depth.bin").write_bytes(to_int16(grid, 10, 0).tobytes())
    meta = {"file": "depth.bin", "x0": float(x0), "z0": float(z0), "nx": nx, "nz": nz, "step": DEPTH_STEP, "scale": 0.1}
    index["depth"] = meta
    print(f"depth: {nx} x {nz} at {DEPTH_STEP} m, {np.nanmax(grid):.1f} m deepest, {np.isnan(grid).mean() * 100:.0f}% no data")
    return grid, meta


def export_shore(index: dict) -> None:
    x0, z0, x1, z1 = local_bounds(BBOX)
    x0, z0 = np.floor(x0 / SHORE_STEP) * SHORE_STEP, np.floor(z0 / SHORE_STEP) * SHORE_STEP
    nx, nz = int(np.ceil((x1 - x0) / SHORE_STEP)) + 1, int(np.ceil((z1 - z0) / SHORE_STEP)) + 1
    land = gpd.read_file(WORK / "coast.gpkg", layer="land").to_crs(CRS_LOCAL)
    solids = [g for g in land.geometry]
    harbour = gpd.read_file(WORK / "osm.gpkg", layer="harbour").to_crs(CRS_LOCAL)
    structures = harbour[harbour["man_made"].isin(["breakwater", "pier", "groyne", "jetty"])]
    solids += [g if g.geom_type.endswith("Polygon") else g.buffer(5) for g in structures.geometry]
    custom = ROOT / "data" / "custom" / "beni-khiar-estimates.geojson"
    if custom.exists():
        est = gpd.read_file(custom).to_crs(CRS_LOCAL)
        solids += list(est[est["kind"].isin(["pier", "jetty", "mole"])].geometry)
    transform = Affine(SHORE_STEP, 0, OX + x0, 0, -SHORE_STEP, OY - z0)
    mask = rasterize([(g, 1) for g in solids], out_shape=(nz, nx), transform=transform, fill=0, dtype="uint8", all_touched=True).astype(bool)
    water_dist = distance_transform_edt(~mask) * SHORE_STEP
    land_dist = distance_transform_edt(mask) * SHORE_STEP
    signed = np.where(mask, -land_dist, water_dist)
    (OUT / "shore.bin").write_bytes(np.clip(np.round(signed), -SHORE_CLAMP, SHORE_CLAMP).astype("<i2").tobytes())
    index["shore"] = {"file": "shore.bin", "x0": float(x0), "z0": float(z0), "nx": nx, "nz": nz, "step": SHORE_STEP, "scale": 1.0}
    print(f"shore: {nx} x {nz} at {SHORE_STEP} m, {mask.mean() * 100:.0f}% land incl. {len(solids) - len(land)} structures")


def export_route(index: dict) -> None:
    src = WORK / "route.geojson"
    if not src.exists():
        return
    route = gpd.read_file(src).to_crs(CRS_LOCAL)
    out: dict = {"harbour_exit": [], "legs": {}, "waypoints": [], "spawn": None}
    for _, r in route.iterrows():
        g = local_geom(r.geometry)
        props = {k: (None if (isinstance(v, float) and np.isnan(v)) else v) for k, v in r.drop("geometry").items()}
        kind = props.get("kind")
        if kind == "harbour_exit":
            out["harbour_exit"] = [[round(x, 1), round(z, 1)] for x, z in g.coords]
        elif kind == "leg":
            out["legs"][props.get("name") or props.get("leg") or f"leg{len(out['legs'])}"] = [[round(x, 1), round(z, 1)] for x, z in g.coords]
        elif kind == "waypoint":
            out["waypoints"].append({"x": round(g.x, 1), "z": round(g.y, 1), **{k: v for k, v in props.items() if k != "kind"}})
        elif kind == "spawn":
            out["spawn"] = [round(g.x, 1), round(g.y, 1)]
    (OUT / "route.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    index["route"] = "route.json"
    print(f"route: exit {len(out['harbour_exit'])} pts, legs {list(out['legs'])}, {len(out['waypoints'])} waypoints, spawn {out['spawn']}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    index: dict = {
        "origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON, "crs": CRS_LOCAL},
        "axes": "x east, z south, y up, metres",
        "bbox": [round(v, 1) for v in local_bounds(BBOX)],
        "outer_bbox": [round(v, 1) for v in local_bounds(OUTER_BBOX)],
        "landmarks": {},
        "attribution": [
            "Map data © OpenStreetMap contributors (ODbL)",
            "Elevation: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA",
            "Bathymetry: EMODnet Bathymetry Consortium (2022), CC BY 4.0",
        ],
    }
    for key, lm in LANDMARKS.items():
        x, y = to_utm.transform(lm["lon"], lm["lat"])
        index["landmarks"][key] = {"name": lm["name"], "x": round(x - OX, 1), "z": round(OY - y, 1)}
    export_terrain(index)
    export_outer(index)
    export_depth(index)
    export_shore(index)
    export_route(index)
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"wrote {OUT} ({total / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()

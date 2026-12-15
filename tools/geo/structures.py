"""Export the built structures for Stage 4 to public/geo.

Run after export.py (it adds keys to the index.json that export.py writes):

  tools/geo/.venv/Scripts/python -I -X utf8 -W ignore tools/geo/structures.py

Written files (local metres from the Beni Khiar port node, x east, z south):

  roads/{i}_{j}.json      OSM road centre lines per chunk with class and width
  buildings/{i}_{j}.json  OSM building footprints per 960 m terrain chunk, plus the
                          procedural Medina infill (kind 5, tier 5, kept apart)
  harbour.json            quays, piers, breakwaters, moles, port buildings
                          (OSM tier 1 and the traced tier-4 set from data/custom)
  basin.bin               signed distance to land and structures at 4 m around
                          the port, for collisions inside the basin
  cover.bin               land cover bits at the shore grid: 1 beach, 2 urban,
                          4 farmland, 8 wood/scrub (OSM)
  boats.json              moored boats in the basin and beached boats at Hammamet
                          (count tier 3, positions tier 5, see docs)
  rotonde.json            the Es-Sqala pier parameters with the defaults the game
                          uses when a value is unknown (data/custom/rotonde-pier.json)
  data/custom/medina-generated.geojson  the generated Medina houses (WGS84)

Source tiers (features.md §12): 1 verified geographic data, 2 official
measurements, 3 published approximate figures, 4 photographic estimates,
5 procedural. Every record carries `tier` or `src` so the game can label or
hide it. Nothing here edits the OSM, Copernicus or EMODnet layers.
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import geopandas as gpd
import numpy as np
import shapely
from rasterio.features import rasterize
from rasterio.transform import Affine
from scipy.ndimage import distance_transform_edt
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union, substring

from config import CRS_LOCAL, CRS_WGS84, ROOT, WORK
from export import OUT, CHUNK, OX, OY, local_bounds, local_geom, to_wgs
from config import BBOX

CUSTOM = ROOT / "data" / "custom"
LEVEL_M = 3.2  # storey height used for building:levels (tier 5 default)
BASIN_STEP = 4
BASIN_BOX = (-700, -500, 500, 650)  # local x0, z0, x1, z1 around the port

# kind codes shared with src/structures/
KIND_BUILDING, KIND_KASBAH, KIND_TOWER, KIND_LIGHT, KIND_CITY_WALL, KIND_GENERATED = 0, 1, 2, 3, 4, 5
# height source codes: 0 default by type (tier 5), 1 building:levels (tier 1),
# 2 height tag (tier 1), 3 official (tier 2), 4 photographic (tier 4), 5 generated (tier 5)
SRC_DEFAULT, SRC_LEVELS, SRC_HEIGHT, SRC_OFFICIAL, SRC_PHOTO, SRC_GENERATED = 0, 1, 2, 3, 4, 5

KASBAH_ID = "r15036671"  # OSM relation, historic=castle (walls as a ring with the courtyard hole)
KASBAH_TOWERS = {"w1124308633", "w1124308635", "w1124308639"}
KASBAH_WALL_M = 12.0  # AMVPPC (tier 2)
KASBAH_TOWER_M = 17.0  # provisional photographic estimate 16-18 m (tier 4), see docs/landmarks/kasbah-hammamet.md
LIGHTHOUSE_ID = "w698066640"
LIGHT_POINT_ID = "n1581549884"
LIGHTHOUSE_TOWER_M = 10.0  # EST_LIGHTHOUSE_HEIGHT, tier 5: OSM gives the light but no height
MEDINA_ID = "w227756325"
CITY_WALL_M = 6.0  # EST_MEDINA_WALL_HEIGHT, tier 4 (Commons photos: about two storeys)
CITY_WALL_W = 1.2


def rings_of(poly: Polygon, min_hole=20.0) -> list[list[float]]:
    out = [[round(v, 1) for xy in poly.exterior.coords[:-1] for v in xy]]
    for ring in poly.interiors:
        if Polygon(ring).area >= min_hole:
            out.append([round(v, 1) for xy in ring.coords[:-1] for v in xy])
    return out


def polygons(geom) -> list[Polygon]:
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if isinstance(geom, MultiPolygon):
        return list(geom.geoms)
    if hasattr(geom, "geoms"):
        return [g for part in geom.geoms for g in polygons(part)]
    return []


# Building style for the renderer (features.md §3): what the OSM tags say the
# building is, so hotels get balconies, mosques a minaret, sheds nothing.
STYLE_GENERIC, STYLE_HOTEL, STYLE_APARTMENTS, STYLE_HOUSE, STYLE_MOSQUE, STYLE_RETAIL, STYLE_INDUSTRIAL, STYLE_ROOF = range(8)


def building_style(row) -> int:
    kind = str(row.get("building") or "yes").lower()
    tourism = str(row.get("tourism") or "").lower()
    amenity = str(row.get("amenity") or "").lower()
    shop = row.get("shop")
    if kind == "hotel" or tourism in ("hotel", "hostel", "apartment", "guest_house"):
        return STYLE_HOTEL
    if kind in ("mosque",) or amenity == "place_of_worship":
        return STYLE_MOSQUE
    if kind in ("apartments", "residential", "dormitory"):
        return STYLE_APARTMENTS
    if kind in ("house", "detached", "villa", "bungalow", "semidetached_house", "terrace"):
        return STYLE_HOUSE
    if kind in ("roof", "carport", "canopy"):
        return STYLE_ROOF
    if kind in ("industrial", "warehouse", "hangar", "factory", "garage", "garages", "shed", "hut", "service"):
        return STYLE_INDUSTRIAL
    if kind in ("retail", "commercial", "supermarket", "kiosk") or (isinstance(shop, str) and shop):
        return STYLE_RETAIL
    return STYLE_GENERIC


# Road classes and widths for the ribbons drawn on the terrain (tier 5: OSM
# gives the centre line and class, the widths are typical values).
ROAD_CLASSES = {
    "motorway": (0, 14.0), "motorway_link": (0, 7.0), "trunk": (0, 12.0), "trunk_link": (0, 7.0),
    "primary": (1, 10.0), "primary_link": (1, 6.0), "secondary": (2, 8.0), "secondary_link": (2, 6.0),
    "tertiary": (3, 7.0), "tertiary_link": (3, 5.5), "residential": (4, 5.5), "unclassified": (4, 5.0),
    "living_street": (4, 4.5), "service": (5, 4.0), "track": (6, 3.0),
}


def export_roads(index: dict) -> None:
    roads = gpd.read_file(WORK / "osm.gpkg", layer="roads").to_crs(CRS_LOCAL)
    chunks: dict[tuple[int, int], list] = {}
    n = 0
    for _, row in roads.iterrows():
        cls = ROAD_CLASSES.get(str(row.get("highway") or ""))
        if cls is None or row.geometry is None or row.geometry.is_empty:
            continue
        line = local_geom(row.geometry)
        minx, miny, maxx, maxy = line.bounds
        for j in range(int(math.floor(miny / CHUNK)), int(math.floor(maxy / CHUNK)) + 1):
            for i in range(int(math.floor(minx / CHUNK)), int(math.floor(maxx / CHUNK)) + 1):
                cell = box(i * CHUNK, j * CHUNK, (i + 1) * CHUNK, (j + 1) * CHUNK)
                part = line.intersection(cell)
                if part.is_empty:
                    continue
                pieces = list(part.geoms) if hasattr(part, "geoms") else [part]
                for piece in pieces:
                    if not isinstance(piece, LineString) or piece.length < 2:
                        continue
                    coords = [round(v, 1) for xy in piece.coords for v in xy[:2]]
                    chunks.setdefault((i, j), []).append([cls[0], cls[1], *coords])
                    n += 1
    (OUT / "roads").mkdir(parents=True, exist_ok=True)
    listing = []
    for (i, j), recs in sorted(chunks.items()):
        (OUT / "roads" / f"{i}_{j}.json").write_text(json.dumps({"r": recs}, separators=(",", ":")), encoding="utf-8")
        listing.append([i, j, len(recs)])
    index["roads"] = {"chunks": listing, "classes": ["motorway", "primary", "secondary", "tertiary", "residential", "service", "track"]}
    print(f"roads: {n} pieces in {len(listing)} chunks")


def default_height(kind: str | None, area: float) -> float:
    kind = (kind or "yes").lower()
    if kind in ("apartments",):
        return 4 * LEVEL_M + 0.6
    if kind in ("hotel",):
        return 5 * LEVEL_M + 0.6
    if kind in ("industrial", "warehouse", "hangar", "factory"):
        return 7.0
    if kind in ("church", "mosque", "cathedral", "temple"):
        return 9.0
    if kind in ("roof", "carport"):
        return 3.5
    if kind in ("garage", "garages", "shed", "hut", "kiosk"):
        return 2.9
    # Houses on the Cap Bon coast are mostly one or two storeys.
    if area < 60:
        return 3.4
    if area < 220:
        return 6.6
    return 7.2


def building_height(row, area: float) -> tuple[float, int]:
    h = row.get("height")
    if isinstance(h, str):
        try:
            return float(h.replace("m", "").strip()), SRC_HEIGHT
        except ValueError:
            pass
    lv = row.get("building:levels")
    if isinstance(lv, str):
        try:
            return float(lv) * LEVEL_M + 0.5, SRC_LEVELS
        except ValueError:
            pass
    return default_height(row.get("building"), area), SRC_DEFAULT


def generate_medina(medina: Polygon, blockers, seed=20261215) -> list[dict]:
    """Procedural courtyard-house infill (tier 5) inside the Medina outline.

    The frame is real: the OSM outline, lanes, mapped buildings, the city walls
    and the Kasbah. Only the plot subdivision and the houses are invented, in
    the historic pattern: irregular plots of 60-200 m², a courtyard in the larger
    ones, lanes of about 2 m between plots, one or two storeys.
    """
    rng = random.Random(seed)
    free = medina.difference(unary_union(blockers))
    plots: list[Polygon] = []

    def split(p: Polygon, limit: float):
        if p.area < limit or p.is_empty:
            if p.area >= 45:
                plots.append(p)
            return
        minx, miny, maxx, maxy = p.bounds
        t = rng.uniform(0.38, 0.62)
        if maxx - minx >= maxy - miny:
            cut = minx + (maxx - minx) * t
            a, b = box(minx - 1, miny - 1, cut, maxy + 1), box(cut, miny - 1, maxx + 1, maxy + 1)
        else:
            cut = miny + (maxy - miny) * t
            a, b = box(minx - 1, miny - 1, maxx + 1, cut), box(minx - 1, cut, maxx + 1, maxy + 1)
        for part in (p.intersection(a), p.intersection(b)):
            for q in polygons(part):
                split(q, rng.uniform(110, 260))

    for block in polygons(free):
        split(block, rng.uniform(110, 260))

    houses = []
    for plot in plots:
        house = plot.buffer(-1.0, join_style="mitre").simplify(0.3)
        for h in polygons(house):
            if h.area < 30:
                continue
            levels = 1 if rng.random() < 0.3 else 2
            height = round(levels * 3.3 + rng.uniform(0.0, 0.6), 1)
            if h.area > 110:
                # Interior courtyard, about a fifth of the plot, aligned to the plot.
                rect = h.minimum_rotated_rectangle
                c = h.centroid
                side = math.sqrt(h.area * 0.2)
                court = shapely.affinity.rotate(box(c.x - side / 2, c.y - side / 2, c.x + side / 2, c.y + side / 2),
                                                _angle_of(rect), origin=c)
                if h.contains(court.buffer(1.5)):
                    h = h.difference(court)
            for hh in polygons(h):
                houses.append({"geometry": hh, "height": height, "levels": levels})
    return houses


def _angle_of(rect: Polygon) -> float:
    xs, ys = rect.exterior.coords.xy
    dx, dy = xs[1] - xs[0], ys[1] - ys[0]
    return math.degrees(math.atan2(dy, dx))


def export_buildings(index: dict) -> tuple[dict, Polygon | None]:
    buildings = gpd.read_file(WORK / "osm.gpkg", layer="buildings").to_crs(CRS_LOCAL)
    walls = gpd.read_file(WORK / "osm.gpkg", layer="walls").to_crs(CRS_LOCAL)
    historic = gpd.read_file(WORK / "osm.gpkg", layer="historic").to_crs(CRS_LOCAL)
    paths = gpd.read_file(WORK / "osm.gpkg", layer="paths").to_crs(CRS_LOCAL)
    chunks: dict[tuple[int, int], list] = {}
    counts = {"osm": 0, "generated": 0, "kasbah": 0, "towers": 0, "walls": 0}

    def add(geom, kind: int, height: float, src: int, name: str | None = None, style: int = 0):
        for poly in polygons(local_geom(geom)):
            if poly.area < 4:
                continue
            c = poly.representative_point()
            key = (int(math.floor(c.x / CHUNK)), int(math.floor(c.y / CHUNK)))
            rec = [kind, round(height, 1), src, style, *rings_of(poly)]
            chunks.setdefault(key, []).append(rec)

    kasbah_geom = None
    for _, row in buildings.iterrows():
        geom = row.geometry
        if geom is None or geom.is_empty:
            continue
        oid = row.get("osm_id")
        if oid == KASBAH_ID:
            kasbah_geom = geom
            add(geom, KIND_KASBAH, KASBAH_WALL_M, SRC_OFFICIAL)
            counts["kasbah"] += 1
        elif oid in KASBAH_TOWERS:
            add(geom, KIND_TOWER, KASBAH_TOWER_M, SRC_PHOTO)
            counts["towers"] += 1
        else:
            h, src = building_height(row, geom.area)
            add(geom, KIND_BUILDING, h, src, style=building_style(row))
            counts["osm"] += 1

    # Lighthouse tower at the OSM light position (height estimated).
    harbour = gpd.read_file(WORK / "osm.gpkg", layer="harbour").to_crs(CRS_LOCAL)
    light = harbour[harbour["osm_id"] == LIGHT_POINT_ID]
    if len(light):
        add(light.geometry.iloc[0].buffer(1.6, resolution=4), KIND_LIGHT, LIGHTHOUSE_TOWER_M, SRC_DEFAULT)

    # Medina city walls (OSM lines) as thin prisms.
    city = walls[walls["barrier"] == "city_wall"]
    for geom in city.geometry:
        add(geom.buffer(CITY_WALL_W / 2, cap_style="flat"), KIND_CITY_WALL, CITY_WALL_M, SRC_PHOTO)
        counts["walls"] += 1

    # Procedural Medina infill, kept in its own file and flagged kind 5.
    medina = historic[historic["osm_id"] == MEDINA_ID]
    if len(medina):
        outline = medina.geometry.iloc[0]
        inside = buildings[buildings.intersects(outline)]
        blockers = [g.buffer(0.8) for g in inside.geometry]
        blockers += [g.buffer(1.5, cap_style="flat") for g in paths[paths.intersects(outline)].geometry]
        blockers += [g.buffer(2.0) for g in city.geometry]
        if kasbah_geom is not None:
            blockers.append(kasbah_geom.buffer(4))
        houses = generate_medina(outline, blockers)
        for h in houses:
            add(h["geometry"], KIND_GENERATED, h["height"], SRC_GENERATED, style=STYLE_HOUSE)
        counts["generated"] = len(houses)
        gen = gpd.GeoDataFrame(
            {
                "kind": ["house"] * len(houses),
                "tier": [5] * len(houses),
                "source": ["generated by tools/geo/structures.py inside OSM way 227756325, avoiding OSM buildings, lanes, city walls and the Kasbah"] * len(houses),
                "method": ["recursive plot subdivision, 2 m lanes, courtyard in plots over 110 m²"] * len(houses),
                "height_m": [h["height"] for h in houses],
                "levels": [h["levels"] for h in houses],
                "area_m2": [round(h["geometry"].area, 1) for h in houses],
            },
            geometry=[h["geometry"] for h in houses],
            crs=CRS_LOCAL,
        ).to_crs(CRS_WGS84)
        gen.to_file(CUSTOM / "medina-generated.geojson", driver="GeoJSON")

    (OUT / "buildings").mkdir(parents=True, exist_ok=True)
    listing = []
    for (i, j), recs in sorted(chunks.items()):
        (OUT / "buildings" / f"{i}_{j}.json").write_text(json.dumps({"b": recs}, separators=(",", ":")), encoding="utf-8")
        listing.append([i, j, len(recs)])
    index["buildings"] = {"chunks": listing, "kinds": ["building", "kasbah", "tower", "lighthouse", "city_wall", "generated"],
                          "src": ["default", "levels", "height", "official", "photo", "generated"],
                          "style": ["generic", "hotel", "apartments", "house", "mosque", "retail", "industrial", "roof"]}
    print(f"buildings: {counts} in {len(listing)} chunks")
    return counts, kasbah_geom


def export_harbour(index: dict) -> list:
    harbour = gpd.read_file(WORK / "osm.gpkg", layer="harbour").to_crs(CRS_LOCAL)
    solids = []

    def add(geom, kind, top, tier, name, source, base=-5.0, height_src=None):
        for poly in polygons(local_geom(geom)):
            if poly.area < 2:
                continue
            solids.append({"kind": kind, "name": name, "tier": tier, "top": round(top, 2), "base": base,
                           "source": source, "rings": rings_of(poly), **({"height_src": height_src} if height_src else {})})

    marine = harbour[harbour["man_made"].isin(["pier", "breakwater", "groyne", "jetty"])]
    for _, row in marine.iterrows():
        g = row.geometry
        kind = row["man_made"]
        if g.geom_type == "LineString":
            width = 2.0 if kind == "pier" else 5.0
            g = g.buffer(width / 2, cap_style="flat")
        top = 0.8 if kind == "pier" else 3.0
        add(g, kind, top, 1, None, f"OSM {row['osm_id']} (outline); top height estimated", height_src="EST_STRUCTURE_HEIGHT")

    est = CUSTOM / "beni-khiar-estimates.geojson"
    if est.exists():
        custom = gpd.read_file(est).to_crs(CRS_LOCAL)
        for _, row in custom.iterrows():
            kind = row["kind"]
            h = float(row.get("height_m") or 0)
            if kind in ("pier", "jetty", "mole"):
                add(row.geometry, kind, h, 4, row.get("name"), row.get("source"), height_src=row.get("height_source"))
            elif kind == "boatyard":
                add(row.geometry, "boatyard", 0.6, 4, row.get("name"), row.get("source"), base=-1.0)
            elif kind == "building":
                add(row.geometry, "building", h, 4, row.get("name"), row.get("source"), base=0.0, height_src=row.get("height_source"))
    # Rock-lined shore beside the port (owner request, tier 5, data/custom/shore-rocks.json):
    # the OSM shoreline within reach_m of the harbour structures, outside them, as a
    # band of rock that the hull collides with (it enters basin.bin like any solid).
    rocks_cfg = CUSTOM / "shore-rocks.json"
    if rocks_cfg.exists():
        cfg = json.loads(rocks_cfg.read_text(encoding="utf-8"))
        reach = float(cfg["reach_m"]["value"])
        width = float(cfg["width_m"]["value"])
        top = float(cfg["top_m"]["value"])
        if reach > 0:
            port_area = unary_union([local_geom(g) for g in harbour[harbour.get("landuse", "") == "harbour"].geometry if g.geom_type in ("Polygon", "MultiPolygon")])
            # Only the structures of this port: the solids list holds every OSM pier on the coast.
            built = unary_union([q for q in (Polygon(_pairs(s["rings"][0]), [_pairs(r) for r in s["rings"][1:]]) for s in solids if s["kind"] != "building") if q.distance(port_area) < 120])
            port_poly = unary_union([port_area, built])
            shoreline = gpd.read_file(WORK / "coast.gpkg", layer="shoreline").to_crs(CRS_LOCAL)
            window = box(-reach - 800, -reach - 800, reach + 800, reach + 800)
            lines = unary_union([local_geom(g).intersection(window) for g in shoreline.geometry])
            lines = lines.difference(port_poly.buffer(10))
            pieces = list(lines.geoms) if hasattr(lines, "geoms") else [lines]
            near = [p for p in pieces if not p.is_empty and p.distance(port_poly) < 12 and p.length > 5]
            # Every shore piece that leaves the port (the fragments under 60 m
            # are the harbour's own outline along the moles), walked outward
            # from the port for reach_m. The west mole head that OSM maps as
            # coastline (a 20 m finger north of the entrance) is among them.
            touches = lambda p: min(Point(p.coords[0]).distance(port_poly), Point(p.coords[-1]).distance(port_poly)) < 15
            kept = []
            for p in near:
                if p.length < 60 or not touches(p):
                    continue
                a = Point(p.coords[0]).distance(port_poly) < 15
                if a:
                    kept.append(substring(p, 0, min(p.length, reach)))
                else:
                    kept.append(substring(p, max(0, p.length - reach), p.length))
            n_before = len(solids)
            for k in kept:
                band = k.buffer(width / 2, cap_style="round")
                for poly in polygons(band):
                    solids.append({"kind": "revetment", "name": "shore rocks", "tier": 5, "top": top, "base": -2.5,
                                   "source": "owner request 2026-12-15 (data/custom/shore-rocks.json); no OSM evidence",
                                   "rings": rings_of(poly)})
            print(f"  shore rocks: {len(solids) - n_before} bands, {sum(k.length for k in kept):.0f} m of shore within {reach:.0f} m of the port")
    (OUT / "harbour.json").write_text(json.dumps({"solids": solids}, separators=(",", ":")), encoding="utf-8")
    index["harbour"] = "harbour.json"
    kinds = {}
    for s in solids:
        kinds[s["kind"]] = kinds.get(s["kind"], 0) + 1
    print(f"harbour: {len(solids)} solids {kinds}")
    return solids


def export_basin(index: dict, solids: list) -> None:
    x0, z0, x1, z1 = BASIN_BOX
    nx, nz = (x1 - x0) // BASIN_STEP + 1, (z1 - z0) // BASIN_STEP + 1
    land = gpd.read_file(WORK / "coast.gpkg", layer="land").to_crs(CRS_LOCAL)
    shapes = [local_geom(g) for g in land.geometry]
    window = box(x0 - 50, z0 - 50, x1 + 50, z1 + 50)
    shapes = [g.intersection(window) for g in shapes if g.intersects(window)]
    for s in solids:
        if s["kind"] == "building" or s["kind"] == "boatyard":
            continue
        shapes.append(Polygon(_pairs(s["rings"][0]), [_pairs(r) for r in s["rings"][1:]]))
    transform = Affine(BASIN_STEP, 0, x0, 0, BASIN_STEP, z0)
    mask = rasterize([(g, 1) for g in shapes if not g.is_empty], out_shape=(nz, nx), transform=transform, fill=0,
                     dtype="uint8", all_touched=True).astype(bool)
    signed = np.where(mask, -distance_transform_edt(mask), distance_transform_edt(~mask)) * BASIN_STEP
    (OUT / "basin.bin").write_bytes(np.clip(np.round(signed * 10), -32000, 32000).astype("<i2").tobytes())
    index["basin"] = {"file": "basin.bin", "x0": x0, "z0": z0, "nx": nx, "nz": nz, "step": BASIN_STEP, "scale": 0.1}
    print(f"basin: {nx} x {nz} at {BASIN_STEP} m, {mask.mean() * 100:.0f}% solid")


def _pairs(flat: list[float]) -> list[tuple[float, float]]:
    return [(flat[k], flat[k + 1]) for k in range(0, len(flat), 2)]


def export_cover(index: dict) -> None:
    meta = index["shore"]
    nx, nz, step, x0, z0 = meta["nx"], meta["nz"], meta["step"], meta["x0"], meta["z0"]
    transform = Affine(step, 0, OX + x0, 0, -step, OY - z0)
    beaches = gpd.read_file(WORK / "osm.gpkg", layer="beaches").to_crs(CRS_LOCAL)
    landuse = gpd.read_file(WORK / "osm.gpkg", layer="landuse").to_crs(CRS_LOCAL)
    urban = landuse[landuse["landuse"].isin(["residential", "commercial", "retail", "industrial", "harbour", "construction", "religious", "education"])]
    farm = landuse[landuse["landuse"].isin(["farmland", "orchard", "vineyard", "farmyard", "meadow", "grass", "greenhouse_horticulture", "plant_nursery"])]
    wood = landuse[landuse["natural"].isin(["wood", "scrub", "heath", "grassland"]) | landuse["landuse"].isin(["forest"])]
    bits = np.zeros((nz, nx), np.uint8)
    for value, layer in ((1, beaches), (2, urban), (4, farm), (8, wood)):
        if len(layer) == 0:
            continue
        m = rasterize([(g, 1) for g in layer.geometry if g is not None and not g.is_empty], out_shape=(nz, nx),
                      transform=transform, fill=0, dtype="uint8", all_touched=value == 1)
        bits |= (m * value).astype(np.uint8)
    (OUT / "cover.bin").write_bytes(bits.tobytes())
    index["cover"] = {"file": "cover.bin", "x0": x0, "z0": z0, "nx": nx, "nz": nz, "step": step, "bits": ["beach", "urban", "farm", "wood"]}
    print(f"cover: beach {np.mean(bits & 1 > 0) * 100:.1f}%, urban {np.mean(bits & 2 > 0) * 100:.1f}%, farm {np.mean(bits & 4 > 0) * 100:.1f}%, wood {np.mean(bits & 8 > 0) * 100:.1f}%")


def heading_of(dx: float, dz: float) -> float:
    """Game heading: 0 is -z (north), positive clockwise seen from above."""
    return math.atan2(dx, -dz)


def export_boats(index: dict, solids: list, seed=4471) -> None:
    rng = random.Random(seed)
    harbour = gpd.read_file(WORK / "osm.gpkg", layer="harbour").to_crs(CRS_LOCAL)
    port = harbour[harbour["osm_id"].isin(["w693978658", "w174740048"])]
    port_area = local_geom(unary_union(list(port.geometry))).buffer(60)
    blockers = unary_union([Polygon(_pairs(s["rings"][0])) for s in solids if s["kind"] != "building"])
    land = gpd.read_file(WORK / "coast.gpkg", layer="land").to_crs(CRS_LOCAL)
    land_local = unary_union([local_geom(g) for g in land.geometry if local_geom(g).intersects(port_area.buffer(500))])
    solid = unary_union([blockers, land_local])
    piers = harbour[(harbour["man_made"] == "pier") & (harbour.geom_type == "LineString")]
    berths: list[tuple[LineString, float]] = []  # quay line, offset from it
    for geom in piers.geometry:
        line = local_geom(geom)
        if line.intersects(port_area):
            berths.append((line, 1.0 + 3.2))  # OSM pier lines are drawn 2 m wide
    # The traced central pier (tier 4): berths along its two long sides.
    for s in solids:
        if s["kind"] == "pier" and s["tier"] == 4:
            ring = _pairs(s["rings"][0])
            edges = sorted(zip(ring, ring[1:] + ring[:1]), key=lambda e: -math.dist(*e))[:2]
            for a, b in edges:
                berths.append((LineString([a, b]), 3.2))
    moored = []
    for line, offset in berths:
        n = max(1, int(line.length // 7.5))
        for k in range(n):
            s = (k + 0.5) / n * line.length
            p = line.interpolate(s)
            q = line.interpolate(min(line.length, s + 1))
            dx, dz = q.x - p.x, q.y - p.y
            L = math.hypot(dx, dz) or 1
            dx, dz = dx / L, dz / L
            for side in (1, -1):
                nxv, nzv = -dz * side, dx * side
                bx, bz = p.x + nxv * offset, p.y + nzv * offset
                if solid.distance(Point(bx, bz)) < 1.9 or len(moored) >= 46:
                    continue
                if port_area.contains(Point(bx, bz)) and rng.random() < 0.8:
                    length = round(rng.uniform(7, 11), 1)
                    moored.append({"x": round(bx, 1), "z": round(bz, 1), "h": round(heading_of(dx, dz), 3), "len": length})
    # Beached boats east of the Kasbah: the owner's photo and Commons photos show
    # fishing boats pulled up on this sand. Count and positions are estimates.
    beaches = gpd.read_file(WORK / "osm.gpkg", layer="beaches").to_crs(CRS_LOCAL)
    hb = beaches[beaches["osm_id"] == "r3152125"]
    beached = []
    if len(hb):
        beach = local_geom(hb.geometry.iloc[0])
        kx, kz = index["landmarks"]["kasbah"]["x"], index["landmarks"]["kasbah"]["z"]
        coast = gpd.read_file(WORK / "osm.gpkg", layer="coastline").to_crs(CRS_LOCAL)
        from shapely.ops import linemerge

        near = [local_geom(g) for g in coast.geometry if local_geom(g).distance(Point(kx, kz)) < 800]
        merged = linemerge(near) if near else None
        if merged is not None and hasattr(merged, "geoms"):
            merged = min(merged.geoms, key=lambda g: g.distance(Point(kx, kz)))
        if merged is not None:
            line = merged
            s0 = line.project(Point(kx, kz))
            # Walk the shore both ways from the Kasbah; keep spots on the mapped beach.
            for k in range(14):
                for direction in (1, -1):
                    s = s0 + direction * (60 + k * 16) + rng.uniform(-3, 3)
                    if s < 0 or s > line.length or len(beached) >= 6:
                        continue
                    p, q = line.interpolate(s), line.interpolate(min(line.length, s + 2))
                    dx, dz = q.x - p.x, q.y - p.y
                    L = math.hypot(dx, dz) or 1
                    dx, dz = dx / L, dz / L
                    for side in (1, -1):
                        bx, bz = p.x - dz * side * 9, p.y + dx * side * 9
                        if beach.contains(Point(bx, bz)):
                            # Bow towards the sea, as pulled-up boats are left.
                            beached.append({"x": round(bx, 1), "z": round(bz, 1), "h": round(heading_of(dz * side, -dx * side), 3), "len": round(rng.uniform(5.5, 7.5), 1)})
                            break
    out = {
        "note": "Moored boats: Beni Khiar fleet about 74 (Nabeul Governorate, tier 3); a part of it is in port at any time. Positions along the OSM pier lines are generated (tier 5). Beached boats: photographic evidence at Hammamet (tier 4), positions generated.",
        "moored": moored, "beached": beached,
    }
    (OUT / "boats.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    index["boats"] = "boats.json"
    print(f"boats: {len(moored)} moored, {len(beached)} beached")


def export_rotonde(index: dict) -> None:
    src = json.loads((CUSTOM / "rotonde-pier.json").read_text(encoding="utf-8"))
    p = src["parameters"]
    root = p["root"]["local_xz"]
    # Bearing: unless the owner sets one, run the pier perpendicular to the
    # mapped coastline at the root, towards the water.
    coast = gpd.read_file(WORK / "osm.gpkg", layer="coastline").to_crs(CRS_LOCAL)
    land = gpd.read_file(WORK / "coast.gpkg", layer="land").to_crs(CRS_LOCAL)
    rp = Point(root)
    lines = sorted((local_geom(g) for g in coast.geometry), key=lambda l: l.distance(rp))
    line = lines[0]
    s = line.project(rp)
    # A 400 m baseline smooths the small shoreline bulge at the root.
    a, b = line.interpolate(max(0, s - 200)), line.interpolate(min(line.length, s + 200))
    dx, dz = b.x - a.x, b.y - a.y
    L = math.hypot(dx, dz) or 1
    nx, nz = -dz / L, dx / L
    land_local = unary_union([local_geom(g) for g in land.geometry if local_geom(g).distance(rp) < 300])
    if land_local.contains(Point(rp.x + nx * 30, rp.y + nz * 30)):
        nx, nz = -nx, -nz
    bearing_auto = round(math.degrees(math.atan2(nx, -nz)) % 360, 1)
    bearing = p["bearing_deg"]["value"] if p["bearing_deg"]["value"] is not None else bearing_auto
    length = p["length_m"]["value"] if p["length_m"]["value"] is not None else 80.0
    # The deck may start inland of the shoreline root (owner's request) so it
    # runs from the sand into the sea: shift the root back along the bearing.
    setback = float(p.get("root_setback_m", {}).get("value") or 0)
    platform = float(p.get("end_platform_m", {}).get("value") or 0)
    ang = math.radians(bearing)
    deck_root = [round(root[0] - math.sin(ang) * setback, 1), round(root[1] + math.cos(ang) * setback, 1)]
    out = {
        "name": src["name"], "status": src["status"],
        "root": deck_root, "shore_root": root, "root_setback_m": setback, "end_platform_m": platform,
        "bearing_deg": bearing, "length_m": length + setback,
        "deck_width_m": p["deck_width_m"]["value"], "deck_height_m": p["deck_height_above_sea_m"]["value"],
        "pillar_diameter_m": p["pillar_diameter_m"]["value"], "pillar_bay_m": p["pillar_bay_m"]["value"],
        "pillars_per_row": p["pillars_per_row"]["value"], "railing_height_m": 1.1,
        "root_rock_mound": p["root_rock_mound"]["value"],
        "la_rotonde": p["la_rotonde"]["local_xz"],
        "assumed": {
            "bearing_deg": None if p["bearing_deg"]["value"] is not None else f"perpendicular to the OSM coastline at the root ({bearing_auto} deg), tier 5",
            "length_m": None if p["length_m"]["value"] is not None else "80 m, the middle of the 60-120 m photo range, tier 4",
            "root": "provisional tier-4 position from data/custom/rotonde-pier.json",
            "root_setback_m": None if setback == 0 else f"{setback} m inland of the shoreline root, owner's request, tier 5",
        },
    }
    (OUT / "rotonde.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    index["rotonde"] = "rotonde.json"
    print(f"rotonde: shore root {root}, deck root {deck_root}, bearing {bearing} deg ({'set' if p['bearing_deg']['value'] is not None else 'auto'}), length {length + setback} m (setback {setback})")


def main() -> None:
    index = json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    export_buildings(index)
    solids = export_harbour(index)
    export_basin(index, solids)
    export_cover(index)
    export_boats(index, solids)
    export_rotonde(index)
    export_roads(index)
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"wrote {OUT} ({total / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()

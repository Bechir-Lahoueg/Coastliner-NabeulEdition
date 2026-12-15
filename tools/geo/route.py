"""Draft the two navigation legs from real geometry (features.md §8).

Method:
  1. Offset line: the boundary of the land mask buffered by OFFSET metres, kept
     only where it lies in water and away from the outer box edge.
  2. Depth check: every vertex must have EMODnet depth >= MIN_DEPTH; vertices
     that fail are pushed seaward (away from the nearest shore point) in 50 m
     steps until they pass, or flagged if no data.
  3. Harbour exit: spawn point inside the basin -> entrance coordinate -> nearest
     point on the offset line.
  4. Ends: the offset-line point nearest the shore below the Kasbah, and nearest
     the Tazarka beach point closest to the town node.
  5. Legs are substrings of the offset line, smoothed, with waypoints every ~400 m.

Output: data/work/route.geojson (WGS 84) with legs "southwest" (-> Kasbah) and
"northeast" (-> Tazarka), the harbour exit, and waypoint markers. Prints leg
lengths and any vertices that still fail the depth rule.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import rasterio
from pyproj import Transformer
from shapely.geometry import LineString, MultiLineString, Point, box, mapping
from shapely.ops import linemerge, nearest_points, substring, unary_union

sys.path.insert(0, str(Path(__file__).parent))
from config import ROOT, BBOX, CRS_LOCAL, CRS_WGS84, LANDMARKS, OUTER_BBOX, WORK  # noqa: E402

OFFSET = 800.0  # m from the shore (configurable fixed offset)
MIN_DEPTH = 5.0  # m
WAYPOINT_SPACING = 400.0  # m
COAST = WORK / "coast.gpkg"
OSM = WORK / "osm.gpkg"
DEPTH = WORK / "depth_local.tif"
OUT = WORK / "route.geojson"

to_local = Transformer.from_crs(CRS_WGS84, CRS_LOCAL, always_xy=True)


def lp(key: str) -> Point:
    lm = LANDMARKS[key]
    return Point(to_local.transform(lm["lon"], lm["lat"]))


class Depth:
    def __init__(self) -> None:
        self.src = rasterio.open(DEPTH)

    def at(self, p: Point) -> float:
        return float(next(self.src.sample([(p.x, p.y)]))[0])


def smooth(line: LineString, iterations: int = 2) -> LineString:
    pts = np.array(line.coords)
    for _ in range(iterations):
        q = pts[:-1] * 0.75 + pts[1:] * 0.25
        r = pts[:-1] * 0.25 + pts[1:] * 0.75
        pts = np.vstack([pts[0], np.column_stack([q, r]).reshape(-1, 2), pts[-1]])
    return LineString(pts)


def grid_path(free, start: Point, goal: Point, cell: float = 8.0) -> LineString:
    """Breadth-first path through the 'free' polygon on a square grid, then simplified."""
    from collections import deque

    from rasterio.features import rasterize
    from rasterio.transform import from_origin

    minx, miny, maxx, maxy = free.bounds
    w, h = int((maxx - minx) / cell) + 1, int((maxy - miny) / cell) + 1
    tr = from_origin(minx, maxy, cell, cell)
    ok = rasterize([(free, 1)], out_shape=(h, w), transform=tr, fill=0, dtype="uint8")

    def cellof(p: Point):
        return int((maxy - p.y) / cell), int((p.x - minx) / cell)

    def center(r, c):
        return (minx + (c + 0.5) * cell, maxy - (r + 0.5) * cell)

    s, g = cellof(start), cellof(goal)
    for name, rc in (("start", s), ("goal", g)):
        if not ok[rc]:
            raise RuntimeError(f"{name} cell is not in free water")
    prev = {s: None}
    q = deque([s])
    while q:
        r, c = q.popleft()
        if (r, c) == g:
            break
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            n = (r + dr, c + dc)
            if 0 <= n[0] < h and 0 <= n[1] < w and ok[n] and n not in prev:
                prev[n] = (r, c)
                q.append(n)
    if g not in prev:
        raise RuntimeError("no path through free water")
    path = []
    n = g
    while n is not None:
        path.append(center(*n))
        n = prev[n]
    path.reverse()
    line = LineString([start.coords[0]] + path + [goal.coords[0]])
    # simplify while staying inside the free polygon
    for tol in (40, 25, 15, 8):
        simp = line.simplify(tol)
        if free.contains(simp):
            return simp
    return line


def main() -> None:
    land = gpd.read_file(COAST, layer="land").unary_union
    water = gpd.read_file(COAST, layer="water").unary_union
    shore = gpd.read_file(COAST, layer="shoreline").unary_union
    outer = gpd.GeoSeries([box(*OUTER_BBOX)], crs=CRS_WGS84).to_crs(CRS_LOCAL).iloc[0]
    depth = Depth()
    # Detached breakwaters and piers are not part of the OSM coastline: treat them
    # as obstacles with a safety margin.
    harbour = gpd.read_file(OSM, layer="harbour")
    structures = harbour[harbour["man_made"].isin(["breakwater", "pier", "groyne", "jetty"])]
    obstacle_geoms = [g.buffer(12) for g in structures.geometry]
    # Traced estimates (tier 4): the central pier and the west jetty are solid too.
    custom_path = ROOT / "data" / "custom" / "beni-khiar-estimates.geojson"
    n_custom = 0
    if custom_path.exists():
        custom = gpd.read_file(custom_path).to_crs(CRS_LOCAL)
        custom = custom[custom["kind"].isin(["pier", "jetty", "mole"])]
        obstacle_geoms += [g.buffer(12) for g in custom.geometry]
        n_custom = len(custom)
    obstacles = unary_union(obstacle_geoms) if obstacle_geoms else None
    if obstacles is not None:
        water = water.difference(obstacles)
        land = land.union(obstacles)
        print(f"obstacles: {len(structures)} OSM breakwaters/piers + {n_custom} traced structures added to the land mask")

    # 1. offset line
    ring = land.buffer(OFFSET).boundary.intersection(water)
    ring = ring.difference(outer.exterior.buffer(OFFSET + 50))
    merged = linemerge(ring) if ring.geom_type == "MultiLineString" else ring
    pieces = list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]
    offset_line = max(pieces, key=lambda g: g.length)
    print(f"offset line: {len(pieces)} pieces, using the longest ({offset_line.length / 1000:.1f} km)")

    # 2. depth check, push seaward
    coords = []
    pushed = failed = 0
    for x, y in offset_line.coords:
        p = Point(x, y)
        d = depth.at(p)
        if np.isnan(d):
            failed += 1
        elif d < MIN_DEPTH:
            near = nearest_points(shore, p)[0]
            vx, vy = p.x - near.x, p.y - near.y
            n = (vx * vx + vy * vy) ** 0.5 or 1.0
            for step in range(1, 41):
                q = Point(p.x + vx / n * 50 * step, p.y + vy / n * 50 * step)
                dq = depth.at(q)
                if np.isnan(dq) or dq >= MIN_DEPTH:
                    p = q
                    pushed += 1
                    break
            else:
                failed += 1
        coords.append((p.x, p.y))
    offset_line = LineString(coords)
    print(f"depth rule (>= {MIN_DEPTH} m): {pushed} vertices pushed seaward, {failed} without data or still shallow")

    # 3. harbour exit: shortest path through free water (land, mole, piers and the
    # detached breakwater all excluded, with a 12 m margin) from the basin to the
    # offset line. The brief's entrance coordinate is the mole head, on land in OSM.
    basin_poly = harbour[harbour["osm_id"] == "w693978658"].geometry
    port = lp("beni_khiar_port")
    head = lp("beni_khiar_entrance")
    if len(basin_poly):
        basin_water = basin_poly.iloc[0].intersection(water)
        spawn = basin_water.representative_point() if not basin_water.is_empty else Point(port.x + 80, port.y - 120)
    else:
        spawn = Point(port.x + 80, port.y - 120)
    join = nearest_points(offset_line, head)[0]
    area = box(min(spawn.x, join.x) - 600, min(spawn.y, join.y) - 600, max(spawn.x, join.x) + 600, max(spawn.y, join.y) + 600)
    # Keep a safety margin from every structure; relax it only if the basin or the
    # channel becomes impassable at that margin.
    exit_line = None
    for margin in (25, 20, 15, 10, 6):
        free = water.intersection(area).buffer(-margin)
        parts = list(free.geoms) if free.geom_type == "MultiPolygon" else [free]
        part = next((g for g in parts if g.contains(spawn) and g.contains(join)), None)
        if part is None:
            continue
        try:
            exit_line = smooth(grid_path(part, spawn, join, cell=4), 1)
            break
        except RuntimeError:
            continue
    if exit_line is None:
        raise RuntimeError("no harbour exit at any margin")
    print(f"harbour exit: safety margin {margin} m")
    # narrowest passage along the exit: distance to land on both sides
    narrow = min(land.distance(exit_line.interpolate(d)) for d in np.arange(0, exit_line.length, 10))
    print(f"harbour exit: {exit_line.length:.0f} m through free water, {len(exit_line.coords)} vertices, "
          f"closest approach to any structure {narrow:.0f} m; mole head is {'on land' if not water.contains(head) else 'in water'}")
    entrance = exit_line.interpolate(exit_line.project(head))
    print(f"  passes the mole head at local ({entrance.x - port.x:+.0f}, {-(entrance.y - port.y):+.0f}) m, {head.distance(entrance):.0f} m from it")

    # 4. ends
    kasbah_shore = nearest_points(shore, lp("kasbah"))[0]
    end_sw = nearest_points(offset_line, kasbah_shore)[0]
    beaches = gpd.read_file(OSM, layer="beaches")
    taz_beach = beaches[beaches["osm_id"] == "w216126017"].geometry
    taz_pt = nearest_points(taz_beach.iloc[0], lp("tazarka"))[0] if len(taz_beach) else lp("tazarka_beach")
    end_ne = nearest_points(offset_line, taz_pt)[0]

    # 5. legs
    s_join, s_sw, s_ne = (offset_line.project(p) for p in (join, end_sw, end_ne))
    leg_sw = substring(offset_line, s_join, s_sw)
    leg_ne = substring(offset_line, s_join, s_ne)
    legs = {}
    for name, leg, label in (("southwest", leg_sw, "Port → Kasbah of Hammamet"), ("northeast", leg_ne, "Port → Tazarka beach")):
        leg = smooth(leg.simplify(60))
        n = max(2, int(leg.length // WAYPOINT_SPACING))
        wps = [leg.interpolate(i / n, normalized=True) for i in range(n + 1)]
        depths = [depth.at(w) for w in wps]
        legs[name] = (leg, wps, depths, label)
        print(f"{name}: {leg.length / 1000:.1f} km along the route, {len(wps)} waypoints, depth {np.nanmin(depths):.1f} .. {np.nanmax(depths):.1f} m")

    feats = [{"type": "Feature", "properties": {"kind": "harbour_exit", "name": "Harbour exit", "length_m": round(exit_line.length)}, "geometry": exit_line}]
    for name, (leg, wps, depths, label) in legs.items():
        feats.append({"type": "Feature", "properties": {"kind": "leg", "leg": name, "name": label, "length_m": round(leg.length), "offset_m": OFFSET, "min_depth_m": MIN_DEPTH}, "geometry": leg})
        for i, (w, d) in enumerate(zip(wps, depths)):
            feats.append({"type": "Feature", "properties": {"kind": "waypoint", "leg": name, "index": i, "depth_m": None if np.isnan(d) else round(float(d), 1)}, "geometry": w})
    feats.append({"type": "Feature", "properties": {"kind": "spawn", "name": "Spawn (harbour basin)"}, "geometry": spawn})
    gdf = gpd.GeoDataFrame([{**f["properties"], "geometry": f["geometry"]} for f in feats], crs=CRS_LOCAL).to_crs(CRS_WGS84)
    OUT.write_text(gdf.to_json(na="drop"), encoding="utf-8")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

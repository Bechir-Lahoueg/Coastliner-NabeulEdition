"""Build the authoritative land mask and shoreline from OSM natural=coastline ways.

OSM coastline ways run with land on the LEFT and water on the RIGHT, and they
chain into closed rings around every landmass. Inside our bbox they are open
pieces, so we close them along the bbox edge to get land polygons.

Input:  data/work/osm.gpkg  (layer "coastline", from osm.py)
Output: data/work/coast.gpkg (EPSG:32632)
  shoreline   merged coastline lines inside the data bbox, with length_m
  land        land polygons inside the outer bbox
  water       the complement inside the outer bbox
Prints gap checks: any coastline endpoint that does not touch the bbox edge or
another piece is a gap and gets reported.
"""

from __future__ import annotations

import sys
from pathlib import Path

import geopandas as gpd
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union

sys.path.insert(0, str(Path(__file__).parent))
from config import BBOX, CRS_LOCAL, CRS_WGS84, OUTER_BBOX, WORK  # noqa: E402

OSM = WORK / "osm.gpkg"
COAST = WORK / "coast.gpkg"


def main() -> None:
    lines = gpd.read_file(OSM, layer="coastline")
    outer = gpd.GeoSeries([box(*OUTER_BBOX)], crs=CRS_WGS84).to_crs(CRS_LOCAL).iloc[0]
    inner = gpd.GeoSeries([box(*BBOX)], crs=CRS_WGS84).to_crs(CRS_LOCAL).iloc[0]
    merged = linemerge(unary_union(lines.geometry.values))
    pieces = list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]
    print(f"coastline: {len(lines)} ways merge into {len(pieces)} continuous pieces (before clipping)")
    # Clip to the outer box so every piece ends exactly on its edge.
    clipped = []
    for p in pieces:
        c = p.intersection(outer)
        clipped += list(c.geoms) if c.geom_type == "MultiLineString" else ([c] if not c.is_empty else [])
    pieces = clipped

    # Gap check: every endpoint must lie on the outer bbox edge or be shared with
    # another piece. Anything else is a gap in the OSM coastline.
    ox, oy = gpd.GeoSeries([Point(10.7974008, 36.4545210)], crs=CRS_WGS84).to_crs(CRS_LOCAL).iloc[0].coords[0]
    ends = [Point(p.coords[0]) for p in pieces] + [Point(p.coords[-1]) for p in pieces]
    edge = outer.exterior
    gaps = [e for e in ends if edge.distance(e) > 1.0 and sum(1 for f in ends if f.distance(e) < 0.01) < 2]
    for g in gaps:
        print(f"  GAP at local ({g.x - ox:+.0f}, {-(g.y - oy):+.0f}) m")
    print(f"gap check: {len(gaps)} loose endpoints" + (" (OK)" if not gaps else ""))

    # Split the outer box by the coastline into faces. Classify each face with the
    # EMODnet elevation surface (land > 0, sea < 0) sampled at interior points;
    # this does not depend on way direction, which linemerge may reverse.
    import numpy as np
    import rasterio

    # The clipped ends sit a few nanometres inside the box edge and never touch it,
    # so extend every open piece 200 m past both ends to force a clean crossing.
    def extend(line: LineString, by: float = 200.0) -> LineString:
        if line.is_closed or len(line.coords) < 2:
            return line
        c = list(line.coords)
        (x0, y0), (x1, y1) = c[0], c[1]
        n = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 or 1.0
        head = (x0 - (x1 - x0) / n * by, y0 - (y1 - y0) / n * by)
        (x0, y0), (x1, y1) = c[-2], c[-1]
        n = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 or 1.0
        tail = (x1 + (x1 - x0) / n * by, y1 + (y1 - y0) / n * by)
        return LineString([head] + c + [tail])

    noded = unary_union([outer.exterior] + [extend(p) for p in pieces])
    faces = [f for f in polygonize(noded) if outer.buffer(1).contains(f)]
    print(f"polygonize: {len(faces)} faces inside the box")
    land_faces = []
    rng = np.random.default_rng(1)
    with rasterio.open(WORK / "depth_outer.tif") as dep:  # positive DOWN
        for face in faces:
            minx, miny, maxx, maxy = face.bounds
            pts = [face.representative_point()]
            tries = 0
            while len(pts) < 25 and tries < 500:
                tries += 1
                q = Point(rng.uniform(minx, maxx), rng.uniform(miny, maxy))
                if face.contains(q):
                    pts.append(q)
            vals = np.array([v[0] for v in dep.sample([(q.x, q.y) for q in pts])], dtype="float64")
            vals = vals[np.isfinite(vals)]
            is_land = len(vals) > 0 and np.median(vals) < 0  # depth negative = above sea level
            print(f"  face {face.area / 1e6:8.1f} km2: median depth {np.median(vals) if len(vals) else float('nan'):7.1f} m -> {'land' if is_land else 'water'}")
            if is_land:
                land_faces.append(face)
    land = unary_union(land_faces)
    water = outer.difference(land)
    gpd.GeoDataFrame(geometry=[land], crs=CRS_LOCAL).explode(index_parts=False).to_file(COAST, layer="land", driver="GPKG")
    gpd.GeoDataFrame(geometry=[water], crs=CRS_LOCAL).explode(index_parts=False).to_file(COAST, layer="water", driver="GPKG")
    shore = gpd.GeoDataFrame(geometry=[p.intersection(inner) for p in pieces], crs=CRS_LOCAL)
    shore = shore[~shore.is_empty].explode(index_parts=False)
    shore["length_m"] = shore.length
    shore.to_file(COAST, layer="shoreline", driver="GPKG")
    print(f"land area {land.area / 1e6:.0f} km², shoreline inside the data bbox {shore.length.sum() / 1000:.1f} km")


if __name__ == "__main__":
    main()

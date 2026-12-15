"""Georeference the owner's aerial photo of the Beni Khiar harbour and trace the
structures that OpenStreetMap does not have.

The photo (docs/reference/beni-khiar-port-aerial.png) has no georeference and an
unknown licence, so nothing from it is shipped as imagery. What leaves this
script is a small set of hand-traced outlines, written to
data/custom/beni-khiar-estimates.geojson with their source, tier and confidence.

Method
  1. CONTROL pairs image pixels with local metres of features that exist in OSM
     (pier roots and tips, the west jetty tip). A similarity transform
     (scale, rotation, translation) is fitted by least squares.
  2. TRACED holds polylines/polygons picked on the photo in pixels. They are
     mapped through the transform.
  3. An overlay PNG (OSM geometry over the photo) is written for checking.

Run:  tools/geo/.venv/Scripts/python -I -X utf8 -W ignore tools/geo/trace.py
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import geopandas as gpd
import numpy as np
import shapely
from PIL import Image, ImageDraw
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon, mapping

from config import CRS_LOCAL, CRS_WGS84, ORIGIN_LAT, ORIGIN_LON, ROOT, WORK

PHOTO = ROOT / "docs" / "reference" / "beni-khiar-port-aerial.png"
CUSTOM = ROOT / "data" / "custom"
OVERLAY = ROOT / "docs" / "preview" / "harbour-overlay.png"

# Image pixel -> local metres (x east, z south). Features present in OSM.
CONTROL = [
    # (px, py), (x, z), label
    ((521, 338), (-53, 54), "west pier root (w97397059)"),
    ((584, 468), (0, 138), "west pier tip"),
    ((657, 283), (39, -3), "east pier root (w97396918)"),
    ((722, 398), (92, 83), "east pier tip"),
    ((858, 350), (189, 31), "mole outer face, easternmost bend (coastline)"),
    # Not used: the mole root at the beach, photo (785,195) vs OSM (169,-12), disagrees
    # with the other five points by about 75 m. The OSM vertex is probably not the
    # junction. Recorded here so the choice is visible.
]

# Hand-traced outlines on the photo, in pixels (x right, y down on the 1200x720 image).
# Functions are not identifiable from above: every building is "port building" unless
# the roof says otherwise. Heights are guesses for single-storey harbour sheds.
TRACED: list[dict] = [
    {"kind": "pier", "name": "central pier (wide, not in OSM)", "geometry": "Polygon",
     "px": [(593, 298), (613, 292), (657, 405), (633, 416)], "confidence": "high",
     "height_m": 1.2, "note": "between the two OSM piers; row of covered boats or shelters on its deck"},
    {"kind": "jetty", "name": "west rubble jetty", "geometry": "Polygon",
     "px": [(440, 393), (462, 384), (524, 496), (512, 512), (498, 510)], "confidence": "high",
     "height_m": 2.0, "note": "rubble-mound jetty closing the west side of the basin; OSM has a cruder version inside way 693978658"},
    {"kind": "mole", "name": "main mole, visible part", "geometry": "Polygon",
     "px": [(785, 195), (805, 245), (833, 300), (857, 350), (852, 400), (828, 445), (780, 495), (730, 540), (680, 585), (630, 625), (585, 665), (545, 700), (525, 720),
            (500, 720), (520, 690), (560, 650), (605, 612), (655, 572), (705, 530), (755, 485), (800, 440), (822, 400), (825, 350), (805, 300), (780, 250), (760, 205)],
     "confidence": "medium", "height_m": 3.0,
     "note": "truncated by the photo edge: the head lies beyond it. Position authority is the OSM coastline; this outline gives the width (about 18-25 m)"},
    {"kind": "boatyard", "name": "boat storage hard-standing (NE corner)", "geometry": "Polygon",
     "px": [(690, 180), (752, 170), (760, 240), (700, 255)], "confidence": "medium", "height_m": 0.0,
     "note": "small boats parked on land next to the beach and the mole root"},
    {"kind": "building", "name": "blue-roofed shed", "geometry": "Polygon",
     "px": [(590, 145), (618, 140), (623, 172), (595, 178)], "confidence": "high", "height_m": 5.0, "note": "bright blue roof"},
    {"kind": "building", "name": "hangar east of the blue shed", "geometry": "Polygon",
     "px": [(623, 163), (678, 158), (682, 190), (627, 195)], "confidence": "high", "height_m": 7.0, "note": "largest light roof; fish hall or workshop (function unknown)"},
    {"kind": "building", "name": "white-roofed building, north-east", "geometry": "Polygon",
     "px": [(693, 152), (747, 148), (750, 176), (696, 181)], "confidence": "medium", "height_m": 5.0, "note": ""},
    {"kind": "building", "name": "shed block west of the central alley", "geometry": "Polygon",
     "px": [(573, 190), (620, 185), (625, 250), (578, 255)], "confidence": "medium", "height_m": 4.0, "note": "several joined sheds with dark roofs"},
    {"kind": "building", "name": "shed block east of the central alley", "geometry": "Polygon",
     "px": [(623, 214), (661, 210), (666, 268), (628, 272)], "confidence": "medium", "height_m": 4.0, "note": ""},
    {"kind": "building", "name": "building west of the blue shed", "geometry": "Polygon",
     "px": [(562, 146), (588, 143), (590, 176), (565, 179)], "confidence": "medium", "height_m": 4.0, "note": ""},
    {"kind": "building", "name": "west compound, building A", "geometry": "Polygon",
     "px": [(400, 253), (447, 248), (450, 280), (403, 285)], "confidence": "medium", "height_m": 4.0, "note": "fenced yards west of the quay: workshops or stores (function unknown)"},
    {"kind": "building", "name": "west compound, building B", "geometry": "Polygon",
     "px": [(420, 282), (463, 277), (466, 313), (423, 318)], "confidence": "medium", "height_m": 4.0, "note": ""},
    {"kind": "building", "name": "west compound, building C", "geometry": "Polygon",
     "px": [(403, 315), (450, 310), (453, 343), (406, 348)], "confidence": "medium", "height_m": 4.0, "note": ""},
    {"kind": "building", "name": "west compound, long building", "geometry": "Polygon",
     "px": [(460, 232), (490, 228), (493, 290), (463, 294)], "confidence": "medium", "height_m": 4.0, "note": ""},
    {"kind": "building", "name": "small building north of the west compound", "geometry": "Polygon",
     "px": [(480, 205), (500, 202), (503, 230), (483, 233)], "confidence": "low", "height_m": 4.0, "note": ""},
]


def fit_similarity(src: np.ndarray, dst: np.ndarray) -> tuple[np.ndarray, float]:
    """Least-squares similarity transform dst = s*R*src + t (4 parameters)."""
    # Linear system in (a, b, tx, tz) with x' = a*px - b*py + tx, z' = b*px + a*py + tz
    rows, rhs = [], []
    for (px, py), (x, z) in zip(src, dst):
        rows.append([px, -py, 1, 0]); rhs.append(x)
        rows.append([py, px, 0, 1]); rhs.append(z)
    sol, *_ = np.linalg.lstsq(np.array(rows, float), np.array(rhs, float), rcond=None)
    a, b, tx, tz = sol
    pred = np.array([[a * px - b * py + tx, b * px + a * py + tz] for px, py in src])
    rms = float(np.sqrt(np.mean(np.sum((pred - dst) ** 2, axis=1))))
    return sol, rms


def make_transform(sol: np.ndarray):
    a, b, tx, tz = sol

    def px_to_local(px: float, py: float) -> tuple[float, float]:
        return (a * px - b * py + tx, b * px + a * py + tz)

    det = a * a + b * b

    def local_to_px(x: float, z: float) -> tuple[float, float]:
        x0, z0 = x - tx, z - tz
        return ((a * x0 + b * z0) / det, (-b * x0 + a * z0) / det)

    return px_to_local, local_to_px, math.sqrt(det), math.degrees(math.atan2(b, a))


def local_geoms():
    t = Transformer.from_crs(CRS_WGS84, CRS_LOCAL, always_xy=True)
    ox, oy = t.transform(ORIGIN_LON, ORIGIN_LAT)

    def loc(g):  # UTM -> local (x east, z south)
        g = shapely.affinity.translate(g, -ox, -oy)
        return shapely.affinity.scale(g, 1, -1, origin=(0, 0))

    box = shapely.box(ox - 700, oy - 700, ox + 700, oy + 700)
    out = []
    h = gpd.read_file(WORK / "osm.gpkg", layer="harbour").to_crs(CRS_LOCAL)
    for _, r in h[h.intersects(box)].iterrows():
        out.append(("harbour", r.osm_id, loc(r.geometry)))
    w = gpd.read_file(WORK / "coast.gpkg", layer="water").to_crs(CRS_LOCAL)
    for _, r in w.iterrows():
        g = r.geometry.intersection(box)
        if not g.is_empty:
            out.append(("water", "coastline", loc(g)))
    return out


def draw_overlay(local_to_px, geoms, px_to_local):
    im = Image.open(PHOTO).convert("RGB")
    d = ImageDraw.Draw(im)
    colours = {"harbour": (255, 60, 60), "water": (60, 160, 255)}
    for layer, _id, g in geoms:
        parts = g.geoms if hasattr(g, "geoms") else [g]
        for p in parts:
            rings = []
            if p.geom_type == "Polygon":
                rings = [p.exterior] + list(p.interiors)
            elif p.geom_type == "LineString":
                rings = [p]
            elif p.geom_type == "Point":
                x, y = local_to_px(p.x, p.y)
                d.ellipse([x - 4, y - 4, x + 4, y + 4], outline=colours[layer], width=2)
            for ring in rings:
                pts = [local_to_px(x, z) for x, z in ring.coords]
                d.line(pts, fill=colours[layer], width=2)
    for (px, py), (x, z), label in CONTROL:
        d.ellipse([px - 5, py - 5, px + 5, py + 5], outline=(255, 255, 0), width=2)
        qx, qy = local_to_px(x, z)
        d.ellipse([qx - 3, qy - 3, qx + 3, qy + 3], fill=(0, 255, 0))
    for f in TRACED:
        pts = f["px"]
        if f["geometry"] == "Polygon":
            pts = pts + [pts[0]]
        d.line(pts, fill=(255, 255, 255), width=2)
        d.text(pts[0], f["name"], fill=(255, 255, 255))
    im.save(OVERLAY)


def main() -> None:
    src = np.array([c[0] for c in CONTROL], float)
    dst = np.array([c[1] for c in CONTROL], float)
    sol, rms = fit_similarity(src, dst)
    px_to_local, local_to_px, scale, rot = make_transform(sol)
    print(f"similarity fit: {scale:.3f} m/px, rotation {rot:+.1f} deg (image y-down vs north), rms {rms:.1f} m")
    for (px, py), (x, z), label in CONTROL:
        qx, qz = px_to_local(px, py)
        print(f"  {label:36s} residual {math.hypot(qx - x, qz - z):5.1f} m")

    geoms = local_geoms()
    draw_overlay(local_to_px, geoms, px_to_local)
    print(f"overlay: {OVERLAY}")

    t = Transformer.from_crs(CRS_LOCAL, CRS_WGS84, always_xy=True)
    tl = Transformer.from_crs(CRS_WGS84, CRS_LOCAL, always_xy=True)
    ox, oy = tl.transform(ORIGIN_LON, ORIGIN_LAT)
    features = []
    for f in TRACED:
        pts = [px_to_local(px, py) for px, py in f["px"]]
        geom = Polygon(pts) if f["geometry"] == "Polygon" else LineString(pts) if len(pts) > 1 else Point(pts[0])
        if f["geometry"] == "Polygon":
            geom = geom.buffer(0)
        # WGS84 copy for GIS tools; local coordinates kept in properties
        wgs = shapely.ops.transform(lambda x, z: t.transform(x + ox, oy - z), geom)
        features.append({
            "type": "Feature",
            "geometry": mapping(wgs),
            "properties": {
                "kind": f["kind"], "name": f["name"], "note": f.get("note", ""),
                "tier": "4-photographic-estimate",
                "source": "traced by eye from docs/reference/beni-khiar-port-aerial.png (owner-supplied, licence unknown)",
                "method": f"similarity fit on {len(CONTROL)} OSM control points, rms {rms:.1f} m",
                "confidence": f.get("confidence", "medium"),
                "position_error_m": round(rms + 3, 1),
                "height_m": f.get("height_m"),
                "height_source": f.get("height_source", "estimate"),
                "local_xz": [[round(x, 1), round(z, 1)] for x, z in geom.exterior.coords] if geom.geom_type == "Polygon" else [[round(x, 1), round(z, 1)] for x, z in geom.coords],
                "area_m2": round(geom.area, 1) if geom.geom_type == "Polygon" else None,
                "length_m": round(geom.length, 1) if geom.geom_type == "LineString" else None,
            },
        })
    CUSTOM.mkdir(exist_ok=True)
    dest = CUSTOM / "beni-khiar-estimates.geojson"
    dest.write_text(json.dumps({
        "type": "FeatureCollection",
        "name": "beni-khiar-estimates",
        "crs_note": "WGS84 geometry; properties.local_xz is metres from the port node, x east, z south",
        "georeference": {"scale_m_per_px": round(scale, 4), "rotation_deg": round(rot, 2), "rms_m": round(rms, 1), "control_points": len(CONTROL)},
        "features": features,
    }, indent=1), encoding="utf-8")
    print(f"wrote {dest} ({len(features)} features)")
    for f in features:
        p = f["properties"]
        print(f"  {p['kind']:14s} {p['name']:34s} {p['area_m2'] or p['length_m']}")


if __name__ == "__main__":
    main()

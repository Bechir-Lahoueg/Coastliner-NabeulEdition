"""Render static PNG overviews of the processed data for quick checks.

Writes docs/preview/overview.png (whole coast with route), plus close-ups:
harbour.png, rotonde.png, kasbah.png, tazarka.png. Local metres from the port.
"""

from __future__ import annotations

import sys
from pathlib import Path

import geopandas as gpd
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from pyproj import Transformer
from shapely.geometry import Point, box

sys.path.insert(0, str(Path(__file__).parent))
from config import BBOX, CRS_LOCAL, CRS_WGS84, DOCS, LANDMARKS, ROOT, WORK  # noqa: E402

OSM, COAST = WORK / "osm.gpkg", WORK / "coast.gpkg"
OUTDIR = DOCS / "preview"
to_local = Transformer.from_crs(CRS_WGS84, CRS_LOCAL, always_xy=True)
OX, OY = to_local.transform(LANDMARKS["beni_khiar_port"]["lon"], LANDMARKS["beni_khiar_port"]["lat"])


def shift(gdf: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    g = gdf.copy()
    g["geometry"] = g.geometry.translate(-OX, -OY)
    return g


def load() -> dict[str, gpd.GeoDataFrame]:
    L = {
        "land": shift(gpd.read_file(COAST, layer="land")),
        "shore": shift(gpd.read_file(COAST, layer="shoreline")),
        "beaches": shift(gpd.read_file(OSM, layer="beaches")),
        "harbour": shift(gpd.read_file(OSM, layer="harbour")),
        "walls": shift(gpd.read_file(OSM, layer="walls")),
        "historic": shift(gpd.read_file(OSM, layer="historic")),
        "buildings": shift(gpd.read_file(OSM, layer="buildings")),
        "roads": shift(gpd.read_file(OSM, layer="roads")),
        "paths": shift(gpd.read_file(OSM, layer="paths")),
        "route": shift(gpd.read_file(WORK / "route.geojson").to_crs(CRS_LOCAL)),
    }
    custom = ROOT / "data" / "custom" / "beni-khiar-estimates.geojson"
    L["custom"] = shift(gpd.read_file(custom).to_crs(CRS_LOCAL)) if custom.exists() else gpd.GeoDataFrame(geometry=[], crs=CRS_LOCAL)
    pts = []
    for key, lm in LANDMARKS.items():
        x, y = to_local.transform(lm["lon"], lm["lat"])
        pts.append({"key": key, "name": lm["name"], "geometry": Point(x - OX, y - OY)})
    L["landmarks"] = gpd.GeoDataFrame(pts, crs=CRS_LOCAL)
    return L


def draw(L, ax, extent, detail: bool) -> None:
    x0, y0, x1, y1 = extent
    win = box(x0, y0, x1, y1)
    ax.set_facecolor("#cfe6f5")
    L["land"].plot(ax=ax, color="#efe9d2", edgecolor="none")
    L["beaches"].plot(ax=ax, color="#f7e39a", edgecolor="#c9a400", linewidth=0.5)
    if detail:
        L["buildings"].cx[x0:x1, y0:y1].plot(ax=ax, color="#9a9a9a", edgecolor="#555", linewidth=0.3)
        L["roads"].cx[x0:x1, y0:y1].plot(ax=ax, color="#666", linewidth=0.5)
        L["paths"].cx[x0:x1, y0:y1].plot(ax=ax, color="#666", linewidth=0.3, linestyle=":")
        L["historic"].cx[x0:x1, y0:y1].plot(ax=ax, facecolor="none", edgecolor="#a0a", linewidth=1.2)
        L["walls"].cx[x0:x1, y0:y1].plot(ax=ax, color="#800", linewidth=1.5)
    L["shore"].plot(ax=ax, color="#06c", linewidth=1.2 if detail else 0.8)
    hb = L["harbour"].cx[x0:x1, y0:y1]
    polys, lines = hb[hb.geom_type.str.contains("Polygon")], hb[~hb.geom_type.str.contains("Polygon")]
    if len(polys):
        polys.plot(ax=ax, facecolor="none", edgecolor="#000", linewidth=1.5 if detail else 0.8, linestyle="--")
    if len(lines):
        lines.plot(ax=ax, color="#000", linewidth=3 if detail else 1, markersize=30)
    if detail and len(L["custom"]):
        cu = L["custom"].cx[x0:x1, y0:y1]
        if len(cu):
            cu.plot(ax=ax, facecolor="#fa3", edgecolor="#e60", linewidth=1, alpha=0.7)
    r = L["route"]
    r[r["kind"] == "leg"].plot(ax=ax, color="#0a0", linewidth=2)
    r[r["kind"] == "harbour_exit"].plot(ax=ax, color="#0a0", linewidth=2, linestyle="--")
    r[r["kind"] == "waypoint"].plot(ax=ax, color="#0a0", markersize=6 if detail else 3)
    r[r["kind"] == "spawn"].plot(ax=ax, color="#f0f", marker="*", markersize=120 if detail else 40)
    lm = L["landmarks"].cx[x0:x1, y0:y1]
    lm.plot(ax=ax, color="#ff0", edgecolor="#000", markersize=60 if detail else 30, zorder=5)
    for _, p in lm.iterrows():
        ax.annotate(p["name"], (p.geometry.x, p.geometry.y), xytext=(5, 5), textcoords="offset points", fontsize=8 if detail else 7)
    ax.set_xlim(x0, x1)
    ax.set_ylim(y0, y1)
    ax.set_aspect("equal")
    ax.set_xlabel("x east (m from port)")
    ax.set_ylabel("north (m from port)")
    ax.grid(True, color="#0003", linewidth=0.5)


def main() -> None:
    L = load()
    OUTDIR.mkdir(parents=True, exist_ok=True)
    inner = gpd.GeoSeries([box(*BBOX)], crs=CRS_WGS84).to_crs(CRS_LOCAL).translate(-OX, -OY).iloc[0]
    fig, ax = plt.subplots(figsize=(14, 13), dpi=110)
    draw(L, ax, inner.bounds, detail=False)
    ax.set_title("Cap Bon coast: shoreline (OSM), beaches, harbour structures, draft route (green), landmarks")
    fig.savefig(OUTDIR / "overview.png", bbox_inches="tight")
    for key, name, half in (("beni_khiar_port", "harbour", 450), ("la_rotonde", "rotonde", 500), ("kasbah", "kasbah", 400), ("tazarka_beach", "tazarka", 1500)):
        p = L["landmarks"][L["landmarks"]["key"] == key].geometry.iloc[0]
        fig, ax = plt.subplots(figsize=(11, 10), dpi=110)
        draw(L, ax, (p.x - half, p.y - half, p.x + half, p.y + half), detail=True)
        ax.set_title(f"{LANDMARKS[key]['name']}: OSM geometry (buildings grey, walls dark red, historic purple, harbour black, route green; traced estimates orange)")
        fig.savefig(OUTDIR / f"{name}.png", bbox_inches="tight")
        print(f"wrote {name}.png")
    print(f"wrote {OUTDIR / 'overview.png'}")


if __name__ == "__main__":
    main()

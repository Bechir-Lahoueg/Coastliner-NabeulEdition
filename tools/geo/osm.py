"""Clip the Tunisia OSM extract to the bbox and pull out the features the game needs.

Output (data/work/osm.gpkg, EPSG:32632 local metres):
  coastline   natural=coastline ways
  beaches     natural=beach
  buildings   building=* (with height / building:levels tags kept)
  roads       highway=* (drivable and pedestrian)
  paths       highway=footway|path|steps|pedestrian
  harbour     harbour=*, landuse=harbour, man_made=pier|breakwater|groyne|jetty|quay|lighthouse
  walls       barrier=city_wall|wall
  historic    historic=*, tourism=attraction
  water       natural=water, waterway=*
  landuse     landuse=*, leisure=park|garden|golf_course, natural=wood|scrub|sand
  trees       natural=tree (points)
  pois        named amenity / tourism / shop points
  places      place=*

Every layer keeps the OSM type/id so the data manifest can cite it.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import geopandas as gpd
import osmium
import osmium.osm
from shapely import wkb
from shapely.geometry import LineString, Point, Polygon, MultiPolygon

sys.path.insert(0, str(Path(__file__).parent))
from config import CRS_LOCAL, CRS_WGS84, OUTER_BBOX, RAW, WORK  # noqa: E402

CLIPPED = WORK / "cap-bon.osm.pbf"
GPKG = WORK / "osm.gpkg"

KEEP_TAGS = [
    "name", "name:fr", "name:ar", "name:en", "natural", "building", "building:levels", "height",
    "building:colour", "roof:shape", "highway", "surface", "harbour", "seamark:type",
    "seamark:harbour:category", "man_made", "barrier", "historic", "castle_type", "tourism",
    "amenity", "shop", "leisure", "landuse", "place", "waterway", "bridge", "layer", "lit", "wikidata",
]


def clip() -> None:
    """Spatially cut the national extract to our bbox with osmium's command line (fast)."""
    WORK.mkdir(parents=True, exist_ok=True)
    if CLIPPED.exists():
        print(f"clip: {CLIPPED.name} already present")
        return
    src = RAW / "tunisia-latest.osm.pbf"
    # pyosmium ships no CLI; use the extract via the python API instead.
    handler = _Extractor()
    print("clip: scanning the national extract (this takes a minute)")
    handler.run(src)
    print(f"clip: kept {handler.count} objects")


class _Extractor:
    """Minimal bbox extract using osmium's SimpleWriter."""

    def __init__(self) -> None:
        self.count = 0

    def run(self, src: Path) -> None:
        # Clip to the OUTER bbox so the coastline reaches the edge of the far-terrain
        # ring (coastline.py closes land polygons against that edge).
        w, s, e, n = OUTER_BBOX
        box = osmium.osm.Box(osmium.osm.Location(w, s), osmium.osm.Location(e, n))
        writer = osmium.SimpleWriter(str(CLIPPED))
        keep_nodes: set[int] = set()
        keep_ways: set[int] = set()

        # pass 1: nodes inside the box
        class P1(osmium.SimpleHandler):
            def node(self, o):
                if o.location.valid() and box.contains(o.location):
                    keep_nodes.add(o.id)

        P1().apply_file(str(src))

        # pass 2: ways touching those nodes, and all their nodes
        need_nodes: set[int] = set(keep_nodes)

        class P2(osmium.SimpleHandler):
            def way(self, o):
                refs = [nd.ref for nd in o.nodes]
                if any(r in keep_nodes for r in refs):
                    keep_ways.add(o.id)
                    need_nodes.update(refs)

        P2().apply_file(str(src))

        # pass 3: write nodes, ways and the relations that use them
        count = 0

        class P3(osmium.SimpleHandler):
            def node(self, o):
                nonlocal count
                if o.id in need_nodes:
                    writer.add_node(o)
                    count += 1

            def way(self, o):
                nonlocal count
                if o.id in keep_ways:
                    writer.add_way(o)
                    count += 1

            def relation(self, o):
                nonlocal count
                if any(m.type == "w" and m.ref in keep_ways for m in o.members):
                    writer.add_relation(o)
                    count += 1

        P3().apply_file(str(src))
        writer.close()
        self.count = count


class Features(osmium.SimpleHandler):
    def __init__(self) -> None:
        super().__init__()
        self.rows: dict[str, list[dict]] = {}
        self.fab = osmium.geom.WKBFactory()

    def _tags(self, o) -> dict:
        t = {k: o.tags.get(k) for k in KEEP_TAGS if k in o.tags}
        prefix = {"Node": "n", "Way": "w", "Relation": "r"}.get(o.__class__.__name__, "a")
        t["osm_id"] = f"{prefix}{o.id}"
        return t

    def _add(self, layer: str, geom, tags: dict) -> None:
        self.rows.setdefault(layer, []).append({**tags, "geometry": geom})

    def _classify(self, t: dict, is_area: bool) -> list[str]:
        layers = []
        if t.get("natural") == "coastline":
            layers.append("coastline")
        if t.get("natural") == "beach":
            layers.append("beaches")
        if "building" in t:
            layers.append("buildings")
        if "highway" in t:
            layers.append("paths" if t["highway"] in ("footway", "path", "steps", "pedestrian", "cycleway") else "roads")
        if "harbour" in t or t.get("landuse") == "harbour" or t.get("man_made") in (
            "pier", "breakwater", "groyne", "jetty", "quay", "lighthouse", "slipway", "boatyard"
        ) or t.get("leisure") in ("marina", "slipway") or t.get("seamark:type"):
            layers.append("harbour")
        if t.get("barrier") in ("city_wall", "wall"):
            layers.append("walls")
        if "historic" in t or t.get("tourism") == "attraction":
            layers.append("historic")
        if t.get("natural") == "water" or "waterway" in t:
            layers.append("water")
        if "landuse" in t or t.get("leisure") in ("park", "garden", "golf_course", "pitch") or t.get("natural") in (
            "wood", "scrub", "sand", "wetland", "grassland"
        ):
            layers.append("landuse")
        if "place" in t:
            layers.append("places")
        return layers

    def node(self, o):
        if len(o.tags) == 0:
            return
        t = self._tags(o)
        if t.get("natural") == "tree":
            self._add("trees", Point(o.location.lon, o.location.lat), t)
        if "name" in t and ("amenity" in t or "tourism" in t or "shop" in t or "leisure" in t):
            self._add("pois", Point(o.location.lon, o.location.lat), t)
        for layer in self._classify(t, False):
            if layer in ("places", "historic", "harbour"):
                self._add(layer, Point(o.location.lon, o.location.lat), t)

    def way(self, o):
        if len(o.tags) == 0:
            return
        t = self._tags(o)
        layers = self._classify(t, o.is_closed())
        if not layers:
            return
        try:
            line = wkb.loads(self.fab.create_linestring(o), hex=True)
        except Exception:
            return
        for layer in layers:
            if layer in ("coastline", "roads", "paths", "walls", "water") or (layer == "harbour" and not o.is_closed()):
                self._add(layer, line, t)
            elif o.is_closed() and len(line.coords) >= 4:
                self._add(layer, Polygon(line.coords), t)
            else:
                self._add(layer, line, t)

    def area(self, o):
        # Multipolygon relations only (closed ways are handled in way()).
        if not o.from_way():
            t = self._tags(o)
            t["osm_id"] = f"r{o.orig_id()}"
            layers = self._classify(t, True)
            if not layers:
                return
            try:
                geom = wkb.loads(self.fab.create_multipolygon(o), hex=True)
            except Exception:
                return
            for layer in layers:
                if layer not in ("coastline", "roads", "paths", "walls", "water"):
                    self._add(layer, geom, t)


def extract() -> None:
    if GPKG.exists():
        GPKG.unlink()
    h = Features()
    h.apply_file(str(CLIPPED), locations=True)
    for layer, rows in sorted(h.rows.items()):
        gdf = gpd.GeoDataFrame(rows, crs=CRS_WGS84).to_crs(CRS_LOCAL)
        gdf.to_file(GPKG, layer=layer, driver="GPKG")
        print(f"  {layer:10s} {len(gdf):6d}")
    print(f"wrote {GPKG}")


if __name__ == "__main__":
    clip()
    extract()

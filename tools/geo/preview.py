"""Stage 2: write an interactive 2D verification map to docs/preview/index.html.

Shows, over a toggleable OpenStreetMap tile layer:
  shoreline (processed), land mask, beaches, harbour structures, walls, historic
  outlines, buildings near the landmark zones, depth bands from EMODnet, the data
  bbox, a 1 km grid in local metres, landmark markers, and (when present) the
  draft route legs from data/work/route.geojson.

Everything is embedded as GeoJSON in WGS 84 so the page works offline except
for the OSM tiles. Leaflet is loaded from unpkg (verification page only; not
part of the game).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import shapes
from shapely.geometry import LineString, Point, box, shape
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).parent))
from config import ROOT, BBOX, CRS_LOCAL, CRS_WGS84, DOCS, LANDMARKS, WORK  # noqa: E402

OSM = WORK / "osm.gpkg"
COAST = WORK / "coast.gpkg"
OUT = DOCS / "preview" / "index.html"
to_local = Transformer.from_crs(CRS_WGS84, CRS_LOCAL, always_xy=True)
to_wgs = Transformer.from_crs(CRS_LOCAL, CRS_WGS84, always_xy=True)
OX, OY = to_local.transform(LANDMARKS["beni_khiar_port"]["lon"], LANDMARKS["beni_khiar_port"]["lat"])


def gj(gdf: gpd.GeoDataFrame, keep: list[str] | None = None, simplify: float = 0.0) -> dict:
    g = gdf.copy()
    if simplify:
        g["geometry"] = g.geometry.simplify(simplify)
    g = g.to_crs(CRS_WGS84)
    cols = [c for c in (keep or []) if c in g.columns]
    return json.loads(g[cols + ["geometry"]].to_json(na="drop"))


def depth_bands() -> dict:
    with rasterio.open(WORK / "depth_local.tif") as src:
        d = src.read(1)
        classes = np.full(d.shape, 0, dtype="int16")
        for i, lim in enumerate((2, 5, 10, 20, 40), start=1):
            classes[d >= lim] = i
        classes[~np.isfinite(d) | (d < 0)] = 0
        feats = []
        for geom, val in shapes(classes, mask=classes > 0, transform=src.transform):
            feats.append({"type": "Feature", "properties": {"band": int(val)}, "geometry": geom})
    g = gpd.GeoDataFrame.from_features(feats, crs=CRS_LOCAL)
    g = g.dissolve(by="band").reset_index()
    g["geometry"] = g.geometry.simplify(40)
    return gj(g, ["band"])


def grid() -> dict:
    inner = gpd.GeoSeries([box(*BBOX)], crs=CRS_WGS84).to_crs(CRS_LOCAL).iloc[0]
    minx, miny, maxx, maxy = inner.bounds
    lines = []
    x = OX + np.floor((minx - OX) / 1000) * 1000
    while x <= maxx:
        lines.append({"geometry": LineString([(x, miny), (x, maxy)]), "label": f"x={int((x - OX) / 1000):+d} km"})
        x += 1000
    y = OY + np.floor((miny - OY) / 1000) * 1000
    while y <= maxy:
        lines.append({"geometry": LineString([(minx, y), (maxx, y)]), "label": f"z={int(-(y - OY) / 1000):+d} km"})
        y += 1000
    return gj(gpd.GeoDataFrame(lines, crs=CRS_LOCAL), ["label"])


def landmarks() -> dict:
    feats = []
    for key, lm in LANDMARKS.items():
        x, y = to_local.transform(lm["lon"], lm["lat"])
        feats.append({
            "type": "Feature",
            "properties": {"key": key, "name": lm["name"], "osm": lm["osm"], "local": f"({x - OX:+.0f}, {-(y - OY):+.0f}) m"},
            "geometry": {"type": "Point", "coordinates": [lm["lon"], lm["lat"]]},
        })
    return {"type": "FeatureCollection", "features": feats}


def main() -> None:
    layers: dict[str, dict] = {}
    layers["shoreline"] = gj(gpd.read_file(COAST, layer="shoreline"), ["length_m"], 2)
    layers["land"] = gj(gpd.read_file(COAST, layer="land"), [], 10)
    layers["beaches"] = gj(gpd.read_file(OSM, layer="beaches"), ["osm_id", "name"], 2)
    layers["harbour"] = gj(gpd.read_file(OSM, layer="harbour"), ["osm_id", "name", "man_made", "harbour", "landuse", "leisure"], 1)
    layers["walls"] = gj(gpd.read_file(OSM, layer="walls"), ["osm_id", "barrier"], 1)
    custom = ROOT / "data" / "custom" / "beni-khiar-estimates.geojson"
    if custom.exists():
        layers["custom"] = gj(gpd.read_file(custom), ["kind", "name", "tier", "confidence", "position_error_m", "height_m", "note", "source"], 1)
    hist = gpd.read_file(OSM, layer="historic")
    layers["historic"] = gj(hist, ["osm_id", "name", "historic", "tourism"], 1)
    b = gpd.read_file(OSM, layer="buildings")
    pts = [Point(to_local.transform(lm["lon"], lm["lat"])) for lm in LANDMARKS.values()]
    near = b[b.distance(unary_union(pts)) < 1500]
    layers["buildings"] = gj(near, ["osm_id", "name", "height", "building:levels"], 1)
    layers["roads"] = gj(gpd.read_file(OSM, layer="roads").pipe(lambda g: g[g.distance(unary_union(pts)) < 1500]), ["osm_id", "name", "highway"], 2)
    layers["paths"] = gj(gpd.read_file(OSM, layer="paths").pipe(lambda g: g[g.distance(unary_union(pts)) < 1500]), ["osm_id", "highway"], 2)
    layers["depth"] = depth_bands()
    layers["grid"] = grid()
    layers["bbox"] = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": json.loads(gpd.GeoSeries([box(*BBOX)]).to_json())["features"][0]["geometry"]}]}
    layers["landmarks"] = landmarks()
    route = WORK / "route.geojson"
    layers["route"] = json.loads(route.read_text(encoding="utf-8")) if route.exists() else {"type": "FeatureCollection", "features": []}

    html = TEMPLATE.replace("__DATA__", json.dumps(layers, separators=(",", ":"))).replace(
        "__CENTER__", json.dumps([LANDMARKS["la_rotonde"]["lat"], LANDMARKS["la_rotonde"]["lon"]])
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    sizes = {k: len(json.dumps(v)) // 1024 for k, v in layers.items()}
    print(f"wrote {OUT} ({OUT.stat().st_size >> 10} KiB): " + ", ".join(f"{k} {v} KiB" for k, v in sizes.items()))


TEMPLATE = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Cap Bon coast: Stage 2 verification map</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
 html,body,#map{height:100%;margin:0}
 #panel{position:absolute;top:10px;left:10px;z-index:1000;background:#fffd;padding:8px 10px;font:13px system-ui;border-radius:6px;max-width:300px}
 #panel label{display:block}
 #north{position:absolute;right:12px;top:12px;z-index:1000;width:44px;height:60px;background:#fffd;border-radius:6px;text-align:center;font:bold 14px system-ui}
 #north svg{display:block;margin:4px auto 0}
 .lbl{font:11px system-ui;color:#333;background:none;border:none;box-shadow:none}
 #status{margin-top:6px;color:#555}
</style></head><body>
<div id="map"></div>
<div id="north"><svg width="30" height="30" viewBox="0 0 30 30"><polygon points="15,2 22,26 15,20 8,26" fill="#c00"/></svg>N</div>
<div id="panel"><b>Stage 2 verification map</b><div id="layers"></div><div id="status">Click a feature for its OSM id. Local metres: origin = Béni Khiar port, x east, z south (−z north).</div></div>
<script>
const DATA = __DATA__;
const map = L.map('map',{zoomControl:true}).setView(__CENTER__, 13);
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
L.control.scale({imperial:false}).addTo(map);
const style = {
  land:{color:'#8a6',weight:0,fillColor:'#e8e4c8',fillOpacity:0.35},
  shoreline:{color:'#06c',weight:2},
  beaches:{color:'#d9a400',weight:1,fillColor:'#ffe680',fillOpacity:0.6},
  harbour:{color:'#333',weight:3},
  custom:{color:'#e60',weight:2,fillColor:'#fa3',fillOpacity:0.5},
  walls:{color:'#800',weight:3},
  historic:{color:'#a0a',weight:2,fillOpacity:0.15},
  buildings:{color:'#666',weight:0.7,fillColor:'#999',fillOpacity:0.5},
  roads:{color:'#444',weight:1.2},
  paths:{color:'#444',weight:0.8,dashArray:'3 3'},
  grid:{color:'#000',weight:0.5,opacity:0.35},
  bbox:{color:'#f00',weight:2,fill:false,dashArray:'6 4'},
  route:{color:'#0a0',weight:3},
};
const depthColors = ['', '#cfe9ff', '#9fd0ff', '#5faaf0', '#2d7bd0', '#124f9a'];
const depthNames = ['', '2-5 m', '5-10 m', '10-20 m', '20-40 m', '>40 m'];
const groups = {};
function popup(f, l){
  const p = f.properties || {};
  const rows = Object.entries(p).map(([k,v])=>`<b>${k}</b>: ${v}`).join('<br>');
  if (rows) l.bindPopup(rows);
}
for (const [name, fc] of Object.entries(DATA)) {
  let g;
  if (name === 'depth') {
    g = L.geoJSON(fc, {style: f => ({color: depthColors[f.properties.band], weight: 0.5, fillColor: depthColors[f.properties.band], fillOpacity: 0.45}),
      onEachFeature: (f,l)=>l.bindPopup('Depth band: '+depthNames[f.properties.band])});
  } else if (name === 'landmarks') {
    g = L.geoJSON(fc, {pointToLayer: (f, ll) => L.circleMarker(ll, {radius: 7, color: '#000', fillColor: '#ff0', fillOpacity: 1, weight: 2}),
      onEachFeature: (f,l)=>{ popup(f,l); l.bindTooltip(f.properties.name,{permanent:true,direction:'right',className:'lbl'}); }});
  } else if (name === 'grid') {
    g = L.geoJSON(fc, {style: style.grid, onEachFeature: (f,l)=>l.bindTooltip(f.properties.label,{sticky:true})});
  } else {
    g = L.geoJSON(fc, {style: style[name], pointToLayer: (f,ll)=>L.circleMarker(ll,{radius:5,...style[name]}), onEachFeature: popup});
  }
  groups[name] = g;
  if (!['grid','roads','paths','land'].includes(name)) g.addTo(map);
}
const order = ['bbox','grid','land','depth','shoreline','beaches','harbour','custom','walls','historic','buildings','roads','paths','route','landmarks'];
const panel = document.getElementById('layers');
const osmBox = document.createElement('label');
osmBox.innerHTML = '<input type="checkbox" checked> OpenStreetMap tiles';
osmBox.querySelector('input').onchange = e => e.target.checked ? osm.addTo(map) : map.removeLayer(osm);
panel.appendChild(osmBox);
for (const name of order) {
  if (!groups[name]) continue;
  const lab = document.createElement('label');
  const on = map.hasLayer(groups[name]);
  lab.innerHTML = `<input type="checkbox" ${on?'checked':''}> ${name} (${DATA[name].features.length})`;
  lab.querySelector('input').onchange = e => e.target.checked ? groups[name].addTo(map) : map.removeLayer(groups[name]);
  panel.appendChild(lab);
}
groups.landmarks.bringToFront();
</script></body></html>
"""

if __name__ == "__main__":
    main()

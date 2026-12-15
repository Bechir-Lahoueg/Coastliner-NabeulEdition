"""Shared constants for the offline geographic pipeline.

All coordinates here are WGS 84 (EPSG:4326) unless stated otherwise. The game
uses local metres from UTM zone 32N (EPSG:32632), centred on the Beni Khiar port.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"  # downloads, git-ignored
WORK = ROOT / "data" / "work"  # intermediate files, git-ignored
OUT = ROOT / "public" / "geo"  # runtime data served by Vite
DOCS = ROOT / "docs"

# Data box from features.md §2.3: lon_min, lat_min, lon_max, lat_max
BBOX = (10.57, 36.34, 10.88, 36.58)
# Outer ring for the far terrain (same DEM tile, coarser).
OUTER_BBOX = (10.40, 36.20, 11.05, 36.72)

# Origin: Beni Khiar port node (OSM node 1864349862).
ORIGIN_LAT = 36.4545210
ORIGIN_LON = 10.7974008

CRS_WGS84 = "EPSG:4326"
CRS_LOCAL = "EPSG:32632"  # UTM 32N

USER_AGENT = "storm-passage-geo-pipeline/0.1"

# Landmarks from features.md §2.1 (OSM ids checked 2026-12-14).
LANDMARKS = {
    "beni_khiar_port": {"name": "Port de Béni Khiar", "lat": 36.4545210, "lon": 10.7974008, "osm": "node/1864349862"},
    "beni_khiar_entrance": {"name": "Harbour entrance (brief)", "lat": 36 + 27.10 / 60, "lon": 10 + 47.80 / 60, "osm": None},
    "la_rotonde": {"name": "La Rotonde", "lat": 36.4423484, "lon": 10.7443518, "osm": "node/6167343825"},
    "club_riadh": {"name": "Hôtel Club Riadh", "lat": 36.4443304, "lon": 10.7505290, "osm": "way/244630965"},
    "sidi_mahrsi": {"name": "Sidi Mahrsi", "lat": 36.43679, "lon": 10.70856, "osm": "node/6753470047"},
    "neapolis": {"name": "Site archéologique de Néapolis", "lat": 36.44024, "lon": 10.71817, "osm": "way/244714904"},
    "kasbah": {"name": "Kasbah of Hammamet", "lat": 36.3945445, "lon": 10.6121028, "osm": "relation/15036671"},
    "medina": {"name": "Medina of Hammamet", "lat": 36.39402, "lon": 10.61330, "osm": "way/227756325"},
    "lighthouse": {"name": "Phare d'Hammamet", "lat": 36.39438, "lon": 10.61351, "osm": "way/698066640"},
    "tazarka": {"name": "Tazarka", "lat": 36.54595, "lon": 10.83667, "osm": "node/4633446424"},
    "tazarka_beach": {"name": "Tazarka beach", "lat": 36.53894, "lon": 10.84928, "osm": "way/216126017"},
    "maamoura": {"name": "Maamoura", "lat": 36.4653438, "lon": 10.8048480, "osm": None},
    "beni_khiar_town": {"name": "Béni Khiar", "lat": 36.4693627, "lon": 10.7809776, "osm": None},
    "dar_chaabane": {"name": "Dar Chaabane El Fehri", "lat": 36.4666209, "lon": 10.7478479, "osm": None},
    "nabeul": {"name": "Nabeul", "lat": 36.4512897, "lon": 10.7355915, "osm": None},
    "hammamet": {"name": "Hammamet", "lat": 36.40066, "lon": 10.61906, "osm": "node/287583296"},
}

"""Download the raw geographic sources into data/raw/ and record them in manifest.json.

Only the standard library is needed, so this can run before the venv finishes.
Every file is downloaded once; rerunning skips files that already exist.

Sources (see features.md §3.0):
  osm        Geofabrik Tunisia extract (ODbL)
  land       OSM land polygons, WGS84 split (ODbL)
  dem        Copernicus DEM GLO-30 tile N36 E010 (Copernicus licence)
  gebco      GEBCO 2024 sub-grid for the outer bbox (GEBCO terms)
  emodnet    EMODnet Bathymetry DTM sub-grid for the bbox (CC BY 4.0)
"""

from __future__ import annotations

import hashlib
import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from config import BBOX, OUTER_BBOX, RAW, USER_AGENT  # noqa: E402

MANIFEST = Path(__file__).parent / "manifest.json"

W, S, E, N = OUTER_BBOX

SOURCES = {
    "osm": {
        "url": "https://download.geofabrik.de/africa/tunisia-latest.osm.pbf",
        "file": "tunisia-latest.osm.pbf",
        "licence": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
        "note": "Full Tunisia extract; clipped to the bbox in osm.py.",
    },
    "land": {
        "url": "https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip",
        "file": "land-polygons-split-4326.zip",
        "licence": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
        "note": "Pre-assembled coastline polygons; authoritative shoreline.",
    },
    "dem": {
        "url": (
            "https://copernicus-dem-30m.s3.amazonaws.com/"
            "Copernicus_DSM_COG_10_N36_00_E010_00_DEM/Copernicus_DSM_COG_10_N36_00_E010_00_DEM.tif"
        ),
        "file": "Copernicus_DSM_COG_10_N36_00_E010_00_DEM.tif",
        "licence": "Copernicus DEM licence",
        "attribution": (
            "© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 "
            "provided under COPERNICUS by the European Union and ESA"
        ),
        "note": "1 arc-second surface model, tile N36 E010, covers the whole area.",
    },
    "emodnet_outer": {
        "url": (
            "https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage"
            "&coverageId=emodnet__mean&format=image/tiff"
            "&subset=Lat({S},{N})&subset=Long({W},{E})"
        ).format(S=S, N=N, W=W, E=E),
        "file": "emodnet_outer.tif",
        "licence": "CC BY 4.0",
        "attribution": "EMODnet Bathymetry Consortium",
        "note": "Mean depth DTM for the outer bbox (far seabed). Replaces the GEBCO WMS request, which returned 404 on 2026-12-14.",
    },
    "emodnet": {
        "url": (
            "https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage"
            "&coverageId=emodnet__mean&format=image/tiff"
            "&subset=Lat({S},{N})&subset=Long({W},{E})"
        ).format(S=BBOX[1], N=BBOX[3], W=BBOX[0], E=BBOX[2]),
        "file": "emodnet_mean_depth.tif",
        "licence": "CC BY 4.0",
        "attribution": "EMODnet Bathymetry Consortium",
        "note": "Mean depth DTM (~115 m) for the data bbox. Primary bathymetry.",
    },
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url: str, dest: Path) -> None:
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as r, tmp.open("wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        done = 0
        last = time.time()
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
            done += len(chunk)
            if time.time() - last > 5:
                pct = f" {100 * done // total}%" if total else ""
                print(f"  {dest.name}: {done >> 20} MiB{pct}", flush=True)
                last = time.time()
    tmp.replace(dest)


def main(keys: list[str]) -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"sources": {}}
    for key in keys or SOURCES:
        src = SOURCES[key]
        dest = RAW / src["file"]
        if dest.exists():
            print(f"{key}: already present ({dest.stat().st_size >> 20} MiB)")
        else:
            print(f"{key}: downloading {src['url']}")
            download(src["url"], dest)
            print(f"{key}: done ({dest.stat().st_size >> 20} MiB)")
        manifest["sources"][key] = {
            **{k: v for k, v in src.items() if k != "file"},
            "file": str(dest.relative_to(RAW.parents[1])).replace("\\", "/"),
            "bytes": dest.stat().st_size,
            "sha256": sha256(dest),
            "downloaded": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])

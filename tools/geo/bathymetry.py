"""Inspect and reproject the bathymetry grids.

Input:  data/raw/emodnet_mean_depth.tif (primary), data/raw/gebco_outer.tif (fallback)
Output: data/work/depth_local.tif  (EPSG:32632, metres, positive DOWN, ~100 m cells)
Prints resolution, coverage, nodata share inside the bbox, and the depth sampled at
each landmark and along the planned route corridor, so gaps near the shore are visible.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.warp import Resampling, calculate_default_transform, reproject

sys.path.insert(0, str(Path(__file__).parent))
from config import BBOX, CRS_LOCAL, LANDMARKS, OUTER_BBOX, RAW, WORK  # noqa: E402


def describe(path: Path, label: str):
    with rasterio.open(path) as src:
        data = src.read(1).astype("float32")
        nodata = src.nodata
        mask = np.isfinite(data) if nodata is None else (data != nodata) & np.isfinite(data)
        res = src.res
        print(f"{label}: {src.width}x{src.height}, cell {res[0] * 111000 * np.cos(np.radians(36.45)):.0f} x {res[1] * 111000:.0f} m, "
              f"crs {src.crs}, valid {100 * mask.mean():.1f}%, range {data[mask].min():.1f} .. {data[mask].max():.1f}")
        return src, data, mask


def sample(path: Path, lon: float, lat: float) -> float:
    with rasterio.open(path) as src:
        for v in src.sample([(lon, lat)]):
            return float(v[0])


def warp(src_path: Path, res: float, bbox, dest: Path, sign: float) -> None:
    with rasterio.open(src_path) as src:
        dst_tr, w, h = calculate_default_transform(src.crs, CRS_LOCAL, src.width, src.height, *bbox, resolution=res)
        out = np.full((h, w), np.nan, dtype="float32")
        reproject(src.read(1), out, src_transform=src.transform, src_crs=src.crs, dst_transform=dst_tr,
                  dst_crs=CRS_LOCAL, resampling=Resampling.bilinear, src_nodata=src.nodata, dst_nodata=np.nan)
        out *= sign  # positive down
        profile = {"driver": "GTiff", "height": h, "width": w, "count": 1, "dtype": "float32",
                   "crs": CRS_LOCAL, "transform": dst_tr, "nodata": np.nan, "compress": "deflate"}
        with rasterio.open(dest, "w", **profile) as dst:
            dst.write(out, 1)


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    emod = RAW / "emodnet_mean_depth.tif"
    outer = RAW / "emodnet_outer.tif"
    describe(emod, "EMODnet (data bbox)")
    describe(outer, "EMODnet (outer bbox)")
    # EMODnet 'mean' is an elevation surface: sea negative, land positive. Store depth positive down.
    warp(emod, 100, BBOX, WORK / "depth_local.tif", -1.0)
    warp(outer, 400, OUTER_BBOX, WORK / "depth_outer.tif", -1.0)
    print("\nDepth at landmarks (m, positive down; negative = land elevation):")
    for key, lm in LANDMARKS.items():
        e = -sample(emod, lm["lon"], lm["lat"])
        print(f"  {lm['name']:32s} {e:7.1f}")


if __name__ == "__main__":
    main()

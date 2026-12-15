"""Clip and reproject the Copernicus DEM to local metres.

Output:
  data/work/dem_local.tif      30 m heightfield in EPSG:32632 over the data bbox
  data/work/dem_outer.tif      120 m heightfield over the outer ring
Prints the elevation range on land and at the shoreline (datum check).
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.warp import Resampling, calculate_default_transform, reproject
from rasterio.windows import from_bounds

sys.path.insert(0, str(Path(__file__).parent))
from config import BBOX, CRS_LOCAL, OUTER_BBOX, RAW, WORK  # noqa: E402

SRC = RAW / "Copernicus_DSM_COG_10_N36_00_E010_00_DEM.tif"


def warp(bbox, res: float, dest: Path) -> None:
    with rasterio.open(SRC) as src:
        win = from_bounds(*bbox, transform=src.transform)
        data = src.read(1, window=win)
        tr = src.window_transform(win)
        dst_tr, w, h = calculate_default_transform(src.crs, CRS_LOCAL, data.shape[1], data.shape[0], *bbox, resolution=res)
        out = np.full((h, w), np.nan, dtype="float32")
        reproject(
            data, out, src_transform=tr, src_crs=src.crs, dst_transform=dst_tr, dst_crs=CRS_LOCAL,
            resampling=Resampling.bilinear, src_nodata=src.nodata, dst_nodata=np.nan,
        )
        profile = {"driver": "GTiff", "height": h, "width": w, "count": 1, "dtype": "float32",
                   "crs": CRS_LOCAL, "transform": dst_tr, "nodata": np.nan, "compress": "deflate"}
        with rasterio.open(dest, "w", **profile) as dst:
            dst.write(out, 1)
        valid = out[np.isfinite(out)]
        print(f"{dest.name}: {w}x{h} @ {res} m, elevation {valid.min():.1f} .. {valid.max():.1f} m, mean {valid.mean():.1f}")


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    warp(BBOX, 30, WORK / "dem_local.tif")
    warp(OUTER_BBOX, 120, WORK / "dem_outer.tif")


if __name__ == "__main__":
    main()

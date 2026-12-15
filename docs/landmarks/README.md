# Landmark dossiers

One file per landmark, following the validation checklist in `features.md` §3.1:

1. **Location** — OSM ids, coordinates, local metres
2. **References** — photos with source and licence
3. **Outline** — OSM geometry compared with photos and aerial views
4. **Confirmed dimensions** — each with its source
5. **Estimates** — every unconfirmed value, how it was estimated, and its flag name (the same flag appears in code and in `tools/geo/manifest.json`)
6. **Sign-off** — the owner's approval before the model enters the game

Local metres: origin at the Béni Khiar port node (36.4545210 N, 10.7974008 E), +x east, −z north, approximate until Stage 1 replaces them with UTM 32N values.

Status legend: ✅ verified · ⚠️ flagged / estimate · ❌ not built

| Dossier | Priority | Status |
|---|---|---|
| [beni-khiar-port.md](beni-khiar-port.md) | 1 | Draft, 2026-12-14 |
| [la-rotonde-yaskala.md](la-rotonde-yaskala.md) | 2 | Draft, 2026-12-14 |
| [kasbah-hammamet.md](kasbah-hammamet.md) | 3 | Draft, 2026-12-14 |
| [hammamet-fishing-beach.md](hammamet-fishing-beach.md) | 4 | Draft, 2026-12-14 |
| [tazarka.md](tazarka.md) | 5 | Draft, 2026-12-14 |

`photos.json` is written by `tools/geo/photos.py` (Wikimedia Commons category walk); `photos-near.md` lists only the files geotagged within 700 m of each landmark.

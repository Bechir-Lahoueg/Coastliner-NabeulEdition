# Dossier: Port de Béni Khiar (fishing harbour, starting point)

Status: **Stage 1 complete** — missing structures traced as estimates (owner's decision, 2026-12-14); awaiting the owner's check of the overlay.

## 1. Location

| Item | Value | Source |
|---|---|---|
| Port node | 36.4545210 N, 10.7974008 E — **local origin (0, 0)** | OSM node 1864349862 `leisure=marina`, name "Port de Béni Khiar" |
| Quay / work area | way 174740048 — `harbour=yes`, `landuse=industrial`, `seamark:type=harbour`, `seamark:harbour:category=fishing`, Wikidata Q34964359 | OSM |
| Harbour area incl. breakwater | way 693978658 — `landuse=harbour` | OSM |
| Breakwater | long curved rubble mole, from the north-east beach (Plage de Boumnir, node 2759607400) curving south-west to a head ≈250–280 m south of the port node; the coastline follows its outer face | OSM, consistent with the aerial reference |
| Piers | way 97397059 (≈99 m) and way 97396918 (≈101 m), `man_made=pier`, running south-east from the north quay | OSM |
| Port wall | way 97396845, ≈580 m `barrier=wall` | OSM |
| Entrance coordinate (brief) | 36°27.10′ N, 10°47.80′ E → local (−60, +318) m. **In OSM this point is on land, 4 m from the shoreline: it is the mole head**, where OSM draws the mole continuing as a thin spit from z ≈ +280 to +440 m. Nautical "entrance" positions usually mark the breakwater-head light, so this is consistent. | Brief; Noonsite (36°27′ N, 10°47′45″ E); Stage 1 land mask |
| Entrance channel | Between the mole's thin southern spit (x ≈ −55 m, z +280..+440 m) and the detached breakwater to the west (way 976061190, east end at x ≈ −160 m): **≈90 m wide**, running south. The 1.3 km exit line from the spawn point is path-found with the traced central pier and jetty as obstacles; it never comes closer than 22 m to any structure outline and passes 18 m west of the mole head. | Stage 1 land mask (OSM coastline), `route.py` |
| Shelter (estimate) | EST_CHANNEL: the detached breakwater is not part of the OSM coastline; its exact extent and whether it joins the shore at low water are unverified. Its OSM outline is a polygon ≈230 m long (east–west), ≈15–20 m wide, 4,150 m² in plan. | OSM way 976061190 (outline only) |
| Nearby POIs | Marché du Port (node 6339857716); restaurants Le Petit Pêcheur (node 6259880767) and Chez Monji (node 6259880768) | OSM |
| Town | Béni Khiar centre ≈2.2 km north-west of the port; the port is ≈5.5 km ENE of Nabeul centre (the brief's "4 km north of Nabeul" is approximate) | Nominatim |
| Detached breakwater | `man_made=breakwater` way 976061190, off the south-west side of the entrance (local x −370..−160 m, z +330..+380 m): the western protection of the channel | OSM |

## 2. References

| File / link | Shows | Source, licence |
|---|---|---|
| `docs/reference/beni-khiar-port-aerial.png` | Aerial view: breakwater, three inner piers, boatyard, buildings, west jetty | Supplied by the owner; **source and licence unknown → reference only, never traced or shipped** |
| Wikimedia Commons | 16 files walked, **none geotagged within 700 m of the port** (`photos-near.md`). Your aerial photo is the only visual reference. | – |
| FAO ARTFIMED port page | Béni Khiar listed as a fishing port in the Gulf of Hammamet management unit | https://www.fao.org/fishery/docs/CDrom/ARTFIMED/ArtFiWeb/tun/ports/TUNBKHdp.Html |
| Noonsite | "small friendly fishing port"; entrance position | https://www.noonsite.com/place/tunisia/ben-khiar/ |
| RCC Pilotage Foundation / Imray, North Africa | Béni Khiar among the small fishing ports worth visiting with shallow draught; the supplement describes the harbour as dredged to 2 m (owner's reading) | https://imray.com/news/north-africa/ |
| Figaro Nautisme / METEO CONSULT port sheet (tier 3) | Depth **2 m**, tidal range about **0.5 m** (owner's reading; the page returned HTTP 403 to the pipeline on 2026-12-14, so the figures are cited, not re-verified) | https://figaronautisme.meteoconsult.fr/bloc-marine/info-port/629-informations-port-beni-khiar |
| Nabeul Governorate, "Panorama of the cities" (tier 3) | Béni Khiar fleet: **74 fishing boats and trawlers** (owner's reading; HTTP 500 on 2026-12-14, cited not re-verified). This is the fleet, not the number inside the basin at once. | https://www.nabeul.gov.tn/en/panorama-cities/ |

## 3. Outline check (OSM vs. aerial reference) and tracing

**Georeference of the aerial photo** (`tools/geo/trace.py`): similarity transform fitted on 5 OSM control points (both pier roots and tips, the mole's easternmost bend): 0.724 m/px, rotation −6.4°, **rms 3.5 m**. Traced outlines are therefore good to about ±7 m. A sixth candidate point, the mole root at the beach, disagreed by 75 m and was left out; the OSM vertex there is probably not the junction.

| Feature | OSM | Aerial | Result (tier 4 unless stated) |
|---|---|---|---|
| Curved breakwater | ✅ coastline + harbour area | ✅ | Position from OSM (tier 1). Traced outline gives the width: ≈18–25 m. The photo cuts the head off; the head stays as OSM draws it. |
| Piers | 2 mapped | 3 visible | **Central pier traced**: ≈16 m wide, ≈95 m long, 1,518 m², x −6..48, z +11..+98 |
| West jetty | crude arm inside way 693978658 reaching (−40, +241) | rubble jetty, tip ≈(−45, +175) | **Traced** (1,866 m²). The OSM arm reaches ≈70 m further south-east than the photo shows: **discrepancy flagged**; the traced jetty is used for the model, OSM kept for the coastline |
| Port buildings | none | 11 buildings | **Traced**: blue-roofed shed 491 m²; hangar 933 m²; NE white-roofed 813 m²; two shed blocks 1,614 and 1,165 m²; one 445 m² west of the blue shed; west compound A/B/C 796/819/820 m², long building 981 m², small 298 m². Functions unknown from above |
| Boatyard hard-standing | not mapped | boats parked on land in the NE corner by the beach | **Traced**: 2,376 m², x 54..109, z −88..−23 |
| Slipway | not mapped | not visible | ⚠️ unknown, not built |
| Navigation lights | not mapped | not visible | ⚠️ unknown, not built |
| Beach NE of the mole | ✅ Plage de Boumnir | ✅ | Match |

All traced features: `data/custom/beni-khiar-estimates.geojson` (separate from OSM, each with tier, source, method, confidence, `position_error_m`). Overlay for checking: `docs/preview/harbour-overlay.png`.

## 4. Confirmed dimensions

| Item | Value | Source |
|---|---|---|
| Pier lengths | ≈99 m and ≈101 m | OSM way geometry |
| Breakwater head | ≈250–280 m south of the port node | OSM geometry |
| Harbour category | fishing | OSM seamark tags; FAO |

## 5. Estimates and assumptions

| Flag | Value used | Tier | Why / source |
|---|---|---|---|
| `PUB_HARBOUR_DEPTH` | **2 m dredged depth, tidal range ≈0.5 m**, used as the design depth along the quays and in the channel. Not applied uniformly: the basin floor shoals toward the beach side and the jetty roots (procedural, tier 5) and is marked **uncertain** everywhere EMODnet cannot resolve it | 3 | Figaro Nautisme / METEO CONSULT; Imray supplement. Detailed chart contours: none available under a usable licence; SHOM/Admiralty may be read by eye only |
| `PUB_FLEET_SIZE` | **74 boats and trawlers** = the fleet. In the game about 55–65 % are in port at once (moored, rafted, on the hard-standing), the rest at sea or arriving on scripted paths | 3 | Nabeul Governorate; the in-port share is an assumption (tier 5) |
| `EST_PIER_CENTRAL` | traced, 1,518 m² | 4 | `data/custom/beni-khiar-estimates.geojson` |
| `EST_WEST_JETTY` | traced, 1,866 m²; OSM's arm differs (§3) | 4 | same |
| `EST_PORT_BUILDINGS` | 11 traced footprints; heights 4–7 m; functions unknown | 4 (footprints) / 5 (heights, use) | same |
| `EST_BOATYARD` | traced hard-standing, 2,376 m² | 4 | same |
| `EST_MOLE_WIDTH` | ≈18–25 m from the traced outline | 4 | same; position stays OSM |
| `EST_QUAY_HEIGHT` | ≈1.2 m above water | 5 | typical small-harbour quay; no source |
| `EST_BREAKWATER_HEIGHT` | ≈3 m crest above water, rubble armour slope ≈1:1.5 | 5 | typical; no source |
| Boats, nets, crates, people | decorative | 5 | — |

## 5b. As built (Stage 4a, 2026-12-15)

| Part | In game | Source / tier |
|---|---|---|
| OSM piers (2) and breakwaters | extruded outlines; pier lines 2 m wide, top 0.8 m; breakwaters top 3 m with a rubble slope | outline tier 1; tops `EST_STRUCTURE_HEIGHT` tier 4 |
| Traced central pier, west jetty, mole, boatyard | from `data/custom/beni-khiar-estimates.geojson` with the traced heights (1.2 / 2.0 / 3.0 / 0.6 m) | tier 4 |
| 11 port buildings | extruded on the quay level with the traced heights; blue and white roofs where the photo shows them | tier 4 |
| Moored boats | **46** generated along the OSM pier lines and the traced central pier (`public/geo/boats.json`) | count: fleet 74 (tier 3), share in port assumed; positions tier 5 |
| Start | moored at the route spawn (82, 105) m facing the harbour exit; lines hold the boat until the first throttle | — |
| Collisions | 4 m signed-distance field (`basin.bin`) of land + structures, moored boats as capsules; the hull is pushed out and loses way | — |
| Not built | people, nets, crates, navigation lights, slipway | not sourced |

## 6. Sign-off

- [x] Missing structures: traced as tier 4 estimates in a separate dataset (owner's decision, 2026-12-14)
- [x] Fleet size and depth: published approximate sources cited (tier 3)
- [ ] Owner check of `docs/preview/harbour-overlay.png` (traced outlines over the photo)
- [ ] Owner approval of the 2D preview of the harbour
- [ ] Owner approval of the 3D fly-through

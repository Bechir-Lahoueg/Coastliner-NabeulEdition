# Dossier: La Rotonde, the Yaskala pier and the Corniche de Nabeul

Status: **Stage 1 complete; pier geometry provisional** — kept configurable until verified (owner's decision, 2026-12-14).

## 1. Location

| Item | Value | Source |
|---|---|---|
| La Rotonde (restaurant, terrace) | 36.4423484 N, 10.7443518 E → local (−4,750, +1,350) m | OSM node 6167343825 `amenity=restaurant` "La Rotonde" (point only) |
| Rotonde neighbourhood | 36.4427134 N, 10.7446900 E, ≈45 m NE of the restaurant | OSM node 6753470038 `place=neighbourhood` |
| Corniche attraction point | 36.4419132 N, 10.7468523 E | OSM node 6164648875 `tourism=attraction` "Corniche de Nabeul" |
| Corniche roundabout | way 1031103778 | OSM |
| Hôtel Club Riadh | 36.4443304 N, 10.7505290 E, grounds ≈430 × 290 m, 3 stars, ≈530 m ENE of La Rotonde | OSM way 244630965 `leisure=garden`, name "Hôtel Club Riadh" |
| Between them | Hôtel Caribbean World (way 244630964), Energy Sports Club (way 244631054), Résidence Le Fort (way 658923542) | OSM |
| Beach | Nabeul main beach, way 175353708 `natural=beach` | OSM |
| Shoreline near La Rotonde | OSM coastline way 482455279 shows a small seaward bulge ≈65 m south of the restaurant point, ≈20 m beyond the neighbouring shore | OSM — **may be the rock mound at the pier root; unconfirmed** |
| Yaskala pier | **not mapped in OSM** (no `man_made=pier/jetty/groyne` between 10.700 E and 10.789 E) | checked 2026-12-14 |
| **Pier candidate** | OSM node 6164648875 "Corniche de Nabeul" (`tourism=attraction`, 36.4419132 N, 10.7468523 E → local ≈(−4,510, +1,480) m) stands **in the sea**, ≈25 m off a small seaward bulge in the OSM shoreline, ≈220 m east of La Rotonde. Consistent with a pier root + pier, but **unconfirmed** | Stage 1 report, 2026-12-14 |

## 2. References

| File | Shows | Source, licence |
|---|---|---|
| `docs/reference/nabeul-yaskala-pier-storm.png` | On the pier deck in a storm: paved concrete, black bollard railings, steps at the root, waves breaking both sides | owner-supplied; unknown licence → reference only |
| `docs/reference/nabeul-view-from-yaskala-pier.png` | View from the pier toward the shore: beach, white houses, orange/yellow arcaded hotel block, rough turquoise sea | owner-supplied; reference only |
| `docs/reference/nabeul-corniche-promenade.png` | Promenade: checker paving, green-and-white tiled sea wall, lamps, cars, seagrass on the beach | owner-supplied; reference only |
| *(shown in chat only)* | Pier on cylindrical pillars seen from the beach (sunny); from the promenade (overcast, crowds); storm waves over the deck | **never saved: they were chat images, not files.** Replaced by the licensed Commons photos below |
| `docs/reference/rotonde/sqala-pier-from-sea-01.jpg`, `-02.jpg` | The pier from the water: full length, pairs of round pillars, one large block pier near the root, railing posts, people along the deck | Wikimedia Commons, نعيم قربوسي, 2023, CC BY-SA 4.0 |
| `docs/reference/rotonde/nabeul-beach-pier-02.jpg`, `-03.jpg` | Swimmers with the pier behind; rock mound at the root (03) | Commons, نعيم قربوسي, 2023, CC BY-SA 4.0 |
| `docs/reference/rotonde/pier-sunset-silhouette.jpg` | Deck edge, pillar bays and railing in silhouette; deck about one person-height above the water | Commons, Krabaa.anis, 2022, CC BY-SA 4.0 |
| `docs/reference/rotonde/corniche-restaurant-2011.jpg` | Blue-and-white restaurant on Boulevard de la Corniche with a sea-facing terrace; **which restaurant is unconfirmed** | Commons, Beata Zdyb, 2011, CC BY-SA 3.0 |
| `docs/reference/rotonde/corniche-groyne-sunset-19.jpg`, `-30.jpg` | Rock groyne with lamp posts and a floodlit enclosure on Nabeul beach; **exact spot unconfirmed** (possibly near the sports club) | Commons, Hommi2020, 2023, CC BY-SA 4.0 |
| Commons title "السقالة شط نابل" | *Es-Sqala, Nabeul beach*: the local name of the pier is **Es-Sqala** (السقالة, "the landing stage"); "Yaskala" is the same word | Commons file titles |
| Wikimedia Commons, geotagged | 1 file within 700 m ("Nabeul beach.jpg", 336 m). None of the pier photos is geotagged, so they confirm appearance, not position (`photos-near.md`) | CC BY-SA 4.0 |

Full source list with page links and licence links: `docs/reference/rotonde/README.md`.

## 3. Outline check

| Feature | OSM | Photos | Verdict |
|---|---|---|---|
| La Rotonde position | point | restaurant at the beachfront, pier in front | ✅ position; shape unknown |
| Pier | none | concrete deck on round pillars, rock mound + steps at root, railings, people on it | ⚠️ exists but unmapped |
| Promenade materials | road geometry only | checker paving, tiled sea wall, lamps | from photos |
| Hotels | footprints | orange/yellow arcaded block visible | colours from photos |

## 4. Confirmed dimensions

| Item | Value | Source |
|---|---|---|
| Distance La Rotonde → Club Riadh centre | ≈530 m | OSM |
| Club Riadh grounds | ≈430 × 290 m | OSM |

## 5. Estimates

All pier values live in **`data/custom/rotonde-pier.json`** as parameters with their tier; the model reads that file, so nothing is hard-coded.

| Flag | Value used | Tier | Why |
|---|---|---|---|
| `PIER_ROOT` | candidate: shoreline bulge ≈229 m east of La Rotonde, near OSM node 6164648875 → local ≈(−4,510, +1,480). **Provisional reference, not a survey value** | 4 (low) | owner's decision 2026-12-14; photos show a rock mound at the root |
| `PIER_LENGTH` | **unknown**; the photo shows about 14–16 pillar bays, so 60–120 m is the plausible range, not a measurement | 4 (low) | not mapped; no licensed aerial |
| `PIER_BEARING` | **unknown**; roughly perpendicular to the beach | — | not mapped |
| `PIER_DECK_WIDTH` | ≈4.5 m (4–5) | 4 | photo proportion |
| `PIER_DECK_HEIGHT` | ≈2 m above the sea (1.5–2.5) | 4 | sunset silhouette photo |
| `PIER_PILLARS` | round, ≈0.6 m diameter, in pairs, bays ≈5 m; one large block pier near the root | 4 | Commons photos |
| `PIER_RAILING` | black cast posts with rounded tops and rails, ≈1.1 m, both edges | 4 | photos |
| `PIER_END` | unconfirmed (silhouette suggests slightly wider; other photos show a plain end) | 4 | photos |
| `EST_ROTONDE_TERRACE` | sea-facing terrace with tables, chairs, parasols; outline unknown | 4 / 5 | photos; OSM has no outline |
| `EST_HOTEL_HEIGHTS` | from `building:levels` where tagged, else 3–4 levels | 5 | typical |
| Colours (orange/yellow block etc.) | artistic, from photos | 5 | — |

## 5b. As built (Stage 4b, 2026-12-15)

`tools/geo/structures.py` resolves the parameter file into `public/geo/rotonde.json`; `src/structures/rotonde.ts` builds the pier from it. Values the game had to assume are listed in that file under `assumed`:

| Parameter | Value in game | Status |
|---|---|---|
| Root | (−4,510, +1,480) m | provisional, tier 4 |
| Bearing | **173.8°** from north | **auto: perpendicular to the OSM coastline over a 400 m baseline, tier 5**. Set `bearing_deg.value` in `data/custom/rotonde-pier.json` to override |
| Length | **80 m** | middle of the 60–120 m photo range, tier 4. Set `length_m.value` to override |
| Deck | 4.5 m wide, 0.4 m slab, 2.0 m above the sea | photo proportions, tier 4 |
| Pillars | pairs, Ø 0.6 m, every 5 m, from an assumed 3.5 m sea bed | photo proportions, tier 4; bed depth tier 5 |
| Railing | 1.1 m posts every 2.5 m, two rails | photo, tier 4 |
| Root rock mound | yes (cone r 9 m, 1.2 m high) | photo, tier 4 |
| La Rotonde building | **not built** (no outline in OSM) | — |

The pier is solid for the boat (a capsule along its axis).

## 6. Sign-off

- [ ] Pier root confirmed, length and bearing measured or mapped (until then: parameters in `data/custom/rotonde-pier.json`)
- [x] Licensed pier photos saved to `docs/reference/rotonde/` with source and licence (2026-12-14)
- [ ] Owner approval of the 2D preview
- [ ] Owner approval of the 3D fly-through

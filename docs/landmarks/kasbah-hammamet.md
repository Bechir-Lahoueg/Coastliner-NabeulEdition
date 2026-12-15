# Dossier: Kasbah (Borj) and Medina of Hammamet

Status: **draft** — dimensions verified; tower height and details pending.

## 1. Location

| Item | Value | Source |
|---|---|---|
| Kasbah | 36.3945445 N, 10.6121028 E → local (−16,570, +6,670) m; north-west corner of the Medina, overlooking the sea | OSM relation 15036671 `historic=castle`, `castle_type=fortress`, Wikidata Q42601554; AMVPPC; INP |
| Outer outline | way 227756323 — 8 points, perimeter 212 m, area ≈2,790 m², ≈72 × 73 m across | OSM |
| Courtyard (inner) | way 1124308632 — area ≈1,360 m², ≈43 × 49 m bbox | OSM |
| Towers | way 1124308633 `man_made=tower`, `tower:type=defensive`, ≈63 m² (≈9 × 7 m), north side; way 1124308639, ≈21 m², ≈50 m NE | OSM |
| Medina | way 227756325, ≈900 m outline, ≈3.6 ha | OSM (INP: 3.7 ha, ≈230 × 200 m) |
| Medina walls | ways 1124308630, 1124308634, 1124308636, 1124308638 `barrier=city_wall`, ≈950 m total | OSM |
| Lighthouse | way 698066640 "Phare d'Hammamet" | OSM |
| Beach | "Hammamet Plage": way 233227607, relations 3152125, 3152130 | OSM |
| Other | monument node 5011188211; tomb of B. Craxi node 10281385515; attraction "Barberous" node 6657286088 | OSM |

## 2. References

| Source | Shows / states | Licence |
|---|---|---|
| AMVPPC, "The Citadel (Borj) of Hammamet" — https://www.patrimoinedetunisie.com.tn/en/monuments/the-citadel-borj-of-hammamet/overview/ | Official dimensions and history (Ministry of Cultural Affairs) | cited |
| INP, "Hammamet" — https://www.inp2020.tn/en/blog_inp/_hammamet/ (Hanen Werteni, 2023) | Medina 230 × 200 m, 3.7 ha, six gates; Kasbah at the NW corner; Zaouia Sidi Bou Ali inside | cited |
| `docs/reference/hammamet-kasbah.png` | From the sea: ochre battered walls, rounded seaward bastion, crenellations, white Medina with a dome behind, beach with boats and a café terrace | owner-supplied; reference only |
| Wikimedia Commons | 77 geotagged files within 700 m: fort walls, entrance, Medina alleys, boats on the beach (`photos-near.md`) | CC BY-SA 3.0 / 4.0 per file |

## 3. Outline check

| Measure | OSM | Official | Verdict |
|---|---|---|---|
| Plan | ≈72 × 73 m outer, 2,790 m² | "distorted square with 50-metre sides" + four corner projections | ✅ consistent (50² = 2,500 m² + projections) |
| Courtyard | ≈1,360 m² | 50 − 2 × 6 = 38 m → ≈1,440 m² | ✅ consistent |
| Position | NW of the Medina centre | "Angle Nord-Ouest de la Médina" | ✅ |
| Seaward bastion | rounded in the photo | OSM outline has a 53–57 m seaward run | to compare in Stage 2 |

## 4. Confirmed dimensions and facts

| Item | Value | Source |
|---|---|---|
| Side length | 50 m (distorted square) | AMVPPC |
| Curtain wall height | **12 m** | AMVPPC |
| Curtain wall thickness | **6 m** | AMVPPC |
| Construction | rammed earth reinforced by a rubble-stone facing wall | AMVPPC |
| Corner defences | four projections of unequal shape and size; all but the Hafsid tower date from the 16th–17th c. | AMVPPC |
| Hafsid tower | oblong, higher than the curtain wall, two defence chambers | AMVPPC |
| Entrance | single doorway topped by a machicolation; double-angled corridor; inscription dated 1600 | AMVPPC |
| Courtyard | lined with cells (former prison cells and store rooms) | AMVPPC |
| Sidi Bouali mausoleum | in the middle of the courtyard | AMVPPC; INP |
| History | founded 893; enlarged c. 1463 under the Hafsid prince Uthman; adapted to firearms late 16th–early 17th c. (INP: c. 1570 under Philip II); barracks after 1881; terraces and part of the eastern curtain collapsed 1893; restored 1900 | AMVPPC; INP |
| Medina | 230 × 200 m, 3.7 ha, six gates | INP |

## 5. Estimates

| Flag | Value used | Why |
|---|---|---|
| `EST_HAFSID_TOWER_HEIGHT` | **16–18 m, provisional (tier 4)**, adjustable in the data file; refined from photo proportions. AMVPPC confirms only that the tower is taller than the 12 m curtain. **Never to be presented as an official measurement.** | owner's decision 2026-12-14 |
| `EST_HAFSID_TOWER_FOOTPRINT` | OSM way 1124308633 | candidate; confirm against photos |
| `EST_BASTION_SHAPES` | from the OSM outline + photo (rounded seaward corner) | not described officially |
| `EST_CRENELLATIONS` | merlon ≈1.2 m high, ≈0.8 m wide, spacing ≈0.6 m | photo |
| `EST_BATTER` | wall base slope ≈5–8° | photo |
| `EST_ENTRANCE_POSITION` | landward side, to confirm from photos/Commons | not given |
| `EST_MAUSOLEUM_SHAPE` | small cube with a dome | typical zaouia; not described |
| `EST_MEDINA_HEIGHTS` | 2 levels (≈6–7 m) unless `building:levels` tagged | typical |
| `GEN_MEDINA_INFILL` (tier 5) | OSM has 8 footprints covering 7 % of the 3.6 ha. The rest is filled with **procedural courtyard-house blocks** following the OSM lanes and the historic pattern (irregular plots 60–200 m², interior courtyards, narrow lanes 1.5–3 m, passages, small open spaces). Generated houses are stored separately and labelled; verified footprints are never replaced. | owner's decision 2026-12-14; INP plan (230 × 200 m, six gates) as the frame |
| `EST_MEDINA_DOME` | one large white dome placed from the photo | photo |
| Tomb of Dey Ali Laz | **not placed** (no position) | — |

## 5b. As built (Stage 4c, 2026-12-15)

| Part | In game | Source / tier |
|---|---|---|
| Curtain | OSM relation 15036671 wall ring (courtyard as a hole), 12 m above the lowest terrain under the footprint | OSM outline (1), AMVPPC height (2) |
| Batter | base pushed out 1.3 m (≈6° on 12 m) | `EST_BATTER`, tier 4 |
| Parapet | merlons 0.8 × 1.2 m, 0.6 m gaps, inset 0.4 m | `EST_CRENELLATIONS`, tier 4 |
| Towers | ways 1124308633, 1124308635, 1124308639 at **17 m** with merlons | `EST_HAFSID_TOWER_HEIGHT` 16–18 m, tier 4, provisional (`KASBAH_TOWER_M` in `tools/geo/structures.py`) |
| Medina walls | 4 `barrier=city_wall` ways as 1.2 m prisms, 6 m high | OSM line (1); height `EST_MEDINA_WALL_HEIGHT`, tier 4 |
| Medina buildings | 8 OSM footprints as mapped | tier 1 |
| Medina infill | **195 generated courtyard houses** in `data/custom/medina-generated.geojson`, 1–2 storeys, lanes ≈2 m, courtyards in plots over 110 m²; rendered as kind 5; `?generated=off` hides them | `GEN_MEDINA_INFILL`, tier 5 |
| Lighthouse | OSM footprint (way 698066640) as a building; a 1.6 m-radius tower **10 m** high at the light node 1581549884 | footprint/position (1); `EST_LIGHTHOUSE_HEIGHT`, tier 5 |
| Mausoleum, dome, gates | **not built** (no footprint or position) | — |

## 6. Sign-off

- [ ] Hafsid tower footprint and height agreed
- [ ] Medina footprint coverage checked (Stage 1)
- [ ] Owner approval of the 2D preview
- [ ] Owner approval of the 3D fly-through from the sea

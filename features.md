# Enhancement Plan: Cap Bon Coast — Béni Khiar ⇄ Nabeul ⇄ Hammamet (and Tazarka)

Status: **Stages 1–6 built and seen rendering (2026-12-15); tuning with the owner.** First in-browser pass done the same day with a headless Chrome driver (`tools/dev/shot.mjs`): the three Stage 3 faults it found (sky clipped by the far pass, NaN in the outer mesh, the DEM's sea at 0 m hiding the water) are fixed, and the owner's first round of requests is in (beaches, clouds, livelier sea, harbour fleet, position kept across reloads). Stage 1 data and dossiers: `docs/stage1-report.md`, `docs/landmarks/`, preview map `docs/preview/index.html`. Stages 3–4 are in the game: run `npm run dev` and open the shown URL (the geo data needs a web server). Browser screenshots could not be taken from this session, so the fixed-viewpoint checkpoint is the owner's.

### Build status (what is in the code now)

| Stage | Done | Notes / what to check in the browser |
|---|---|---|
| 3 Architecture, terrain | Multi-file Vite build; `src/` laid out as §5 (moves only, boat/water/camera logic unchanged); terrain chunks 960 m with 3 LODs and skirts; outer ring at 120 m in a **far pass**; shore field damping the waves (also in `Sea.height()`); EMODnet depth gating the deep-water encounters; `?haze=0.3` thins the storm fog | Land should be visible from the basin; the basin is calm; no cracks between terrain levels |
| 4a Béni Khiar harbour | Quays, 2 OSM piers, mole/breakwaters (tier 1 outlines, estimated tops), the traced central pier, west jetty, boatyard and 11 port buildings (tier 4), 46 moored fishing boats along the quays (fleet 74 is tier 3; positions tier 5), **start moored** in the basin (lines hold the boat until the first throttle), collisions against a 4 m solid field + moored boats, grounding on charted shallows | Boat starts facing the exit; it should not pass through quays or boats; "Hull contact" notice |
| 4b La Rotonde / pier | Es-Sqala pier built from `data/custom/rotonde-pier.json` → `public/geo/rotonde.json`: root (−4,510, +1,480) tier 4, **bearing 173.8° auto (perpendicular to the OSM coastline, tier 5)**, **length 80 m assumed (tier 4 range 60–120)**, deck 4.5 × 0.4 m at 2 m, pillar pairs every 5 m, railing 1.1 m, rock mound at the root. Collides as a capsule. La Rotonde itself has no OSM outline and is **not built** | Set `bearing_deg.value` / `length_m.value` in the custom file and rerun `structures.py` to correct it |
| 4c Kasbah / Medina | Kasbah from OSM relation 15036671 (wall ring with the courtyard hole): 12 m curtain (AMVPPC, tier 2), 1.3 m batter and merlons (tier 4), three towers at 17 m (tier 4 provisional), Medina city walls 6 m (tier 4), the 8 OSM Medina footprints, and **195 procedural courtyard houses** (tier 5) in `data/custom/medina-generated.geojson`, rendered as kind 5 (`?generated=off` hides them). Lighthouse: OSM footprint + a 10 m light tower (height tier 5) | From the sea the Kasbah is ochre with a crenellated parapet; the Medina is white behind it |
| 4d Hammamet fishing beach | OSM beach polygon (sand colour from the land-cover mask) and 6 beached boats east of the Kasbah (photos show boats here; count and positions are estimates, tier 4/5) | — |
| 4e Coast and towns | 19,222 OSM footprints streamed per chunk (height tags 1.4%; the rest by `building:levels` or a typed default, flagged `src`), OSM land cover (beaches, built-up, farmland, wood) tinting the terrain | Nabeul and Dar Chaabane appear as white towns along the coast |
| 5 Navigation | Yellow route marks at every waypoint of both legs (drawn as IALA special marks because no real buoy is claimed), HUD top-right (heading, knots, next waypoint with distance and bearing, distance to go, nearest place), minimap (6 km window from the shore field, legs, boat), **Destination** select and **Autopilot** switch (key **P**, `?to=port-tazarka-beach&autopilot=on`); any helm input takes the helm back; grounding/collisions from 4a | Autopilot should leave the basin through the channel and follow the buoys |
| 3 fix: sea level | Copernicus DEM reports the sea at 0 m (0.5–1 m noise near the coast), which drew the ground over the water. `export.py` now sinks every water cell (outside the OSM land polygons): EMODnet depth where it knows the seabed (tier 1), else a 1 % shelf from the shore to 6 m (tier 5), never shallower than 1.5 m; the Béni Khiar basin is 2 m (tier 3, §12); land is kept ≥ 0.4 m. The sky dome is pinned to the far clip plane; the outer heightfield takes its true 496 × 492 shape (it was read as square, giving NaN rows) | Water everywhere it belongs; no "Computed radius is NaN" in the console |
| 4a rock armour | Moles, breakwaters and the jetty carry rows of individual armour stones (flat-shaded, seeded boulders 2–4 m across) on a 3.2 m batter from just under the water line to the concrete crown, instead of a smooth sloped wall. Rock armour is what the Béni Khiar photographs show (tier 4); stone sizes are typical quarry rock, positions seeded (tier 5) | Breakwaters look like piled rock from the sea and from the basin |
| 4a shore rocks | Rock bands along the shore that leaves the port on each side (420 m west and east, plus the 20 m west mole head that OSM maps as coastline), 7 m wide, crest 1.8 m, built like the breakwater armour over a dark core, with the beach band behind. They enter `basin.bin`, so the hull collides with them like a quay. **Owner request, tier 5: OSM maps no revetment here**; parameters in `data/custom/shore-rocks.json` (`reach_m: 0` removes them) | A solid rock edge beside the port on both sides, sand behind it |
| apocalypse | **Apocalypse** (owner, 2026-12-15; the owner chose the hurricane version over a later Day-of-Judgment rework and asked for more chaos): the one weather entry that is a scripted event. Choosing it (Settings → Weather, or `?weather=apocalypse`) locks the selects and runs a **30 s countdown** with a red warning; over the last 10 s the sky turns into the `apocalypse` preset (a storm past the heaviest, bruised and red-lit). Then **40 s of chaos** you cannot steer out of (`src/environment/apocalypse.ts`: beats as pure data in `BEATS`, every tunable in `cinemaConfig` with units): the cloud deck wheels into a hurricane with a black eye overhead (`uVortex` in `sky.glsl`, the flashes bleeding red through the deck), lightning goes near-continuous (`Lightning.frenzy`), the sea climbs 0.7 past the heaviest storm and a 3.5 m surge (`uSeaRise` / `Sea.rise`) lifts it over the beach and quays, a 55 m crest from the beam slews the boat round, the 170 m monster rolls over her near 26 s, the hull is dragged 9 m under and capsized (`Vessel.sinkM`, `capsizeRad`), the camera orbits and shakes, a rumble and a sub-bass swell sit under the wind, and the screen fades to black. **N** skips a beat; a HUD row shows beat, time and the key. The boat **respawns where it was**, at **night under overcast**, the sea calm again. | A disaster you survive by respawning |
| pier | **Es-Sqala pier enlarged** (owner, 2026-12-15, within the photo ranges): 120 m over water + a 30 m setback so the deck starts on the sand (`root_setback_m`, tier 5), 5 m wide, deck 1.5 m above the sea (the boat's deck level), an 8 m end platform 1.6× the width (`end_platform_m`, tier 4 from pier-sunset-silhouette.jpg), benches, lamp posts, a ramp from the beach, the rock mound at the shoreline root. **14 walkers** stroll out and back, pause at the rail (`src/structures/people.ts`, tier 5). All parameters in `data/custom/rotonde-pier.json` | The Yaskala reads as the landmark it is |
| roads | **Roads** from the OSM roads layer (20,497 ways, tier 1 centre lines) drawn as ribbons on the terrain per chunk, width by class (motorway 14 m … service 4 m, tracks 3 m dirt, tier 5 widths), kerbs on tertiary and above, dashed centre line on secondary and above (`tools/geo/structures.py export_roads`, `src/structures/roads.ts`) | The towns stop being blocks on bare ground |
| facades | **Building facades** from the OSM tags (`style` code per record: hotel 52+25, apartments 74, house 44, mosque 44 places of worship, retail, industrial, roof): parapets, window rows per storey with shutters on houses, a door, balconies on hotels and apartment blocks, shop canopies, roof plant, a minaret and dome on mosques (`src/structures/facade.ts`, tier 5 detail on tier-1 footprints and tier-1/5 heights). **No Google/Google Earth imagery was used** (licensing rule) | Hotels and houses instead of boxes |
| breakers | **Beach breakers** in the water shader: lines of foam running in over the last 70 m of water and a swash on the sand, driven by the shore field's distance channel; the open sea and the swell damping are unchanged | Waves break where the sand starts, as on the Corniche |
| shallows | **Nearshore depth and the depth sounder** (owner, 2026-12-15): the EMODnet grid is 100 m cells with 0 at the coast cell, so on its own it read under a metre for ~300 m off every beach and the hull "grounded" far out. `ShoreField.depthAt` floors the chart with a beach slope from the shore distance (`BEACH_SLOPE` 1/40 out to 600 m, tier 5: a dissipative sand beach, 1 m about 40 m out); the collider, the wildlife, the turquoise shoal colour, the breakers and the minimap's shallow band all use it. Grounding uses each hull's draft (`draftM`: 1.0 / 0.75 / 0.7 m). In water under 12 m a **depth sounder** (`#sounder`, `Hud.drawSounder`) appears under the minimap: a scrolling trace of the bottom under the keel (one sample per 0.25 s), the keel line, metres under the keel (red under 0.5 m, AGROUND at 0) and the distance to the beach; it stays until the water deepens or the hull is on the sand. | Shallows that behave like the real beach |
| traffic | **Ship traffic** (owner, 2026-12-15): other vessels on the water you can meet and hit (`src/traffic/traffic.ts`, `ships.ts`). Lanes come from the route data (tier 1 shore, tier 5 lanes; no AIS used): the two legs 800 m offshore carry the small craft (yachts, the wooden pirate-style excursion boats of Hammamet and Nabeul, trawlers, a police launch, a zodiac); the same legs pushed 900 m further out carry the ships (container ships, a cruise ship, a navy corvette, an aircraft carrier after the Nimitz class in proportion, a surfaced submarine); they shuttle up and down, turning at the ends. **Anchored** ships swing 1.3 km off Nabeul, Hammamet and Tazarka (cruise ship, yachts, container ship, corvette, trawler). **Port visitors** (trawler, police launch, zodiac) come in through the harbour-exit channel, wait 150 m inside the entrance and leave again, at harbour speed. Every ship is a procedural model built in the boat yard (`ships.ts`, tier 5: generic ships, no real vessel modelled individually, no marks or names), rides the sea (pitch and roll from four surface samples, damped with length), throws bow spray near the player and is **solid**: capsule chains fed to the `Collider` every frame; a hit costs hull damage with the way on and names the ship. Ships show on the minimap as coloured dots with a heading tick. `?traffic=off` removes them. | The sea is no longer empty |
| rescue | **Rescue** (owner, 2026-12-15/16, `src/traffic/rescue.ts`, `rope.ts`, `officers.ts`): out of fuel or stuck on the sand (aground, or pressed against something with no way on) counts as distress; a button appears **under the map** ("Call the rescue (R) · auto in N s") and the rescue calls itself after 20 s (`rescueConfig.distressS`). The **water police launch** (always the launch, the owner's ask; `shallowZodiacM` is 0) appears 520 m out in free water, comes in at 26 kn and stops off the bow. Two officers of the water police (yard figures: blue uniform, orange life jacket, white cap; arms and legs animated) work the rescue: one **jumps across** to our bow and makes the **tow line** fast (a sagging rope tube rebuilt every frame between the launch's stern post and our bow bitt), the launch runs ahead and **tows us on the line** at 6.5 kn to the first water at least 4 m deep and 70 m clear of anything solid while the other officer **hauls hand over hand** on the aft deck; the runner crosses again to cast off, a quarter tank is handed over if the boat was dry, and the launch leaves. The camera orbits for the duration; **N** skips to the release; the helm is held while on the line. State machine pure and tested; the free-water search marches seaward along the collider gradient (or away from the shore line). | You are never stranded |
| land | **Land, sand and buildings** (owner, 2026-12-15): `terrain.frag.glsl` adds close-range detail the 30 m DEM cannot carry (tier 5, fades out by 900 m): grain and wind ripples on the sand, shell speckle, the dark line of the last high water, a wet glossy band at the water line that mirrors the sky and catches the sun, tufted scrub and ochre fields, strata on the steep rock, and a faked bump from the detail noise. `structure.frag.glsl` lays the ochre stone of the Kasbah and the Medina walls in courses of dressed blocks with mortar joints (recognised by hue) and gives whitewash a plaster grain. Facades (`facade.ts`): rooftop water tanks and satellite dishes on most houses and flats, blue painted doors with a pale frame on houses. **Kasbah**: still its real AMVPPC size (the owner asked for it bigger; the accuracy rule keeps the footprint and the 12 m curtain, so it reads bigger through detail instead): a heavier parapet of wide merlons, a low inner parapet along the wall walk, string courses, the same parapet on the towers and the flag of Tunisia on the tallest. | The coast reads as a place, the Kasbah as a fortress |
| danger | **Rare dangers** (owner, 2026-12-16, `src/water/danger.ts`, fiction, tier 5): in water at least 30 m deep, with rare encounters on, fate is rolled every 40 s (22 %, at least 4 min apart): a **megalodon** starts hunting the boat or a **giant octopus** rises round it. A red **RARE · … · RUN!** warning, then the HUD row: distance, the way out (hold 9 kn for 18 s, or get 380 m away), bites so far / seconds to the grab. The megalodon circles, tighter the longer the boat sits still, and charges a boat under 3 kn: each bite costs 34 % hull (three and the hull is gone). The octopus (mantle, two lit eyes, eight tentacles of nine jointed segments with suckers, writhing, rising out of the water in a 16 m ring) drifts after the boat at 3.2 m/s and grabs a boat that sits still inside the ring for 6 s. Lost: a 10 s cinematic (the shark up under the hull thrashing, or the tentacles closing over it), the boat rolled over and pulled under, fade to black, and the boat **wakes at the berth** with hull and tank whole. `?danger=off` removes them; `window.__sp.hunt('kraken')` starts one from the console. | The deep water is not safe |
| boost | **Engine stages** (Settings → Engine stage, key **B**, `?boost=<key>`, remembered): real outboards on the transom, drawn 1–4 at their size. Stock 1× Yamaha F115 (115 hp) · Stage 1 1× F200 · Stage 2 1× F300 · Stage 3 2× Suzuki DF300AP (600 hp) · Nitro 4× Mercury Racing 450R (1,800 hp, go-fast hull, 99 kn) · HAR9A 4× Mercury Verado V12 600 (2,400 hp, the same hull, 500 kn) · Mismatched props (3× Yamaha XTO 425 + 1× DF350A, 250 kn, pulls to one side). Power multiplier = total hp / 115, computed in `src/boat/motors.ts`. Speed comes out of the physics in `src/boat/engine.ts` + `planing.ts`: thrust = P/max(v, floor) capped by static pull; drag = k·v²·f(v) with the displacement wall (1 + (v/wall)^6), a hump mid transition and relief on plane; k is calibrated so 115 hp gives exactly 20 kn on the stock hull. Steady speeds: stock 20 kn, Stage 1 25, Stage 2 27, Stage 3 30 (the wall), Nitro 45, HAR9A 66. Tunables with units in `src/boat/engine-config.ts`. Heat (forces a throttle-back), fuel (sheet burn rates, HAR9A ≈ 660 L/h), slamming damage ∝ wave height × v², planing disabled above a sea state per hull, turn rate drops on plane with skid. **HAR9A launch**: hold **Shift** at idle to arm (1.6 s, motors spool, stern digs), release to ignite (+40 % thrust 2.6 s), lift-off (rooster tail, FOV, shake, speed lines), 45 s recharge; a hard turn on release spins out. Debug row in the HUD: knots, plane, launch, heat, fuel, hull, sea, setup, rpm. Motor sheet figures: weights/displacement/rpm from the makers; **fuel burn per motor is estimated** (~0.3 L/hp/h, see motors.ts) | Six stages the player feels differently; the stock hull is a deliberate dead end at Stage 3 | **Seaway (2026-12-15):** planing no longer switches off at a wave height, it fades (`planeCapFor`, 1 → 0.3 over 0.8–1.6× the hull's `maxPlaningWaveM`: stock 3.0 m, Nitro 2.6 m, HAR9A 2.2 m); the bow-up wave-entry loss is scaled per hull (`waveEntryMul` 1 / 0.6 / 0.4); cooling water scales with speed (`coolSpeedMs`), so a hull on plane never overheats and only cooks slogging off plane; slam damage quartered. Probe (`tools/dev/probe-stages.mjs`, full throttle 90 s): stock 16–20 kn in every sea; Nitro 45 / 44 / 42 / 38 / 32 kn in calm / 0.5 / 1.2 / 1.8 / 3.2 m; HAR9A 66 calm, 49 / 44 / 44 kn up to 1.8 m, 19 kn in the 3.2 m storm. **Owner update (2026-12-15, night), the speed table:** the owner fixed every stage's steady full-throttle speed on flat water: stock **22 kn** · Stage 1 **32** · Stage 2 **43** · Stage 3 **56** · Nitro **99** (go-fast hull, 4× Mercury Racing 450R) · HAR9A **500** (four Mercury Verado V12 600s, 600 hp / 572 kg / 7.6 L each, burn ~212 L/h estimated; `arcadeMul: 10`) · Mismatched props **250** (`arcadeMul: 4`). The drag is calibrated per stage (`calibrateDrag(stage)` / `dragK(stage)` in `src/boat/engine.ts`, from `StageSpec.topSpeedKn` and `arcadeMul` in `motors.ts`); the hull's displacement wall is pushed out to at least 1.45× the stage's top so the top is reachable; `designTopSpeedKn`/`designPowerHp` are gone. Times to 95 % of top: stock 59 s, Nitro 12 s, HAR9A 29 s (50 % in 4.4 s), Mismatched 22 s (`tools/dev/steady-check.mjs`). The owner's earlier "2,000 km in 20 s" is 100 km/s and would leave the 30 km map in a third of a second, so the table replaced it. Guards for the arcade speeds: slam damage caps its speed term at 40 m/s and never slows a stage with `arcadeMul > 1`, the skid is bounded to half the way on, the hull sub-steps up to 48× per frame, the HUD shows km/h past 100 kn. The old `nitro` planing hull (45 kn) is gone. | Speed by the hull, the motors and the sea; HAR9A by the owner's dial |
| weather rules | Presets are gated by the time of day: Sunny / clear, Fair and Haze need the sun and are greyed out at Night; a new **Clear night** preset (tier n/a) exists only at Night; Fog only at Dawn, Morning and Night (it burns off before noon in July). An invalid saved or URL combination is reconciled to the nearest sensible preset | At Night the sunny options are disabled; choosing Night with Sunny selected switches to Clear night |
| 4a fleet (2026-12-15) | Moored boats as individual meshes that heave and roll with the weather: berths ≥ 9 m get **sister ships of the player's boat** (same hull, deckhouse and rigging code, repainted navy/white/green/red), berths < 7.6 m get **rigid inflatables** with an outboard, the wooden boats in between stay batched. All tier 5 (no real boat is modelled) | Fleet visible along the quays; it should rock gently in sunshine and more in rain |
| 4e beaches | Sand only on the beach band: the first ~30–95 m inland from the water line (shore field distance) below 2.5–6 m, wet and darker in the first metres; the rest of the low plain is scrub and fields, plus the OSM cover. Far terrain (no shore field) keeps a height-based sand | A sand strip along every shore, not a beige plain |
| 6 clouds / sea | Fair-weather cumulus on the clear sky from value noise on a plane above the dome, drifting with the wind; coverage follows the preset's `cloud` (overcast and fog give a full deck). Clear sea raised to 0.38 of the storm (fair 0.48) so the water keeps moving; palette deepened (sky 0.1/0.3/0.82, horizon 0.56/0.7/0.88, exposure 0.42) | Clouds in Fair, a grey deck in Overcast; sunny water with swell and glitter |
| boat position | The hull position and heading are saved every 2 s and restored on the next load, so a reload (after a weather change or otherwise) does not return the boat to its berth; `?reset` starts at the berth again. `?autopilot=on` casts off at once (it crashed before: fixed) | Reload mid-passage: same spot |
| 6 Weather / time of day | **Weather** (9 presets of §6) and **Time of day** (6) selects in Settings, saved and in the URL (`?weather=clear&time=afternoon`); default **Sunny / clear + Afternoon**; the sun is placed from the real latitude for a July day; presets drive sky, light, fog, waves (`Sea.weather`), rain, lightning gate, exposure and audio; rogue waves only in Heavy storm over deep water; **Heavy storm reproduces the original look exactly** (all new uniforms neutral). Not done: sun shadow maps, night-time town lights, Sentinel-2 land cover, people on the quays, props | The clear-weather colours are first guesses: tune the tables in `src/environment/weather.ts` |

Data step order: `export.py` (terrain, depth, shore, route) then `structures.py` (buildings, harbour, basin, cover, boats, pier). Both write into `public/geo/` (5.7 MB).

Source layout as built (differs slightly from the §5 plan): `src/structures/` holds the geometry builder, the shared structure material, buildings, harbour, boats and the pier (the plan's `harbour/`, `buildings/`, `landmarks/`, `fishing/`); `src/navigation/` holds collisions, the navigator, buoys and the HUD; `src/environment/weather.ts` holds the presets. The `coastline/` folder of the plan was not needed: beaches come from the land-cover mask in the terrain shader.

Verification: `npx tsc --noEmit`, `npm test` (40 tests: sea, encounters, geo data, geometry builder, fleet, collisions, navigator, weather), `npm run build`, and headless-Chrome screenshots (`node tools/dev/shot.mjs`, SwiftShader WebGL) of the basin, the quays, the Nabeul coast, the Kasbah, and the clear / fair / overcast / storm presets. Still only the owner can judge the look on a real GPU and the gameplay feel.

### Stage 1 findings (summary)

- **Shoreline:** one continuous OSM coastline, no gaps; 42.5 km inside the data box. Along the shore: port → Kasbah **20.6 km**, port → Tazarka beach **12.3 km**.
- **Datum:** Copernicus DEM median at 85 shoreline points is **0.00 m** → `y = 0` is sea level, no correction needed.
- **Bathymetry:** EMODnet covers 100% of the water at ~93 × 116 m. 800 m offshore: 3.9 m off the port, 6.4 m off La Rotonde, 6.5 m off the Kasbah, 7.1 m off Tazarka. The harbour basin is not resolved (as expected). GEBCO's WMS returned 404; the outer ring uses EMODnet too.
- **Buildings:** 19,226 footprints in the data box, only 1.4% with height tags. **Béni Khiar harbour: 0 footprints. Hammamet Medina: 8 footprints covering 7%.** Corniche zone 234, Tazarka 278 (none with heights).
- **Kasbah:** OSM outer outline 2,791 m², courtyard 1,359 m², wall ring 1,432 m² — all consistent with the official 50 m square and 6 m walls.
- **Harbour:** OSM has the basin, quay area, 2 piers (99 m, 101 m) and the mole; **no buildings**. The missing central pier, west jetty, boatyard and 11 buildings are now **traced from the aerial photo as tier 4 estimates** in `data/custom/beni-khiar-estimates.geojson` (georeference rms 3.5 m). The brief's entrance coordinate is the **mole head** (on land in OSM, 4 m from the shore). The mole continues as a thin spit to ≈440 m south of the port; a **detached breakwater** (way 976061190) lies off its south-west side, so the real channel runs between the two, ≈90 m wide. A mapped **wreck** lies 1.35 km east of the port.
- **Pier candidate ("Yaskala"):** the OSM "Corniche de Nabeul" attraction node stands **in the sea**, 14 m off a shoreline bulge, 229 m east of La Rotonde. Unconfirmed.
- **Draft route:** 800 m offset, ≥5 m depth. The harbour exit is path-found through the basin and the channel, treating the OSM structures **and the traced central pier and jetty** as solid (1.3 km; never closer than 22 m to any structure outline; passes 18 m west of the mole head). Then **20.3 km** to the Kasbah (51 waypoints, 5.8–9.8 m deep) and **11.4 km** to Tazarka (29 waypoints, 4.9–8.4 m).
- **Reference photos:** Wikimedia Commons walk done: 1,401 files, 214 geotagged. Near the landmarks: **Kasbah 77** (walls, gate, fishing beach), **La Rotonde 1** (beach), Sidi Mahrsi, Béni Khiar port and Tazarka **0**. Shortlist in `docs/landmarks/photos-near.md`. A direct search found **8 licensed photos of the Nabeul pier (Es-Sqala) and Corniche**, saved in `docs/reference/rotonde/` with source and licence. Your aerial photo remains the only reference for the harbour.

Goal: a faithful, high-fidelity digital reconstruction of the real Cap Bon coast, recognizable to people who live in the Nabeul region.
- The existing boat, water shaders, wave animation, physics and camera are **preserved**.
- The boat starts in the **fishing harbour of Béni Khiar**.
- Turning **right** (south-west) leads past Nabeul's **Corniche, La Rotonde and its pier ("Yaskala")** to the **Kasbah of Hammamet**.
- Turning **left** (north-east) leads to **Tazarka**.

---

## 0. Priorities and decisions

### Build priority

| # | Area | Why |
|---|---|---|
| 1 | **Béni Khiar fishing harbour** | Starting point; first impression |
| 2 | **La Rotonde, the Yaskala pier and the Nabeul Corniche** | The landmark locals know |
| 3 | **Kasbah and Medina of Hammamet** | Historic landmark, must read from the sea |
| 4 | **Hammamet fishing beach** below the Kasbah | Key visual scene |
| 5 | The connecting coastline, surrounding towns, and the Tazarka leg | Continuity of the world |

### Decisions

| Topic | Decision |
|---|---|
| Start | **Inside the Béni Khiar harbour basin**, stopped, facing the entrance. First view: the harbour, its boats, the town, and the sea beyond the breakwater. |
| Ends | **South-west:** offshore below the Kasbah of Hammamet. **North-east:** offshore opposite the beach in front of Tazarka town. No marina is invented at Tazarka. Korba is out of scope. |
| "Yaskala" | The **pier at La Rotonde** on the Corniche de Nabeul, near Hôtel Club Riadh. It is a concrete deck on round pillars with railings, reaching into the sea, with people standing on it (like a small Santa Monica–style pier). It is **not mapped in OSM**, so its geometry comes from photos and measurements (§3.2). |
| Kasbah | Built to the **official AMVPPC dimensions**, at its real position and size (§3.3) |
| Golf | **No golf course** |
| Weather | Chosen in **Settings**, like Rare encounters. **Default: a sunny Mediterranean afternoon.** Heavy storm and all other presets remain options (§6). |
| Build | **Multiple files**, Vite + Three.js, modular (§5) |
| Route | Real bathymetry where reliable; otherwise a **configurable fixed offset** from the shore (§8) |
| Tooling | **Python** (GeoPandas, Shapely, Rasterio, PyProj) processes the data offline; **Three.js** handles everything at runtime |
| Untouchable | Boat movement, physics, ocean interaction, wave animation, water shaders, camera behaviour |
| Accuracy rule | Every landmark goes through the **validation checklist** (§3.1). Verified facts and estimates are kept apart and labelled. **Nothing is invented.** |

---

## 1. What exists today

| System | Files | How it works | Relevance |
|---|---|---|---|
| Frame loop | `src/main.ts` | Creates all systems, steps the simulation, renders | Spawn point is hard-coded `(-57, 0, -9.12)`, and the boat starts cruising at ~15 m/s |
| Ocean | `src/ocean/spectrum.ts`, `grid.ts`, `surface.*.glsl` | Three repeating FFT wave bands (≈280 m, 48 m, 8 m) computed on the CPU; a polar mesh (~1.5 km) follows the camera | The sea is endless and doesn't know land exists |
| Rogue waves | `src/ocean/rogue.ts` | ~121–144 m swells every 4.8–8.3 km | Not plausible in the Gulf of Hammamet |
| Boat | `src/simulation/vessel.ts`, `src/boat/*` | 24 buoyancy probes on `Sea.height()`; thrust, rudder, drag, pitch and roll. The hull is about 11 m long and 3.8 m wide (probe stations). | Kept as is. Needs grounding, collisions and a "start stopped" option. |
| Camera | `src/simulation/camera.ts` | Orbit chase camera, near 0.11 m, **far 1900 m** | Land 2–20 km away is beyond the far plane |
| Undersea | `src/depth/*`, `src/simulation/encounters.ts` | Whales, jellyfish, ruins at ~182 m depth | Must give way to the real seabed |
| Atmosphere | `src/atmosphere/*` | Storm-only sky, lightning, rain, spray, synthesized audio | Becomes one preset of the weather system |
| Build | `vite.config.ts` | Custom plugins inline everything into one HTML file | Replaced by a standard multi-file build |

---

## 2. Geographic coverage

Verified on 2026-12-14 against the live OpenStreetMap database (API 0.6 map queries around each site) and Nominatim.

Local metres are measured from the **Béni Khiar port node**. +x is east and −z is north. These are approximate values; the final ones come from UTM in Stage 1.

### 2.1 Verified landmarks

| Landmark | OSM feature | Lat | Lon | x (km) | z (km) | Status |
|---|---|---|---|---|---|---|
| **Port of Béni Khiar** (origin) | node 1864349862; quay and land area way 174740048 (`harbour=yes`, `seamark:harbour:category=fishing`); way 693978658 (`landuse=harbour`, includes the breakwater) | 36.4545 | 10.7974 | 0.00 | 0.00 | ✅ |
| **La Rotonde** (restaurant and terrace) | node 6167343825 `amenity=restaurant` (point only) | 36.44235 | 10.74435 | −4.75 | +1.35 | ✅ position; shape from photos |
| **Yaskala pier** at La Rotonde | **Not mapped** | ≈ at La Rotonde | | | | ⚠️ Exists (your photos); geometry needs measuring (§3.2) |
| **Hôtel Club Riadh** | way 244630965 (grounds ≈ 430 × 290 m) | 36.4438 | 10.7500 | −4.24 | +1.19 | ✅ about 530 m east-north-east of La Rotonde |
| Between them on the Corniche | Hôtel Caribbean World (way 244630964), Energy Sports Club (way 244631054), Corniche roundabout (way 1031103778) | | | | | ✅ |
| Nabeul main beach | way 175353708 `natural=beach` | 36.4409 | 10.7345 | | | ✅ |
| Sidi Mahrsi, neighbourhood and beach | node 6753470047; beach way 669002724 | 36.4368 | 10.7086 | −7.95 | +1.97 | ✅ |
| Néapolis archaeological site | way 244714904 | 36.4402 | 10.7182 | −7.09 | +1.59 | ✅ (mapped, on the shore) |
| **Kasbah of Hammamet** | relation 15036671 (`historic=castle`, Wikidata Q42601554); outer way 227756323; courtyard way 1124308632; towers ways 1124308633 and 1124308639 | 36.3945 | 10.6121 | −16.57 | +6.67 | ✅ matches the official dimensions (§3.3) |
| Medina of Hammamet | way 227756325 (≈3.6 ha); 4 `city_wall` ways | 36.3940 | 10.6133 | −16.47 | +6.73 | ✅ matches INP's 3.7 ha |
| Phare d'Hammamet (lighthouse) | way 698066640 | 36.3944 | 10.6135 | −16.45 | +6.69 | ✅ |
| **Hammamet beach** below the Medina | way 233227607 and relations 3152125, 3152130 "Hammamet Plage" | 36.3936 | 10.6176 | | | ✅ |
| Tazarka town and beach | node 4633446424; beach way 216126017 | 36.5460 / 36.5389 | 10.8367 / 10.8493 | +3.51 / +4.64 | −10.17 / −9.39 | ✅ |

**Distances in a straight line from the port:**
- Port → La Rotonde: **≈4.9 km**
- Port → Kasbah of Hammamet: **≈17.9 km**
- Port → Tazarka beach: **≈10.5 km**

### 2.2 Béni Khiar harbour: verified, unverified and missing

**In OSM (verified):**

| Feature | Detail |
|---|---|
| Main breakwater | A long curved rubble breakwater. It runs from the beach on the north-east side (Plage de Boumnir, node 2759607400) and curves south-west to a head about 250–280 m south of the port node. It is mapped as part of the `landuse=harbour` area (way 693978658), with the coastline along its outer face. This matches your aerial image. |
| Piers | **Two** finger piers of about 100 m each: way 97397059 and way 97396918. They run from the north quay toward the south-east. |
| Quay and work area | way 174740048 |
| Port boundary wall | way 97396845, about 580 m |
| Points of interest | Marché du Port (node 6339857716), restaurants Le Petit Pêcheur and Chez Monji |
| Not part of this harbour | The separately tagged `man_made=breakwater` way 976061190 lies about 450 m south-west of the port. It is a different structure. |

**Your harbour entrance coordinate** (36°27.10′ N, 10°47.80′ E) falls at local (−66, +317) m: in open water just south-west of the breakwater head, where the entrance should be.
- ✅ Consistent with OSM.
- ✅ Consistent with Noonsite's entrance position (36°27′ N, 10°47′45″ E).

**Corrections and unverified figures from the brief:**

| Claim | Finding | How it's used |
|---|---|---|
| "About 4 km north of Nabeul" | Béni Khiar town is **≈4.5 km north-east** of Nabeul centre. The port is **≈5.5 km east-north-east**. | Real positions are used |
| "Fleet of ~74 boats and trawlers" | **Sourced (tier 3):** Nabeul Governorate, "Panorama of the cities" — 74 fishing boats and trawlers. That is the fleet, not the number inside the basin at once. | Sets the fleet total; about 55–65 % are in port at any moment (assumption, tier 5). |
| "Harbour depth ~2 m" | **Sourced (tier 3):** Figaro Nautisme / METEO CONSULT port sheet: 2 m, tidal range ≈0.5 m; Imray supplement: dredged to 2 m. Not uniform: no licensed chart contours exist for the basin, SHOM/Admiralty may be read by eye only. | Design depth 2 m along quays and channel; the basin floor shoals toward the beach and jetty roots (procedural) and is marked uncertain where EMODnet cannot resolve it. |

**Visible in your aerial image but not in OSM → traced as tier 4 estimates** (owner's decision, §12), in `data/custom/beni-khiar-estimates.geojson`, kept apart from the OSM layers:
- the wider **central pier** (≈16 × 95 m)
- the **west rubble jetty** (OSM's crude arm reaches ≈70 m further south-east than the photo: flagged)
- **11 port buildings** (functions unknown from above; heights 4–7 m are tier 5)
- the **boatyard** hard-standing in the north-east corner
- the mole's **width** (its position stays OSM)

Not visible, not built until sourced: slipway, navigation lights. The photo was georeferenced on five OSM control points (rms 3.5 m); traced outlines are good to about ±7 m. Check: `docs/preview/harbour-overlay.png`.

### 2.3 Bounding box and world edge

**Data box:** lat 36.34 → 36.58, lon 10.57 → 10.88. That is about 28 km east–west by 27 km north–south.
- One Copernicus DEM tile (N36 E010) and **UTM zone 32N** cover all of it.

**A large, rounded open world:**
- Beyond the data box, terrain continues as a **coarse outer ring** of the **same real DEM tile** (240–500 m resolution), out to about 15 km. It is real data, not generated landscape.
- The sea is already endless. Its seabed beyond EMODnet coverage comes from GEBCO.
- Distance haze and fog hide the outer boundary.
- The real coastline is never altered.

### 2.4 Detail tiers

| Tier | Where | What |
|---|---|---|
| **A — landmark zones** | Béni Khiar harbour; La Rotonde to Hôtel Club Riadh with the pier; Kasbah, Medina and the fishing beach | Everything in §3.2–§3.5: verified geometry, hand-built landmark models, boats, props, people, best materials |
| **B — coastal strip** | ~1 km inland along the whole coast, plus Sidi Mahrsi and Tazarka beaches | All OSM buildings (merged per chunk), roads, beaches, vegetation where mapped |
| **C — hinterland and outer ring** | Rest of the world | Terrain and ground colour; buildings as low-detail blocks or omitted at distance |

---

## 3. Data, references and validation

### 3.0 Sources

| Data | Source | Used for | Licence / attribution |
|---|---|---|---|
| Coastline | OSM land polygons (osmdata.openstreetmap.de) | Authoritative shoreline | ODbL — "© OpenStreetMap contributors" |
| Buildings, roads, beaches, harbour, walls, landmarks, trees | OSM — Geofabrik `tunisia-latest.osm.pbf`, clipped | Geometry and tags | ODbL |
| Land elevation | **Copernicus DEM GLO-30**, tile N36 E010 | Terrain, including the outer ring | "© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA" |
| Bathymetry | **EMODnet DTM** (~115 m); **GEBCO** (~450 m) as fallback | Seabed, shore wave damping, route | CC BY 4.0 / GEBCO attribution |
| Ground colour | **Sentinel-2 L2A**, 10 m | Land and beach colour; vegetation mask | "Contains modified Copernicus Sentinel data [year]" |
| Kasbah architecture | **AMVPPC** [The Citadel (Borj) of Hammamet](https://www.patrimoinedetunisie.com.tn/en/monuments/the-citadel-borj-of-hammamet/overview/); **INP** [Hammamet](https://www.inp2020.tn/en/blog_inp/_hammamet/) | Hard dimensional constraints | Cited |
| Harbour facts | FAO ARTFIMED port list; Noonsite (entrance position); RCC/Imray pilot (dredged to 2 m); **Figaro Nautisme / METEO CONSULT** port sheet (2 m, tidal range ≈0.5 m); **Nabeul Governorate** "Panorama of the cities" (fleet of 74) | Tier 3 figures | Cited (the last two could not be re-fetched by the pipeline on 2026-12-14: 403 / 500) |
| Reconstructed features | `data/custom/` (traced harbour structures, pier parameters, Medina infill) | Tier 4–5, kept apart from verified data | Project's own; every feature carries tier, source, method, confidence |
| Nautical charts | SHOM / Admiralty | **Read by eye only** (copyrighted, never extracted) | — |
| Official Tunisian mapping | OTC (Office de la Topographie et du Cadastre) | Cross-checks, **if** its licence allows | Licence to be checked in Stage 1 |
| Photos | Yours in `docs/reference/`; free-licence photos from **Wikimedia Commons** | Visual reference | Yours: reference only, **never shipped**. Commons: credited per photo. |

Not used: Google, Bing and Esri imagery. Their terms forbid extracting it into a game. It may only be viewed by eye.

### 3.1 Landmark validation checklist

Every landmark gets a dossier in `docs/landmarks/<name>.md` before it is built. The dossier has six parts:

1. **Location:** OSM IDs, coordinates and local metres.
2. **References:** photos from several angles, each with its source and licence.
3. **Outline:** the OSM outline compared with the photos and aerial view.
4. **Confirmed dimensions:** each with its source.
5. **Estimates:** every value that isn't confirmed, with how it was estimated. The same flag appears in code comments and the data manifest.
6. **Sign-off:** your approval before the model goes into the game.

### 3.2 Priority 1 — Béni Khiar fishing harbour

| Element | Source | How it's built |
|---|---|---|
| Basin, quays, breakwater, the 2 mapped piers | OSM (§2.2) | Exact geometry. Concrete quay edges, rubble-stone breakwater with an armour-rock outer face, worn and salt-stained. |
| Entrance channel | OSM outline plus the given entrance coordinate | The navigable gap between the breakwater head and the west shore. Checked so the player's boat fits through it. |
| Central pier, west jetty, boatyard, mole width | `data/custom/beni-khiar-estimates.geojson` (tier 4, traced from the aerial photo) | Built from the traced outlines; rendered with a "reconstructed" tag so they can be hidden or replaced |
| Slipway, navigation lights | Not visible, not in OSM | Not built until sourced |
| Water depth | **2 m dredged, tidal range ≈0.5 m** (tier 3: Figaro Nautisme, Imray). No licensed chart contours for the basin. | Design depth along the quays and the channel; the floor shoals toward the beach side and the jetty roots (procedural); depth marked uncertain wherever EMODnet cannot resolve it; blended to EMODnet outside |
| Port buildings and workshops | 11 traced footprints (tier 4); heights 4–7 m and functions (ice plant, workshops, stores, fish hall) are tier 5 until identified | Small, low, whitewashed and weathered; the blue-roofed shed and the large hangar follow the photo |

**Fishing boats (decorative, labelled as such):**

| Type | Look and variety |
|---|---|
| **Flouka** — small traditional wooden boat | Painted hulls in blue, white, red, green and yellow, with contrasting bands. Outboard motors or oars. |
| Fibreglass skiff | White or pale hulls, outboard motor, simple console |
| Small motorized fishing vessel | Wheelhouse, net drum, lamps for night fishing |
| Local trawler | The largest boats: gantry, winches, rigging |

- Each boat is randomized from a seed: hull length, beam and sheer, colours, wear, engine and equipment. **No two are identical.**
- Placement:
  - moored alongside quays and piers
  - rafted in pairs
  - a few on the boatyard hard-standing **under maintenance** (on stands, hull partly scraped)
  - a few **moving** in and out of the entrance on scripted paths
- Moving boats float on the existing `Sea.height()` with simple buoyancy (a few probes), in a new module. `Vessel` is not touched.
- The total follows the sourced fleet of **74** (tier 3). About 55–65 % are in port at once; the share is an assumption and is labelled.

**Working-harbour atmosphere** (props, labelled decorative):
- nets hanging and drying
- coiled ropes and mooring lines to bollards
- stacks of plastic fish crates
- floats and buoys
- outboard engines on stands
- oil drums and tool chests
- fishermen mending nets and working around boats: low-poly figures with simple looped animations, LOD-culled
- salt, sun and rust weathering on every surface

**Not built:** no large commercial marina, no yachts, no tourist frontage.

### 3.3 Priority 2 — La Rotonde, the Yaskala pier and the Corniche de Nabeul

References:
- OSM nodes and ways in §2.1
- `docs/reference/nabeul-yaskala-pier-storm.png` (the pier deck in a storm)
- `nabeul-view-from-yaskala-pier.png` (the shore seen from the pier)
- `nabeul-corniche-promenade.png`
- **Licensed Commons photos in `docs/reference/rotonde/`** (CC BY-SA, source and licence per file in its README): the pier from the water (two frames), from the beach (two), a sunset silhouette of the deck and pillars, a Corniche restaurant (identity unconfirmed) and two sunset views of a rock groyne (spot unconfirmed). The pier's local name is **Es-Sqala** (السقالة), the same word as "Yaskala".
- The pier photos shown in chat were never files on disk and are **not** claimed as saved.

**Pier geometry is provisional:** root, length, bearing and deck dimensions are parameters in `data/custom/rotonde-pier.json`, each with its tier. No exact length or bearing is invented.

**Layout, west → east (OSM):**
1. **La Rotonde**, with the pier reaching into the sea in front of it
2. Hôtel Caribbean World
3. Energy Sports Club
4. **Hôtel Club Riadh** (≈530 m away)

Nothing is moved.

**The Yaskala pier, from the photos.** Every value below is an **estimate** until it is measured.

| Part | Observed |
|---|---|
| Root | A rubble-rock mound at the shoreline. A paved concrete landing with steps up from the promenade. A tall dark vertical sculpture or post near the root, on the shore. |
| Deck | A flat concrete deck carried on **cylindrical concrete pillars**, standing in open water |
| Railings | Black posts with rounded tops along both edges, joined by rails |
| Far end | Appears to widen into a platform. **To confirm.** |
| Use | People walk and stand along it, fishing and watching the sea. A few figures are placed on it. |
| Position | Starts at the beachfront in front of La Rotonde. OSM's coastline shows a small seaward bulge about 65 m south of the restaurant point, ≈20 m beyond the neighbouring shore. That may be the rock mound at the root. **Unconfirmed.** |
| **Unknown** | **Length, direction, deck width, pillar spacing.** See open question 2. |

**Around the pier:**

| Element | Source | How it's built |
|---|---|---|
| La Rotonde terrace | Position from OSM; shape from photos (**estimate**) | A sea-facing terrace with tables, chairs and parasols, copied from photos. Local proportions, **no luxury-resort styling**. |
| Corniche road and promenade | OSM roads and roundabout; materials from photos | Light/dark checker paving, a low seaward wall faced with green-and-white tiles, tall street lamps, bollards |
| Hôtel Club Riadh and neighbours | OSM footprints; colours from photos (e.g. the orange and yellow arcaded block) | Heights from tags, otherwise **estimates**; colours labelled artistic |
| Beach | OSM beach way 175353708 | Sand; rock armour at the pier root; dark banks of dead seagrass in winter scenes |
| Palms and vegetation | OSM `natural=tree` and the photos | **Only where actually present** |
| Beach life | Decorative | A few walkers and swimmers in Sunny presets; none in storms |

### 3.4 Priority 3 — Kasbah and Medina of Hammamet

**Kasbah:** sources are AMVPPC, INP, the OSM outline, and `docs/reference/hammamet-kasbah.png`. ✅ marks a hard constraint; anything marked **estimate** is labelled in code and data.

| Feature | Value | Source | Status |
|---|---|---|---|
| Position | North-west corner of the Medina, overlooking the sea, 36.3945 N, 10.6121 E | AMVPPC, INP, OSM | ✅ |
| Plan | "A distorted square with 50-metre sides" | AMVPPC | ✅ |
| Corner defences | Four projections "of unequal shape and size" | AMVPPC | ✅ count; shapes from the OSM outline and photos = **estimate** |
| Curtain walls | **12 m high, 6 m thick** | AMVPPC | ✅ |
| Construction | "Rammed earth reinforced by a rubble stone facing wall". Weathered, uneven, patched; **never** concrete or uniform brick. | AMVPPC | ✅ |
| Hafsid tower | "Oblong", "higher than the curtain wall", "two defence chambers" | AMVPPC | ✅. Height above 12 m = **estimate**. Candidate footprint: OSM way 1124308633 (≈9 × 7 m). |
| Crenellations | Crenellated parapets | Photos | **Estimate** |
| Entrance | "A single doorway, topped by a machicolation", leading into a "double-angled corridor" (with an inscription dated 1600) | AMVPPC | ✅ layout; exact position = **estimate** |
| Courtyard | Central, "lined with cells" (former prison cells and storerooms) | AMVPPC | ✅ |
| Sidi Bouali mausoleum | "In the middle of the courtyard" | AMVPPC, INP | ✅ position; shape = **estimate** |
| Tomb of Dey Ali Laz | Mentioned by AMVPPC, no position given | AMVPPC | ⚠️ Not placed |
| History card | Founded 893. Enlarged around 1463 under Uthman. Adapted for firearms in the late 16th–early 17th century (INP: around 1570 under Philip II). Barracks after 1881. Partial collapse of the terraces and the eastern curtain wall in 1893, restored by 1900. | AMVPPC, INP | ✅ Both fortification dates are shown |

**OSM geometry agrees with the official figures:**
- **Outer outline:** area ≈ 2,790 m². That fits a 50 m square plus corner projections.
- **Courtyard:** area ≈ 1,360 m². That fits 50 m minus two 6 m walls (≈ 1,440 m²).
- The OSM outlines are used **as they are**, never enlarged.
- The Kasbah reads from the sea through **proportions, materials and lighting**, not through scale.

**Medina:**

| Element | Source | How it's built |
|---|---|---|
| Outline and walls | OSM Medina way and 4 `city_wall` ways | Exact |
| Streets | OSM footways and paths inside the Medina | Narrow, winding lanes, following real alignments |
| Buildings (verified) | OSM footprints: 8, covering 7 % of the 3.6 ha (Stage 1) | Irregular whitewashed cubes with flat roofs, rooftop terraces, parapets, small shops at street level, and traditional studded doors, often painted blue. A dome only where verified. Tunisian vernacular, **not generic European Mediterranean**. |
| Buildings (generated, tier 5) | **Procedural courtyard-house infill** of the unmapped 93 %, decided 2026-12-14 | Plots are cut from the blocks between the real OSM lanes: irregular shapes 60–200 m², each with an interior courtyard, party walls, 1–2 levels (≈4–7 m), rooftop terraces. New lanes and passages 1.5–3 m wide subdivide blocks longer than ≈40 m; a few small open spaces are left. Generated houses are written to `data/custom/medina-generated.geojson` and rendered with a "generated" tag; **verified footprints are never replaced or moved**. Inputs: INP plan (230 × 200 m, six gates), the OSM wall and lanes, historical plans and aerial imagery read by eye for the block pattern. |
| Gaps in the footprints | — | Filled only by the labelled procedural infill above; the real density is approximated, never exaggerated. |

### 3.5 Priority 4 — Hammamet fishing beach

- **Place:** the real sand of Hammamet Plage directly below and next to the Kasbah walls. Boats are **confined to this stretch**; they aren't scattered along the coast.
- **Scene, following your photo** (decorative, labelled):
  - colourful wooden flouka boats pulled up on the sand, in blue, white, red and other local colours
  - wooden supports and rollers under the hulls
  - nets, ropes and buoys
  - some boats at the waterline
  - a few moored just offshore
- **Viewpoint:** the camera's approach from the sea frames the boats in front of the Kasbah walls, as in the reference photo.

### 3.6 Priority 5 — connecting coastline

Tier B detail between the landmarks:
- Dar Chaabane El Fehri, Nabeul beaches
- Sidi Mahrsi beach, with the mapped Néapolis site at its outline only
- Maamoura and Tazarka beach

---

## 4. Coordinate system

```
WGS 84 (lat, lon) ──PyProj──► UTM 32N, EPSG:32632 (E, N m) ──► Three.js local
                                                               x =  E − E₀
                                                               y =  height (m, EGM2008 ≈ mean sea level)
                                                               z = −(N − N₀)
```

- **Origin:** the Béni Khiar port node, which is also the spawn area. The data box fits within about ±20 km. 32-bit floats resolve about 2 mm there.
- **Orientation:** −Z is true north and +X is east. The angle between UTM grid north and true north (under 1°) is recorded.
- **Scale:** 1 unit is 1 m, matching the boat and wave physics.
- **Vertical datum:** Copernicus heights use EGM2008, which is close to mean sea level, so `y = 0` is sea level. Stage 1 verifies this.

---

## 5. Architecture (multiple files, Vite + Three.js)

```
tools/geo/                  Python pipeline (offline, not shipped)
  fetch.py                  download sources → data/raw/ (gitignored)
  coastline.py              land polygons → shoreline, land mask
  terrain.py                DEM → quantized heightfield chunks + LODs + outer ring
  bathymetry.py             EMODnet/GEBCO → depth grid, shore field, harbour depth override
  osm.py                    buildings, roads, beaches, harbour, walls, trees → per-chunk data
  route.py                  route computation (§8)
  preview.py                2D verification map (Stage 2)
  manifest.json             sources, versions, licences, checksums, estimate flags

docs/landmarks/             one validation dossier per landmark (§3.1)
docs/reference/             reference photos (not shipped)

public/geo/                 processed runtime data, fetched on demand
  index.json, terrain/{lod}/{i}_{j}.bin, buildings/{i}_{j}.bin, shore.bin, route.json

src/
  core/         main loop, settings store, chunk streaming
  geo/          projection constants, chunk index, data decoding
  terrain/      heightfield chunks, LOD, stitching, outer ring, far pass
  coastline/    beaches, wet sand, rock armour, surf line
  harbour/      Béni Khiar basin: quays, breakwater, piers, entrance, depth override
  buildings/    per-chunk merged buildings, Medina vernacular kit
  landmarks/    Kasbah, Yaskala pier and La Rotonde terrace, lighthouse
  fishing/      fishing-boat generator, moored and moving boats, props, people
  water/        existing ocean (moved from ocean/) + shore field, shallow-water colour
  boat/         existing hull, cabin, details + vessel.ts (moved, logic unchanged)
  navigation/   route, buoys, grounding, collisions, autopilot, HUD, minimap
  environment/  weather presets, time of day, sky, sun, haze, shadows; existing atmosphere/
  camera/       existing chase camera (moved) + far/near pass split
  render/       existing post-processing
  depth/        existing undersea renderer + real seabed
```

- Moving existing files only changes **import paths**, never logic. Each move is its own step, followed by a build and an in-browser check.
- The two single-file plugins in `vite.config.ts` are removed. The game is played through `npm run dev` or `npm run preview`.

**Chunking and LOD:**
- Terrain uses 1 km chunks with 4 levels (30 / 60 / 120 / 240 m), stitched with skirts so there are no cracks.
- Buildings are merged per chunk, with 3 levels.
- Boats and props are **instanced**, with 3 levels: full, simple, impostor.
- People are visible only within ~150 m.
- Landmark zones stay at full detail while the boat is within ~2 km.

---

## 6. Weather and time of day (Settings)

Settings gets a **Weather** selector and a **Time of day** selector next to **Rare encounters**.
- Both are saved in `localStorage` and can be set in the URL (`?weather=clear&time=afternoon`).
- Changes blend smoothly over a few seconds.

**Default: Sunny / clear + Afternoon.** That means:
- natural sunlight placed from the real location and time
- **realistic shadows** from the sun on terrain, buildings, boats and the Kasbah
- warm light on the stone and whitewashed walls
- sea reflections: sun glitter, and turquoise over shallow sand
- light atmospheric haze that only softens distant hills

| Preset | Sky | Wind / sea state (starting values, to tune) | Rain | Lightning | Visibility |
|---|---|---|---|---|---|
| **Sunny / clear** (default) | Blue sky, direct sun | Beaufort 1–3 | — | — | Full coastline |
| **Fair** | Scattered cumulus | Beaufort 3–4 | — | — | Full |
| **Overcast** | Grey cloud deck | Beaufort 3–5 | — | — | Good |
| **Haze / sirocco** | Warm dust haze | Beaufort 2–4 | — | — | Reduced |
| **Fog** | Low cloud at the sea | Beaufort 0–2 | — | — | A few hundred metres |
| **Light rain** | Grey, drizzle | Beaufort 3–4 | Light | — | Moderate |
| **Rain** | Dark cloud | Beaufort 4–6 | Steady | — | Reduced |
| **Thunderstorm** | Dark, broken cells | Beaufort 5–7 | Heavy showers | Occasional | Reduced |
| **Heavy storm** | **Today's look** | **Today's sea** | Heavy | Frequent | Low |

- **Time of day:** Dawn, Morning, Noon, Afternoon, Sunset, Night. At night the towns, the harbour and the Corniche show lights.
- **What the presets drive:** sky, sun, ambient light, shadows, haze, rain, lightning, wind, wave-height multiplier, spray, audio, beach life.
- **Accessibility:** `?lightning=off`, reduced-motion settings and the **L** key still disable flashes in every preset.
- **Rogue waves:** only in Heavy storm, with Rare encounters on, and only over deep water.

---

## 7. Integration problems and solutions

Rule: **additive changes only** to boat, water and camera code. Every edit to an existing file is listed in §10.

| # | Problem | Solution |
|---|---|---|
| A | **Waves would run through land and harbours.** | A **shore field** texture stores depth and distance to the coast. A shallow-water factor scales wave displacement down, both in `surface.vert.glsl` and in `Sea.height()`, so buoyancy matches what you see. Breakwaters and quays count as land, so the **basin is calm** even in a storm. Surf forms where waves are damped. |
| B | **The boat can sail onto land.** | `navigation/grounding.ts` runs after `vessel.step()`. Where the water is shallower than the hull's draft (≈1 m, an estimate), it slows the boat and pushes it toward deeper water. |
| C | **The boat can pass through breakwaters, quays, piers, the Yaskala pillars and moored boats.** | `navigation/collisions.ts` treats OSM outlines (breakwater, quays, piers) and landmark parts as **solid 2D shapes**, and moored boats as capsules. It pushes the hull out and damps its speed. It runs outside `Vessel`. |
| D | **The boat spawns at ~15 m/s.** | A "start stopped" constructor option on `Vessel`. Physics unchanged. |
| E | **Land beyond 1.9 km is invisible.** | A far pass with its own near/far planes (≈1.2 km → 40 km) for distant terrain and sea, then the near scene as today. The polar ocean grid's outer radius is extended. |
| F | **Rogue waves and deep ruins** | Gated to deep water and Heavy storm; a real seabed replaces the abyss and ruins inside the map. |
| G | **Wave direction** | A weather parameter. A "prevailing" direction is only claimed from a cited source. |
| H | **Shadows with custom shaders** | The terrain, building, landmark and boat materials sample a sun shadow map (cascaded near the camera). The water shaders are only extended to receive shadow, not rewritten. |
| I | **Payload** | Chunks are fetched on demand; boats and props are instanced from a small set of generated meshes. |

---

## 8. Navigation route

`tools/geo/route.py` computes the route offline; the game loads `route.json`.

1. **Harbour exit:** from the spawn point in the basin, through the basin opening, then down the channel between the mole (head at (−60, +318) m) and the detached breakwater to the west, keeping ≥20 m from every structure. The route keeps clear of moored boats.
2. **Right leg (south-west):** along the coast past Dar Chaabane and Nabeul, with an **approach to the Yaskala pier and La Rotonde** that stops outside the pillars. Then past Sidi Mahrsi to Hammamet, ending **offshore below the Kasbah**. The final heading frames the fishing beach in front of the Kasbah walls.
3. **Left leg (north-east):** past Maamoura to **offshore, opposite the beach in front of Tazarka town**.
4. **Offshore line rules:**
   - Follow a target depth contour where bathymetry is reliable.
   - Otherwise keep a **configurable fixed offset** from the coastline.
   - Defaults, to tune: minimum depth 5 m, offset 800 m.
   - Every leg is checked against land, beaches and structures.
5. **In game:**
   - buoys mark the waypoints
   - a HUD shows a compass, the next waypoint and the nearest place
   - a minimap
   - an optional **autopilot** that steers through the existing `Helm` input
   - free steering at any time
6. Boat physics, wave interaction and heading-based rotation are unchanged.

---

## 9. Stages, in priority order

Each stage ends with a checkpoint. No stage starts before the previous one is accepted.

**Stage 1 — Data and landmark dossiers**
- Set up the Python pipeline.
- Download and clip all sources and write `manifest.json`.
- Start one dossier per landmark (§3.1), and search Wikimedia Commons for photos of each.
- **Report back with:**
  - coastline length per leg
  - beach outlines
  - building coverage in the harbour, along the Corniche and in the Medina
  - Kasbah and tower checks
  - bathymetry gaps
  - the coastline bulge at La Rotonde
  - the OTC licence check

*Checkpoint: data report and dossiers.*

**Stage 2 — 2D verification map**
- Coastline, landmarks, the harbour in detail, depth contours, route legs and the bbox, toggled against an OSM overlay.
- Automatic checks: markers match OSM, no gaps in the coastline, distances match §2.

*Checkpoint: you verify accuracy.*

**Stage 3 — Architecture and terrain**
- Switch to the multi-file build and the §5 layout (import paths only).
- Build terrain chunks, LOD, the outer ring, seabed, shore field and far pass.

*Checkpoint: screenshots from fixed viewpoints.*

**Stage 4 — Landmark zones, by priority**
- **4a** Béni Khiar harbour: basin, structures, spawn, collisions, fishing boats, props, people
- **4b** La Rotonde, the Yaskala pier and the Corniche
- **4c** Kasbah and Medina of Hammamet
- **4d** Hammamet fishing beach
- **4e** Connecting coastline and towns

*Checkpoint after each sub-stage: a fly-through and your sign-off on the dossier.*

**Stage 5 — Navigation**
- Route legs, buoys, HUD, minimap, autopilot, grounding.

*Checkpoint: full runs from the harbour to the Kasbah and from the harbour to Tazarka.*

**Stage 6 — Weather, lighting and polish**
- All presets and times of day, shadows, shallow-water transitions, the performance pass.

*Checkpoint: every preset reviewed and the §11 targets met.*

---

## 10. Changes to existing files

| File | Change |
|---|---|
| `src/main.ts` | Moves to `src/core/`. New systems, spawn in the harbour, far pass. |
| `src/simulation/vessel.ts` | Moves to `src/boat/`. "Start stopped" option. **No physics change.** |
| `src/simulation/camera.ts` | Moves to `src/camera/`. Far/near pass split; starting view of the harbour. **Camera behaviour unchanged.** |
| `src/ocean/*` | Moves to `src/water/`. Shore field sampling, shallow-water factor in `Sea.height()`, weather multipliers, shadow receiving. **Wave animation unchanged.** |
| `src/ocean/rogue.ts` | Deep-water and Heavy-storm gate |
| `src/atmosphere/*` | Moves to `src/environment/`. Values come from the active weather preset. |
| `src/depth/depth.ts` | Real seabed |
| `src/simulation/controls.ts`, `index.html` | Weather and Time of day settings, autopilot toggle, attribution panel |
| `vite.config.ts` | Standard multi-file build |
| `README.md` | Run instructions, controls, attribution |

**Not touched:** `src/boat/hull.ts`, `cabin.ts`, `details.ts`, `yard.ts`, and the physics inside `Vessel`.

---

## 11. Performance targets

| Item | Target |
|---|---|
| Desktop frame rate | 60 fps on a mid-range GPU. Coast, boats, props and shadows add **≤ 4 ms** GPU per frame. |
| Draw calls added | ≤ ~200, using instancing for boats and props |
| Visible terrain chunks | ≤ ~60 across all LODs |
| First playable frame | No slower than today. The harbour loads first; the rest streams in. |
| Geo data on disk | Measured in Stage 1; target ≤ 30 MB |

---

## 12. Open questions

Resolved:
- Start: inside the Béni Khiar harbour
- "Yaskala": the pier at La Rotonde
- Kasbah: AMVPPC dimensions
- No golf course
- Default weather: sunny afternoon
- Tazarka endpoint: offshore opposite the town beach
- Priority order: as in §0

Decided on 2026-12-14 (owner's answers to the five Stage 1 questions):

1. **Missing harbour structures → traced as estimates, kept apart from OSM.** The central pier, west jetty, port buildings and boatyard are traced from the owner's aerial photo into a **separate dataset**, `data/custom/beni-khiar-estimates.geojson`, never mixed with the OSM layers. Each feature carries `tier`, `source`, `method`, `confidence` and `position_error_m`. No OSM edit is required first. The tracing method and its accuracy are in `docs/landmarks/beni-khiar-port.md` §3.
2. **La Rotonde pier → configurable until verified.** La Rotonde's mapped position (36.44235 N, 10.74435 E) and the candidate pier root 229 m east of it near the shoreline bulge are **provisional**, not survey values. No exact length or bearing is invented: the pier's root, length, bearing and deck width are parameters in `data/custom/rotonde-pier.json`, each tagged with its tier, and the model updates when better values arrive. Licensed photos of the pier (locally *Es-Sqala*, السقالة, the same word as "Yaskala") are saved with source and licence in `docs/reference/rotonde/` (see its README). The chat images were never files and are not claimed as saved.
3. **Medina → dense, procedural where unmapped, clearly labelled.** Verified OSM footprints are used as they are. The unmapped area inside the wall is filled with **procedural courtyard-house blocks** that follow the real OSM street network and the historic urban pattern (irregular plots, interior courtyards, narrow lanes and passages, small open spaces). Generated buildings are tier 5 and are stored and rendered as such (§3.4 Medina).
4. **Harbour depth and fleet → published approximate figures, cited.** Depth: *Figaro Nautisme / METEO CONSULT* port sheet lists **2 m** with a tidal range of about **0.5 m**; the Imray North Africa supplement describes the harbour as dredged to 2 m. Fleet: the **Nabeul Governorate** site gives **74 fishing boats and trawlers**. Both are tier 3 (published, approximate). 74 is the *fleet*, not the number of boats inside at once; the basin is **not** modelled as uniformly 2 m (§3.2 Water depth).
5. **Hafsid tower → 16–18 m provisional.** AMVPPC confirms the tower is taller than the 12 m curtain but gives no height. 16–18 m is a tier 4 photographic estimate, adjustable, never presented as official.

**Five source tiers**, used in every dossier, data file and code comment:

| Tier | Meaning | Examples |
|---|---|---|
| 1 | Verified geographical data | OSM geometry, Copernicus DEM, EMODnet |
| 2 | Officially documented architectural measurements | AMVPPC / INP Kasbah figures |
| 3 | Published but approximate nautical or statistical information | Figaro Nautisme depth, Governorate fleet count, Noonsite entrance |
| 4 | Photographic estimates | traced harbour buildings, pier proportions, tower height |
| 5 | Procedurally generated details | Medina infill houses, boats, props, people |

Geographical authenticity comes first: nothing from tiers 4–5 may move, enlarge or replace a tier 1–2 feature, and the environment is never made fuller at the cost of accuracy.

Still open:

6. **Pier root and geometry:** the shoreline-bulge candidate needs a licensed aerial or a measured length and bearing. Until then the pier is a labelled parameter set.
7. **Harbour building functions:** the traced buildings cannot be told apart from above (ice plant, workshops, stores, fish hall). Names stay generic until a ground photo or a port document identifies them.
8. **Navigation lights and slipway:** not visible in the aerial photo and not in OSM. Not built until sourced.

---

## 13. Attribution (in-game and in the README)

```
Map data © OpenStreetMap contributors (ODbL)
Copernicus DEM GLO-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018,
  provided under COPERNICUS by the European Union and ESA
Bathymetry: EMODnet Bathymetry Consortium (CC BY 4.0); GEBCO Compilation Group
Contains modified Copernicus Sentinel data [year]
Kasbah of Hammamet architecture after AMVPPC (patrimoinedetunisie.com.tn) and INP (inp2020.tn)
Landmark reference photos: Wikimedia Commons contributors (individual licences, if used)
(Photos in docs/reference/ are private modelling references and are not distributed with the game.)
```

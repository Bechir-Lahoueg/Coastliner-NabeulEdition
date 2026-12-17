# Coastliner Nabeul Edition

[**Play in your browser**](https://storm-passage.pages.dev/) · [Play without lightning flashes](https://storm-passage.pages.dev/?lightning=off)

Pilot a small boat through a storm at sea in this 3D browser game. Watch for whales and drifting jellyfish beneath the waves. A flash of lightning might reveal the ruins far below.

## Preview

https://github.com/user-attachments/assets/34fef485-d919-4ff1-ad47-4452a3c3f353

[![A small boat crossing rough seas as lightning strikes in the distance](docs/storm-horizon.jpg)](https://storm-passage.pages.dev/)

## Controls

- **Desktop** — Use WASD or the arrow keys to steer and control speed. Drag to look around and scroll to zoom.
- **Mobile** — Use the left joystick to steer and control speed. Swipe to look around and slide along the right edge to zoom.
- **Rare encounters** — Open **Settings → Rare encounters** in the top-left corner or press **E** to toggle whales, jellyfish, underwater ruins, and rogue waves together.
- **Where you left off** — the boat's position is saved every few seconds and restored on the next visit; add `?reset` to the URL to start at the Béni Khiar berth again. `?autopilot=on` casts off and sails the selected leg at once.
- **Apocalypse** — the last entry in **Settings → Weather** (or `?weather=apocalypse`): a 30 s countdown, then 40 s of chaos you cannot steer out of: the sky wheels into a hurricane with a black eye overhead, continuous lightning, a storm surge over the quays, a crest from the beam that spins the boat, then the monster wave that rolls her over and drags her under. **N** skips a beat. You respawn where you were, at night under overcast.
- **Ship traffic** — yachts, trawlers, the pirate-style excursion boats, a police launch and a zodiac run the coast 800 m out; container ships, a cruise ship, a navy corvette, an aircraft carrier and a surfaced submarine run further out and swing at anchor off the towns; visitors come in and out of the Béni Khiar basin. They ride the sea, show on the minimap as coloured dots and are solid: hit one and the hull takes damage. `?traffic=off` removes them.
- **Rescue** — out of fuel or stuck on the sand, a button appears under the map (**R**): the water police launch comes out, an officer jumps across and makes a tow line fast on your bow, the launch tows you on the line to free water while the second officer hauls, casts off, gives you a quarter tank if you were dry and leaves. It calls itself after 20 s of distress; **N** skips to the release.
- **Rare dangers** — out in deep water a megalodon may start hunting you, or a giant octopus rise round the boat: a red warning says RUN. Hold 9 kn for 18 s or get 380 m away and it gives up; sit still and the shark bites (three bites and the hull is gone) or the tentacles close. Lost, you go under in a short cinematic and wake at the berth. `?danger=off` turns them off.
- **Along the coast** — roads from OpenStreetMap on the terrain, building facades (balconies on the hotels, shutters on the houses, minarets on the mosques), breakers along the beaches, and the Es-Sqala pier at La Rotonde now runs from the sand 150 m out with people walking it.
- **Shallows** — the nearshore depth now follows the beach slope instead of the coarse chart, so the boat only grounds where the water really is shallower than its draft. In water under 12 m a depth sounder appears under the minimap: the bottom trace under the keel, metres under the keel and the distance to the beach.
- **Engine stages** — **Settings → Engine stage**, key **B** (cycles), or `?boost=one|two|three|nitro|har9a|mixed`: real outboards on the transom, with the top speeds fixed by the owner's table: stock Yamaha F115 **22 kn**, F200 **32**, F300 **43**, 2× Suzuki DF300AP **56**, **Nitro** 4× Mercury Racing 450R on a go-fast hull **99**, **HAR9A Mode** four Mercury Verado V12 600s (2,400 hp) **500 kn** (926 km/h; the HUD shows km/h past 100 kn), **Mismatched props** 250 kn and a pull to one side. The drag is calibrated per stage to hold the table (`topSpeedKn` in `src/boat/motors.ts`); everything else is the hull physics: heat (a hull on plane runs cool, slogging off plane cooks), fuel (refuel by mooring at the berth), slamming damage and the sea state (planing fades out in seas over the hull's limit). **Launch (HAR9A only):** hold **Shift** at idle to arm, release to fire; a hard turn on release spins the boat; 45 s to recharge. The HUD's last line is the drivetrain overlay (knots, plane factor, launch, heat, fuel, hull, sea, motors, rpm).
- **Weather and time of day** — **Settings → Weather / Time of day**. The default is a sunny Mediterranean afternoon; *Heavy storm* is the original game. Also in the URL: `?weather=storm&time=night` (weather: `clear`, `fair`, `overcast`, `haze`, `fog`, `drizzle`, `rain`, `thunder`, `storm`, `stars` for a clear night; time: `dawn`, `morning`, `noon`, `afternoon`, `sunset`, `night`). The sunny presets are not offered at night, *Clear night* only at night, and fog only at dawn, in the morning and at night; an impossible pair is corrected to the nearest preset.
- **Navigation** — The boat starts moored in the fishing harbour of Béni Khiar. Choose a **Destination** (the Kasbah of Hammamet to the south-west, or Tazarka beach to the north-east) and follow the yellow marks, or switch on the **Autopilot** (**P**). The HUD in the top-right shows heading, speed, the next waypoint and a minimap. Any helm input takes the helm back.

## Run locally

Use Node.js 24 and a browser that supports WebGL 2.

```sh
npm ci
npm run dev
```

Use `npm test` to run the test suite. With the dev server running, `node tools/dev/shot.mjs [url] [out.png]` takes a headless-Chrome screenshot and prints the page console (edit the Chrome path inside for another machine). `npm run build` writes a static site to `dist/`; serve it with `npm run preview` (the coast data in `public/geo/` is fetched at runtime, so the game needs a web server rather than a file opened from disk).

The Cap Bon coast comes from OpenStreetMap, the Copernicus DEM and EMODnet Bathymetry, processed by the Python pipeline in `tools/geo/` (see `features.md`; run `export.py` then `structures.py` to regenerate `public/geo/`). Buildings, quays and the Kasbah are extruded from OpenStreetMap footprints; features that had to be estimated (the traced Béni Khiar port structures, the Es-Sqala pier parameters, the procedural Medina houses) are kept apart in `data/custom/` with their source tier. URL switches: `?haze=0.3` (fog density), `?generated=off` (hide the procedural Medina houses), `?to=port-tazarka-beach&autopilot=on`.

Attribution: map data © OpenStreetMap contributors (ODbL); elevation from the Copernicus DEM GLO-30 (© DLR 2010–2014, © Airbus Defence and Space 2014–2018, provided under COPERNICUS by the European Union and ESA); bathymetry from the EMODnet Bathymetry Consortium (2022), CC BY 4.0. Reference photos in `docs/reference/` are not shipped.

## License

Released under the [MIT License](LICENSE).

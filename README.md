# Storm Passage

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
- **Along the coast** — roads from OpenStreetMap on the terrain, building facades (balconies on the hotels, shutters on the houses, minarets on the mosques), breakers along the beaches, and the Es-Sqala pier at La Rotonde now runs from the sand 150 m out with people walking it.
- **Engine stages** — **Settings → Engine stage**, key **B** (cycles), or `?boost=one|two|three|nitro|har9a|mixed`: real outboards on the transom, from the stock Yamaha F115 (20 kn) through 2× Suzuki DF300AP (the pilot hull's wall near 30 kn), Nitro 3× DF350A on a planing hull (45 kn) to **HAR9A Mode**, 4× Mercury Racing 450R on a go-fast hull (60–70 kn). Speed comes from the hull physics, not a cap: watch heat, fuel (refuel by mooring at the berth), slamming damage and the sea state (no planing in a big sea). **Launch (HAR9A only):** hold **Shift** at idle to arm, release to fire; a hard turn on release spins the boat; 45 s to recharge. The HUD's last line is the drivetrain overlay (knots, plane factor, launch, heat, fuel, hull, sea, motors, rpm).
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

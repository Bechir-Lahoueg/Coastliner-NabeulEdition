# Coastliner Nabeul Edition

A 3D boat game in the browser, set on the real coast of Cap Bon, Tunisia. Cast off from the fishing harbour of Béni Khiar, then run south-west past Nabeul to the Kasbah of Hammamet, or north-east to Tazarka beach. The coastline, depths, roads and building footprints come from open map data.

![Title screen: Coastliner, Nabeul Edition](docs/screenshots/title.jpg)

| | |
| --- | --- |
| ![The boat off the medina and Kasbah of Hammamet](docs/screenshots/hammamet.jpg) | ![The police launch towing the boat on a cable](docs/screenshots/rescue.jpg) |
| The medina and Kasbah of Hammamet | The water police tow you to deep water |
| ![A cruise ship off the coast](docs/screenshots/cruise-ship.jpg) | ![A giant octopus rising ahead of the boat](docs/screenshots/giant-octopus.jpg) |
| Ship traffic along the coast | Rare dangers in deep water |

## Quick start

You need [Node.js](https://nodejs.org/) 24 and a browser with WebGL 2.

```sh
git clone https://github.com/Bechir-Lahoueg/Coastliner-NabeulEdition.git
cd Coastliner-NabeulEdition
npm ci
npm run dev
```

Open the address that Vite prints, normally <http://127.0.0.1:5173>.

> **Photosensitivity:** storms and the Apocalypse event use lightning flashes. Add `?lightning=off` to the address to turn them off. They are also off when your system asks for reduced motion.

## Controls

| Key | Action |
| --- | --- |
| **W** / **S** or **↑** / **↓** | Accelerate / slow down and reverse |
| **A** / **D** or **←** / **→** | Steer |
| Drag, scroll | Look around, zoom |
| Double-click | Free look (**Esc** releases the mouse) |
| **P** | Autopilot on or off; touching the helm takes over |
| **B** | Next engine stage |
| **Shift** | Hold at idle to arm the HAR9A launch, release to fire |
| **R** | Reset the view; when you are in distress, also calls the rescue |
| **N** | Skip ahead in a rescue or the Apocalypse |
| **M** | Open or close the chart; also switches the sound |
| **E** | Rare encounters on or off |
| **L** | Lightning on or off |
| **F** / **Space** / **H** | Fullscreen / pause / help |

Click or tap the minimap to open the chart without touching the sound. Drag to move the chart, pinch or scroll to zoom, and pick the destination on the chart or with the buttons under it. On a phone or tablet, steer with the left joystick, swipe to look around, and slide along the right edge to zoom.

## What is in the game

### The coast

- **Two routes** from Béni Khiar: the Kasbah of Hammamet (about 20 km) and Tazarka beach (about 11 km). Pick one under **Settings → Destination** and follow the yellow line.
- **Landmarks** include the Béni Khiar basin, La Rotonde and its Es-Sqala pier, and the Kasbah at its real dimensions.
- **Shallow water** matters: you can run aground. A depth sounder appears under the minimap when the water gets shallow.

### Engine stages

Change stage with **B** or under **Settings → Engine stage**. Speeds are for flat water at full throttle.

| Stage | Motors | Top speed |
| --- | --- | --- |
| Stock | Yamaha F115 | 22 kn |
| Stage 1 | Yamaha F200 | 32 kn |
| Stage 2 | Yamaha F300 | 43 kn |
| Stage 3 | 2 × Suzuki DF300AP | 56 kn |
| Nitro | 4 × Mercury Racing 450R | 99 kn |
| HAR9A Mode | 4 × Mercury Verado V12 600 | 500 kn |
| Mismatched props | 3 × Yamaha XTO 425 and 1 × Suzuki DF350A | 250 kn, pulls to one side |

Engines burn fuel and can overheat, and slamming into waves damages the hull. Moor at the berth to refuel. HAR9A Mode and Mismatched props are arcade stages, far beyond what the real motors can do.

### Traffic and rescue

- **Ships** sail the coast, lie at anchor and use the port: yachts, trawlers, zodiacs, police boats, a pirate-style excursion boat, a cruise ship, container ships, a navy corvette, an aircraft carrier and a submarine. They are solid, so a collision damages your hull.
- **Rescue:** if you run out of fuel or get stuck, press **R** or the button under the minimap. It calls itself after 20 seconds. A water police launch comes out, one officer jumps across to make the tow line fast, and the launch pulls you to deep water. If your tank was empty you also get a quarter tank.

### Rare dangers

In water at least 30 m deep, a megalodon may start hunting you or a giant octopus may rise ahead. A red warning tells you to run.

- **Escape** by holding more than 9 kn for 18 seconds, or by getting 380 m away.
- **Stay still** and the megalodon bites until the hull is gone, or the octopus drags you under. You then wake up at the berth with the boat repaired.

Turning off rare encounters (**E**) stops new hunts, along with the deep-water whales, jellyfish, underwater ruins and rogue waves. Dolphins and the other sea life near the surface stay; `?wildlife=off` removes those.

### Weather

Choose the weather and the time of day in **Settings**. The default is a sunny afternoon, and *Heavy storm* is the look of the original game. **Apocalypse** is a scripted event: a 30-second countdown, then 40 seconds of hurricane and giant waves. You come back where you were, at night.

## Address options

Add these to the address, for example `?weather=storm&time=night&boost=nitro`.

| Option | Values |
| --- | --- |
| `weather` | `clear`, `fair`, `overcast`, `haze`, `fog`, `drizzle`, `rain`, `thunder`, `storm`, `stars`, `apocalypse` |
| `time` | `dawn`, `morning`, `noon`, `afternoon`, `sunset`, `night` |
| `boost` | `stock`, `one`, `two`, `three`, `nitro`, `har9a`, `mixed` |
| `to` | `port-kasbah-of-hammamet`, `port-tazarka-beach` |
| `autopilot=on` | Cast off and follow the route at once |
| `reset` | Start at the berth instead of where you left off |
| `lightning=off` | No lightning flashes |
| `event=off` | No rare encounters |
| `traffic=off`, `danger=off`, `wildlife=off` | Remove the ships, the hunts or the sea animals |
| `generated=off` | Hide the medina houses that are not in the map data |
| `haze=0.3` | Set the fog density |
| `controls=touch` | Show the touch controls |

Some weather and time pairs do not exist, such as sunny at night. The game picks the nearest one that does.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run the tests |
| `npm run build` | Check the types and write the site to `dist/` |
| `npm run preview` | Serve the built site locally |

The game loads its coast data at runtime, so `dist/` has to be served by a web server. Opening `index.html` from disk does not work.

```text
src/core/         start-up, main loop, controls
src/boat/         hull, outboards, engine and planing physics
src/water/        waves, shore, wildlife, megalodon and octopus
src/environment/  sky, weather, lightning, sound, Apocalypse
src/terrain/      land and beaches
src/structures/   buildings, harbour, pier, roads, people
src/traffic/      ships, police rescue, officers, tow line
src/navigation/   routes, autopilot, chart, HUD, collisions
public/geo/       coast data the game loads
data/custom/      estimated features, kept apart from the map data
tools/geo/        Python pipeline that builds public/geo/
docs/landmarks/   research notes and sources for each landmark
```

The game uses [Three.js](https://threejs.org/), TypeScript and [Vite](https://vite.dev/). The Python pipeline is only needed to rebuild the coast data; its packages are listed in `tools/geo/requirements.txt`.

## How accurate is it?

The coastline, terrain, depths, roads and mapped buildings follow the sources below. Where the map has gaps, some things are estimated: parts of the Béni Khiar port, details of the Es-Sqala pier, and many medina houses. Those are kept in `data/custom/` with a note on where each came from. The ships, their routes and the sea monsters are invented.

**This is a game. Do not use it for real navigation.**

## Credits

- Based on [Storm Passage](https://storm-passage.pages.dev/), the original storm-at-sea browser game.
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the ODbL.
- Elevation: Copernicus DEM GLO-30, © DLR 2010–2014 and © Airbus Defence and Space 2014–2018, provided under COPERNICUS by the European Union and ESA.
- Depths: EMODnet Bathymetry Consortium (2022), CC BY 4.0.

## License

MIT, as declared in `package.json`. The map, elevation and depth data keep their own licences, listed above.

import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { StormAudio } from '../environment/audio.ts'
import { Lightning } from '../environment/lightning.ts'
import { rain } from '../environment/rain.ts'
import { makeSky } from '../environment/sky.ts'
import { Spray } from '../environment/spray.ts'
import { makeBoat } from '../boat/boat.ts'
import { Depth } from '../depth/depth.ts'
import { Ocean } from '../water/grid.ts'
import { Lens } from '../render/post.ts'
import { loadMaps, placeLights, worldUniforms } from '../render/world.ts'
import { Chase } from '../camera/chase.ts'
import { Controls, initialEncounters } from './controls.ts'
import { Encounters } from '../water/encounters.ts'
import { Vessel } from '../boat/vessel.ts'
import { fetchJson, Field, loadIndex, type Route } from '../geo/data.ts'
import { Terrain } from '../terrain/terrain.ts'
import { loadCover } from '../terrain/cover.ts'
import { ShoreField } from '../water/shore.ts'
import { structureMaterial } from '../structures/material.ts'
import { Buildings } from '../structures/buildings.ts'
import { buildHarbour, loadHarbour } from '../structures/harbour.ts'
import { buildBoats, loadBoats } from '../structures/boats.ts'
import { Fleet, fleetMaterial, SISTER_MIN, ZODIAC_MAX } from '../structures/fleet.ts'
import { buildRotonde, loadRotonde, pierEnd, pierFrame } from '../structures/rotonde.ts'
import { Roads } from '../structures/roads.ts'
import { People } from '../structures/people.ts'
import { Collider } from '../navigation/collisions.ts'
import { Navigator } from '../navigation/navigator.ts'
import { Buoys } from '../navigation/buoys.ts'
import { Hud } from '../navigation/hud.ts'
import { notify } from './controls.ts'
import { allowed, initialWeather, presets, reconcile, saveWeather, times, Weather } from '../environment/weather.ts'
import { boostByKey, boostLevels, nextBoost, type BoostLevel } from './boost.ts'
import { drive } from '../boat/engine-config.ts'
import { Wildlife } from '../water/wildlife.ts'
import { BigMap } from '../navigation/bigmap.ts'
import { slug } from '../navigation/navigator.ts'

declare function loadingProgress(percent: number): void
const loading = document.getElementById('loading')!
const meter = document.getElementById('progress')!
meter.dataset.started = 'true'
meter.textContent = 'Preparing scene'
loadingProgress(100)

function showError(error: unknown) {
  console.error(error)
  meter.hidden = true
  document.getElementById('failure')!.textContent =
    'Unable to start the game. Check that WebGL 2 and hardware acceleration are enabled.'
  document.getElementById('retry')!.hidden = false
}

function reveal() {
  document.getElementById('settings')!.hidden = false
  loading.classList.add('ready')
  loading.setAttribute('aria-hidden', 'true')
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) loading.remove()
  else window.setTimeout(() => loading.remove(), 350)
}

// Water shallower than this hides the deep-water encounters (features.md §7 F).
const DEEP_WATER = 25

// The hull position persists between visits so a reload (or a weather change
// that reloads the page) does not put the boat back at its berth.
const positionKey = 'storm-passage.position'
function loadPosition() {
  try {
    const raw = localStorage.getItem(positionKey)
    if (!raw) return null
    const p = JSON.parse(raw) as { x: number; z: number; heading: number }
    if (![p.x, p.z, p.heading].every(Number.isFinite)) return null
    return p
  } catch {
    return null
  }
}
function savePosition(x: number, z: number, heading: number) {
  try {
    localStorage.setItem(positionKey, JSON.stringify({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, heading: Math.round(heading * 1000) / 1000 }))
  } catch {
    // storage blocked
  }
}

async function launch() {
  const canvas = document.querySelector('canvas')!
  const renderer = new WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  const compact = matchMedia('(pointer:coarse)').matches
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  const options = new URLSearchParams(location.search)
  const maps = loadMaps()
  // The coast is optional: without public/geo the game is the open sea as before.
  const geo = loadIndex().catch((error: unknown) => {
    console.warn('Geographic data unavailable, open sea only.', error)
    return null
  })
  const sound = new StormAudio()
  const world = worldUniforms(await maps)
  const haze = Number(options.get('haze'))
  world.uHaze.value = haze > 0 ? haze : 1
  // Weather and time of day (features.md §6): default a sunny afternoon.
  const weather = new Weather(world, haze > 0 ? haze : null)
  const chosen = initialWeather(options)
  weather.set(chosen.preset, chosen.time, true)
  const weatherSelect = document.getElementById('weather') as HTMLSelectElement
  const timeSelect = document.getElementById('time') as HTMLSelectElement
  for (const [key, p] of Object.entries(presets)) {
    const option = document.createElement('option')
    option.value = key
    option.textContent = p.name
    weatherSelect.append(option)
  }
  for (const [key, t] of Object.entries(times)) {
    const option = document.createElement('option')
    option.value = key
    option.textContent = t.name
    timeSelect.append(option)
  }
  weatherSelect.value = weather.preset
  timeSelect.value = weather.time
  const weatherDetail = document.getElementById('weather-detail')!
  weatherDetail.textContent = presets[weather.preset].description
  // Grey out the presets that make no sense at the chosen time of day.
  const refreshWeatherOptions = () => {
    for (const option of weatherSelect.options) option.disabled = !allowed(option.value, timeSelect.value)
  }
  refreshWeatherOptions()
  const changeWeather = () => {
    refreshWeatherOptions()
    weatherSelect.value = reconcile(weatherSelect.value, timeSelect.value)
    weather.set(weatherSelect.value, timeSelect.value)
    saveWeather(weather.preset, weather.time)
    weatherDetail.textContent = presets[weather.preset].description
    notify(`${presets[weather.preset].name} · ${times[weather.time].name}`)
  }
  weatherSelect.addEventListener('change', changeWeather)
  timeSelect.addEventListener('change', changeWeather)
  const ocean = new Ocean(renderer, world, hdr, compact)
  const depth = new Depth(world, hdr, compact)
  const vessel = new Vessel()
  const boat = makeBoat(world)
  const spray = new Spray(world, compact)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const flashes = !reduced && options.get('lightning') !== 'off'
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const storm = new Lightning(world, flashes, seed ^ 0x243f6a88)
  const events = new Encounters(ocean.sea.rogue, seed, initialEncounters(options))
  const camera = new Chase()
  const post = new Lens(renderer, world, hdr)
  const controls = new Controls(canvas, camera, sound, storm, events.enabled)
  const scene = new Scene()
  const sky = makeSky(world)
  const rainMesh = rain(world, compact)
  scene.add(ocean.mesh, boat.group, spray.group, storm.mesh, rainMesh)
  const applyWeather = (dt: number) => {
    weather.update(dt)
    ocean.sea.weather = weather.current.sea
    rainMesh.visible = weather.rain
    storm.allowed = weather.lightning
    post.exposure = weather.current.exposure
    sound.wind = 0.25 + 0.75 * weather.current.sea
    sound.rainLevel = weather.rain ? 1 : 0
  }
  applyWeather(0)

  // Stage 3: terrain, the far pass and the shore field (features.md §5, §7 A, §7 E).
  const index = await geo
  let terrain: Terrain | null = null
  let shore: ShoreField | null = null
  let buildings: Buildings | null = null
  let roads: Roads | null = null
  let people: People | null = null
  let collider: Collider | null = null
  let navigator: Navigator | null = null
  let buoys: Buoys | null = null
  let hud: Hud | null = null
  let fleet: Fleet | null = null
  let wildlife: Wildlife | null = null
  let bigMap: BigMap | null = null
  // Meshes that wait for terrain heights before they can be placed.
  const pending: { ready: () => boolean; build: () => void }[] = []
  let farPass: { scene: Scene; camera: PerspectiveCamera } | undefined
  let route: Route | null = null
  // True while the mooring lines hold the hull at the berth (set below).
  let moored = false
  if (index) {
    terrain = new Terrain(world, index, compact)
    const farScene = new Scene()
    farScene.add(sky, terrain.far, ocean.farMesh)
    scene.add(terrain.near)
    farPass = { scene: farScene, camera: new PerspectiveCamera() }
    ;[shore, route] = await Promise.all([
      ShoreField.load(index),
      index.route ? fetchJson<Route>(index.route).catch(() => null) : null,
    ])
    world.uShore.value = shore.texture
    world.uShoreRect.value.copy(shore.rect)
    const field = shore
    ocean.sea.shore = (x, z) => field.sample(x, z)

    // Stage 4: built structures and collisions (features.md §3, §7 B-D).
    const [harbour, boats, rotonde, cover, basin] = await Promise.all([
      loadHarbour(index).catch(() => null),
      loadBoats(index).catch(() => null),
      loadRotonde(index).catch(() => null),
      loadCover(index).catch(() => null),
      index.basin ? Field.load(index.basin).catch(() => null) : null,
    ])
    world.uCover.value = cover
    const material = structureMaterial(world)
    const built = terrain
    buildings = new Buildings(index, built, material, { generated: options.get('generated') !== 'off' })
    scene.add(buildings.group)
    // Roads as ribbons on the terrain (OSM centre lines, features.md §3).
    roads = new Roads(index, built, material)
    scene.add(roads.group)
    collider = new Collider(basin, shore)
    if (harbour) {
      // Port buildings need the terrain under the quay: build once it is loaded.
      pending.push({
        ready: () => built.height(0, 0) !== null,
        build: () => scene.add(buildHarbour(harbour, material, built)),
      })
    }
    if (boats) {
      const col = collider
      for (const b of boats.moored) {
        const dx = Math.sin(b.h) * b.len * 0.5,
          dz = -Math.cos(b.h) * b.len * 0.5
        col.capsules.push({ ax: b.x - dx, az: b.z - dz, bx: b.x + dx, bz: b.z + dz, r: 1.7 })
      }
      // Sister ships and inflatables ride their own swell; the wooden boats
      // in between go into the batched structure mesh with the beached ones.
      fleet = new Fleet(boats.moored, fleetMaterial(world))
      scene.add(fleet.group)
      const wooden = { ...boats, moored: boats.moored.filter((b) => b.len >= ZODIAC_MAX && b.len < SISTER_MIN) }
      pending.push({
        ready: () => boats.beached.every((b) => built.height(b.x, b.z) !== null),
        build: () => scene.add(buildBoats(wooden, material, (x, z) => built.height(x, z) ?? 0)),
      })
    }
    // Sea life by depth (features.md §7 F): dolphins near the coast, whales
    // and the rest out in deep water.
    if (options.get('wildlife') !== 'off') {
      wildlife = new Wildlife(fleetMaterial(world), seed ^ 0x9e3779b9)
      wildlife.onSighting = (name) => notify(`${name}!`, 3000)
      scene.add(wildlife.group)
    }
    if (rotonde) {
      // The pier starts on the sand: wait for the beach height at its root.
      const pier = rotonde
      pending.push({
        ready: () => built.height(pier.root[0], pier.root[1]) !== null,
        build: () => {
          scene.add(buildRotonde(pier, material, (x, z) => built.height(x, z)))
          const frame = pierFrame(pier, (x, z) => built.height(x, z))
          people = new People(material, { length: frame.L, width: frame.W, heading: frame.heading, at: (s, t) => frame.at(s, t) }, 14, seed ^ 0x5bd1e995)
          scene.add(people.group)
        },
      })
      const [ex, ez] = pierEnd(rotonde)
      collider.capsules.push({ ax: rotonde.root[0], az: rotonde.root[1], bx: ex, bz: ez, r: rotonde.deck_width_m / 2 + 0.6 })
    }
    // Stage 5: route, buoys, HUD, autopilot (features.md §8).
    if (route && Object.keys(route.legs).length) {
      navigator = new Navigator(route, index)
      buoys = new Buoys(route, material)
      scene.add(buoys.group)
      hud = new Hud(index, route, shore)
      const nav = navigator
      const select = document.getElementById('destination') as HTMLSelectElement
      for (const leg of nav.legs) {
        const option = document.createElement('option')
        option.value = leg.key
        option.textContent = leg.name
        select.append(option)
      }
      const wanted = options.get('to')
      if (wanted && nav.legs.some((l) => l.key === wanted)) nav.select(wanted)
      select.value = nav.leg.key
      select.addEventListener('change', () => {
        nav.select(select.value)
        notify(`Destination: ${nav.leg.name}`)
      })
      document.getElementById('destination-row')!.hidden = false
      const autoSwitch = document.getElementById('autopilot') as HTMLInputElement
      const setAuto = (on: boolean, say = true) => {
        nav.autopilot = on
        autoSwitch.checked = on
        if (on) moored = false
        if (say) notify(on ? 'Autopilot on' : 'Autopilot off')
      }
      autoSwitch.addEventListener('change', () => setAuto(autoSwitch.checked))
      window.addEventListener('keydown', (event) => {
        if (event.code === 'KeyP' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) setAuto(!nav.autopilot)
      })
      document.getElementById('autopilot-row')!.hidden = false
      if (options.get('autopilot') === 'on') setAuto(true, false)
      // The chart: click the minimap or press M.
      const chart = new BigMap(index, route, shore, hud.map)
      bigMap = chart
      chart.onSelectLeg = (name) => {
        nav.select(slug(name))
        select.value = nav.leg.key
        notify(`Destination: ${nav.leg.name}`)
      }
      hud.onMapClick = () => chart.toggle(vessel.position.x, vessel.position.z, vessel.heading, nav.leg.name)
      window.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
        if (event.code === 'KeyM') chart.toggle(vessel.position.x, vessel.position.z, vessel.heading, nav.leg.name)
        else if (event.code === 'Escape' && chart.open) chart.close()
      })
    }
  } else {
    scene.add(sky)
  }

  function resize() {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight)
    const scale = Math.min(devicePixelRatio, Math.sqrt((compact ? 1.31e6 : 2.53e6) / (w * h)))
    post.resize(Math.round(w * scale), Math.round(h * scale))
    camera.resize(w / h)
  }
  window.addEventListener('resize', resize)
  resize()
  const startTime = 2.3
  let time = startTime
  let last = 0
  // Start moored in the Béni Khiar basin, pointing down the harbour exit
  // (features.md §7 D). The lines hold the boat until the first throttle input.
  const exit = route?.harbour_exit ?? []
  const berth = { x: -57, z: -9.12, heading: 0 }
  if (route?.spawn && exit.length > 1) {
    const [x, z] = route.spawn
    const ahead = exit.find(([ex, ez]) => Math.hypot(ex - x, ez - z) > 2) ?? exit[exit.length - 1]
    berth.x = x
    berth.z = z
    berth.heading = Math.atan2(ahead[0] - x, -(ahead[1] - z))
    moored = !navigator?.autopilot // ?autopilot=on casts off at once
    vessel.moor()
  }
  vessel.position.set(berth.x, 0, berth.z)
  vessel.heading = berth.heading
  // Carry on from where the last session ended unless ?reset asks for the berth.
  const resumed = options.has('reset') ? null : loadPosition()
  if (resumed) {
    vessel.position.set(resumed.x, 0, resumed.z)
    vessel.heading = resumed.heading
    moored = false
  }
  let lastSave = 0
  let lastChart = 0
  let posedNotice = false
  let lastContactNotice = -10
  // Engine boost (+200 hp, about half again the power): Settings switch, key B,
  // ?boost=on, remembered. The hull physics is untouched beyond the power term.
  const boostSelect = document.getElementById('boost') as HTMLSelectElement | null
  const boostDetail = document.getElementById('boost-detail')
  const boostBadge = document.getElementById('hud-boost')
  const boostKey = 'storm-passage.boost'
  let boost: BoostLevel = boostLevels[0]
  if (boostSelect) {
    for (const level of boostLevels) {
      const option = document.createElement('option')
      option.value = level.key
      option.textContent = level.name
      boostSelect.append(option)
    }
  }
  const setBoost = (level: BoostLevel, say = true) => {
    boost = level
    vessel.setStage(level)
    if (boostSelect) boostSelect.value = level.key
    if (boostDetail) boostDetail.textContent = `${level.setupName} · ${level.blurb}`
    if (boostBadge) {
      boostBadge.textContent = level.badge
      boostBadge.hidden = !level.badge
    }
    try {
      localStorage.setItem(boostKey, level.key)
    } catch {
      // storage blocked
    }
    if (say) notify(`${level.name}: ${level.setupName}`)
  }
  boostSelect?.addEventListener('change', () => setBoost(boostByKey(boostSelect.value)))
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyB' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) setBoost(nextBoost(boost))
  })
  {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(boostKey)
    } catch {
      // storage blocked
    }
    setBoost(boostByKey(options.get('boost') ?? saved), false)
  }
  const autoHelm = { thrust: 0, turn: 0 }
  // Camera, spray, speed lines and notices driven by the drivetrain state.
  let lastPhase = vessel.launch.phase
  let hotNotice = false
  let dryNotice = false
  const driveEffects = (dt: number) => {
    const l = vessel.launch
    const kn = vessel.knots
    if (l.phase !== lastPhase) {
      lastPhase = l.phase
      if (l.phase === 'arming') notify('Launch armed: hold… release to fire', 2500)
      else if (l.phase === 'ignite') notify('IGNITION', 1500)
      else if (l.phase === 'failed') notify('Launch failed' + (l.spin !== 0 ? ': spun out' : ''), 2000)
      else if (l.phase === 'liftoff') notify('Lift-off', 1200)
    }
    if (vessel.heat.overheated !== hotNotice) {
      hotNotice = vessel.heat.overheated
      notify(hotNotice ? 'Engines overheating: throttle back' : 'Engines cool', 2500)
    }
    if ((vessel.fuelL <= 0) !== dryNotice) {
      dryNotice = vessel.fuelL <= 0
      if (dryNotice) notify('Out of fuel: drift back to the berth to refuel', 4000)
    }
    const arming = l.phase === 'arming' ? Math.min(1, l.t / drive.launchArmMinS) : 0
    const liftoff = l.phase === 'liftoff' ? 1 - l.t / drive.liftoffMaxS : 0
    camera.fovTarget = vessel.plane * 6 * Math.min(1, kn / 40) + (l.phase === 'ignite' ? 4 : 0) + liftoff * 8 - arming * 3
    camera.shake = Math.max(
      arming * 0.3,
      l.phase === 'ignite' ? 0.7 : 0,
      liftoff * 0.9,
      vessel.slam * 0.4 * vessel.plane,
      vessel.heat.overheated ? 0.12 : 0,
    )
    post.rush.value = Math.max(liftoff * 0.9, l.phase === 'ignite' ? 0.4 : 0, 0.18 * vessel.plane * Math.max(0, (kn - 45) / 25))
    const plume = vessel.plane * Math.min(1, Math.max(0, (kn - 14) / 26)) * (vessel.stage.hull === 'stock' ? 0.35 : 1)
    spray.rooster(vessel, time, dt, Math.max(plume, l.phase === 'ignite' ? 0.8 : 0, arming * 0.5), vessel.stage.list.length)
  }
  // Enter the scene already under way. Integrate the actual hull and spray
  // through the preceding trough so there is no burst of particles at startup.
  events.update(0, vessel.position)
  for (let i = 6; i > 0; i--) ocean.sea.update(startTime - 0.6 - i * 0.18, 0.18)
  for (let i = 11; i >= 0; i--) {
    const t = startTime - i * 0.05
    ocean.sea.update(t, 0.05)
    vessel.step(0.05, ocean.sea, controls.helm)
    camera.update(vessel, ocean.sea, 0.05)
    spray.update(vessel, ocean.sea, camera.camera.position, t, 0.05)
  }
  function tick(ms: number) {
    const first = last === 0
    const delta = first ? 1 / 60 : Math.max(0, Math.min(0.067, (ms - last) * 0.001))
    last = ms
    if (first || controls.needsDraw) {
      const dt = controls.paused ? 0 : delta
      const changed = controls.encounters !== events.enabled
      if (first || dt > 0 || changed) {
        time += dt
        world.uTime.value = time
        const hadWave = ocean.sea.rogue.amplitude > 0
        if (changed) events.setEnabled(controls.encounters)
        const deep = !shore || shore.depth.sample(vessel.position.x, vessel.position.z) > DEEP_WATER
        applyWeather(dt)
        events.update(time - startTime, vessel.position, deep, weather.heavy)
        if (changed && (hadWave || ocean.sea.rogue.amplitude > 0)) spray.resetSurface()
        if (first || dt > 0) {
          ocean.sea.update(time, dt)
          let helm = controls.sample()
          if (moored && helm.thrust !== 0) moored = false
          if (navigator) {
            navigator.update(vessel.position.x, vessel.position.z)
            if (navigator.autopilot) {
              if (helm.thrust !== 0 || helm.turn !== 0) {
                navigator.autopilot = false
                ;(document.getElementById('autopilot') as HTMLInputElement).checked = false
                notify('Autopilot off: helm taken')
              } else {
                helm = navigator.steer(vessel.position.x, vessel.position.z, vessel.heading, vessel.speed, autoHelm)
                const posed = navigator.posed(vessel.position.x, vessel.position.z, vessel.heading)
                if (posed && !posedNotice) notify(`Arrived: ${navigator.leg.name.split('→')[1]?.trim() ?? ''} ahead`, 4000)
                posedNotice = posed
              }
            }
          }
          // Drivetrain inputs (features.md §8): the sea state gates planing
          // and the berth refuels. The hull advances in sub-steps short enough
          // that nothing passes through a collider at speed.
          vessel.waveHeightM = weather.current.sea * weather.current.sea * drive.stormWaveHeightM * (1 + 0.5 * ocean.sea.surge)
          vessel.refuelling = moored
          const subSteps = Math.min(8, Math.max(1, Math.ceil((Math.abs(vessel.speed) * dt) / drive.maxStepM)))
          for (let i = 0; i < subSteps; i++) {
            vessel.step(dt / subSteps, ocean.sea, helm)
            if (moored) {
              vessel.position.x = berth.x
              vessel.position.z = berth.z
              vessel.heading = berth.heading
            } else if (collider) {
              const result = collider.resolve(vessel, dt / subSteps)
              if ((result.hit > 0.05 && collider.contact > 0.3) || result.grounded) {
                if (time - lastContactNotice > 4) {
                  lastContactNotice = time
                  notify(result.grounded ? 'Shallow water: aground' : 'Hull contact', 1500)
                }
              }
            }
          }
          driveEffects(dt)
        } else {
          // Rebase a paused hull without advancing the clock or helm.
          vessel.followWave(ocean.sea)
        }
        if (time - lastSave > 2 && !moored) {
          lastSave = time
          savePosition(vessel.position.x, vessel.position.z, vessel.heading)
        }
        boat.update(vessel, time, renderer)
        placeLights(world, vessel)
        ocean.upload(renderer, vessel, time)
        world.uStorm.value = ocean.sea.surge
      }
      camera.update(vessel, ocean.sea, delta)
      terrain?.update(camera.camera.position)
      buildings?.update(camera.camera.position)
      roads?.update(camera.camera.position)
      if (people && dt > 0) people.update(time, dt)
      buoys?.update(camera.camera.position, ocean.sea, time)
      fleet?.update(time, weather.current.sea)
      if (wildlife && dt > 0) {
        const depthHere = shore ? shore.depth.sample(vessel.position.x, vessel.position.z) : 60
        wildlife.update(time, dt, vessel.position.x, vessel.position.z, vessel.heading, depthHere, ocean.sea, spray)
      }
      if (bigMap?.open && navigator && time - lastChart > 0.5) {
        lastChart = time
        bigMap.refresh(vessel.position.x, vessel.position.z, vessel.heading, navigator.leg.name)
      }
      hud?.update(vessel, navigator, time)
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].ready()) pending.splice(i, 1)[0].build()
      }
      const thunder = storm.update(
        time - startTime,
        camera.camera.position,
        vessel.position,
        events.enabled,
      )
      if (dt > 0) {
        spray.update(vessel, ocean.sea, camera.camera.position, time, dt)
        sound.update(
          time,
          vessel,
          ocean.sea.surge,
          thunder,
          camera.camera,
          storm.mesh.position,
          events,
          storm.pressure,
        )
      }
      depth.render(renderer, camera.camera, events, storm.reveal)
      if (farPass) {
        const far = farPass.camera,
          near = camera.camera
        far.position.copy(near.position)
        far.quaternion.copy(near.quaternion)
        far.fov = near.fov
        far.aspect = near.aspect
        far.near = 700
        far.far = 90000
        far.updateProjectionMatrix()
      }
      post.render(scene, camera.camera, dt, farPass)
    }
    requestAnimationFrame(tick)
  }
  // Debug handle for scripted checks (window.__sp in the console).
  Object.assign(window as object, { __sp: { terrain, weather, world, vessel, camera, scene, farPass, renderer, shore, buildings, collider, wildlife, bigMap, navigator } })
  requestAnimationFrame((ms) => {
    try {
      tick(ms)
      reveal()
    } catch (error) {
      showError(error)
    }
  })
}
launch().catch(showError)

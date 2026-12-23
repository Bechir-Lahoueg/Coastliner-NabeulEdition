import { Vector3 } from 'three'
import type { World } from '../render/world.ts'
import { clamp, damp, smooth } from '../core/math.ts'

// Weather presets and time of day (features.md §6). Every preset is a set of
// targets for the shared uniforms; the current values ease towards them over
// a few seconds. "Heavy storm" is the original look of the game: with it the
// new uniforms sit at their neutral values and every shader produces exactly
// what it did before. The numbers below are starting values to tune by eye.

export interface Preset {
  name: string
  clear: number // 0 storm sky and light, 1 clear sky and sunlight
  haze: number // fog density multiplier (1 = the storm's)
  sea: number // wave height multiplier (1 = the storm's sea)
  rain: boolean
  lightning: boolean
  sky: [number, number, number] // zenith colour at noon
  horizon: [number, number, number] // horizon / mist colour at noon
  cloud: number // 0 clear … 1 full cloud deck (dims the sun, flattens the light)
  exposure: number
  description: string
}

export const presets: Record<string, Preset> = {
  clear: {
    name: 'Sunny / clear',
    clear: 1,
    haze: 0.07,
    sea: 0.38,
    rain: false,
    lightning: false,
    sky: [0.1, 0.3, 0.82],
    horizon: [0.56, 0.7, 0.88],
    cloud: 0.12,
    exposure: 0.42,
    description: 'Blue sky, light sea (Beaufort 1–3)',
  },
  fair: {
    name: 'Fair',
    clear: 0.9,
    haze: 0.16,
    sea: 0.48,
    rain: false,
    lightning: false,
    sky: [0.18, 0.4, 0.84],
    horizon: [0.62, 0.72, 0.87],
    cloud: 0.38,
    exposure: 0.46,
    description: 'Scattered cloud (Beaufort 3–4)',
  },
  overcast: {
    name: 'Overcast',
    clear: 0.75,
    haze: 0.3,
    sea: 0.5,
    rain: false,
    lightning: false,
    sky: [0.5, 0.54, 0.6],
    horizon: [0.66, 0.68, 0.72],
    cloud: 0.9,
    exposure: 0.62,
    description: 'Grey cloud deck (Beaufort 3–5)',
  },
  haze: {
    name: 'Haze / sirocco',
    clear: 0.95,
    haze: 0.9,
    sea: 0.36,
    rain: false,
    lightning: false,
    sky: [0.55, 0.52, 0.5],
    horizon: [0.78, 0.68, 0.52],
    cloud: 0.2,
    exposure: 0.55,
    description: 'Warm dust haze, reduced visibility',
  },
  fog: {
    name: 'Fog',
    clear: 0.8,
    haze: 4,
    sea: 0.15,
    rain: false,
    lightning: false,
    sky: [0.6, 0.62, 0.66],
    horizon: [0.7, 0.71, 0.73],
    cloud: 1,
    exposure: 0.7,
    description: 'Low cloud on the sea, a few hundred metres of visibility',
  },
  drizzle: {
    name: 'Light rain',
    clear: 0.6,
    haze: 0.6,
    sea: 0.4,
    rain: true,
    lightning: false,
    sky: [0.42, 0.46, 0.52],
    horizon: [0.55, 0.58, 0.62],
    cloud: 1,
    exposure: 0.75,
    description: 'Grey, drizzle (Beaufort 3–4)',
  },
  rain: {
    name: 'Rain',
    clear: 0.35,
    haze: 0.8,
    sea: 0.6,
    rain: true,
    lightning: false,
    sky: [0.3, 0.33, 0.38],
    horizon: [0.42, 0.45, 0.5],
    cloud: 1,
    exposure: 0.85,
    description: 'Dark cloud, steady rain (Beaufort 4–6)',
  },
  thunder: {
    name: 'Thunderstorm',
    clear: 0.15,
    haze: 0.9,
    sea: 0.75,
    rain: true,
    lightning: true,
    sky: [0.2, 0.23, 0.28],
    horizon: [0.3, 0.33, 0.38],
    cloud: 1,
    exposure: 0.95,
    description: 'Broken cells, showers, occasional lightning (Beaufort 5–7)',
  },
  stars: {
    name: 'Clear night',
    clear: 1,
    haze: 0.09,
    sea: 0.3,
    rain: false,
    lightning: false,
    sky: [0.1, 0.3, 0.82],
    horizon: [0.56, 0.7, 0.88],
    cloud: 0.06,
    exposure: 0.55,
    description: 'Clear, calm night (Beaufort 2–3)',
  },
  apocalypse: {
    // The sky of the cinematic (environment/apocalypse.ts): a storm past the
    // heaviest, bruised and red-lit; the script spins it into the hurricane.
    name: 'Apocalypse',
    clear: 0,
    haze: 1.25,
    sea: 1,
    rain: true,
    lightning: true,
    sky: [0.07, 0.04, 0.05],
    horizon: [0.26, 0.08, 0.04],
    cloud: 1,
    exposure: 1.05,
    description: 'The absolute disaster: a 30 s warning, then 40 s of chaos you will not survive',
  },
  storm: {
    name: 'Heavy storm',
    clear: 0,
    haze: 1,
    sea: 1,
    rain: true,
    lightning: true,
    sky: [0.1, 0.13, 0.18],
    horizon: [0.036, 0.06, 0.096],
    cloud: 1,
    exposure: 1,
    description: 'The original storm: rogue waves possible',
  },
}

// Clock times (Tunisia, UTC+1) for a mid-July day at Nabeul.
export const times: Record<string, { name: string; hour: number }> = {
  dawn: { name: 'Dawn', hour: 5.6 },
  morning: { name: 'Morning', hour: 9 },
  noon: { name: 'Noon', hour: 12.75 },
  afternoon: { name: 'Afternoon', hour: 16.5 },
  sunset: { name: 'Sunset', hour: 19.1 },
  night: { name: 'Night', hour: 23 },
}

// Which presets make sense at which time of day (features.md §6): the sunny
// presets need the sun, a clear night is its own preset, and sea fog burns off
// before noon on a July day.
const DAY_ONLY = new Set(['clear', 'fair', 'haze'])
const NIGHT_ONLY = new Set(['stars'])
const FOG_TIMES = new Set(['dawn', 'morning', 'night'])
export function allowed(preset: string, time: string) {
  if (!presets[preset] || !times[time]) return false
  if (time === 'night') return !DAY_ONLY.has(preset)
  if (NIGHT_ONLY.has(preset)) return false
  if (preset === 'fog') return FOG_TIMES.has(time)
  return true
}
// The nearest sensible preset when a combination is not allowed.
export function reconcile(preset: string, time: string) {
  if (allowed(preset, time)) return preset
  if (time === 'night' && DAY_ONLY.has(preset)) return 'stars'
  if (NIGHT_ONLY.has(preset)) return 'clear'
  if (preset === 'fog') return 'haze'
  return DEFAULT_WEATHER
}

export const DEFAULT_WEATHER = 'clear'
export const DEFAULT_TIME = 'afternoon'

const LAT = (36.45 * Math.PI) / 180
const LON = 10.8
const DAY_OF_YEAR = 196 // 15 July

// Sun direction in the game frame (x east, y up, z south) and elevation in
// radians, from the standard declination / hour-angle formulas.
export function sunAt(hour: number) {
  const declination = ((23.44 * Math.PI) / 180) * Math.sin(((2 * Math.PI) / 365) * (DAY_OF_YEAR - 81))
  const solarTime = hour - 1 + LON / 15 // clock → local solar time
  const H = ((solarTime - 12) * 15 * Math.PI) / 180
  const sinEl = Math.sin(LAT) * Math.sin(declination) + Math.cos(LAT) * Math.cos(declination) * Math.cos(H)
  const elevation = Math.asin(clamp(sinEl, -1, 1))
  const azimuth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(LAT) - Math.tan(declination) * Math.cos(LAT)) + Math.PI
  const cosEl = Math.cos(elevation)
  const direction = new Vector3(Math.sin(azimuth) * cosEl, Math.sin(elevation), -Math.cos(azimuth) * cosEl)
  return { direction, elevation, azimuth }
}

interface Targets {
  clear: number
  haze: number
  sea: number
  exposure: number
  cloud: number
  light: Vector3
  sunColor: Vector3
  sky: Vector3
  horizon: Vector3
  ambient: Vector3
}

export class Weather {
  preset = DEFAULT_WEATHER
  time = DEFAULT_TIME
  readonly target: Targets = {
    clear: 0,
    haze: 1,
    sea: 1,
    exposure: 1,
    cloud: 1,
    light: new Vector3(-0.18, 0.21, -1).normalize(),
    sunColor: new Vector3(),
    sky: new Vector3(),
    horizon: new Vector3(),
    ambient: new Vector3(),
  }
  readonly current: Targets = {
    clear: 0,
    haze: 1,
    sea: 1,
    exposure: 1,
    cloud: 1,
    light: new Vector3(-0.18, 0.21, -1).normalize(),
    sunColor: new Vector3(),
    sky: new Vector3(),
    horizon: new Vector3(),
    ambient: new Vector3(),
  }
  rain = true
  lightning = true
  private readonly stormLight = new Vector3(-0.18, 0.21, -1).normalize()
  private settled = false

  private readonly world: World
  private readonly hazeOverride: number | null

  constructor(world: World, hazeOverride: number | null) {
    this.world = world
    this.hazeOverride = hazeOverride
  }

  get heavy() {
    return this.preset === 'storm' || this.preset === 'apocalypse'
  }

  set(preset: string, time: string, immediate = false) {
    if (presets[preset]) this.preset = preset
    if (times[time]) this.time = time
    this.compute()
    if (immediate || !this.settled) {
      this.snap()
      this.settled = true
    }
  }

  private compute() {
    const p = presets[this.preset]
    const t = this.target
    const sun = sunAt(times[this.time].hour)
    const el = sun.elevation
    const day = smooth(-0.12, 0.06, el) // 0 night … 1 full day; full while the sun is up, so dawn and sunset keep their colour
    const low = 1 - smooth(0.05, 0.45, el) // warm colour cast near the horizon
    t.clear = p.clear
    t.haze = this.hazeOverride ?? p.haze
    t.sea = p.sea
    t.cloud = p.cloud
    this.rain = p.rain
    this.lightning = p.lightning
    // Sun: direct light fades under cloud and below the horizon. At night a
    // dim, cool moon stands in from the south.
    const direct = (1 - 0.85 * p.cloud) * day
    t.sunColor.set(1.0, 0.93 - 0.3 * low, 0.84 - 0.55 * low).multiplyScalar(1.7 * direct)
    if (el > 0.02) t.light.copy(sun.direction)
    else t.light.set(0.3, 0.5, 0.8).normalize()
    t.light.lerp(this.stormLight, 1 - p.clear).normalize()
    const night = new Vector3(0.02, 0.03, 0.06)
    t.sky.set(...p.sky).lerp(new Vector3(p.sky[0] * 1.2 + 0.08 * low, p.sky[1] * 0.85, p.sky[2] * 0.68), low * (1 - p.cloud)).lerp(night, 1 - day)
    t.horizon.set(...p.horizon).lerp(new Vector3(1.0, 0.52, 0.24), low * 0.8 * (1 - 0.7 * p.cloud)).lerp(night.clone().multiplyScalar(1.4), 1 - day)
    t.ambient.copy(t.sky).lerp(t.horizon, 0.5).multiplyScalar(0.55 + 0.25 * p.cloud).lerp(night.clone().multiplyScalar(1.6), 1 - day)
    t.exposure = p.exposure * (1 + 0.6 * (1 - day))
  }

  private snap() {
    const c = this.current,
      t = this.target
    c.clear = t.clear
    c.haze = t.haze
    c.sea = t.sea
    c.exposure = t.exposure
    c.cloud = t.cloud
    c.light.copy(t.light)
    c.sunColor.copy(t.sunColor)
    c.sky.copy(t.sky)
    c.horizon.copy(t.horizon)
    c.ambient.copy(t.ambient)
    this.apply()
  }

  update(dt: number) {
    const c = this.current,
      t = this.target
    const k = 1 - Math.exp(-dt * 0.9)
    c.clear = damp(c.clear, t.clear, 0.9, dt)
    c.haze = damp(c.haze, t.haze, 0.9, dt)
    c.sea = damp(c.sea, t.sea, 0.5, dt)
    c.exposure = damp(c.exposure, t.exposure, 0.9, dt)
    c.cloud = damp(c.cloud, t.cloud, 0.5, dt)
    c.light.lerp(t.light, k).normalize()
    c.sunColor.lerp(t.sunColor, k)
    c.sky.lerp(t.sky, k)
    c.horizon.lerp(t.horizon, k)
    c.ambient.lerp(t.ambient, k)
    this.apply()
  }

  private apply() {
    const w = this.world,
      c = this.current
    w.uClear.value = c.clear
    w.uCloud.value = c.cloud
    w.uStars.value = this.preset === 'stars' ? 1 : 0
    w.uHaze.value = c.haze
    w.uLight.value.copy(c.light)
    w.uSunColor.value.copy(c.sunColor)
    w.uSkyTint.value.copy(c.sky)
    w.uHorizon.value.copy(c.horizon)
    w.uAmbient.value.copy(c.ambient)
  }
}

const weatherKey = 'storm-passage.weather'
const timeKey = 'storm-passage.time'

export function initialWeather(options: URLSearchParams) {
  const pick = (param: string, key: string, table: Record<string, unknown>, fallback: string) => {
    const fromUrl = options.get(param)
    if (fromUrl && table[fromUrl]) return fromUrl
    try {
      const saved = localStorage.getItem(key)
      if (saved && table[saved]) return saved
    } catch {
      // storage blocked
    }
    return fallback
  }
  const time = pick('time', timeKey, times, DEFAULT_TIME)
  return { preset: reconcile(pick('weather', weatherKey, presets, DEFAULT_WEATHER), time), time }
}

export function saveWeather(preset: string, time: string) {
  try {
    localStorage.setItem(weatherKey, preset)
    localStorage.setItem(timeKey, time)
  } catch {
    // storage blocked
  }
}

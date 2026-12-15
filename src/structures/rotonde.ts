import { Mesh, type ShaderMaterial } from 'three'
import { fetchJson, type GeoIndex } from '../geo/data.ts'
import { Builder } from './builder.ts'
import { palette } from './palette.ts'

// Parameters of the Es-Sqala pier at La Rotonde as exported from
// data/custom/rotonde-pier.json (tools/geo/structures.py resolves the unknown
// values and lists them under `assumed`). Everything here is provisional
// (tier 4/5) until the owner confirms the root, bearing and length.
export interface RotondeData {
  name: string
  status: string
  root: [number, number]
  shore_root?: [number, number]
  root_setback_m?: number
  end_platform_m?: number
  bearing_deg: number
  length_m: number
  deck_width_m: number
  deck_height_m: number
  pillar_diameter_m: number
  pillar_bay_m: number
  pillars_per_row: number
  railing_height_m: number
  root_rock_mound: boolean
  la_rotonde: [number, number]
  assumed: Record<string, string | null>
}

export async function loadRotonde(index: GeoIndex) {
  if (!index.rotonde) return null
  return fetchJson<RotondeData>(index.rotonde)
}

export function pierEnd(data: RotondeData): [number, number] {
  const a = (data.bearing_deg * Math.PI) / 180
  // Bearing clockwise from north; north is -z.
  return [data.root[0] + Math.sin(a) * data.length_m, data.root[1] - Math.cos(a) * data.length_m]
}

// The deck frame: s along the pier from the deck root (which may be on the
// sand), t across. The deck starts at the beach level and reaches the sea
// deck height at the shoreline root, then runs level to the end platform.
export function pierFrame(data: RotondeData, ground: ((x: number, z: number) => number | null) | null) {
  const a = (data.bearing_deg * Math.PI) / 180
  const dx = Math.sin(a),
    dz = -Math.cos(a)
  const nx = -dz,
    nz = dx
  const heading = Math.atan2(dx, -dz)
  const [rx, rz] = data.root
  const L = data.length_m
  const setback = data.root_setback_m ?? 0
  const deck = data.deck_height_m
  const sand = ground ? ground(rx, rz) : null
  const rootY = Math.max(deck, (sand ?? deck - 0.4) + 0.25)
  const level = (s: number) => (setback > 0 && s < setback ? rootY + (deck - rootY) * (s / setback) : deck)
  const at = (s: number, t: number, y = 0): [number, number, number] => [rx + dx * s + nx * t, level(s) + y, rz + dz * s + nz * t]
  return { dx, dz, nx, nz, heading, L, setback, deck, level, at, platform: data.end_platform_m ?? 0, W: data.deck_width_m }
}

export function buildRotonde(data: RotondeData, material: ShaderMaterial, ground: ((x: number, z: number) => number | null) | null = null) {
  const b = new Builder()
  const f = pierFrame(data, ground)
  const { heading, L, W, deck, at, setback, platform } = f
  const [rx, rz] = data.root
  const rail = data.railing_height_m
  const pw = platform > 0 ? W * 1.6 : W
  // Deck: a ramp over the sand, then the level slab, then the wider end.
  const ramp = Math.min(setback, L)
  if (ramp > 0) {
    const y0 = f.level(0) - 0.2,
      y1 = f.level(ramp) - 0.2
    const p = (s: number, t: number, y: number) => {
      const [x, , z] = at(s, t)
      return [x, y, z]
    }
    for (const [yt, yb] of [[0.2, -0.2]]) {
      b.quad(p(0, -W / 2, y0 + yt), p(ramp, -W / 2, y1 + yt), p(ramp, W / 2, y1 + yt), p(0, W / 2, y0 + yt), palette.concreteTop)
      b.quad(p(0, W / 2, y0 + yb), p(ramp, W / 2, y1 + yb), p(ramp, -W / 2, y1 + yb), p(0, -W / 2, y0 + yb), palette.concrete)
      b.quad(p(0, -W / 2, y0 + yb), p(ramp, -W / 2, y1 + yb), p(ramp, -W / 2, y1 + yt), p(0, -W / 2, y0 + yt), palette.concrete)
      b.quad(p(0, W / 2, y0 + yt), p(ramp, W / 2, y1 + yt), p(ramp, W / 2, y1 + yb), p(0, W / 2, y0 + yb), palette.concrete)
    }
  }
  const flat = L - platform - ramp
  if (flat > 0) b.box(...at(ramp + flat / 2, 0, -0.2), W, 0.4, flat, heading, palette.concreteTop)
  if (platform > 0) b.box(...at(L - platform / 2, 0, -0.2), pw, 0.4, platform, heading, palette.concreteTop)
  // Pillars in pairs per bay, from the (estimated) sea bed up to the slab.
  const bays = Math.max(1, Math.round(L / data.pillar_bay_m))
  const spread = W / 2 - data.pillar_diameter_m * 0.8
  for (let k = 0; k <= bays; k++) {
    const s = Math.min(L - data.pillar_diameter_m, (k * L) / bays)
    const offsets = data.pillars_per_row === 1 ? [0] : [-spread, spread]
    const wide = s > L - platform
    for (const t of wide ? [-pw / 2 + 0.5, -spread, spread, pw / 2 - 0.5] : offsets) {
      const [px, , pz] = at(s, t)
      b.cylinder(px, pz, -3.5, f.level(s) - 0.3, data.pillar_diameter_m / 2, data.pillar_diameter_m / 2, 8, palette.concrete, false)
    }
  }
  // Railing: posts every 2.5 m on both edges, a top rail and a mid rail,
  // following the ramp.
  const postPitch = 2.5
  const posts = Math.max(1, Math.round(L / postPitch))
  const edge = (s: number) => (s > L - platform ? pw / 2 - 0.08 : W / 2 - 0.08)
  for (const side of [-1, 1]) {
    for (let k = 0; k <= posts; k++) {
      const s = (k * L) / posts
      b.box(...at(s, side * edge(s), rail / 2), 0.1, rail, 0.1, heading, palette.iron)
      if (k < posts) {
        const s1 = ((k + 1) * L) / posts
        for (const h of [rail, rail * 0.55]) {
          const [ax, ay, az] = at(s, side * edge(s), h)
          const [bx, by, bz] = at(s1, side * edge(s1), h)
          b.box((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 0.05, 0.05, Math.hypot(bx - ax, bz - az, by - ay), heading, palette.iron)
        }
      }
    }
  }
  // Rail across the end and the platform's shoulders.
  b.box(...at(L - 0.05, 0, rail), pw, 0.06, 0.06, heading, palette.iron)
  if (platform > 0) for (const side of [-1, 1]) b.box(...at(L - platform, side * (W / 2 + (pw - W) / 4), rail), (pw - W) / 2, 0.06, 0.06, heading, palette.iron)
  // Benches and lamp posts along the deck.
  for (let s = 12; s < L - 4; s += 18) {
    for (const side of [-1, 1]) {
      b.box(...at(s, side * (W / 2 - 0.5), 0.45), 0.4, 0.08, 1.8, heading, palette.wood)
      b.box(...at(s, side * (W / 2 - 0.35), 0.25), 0.08, 0.5, 1.6, heading, palette.iron)
    }
    const lx = s + 9
    if (lx < L - 2) {
      b.cylinder(at(lx, W / 2 - 0.2)[0], at(lx, W / 2 - 0.2)[2], f.level(lx), f.level(lx) + 4.2, 0.07, 0.05, 6, palette.iron)
      b.box(...at(lx, W / 2 - 0.2, 4.35), 0.5, 0.3, 0.5, heading, palette.lighthouse)
    }
  }
  if (data.root_rock_mound) {
    // Rubble at the shoreline root, under the deck.
    const [sx, sz] = data.shore_root ?? [rx, rz]
    b.cylinder(sx, sz, -1.5, Math.min(1.2, deck - 0.5), 9, 3.5, 12, palette.rubble)
  }
  const mesh = new Mesh(b.build(), material)
  mesh.matrixAutoUpdate = false
  return mesh
}

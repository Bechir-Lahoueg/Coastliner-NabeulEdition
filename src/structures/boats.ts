import { Mesh, type ShaderMaterial } from 'three'
import { fetchJson, type GeoIndex } from '../geo/data.ts'
import { Builder, hash, type Color } from './builder.ts'
import { palette } from './palette.ts'

export interface BoatSpot {
  x: number
  z: number
  h: number // game heading, 0 = -z
  len: number
}

export interface BoatsData {
  note: string
  moored: BoatSpot[]
  beached: BoatSpot[]
}

export async function loadBoats(index: GeoIndex) {
  if (!index.boats) return null
  return fetchJson<BoatsData>(index.boats)
}

// A small open fishing boat of the kind seen in the Béni Khiar and Hammamet
// photos: white hull, a coloured sheer stripe, a plank deck and, on the longer
// boats, a small wheelhouse aft. Proportions are generic (tier 4).
export function fishingBoat(b: Builder, spot: BoatSpot, y: number, stripe: Color) {
  const L = spot.len
  const B = L * 0.34
  const sn = Math.sin(spot.h),
    cs = Math.cos(spot.h)
  const world = (x: number, yy: number, z: number): [number, number, number] => [
    spot.x + cs * x - sn * z,
    y + yy,
    spot.z + sn * x + cs * z,
  ]
  const stations = 7
  const keel = -0.55 * (L / 8)
  const gunwale = 0.85 * (L / 8) + 0.25
  const ring: number[][] = [] // [z, halfWidth, sheer]
  for (let i = 0; i <= stations; i++) {
    const t = i / stations // 0 stern, 1 bow
    const z = L / 2 - t * L // bow towards -z
    const w = (B / 2) * Math.pow(Math.sin(Math.PI * (0.08 + 0.92 * t)), 0.55) * (t > 0.92 ? 0.35 : 1)
    const sheer = gunwale + 0.18 * Math.pow(Math.abs(t - 0.45) * 2, 2)
    ring.push([z, Math.max(0.08, w), sheer])
  }
  for (let i = 0; i < stations; i++) {
    const [z0, w0, s0] = ring[i],
      [z1, w1, s1] = ring[i + 1]
    const stripe0 = s0 - 0.22,
      stripe1 = s1 - 0.22
    for (const side of [1, -1]) {
      // hull side: keel to stripe
      const k0 = world(side * w0 * 0.15, keel, z0),
        k1 = world(side * w1 * 0.15, keel, z1)
      const m0 = world(side * w0, stripe0, z0),
        m1 = world(side * w1, stripe1, z1)
      const g0 = world(side * w0, s0, z0),
        g1 = world(side * w1, s1, z1)
      if (side > 0) {
        b.quad(k0, k1, m1, m0, palette.hullWhite)
        b.quad(m0, m1, g1, g0, stripe)
      } else {
        b.quad(k1, k0, m0, m1, palette.hullWhite)
        b.quad(m1, m0, g0, g1, stripe)
      }
    }
    // bottom
    b.quad(world(-w0 * 0.15, keel, z0), world(w0 * 0.15, keel, z0), world(w1 * 0.15, keel, z1), world(-w1 * 0.15, keel, z1), palette.hullWhite)
    // deck
    const d = gunwale - 0.3
    b.quad(world(-w0 * 0.92, d, z0), world(-w1 * 0.92, d, z1), world(w1 * 0.92, d, z1), world(w0 * 0.92, d, z0), palette.deck)
  }
  // transom
  const [zt, wt, st] = ring[0]
  b.quad(world(-wt, keel, zt), world(wt, keel, zt), world(wt, st, zt), world(-wt, st, zt), stripe)
  if (L > 8.5) {
    // wheelhouse aft of midships
    const h = 1.7
    b.box(...world(0, gunwale - 0.3 + h / 2, L * 0.12), B * 0.55, h, L * 0.2, spot.h, palette.hullWhite)
    b.box(...world(0, gunwale - 0.3 + h + 0.03, L * 0.12), B * 0.62, 0.06, L * 0.24, spot.h, stripe)
  } else {
    // a short mast
    b.box(...world(0, gunwale + 1.2, -L * 0.1), 0.1, 2.4, 0.1, spot.h, palette.wood)
  }
}

const stripes: Color[] = [palette.hullBlue, palette.hullBlue, palette.hullRed, [0.1, 0.45, 0.5]]

// Boats in the basin float at the (calm) water line; beached boats lie on the
// sand, slightly heeled would need the slope, so they stand level.
export function buildBoats(data: BoatsData, material: ShaderMaterial, sandLevel: (x: number, z: number) => number) {
  const b = new Builder()
  for (const spot of data.moored) fishingBoat(b, spot, 0, stripes[Math.floor(hash(spot.x, spot.z) * stripes.length)])
  for (const spot of data.beached) fishingBoat(b, spot, sandLevel(spot.x, spot.z) + 0.35, stripes[Math.floor(hash(spot.x, spot.z) * stripes.length)])
  const mesh = new Mesh(b.build(), material)
  mesh.matrixAutoUpdate = false
  return mesh
}

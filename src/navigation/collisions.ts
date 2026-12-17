import type { Field } from '../geo/data.ts'
import type { ShoreField } from '../water/shore.ts'
import type { Vessel } from '../boat/vessel.ts'
import { smooth } from '../core/math.ts'
import { hulls } from '../boat/engine-config.ts'

// Collisions and grounding (features.md §7 B, C) run after Vessel.step() and
// touch only the public position, speed and impact; the physics inside Vessel
// is unchanged. Solids are: the 4 m signed-distance field around the port
// (land, quays, piers, moles), the 40 m shore field elsewhere, and capsules
// for the Yaskala pier and the moored boats.

export interface Capsule {
  ax: number
  az: number
  bx: number
  bz: number
  r: number
}

// Hull contact probes in the boat frame (bow is -z) and their radius.
const PROBES = [
  [0, -5.3],
  [0, 0],
  [0, 5.3],
]
const HULL_RADIUS = 2.0

export function capsuleDistance(c: Capsule, x: number, z: number) {
  const vx = c.bx - c.ax,
    vz = c.bz - c.az
  const len2 = vx * vx + vz * vz || 1
  const t = Math.max(0, Math.min(1, ((x - c.ax) * vx + (z - c.az) * vz) / len2))
  return Math.hypot(x - (c.ax + vx * t), z - (c.az + vz * t)) - c.r
}

export class Collider {
  readonly capsules: Capsule[] = []
  // Ships under way (traffic.ts): rewritten every frame.
  readonly dynamic: Capsule[] = []
  contact = 0 // last contact strength 0..1, for sound and the camera

  private readonly basin: Field | null
  private readonly shore: ShoreField | null

  constructor(basin: Field | null, shore: ShoreField | null) {
    this.basin = basin
    this.shore = shore
  }

  private inBasin(x: number, z: number) {
    const b = this.basin
    if (!b) return false
    const { x0, z0, nx, nz, step } = b.meta
    return x > x0 + step && z > z0 + step && x < x0 + (nx - 2) * step && z < z0 + (nz - 2) * step
  }

  // Signed distance to the nearest solid, positive in free water.
  distance(x: number, z: number) {
    let d = Infinity
    if (this.inBasin(x, z)) d = this.basin!.sample(x, z)
    else if (this.shore) d = this.shore.shore.sample(x, z)
    for (const c of this.dynamic) d = Math.min(d, capsuleDistance(c, x, z))
    for (const c of this.capsules) {
      const vx = c.bx - c.ax,
        vz = c.bz - c.az
      const len2 = vx * vx + vz * vz || 1
      const t = Math.max(0, Math.min(1, ((x - c.ax) * vx + (z - c.az) * vz) / len2))
      const px = c.ax + vx * t,
        pz = c.az + vz * t
      d = Math.min(d, Math.hypot(x - px, z - pz) - c.r)
    }
    return d
  }

  gradient(x: number, z: number, out: [number, number]) {
    const h = 1.5
    const gx = this.distance(x + h, z) - this.distance(x - h, z)
    const gz = this.distance(x, z + h) - this.distance(x, z - h)
    const len = Math.hypot(gx, gz)
    if (len < 1e-6) {
      out[0] = 0
      out[1] = 0
    } else {
      out[0] = gx / len
      out[1] = gz / len
    }
    return out
  }

  // Depth of water under the hull: the EMODnet grid floored by the beach
  // slope near the water line (ShoreField.depthAt); 0 where unknown.
  depth(x: number, z: number) {
    return this.shore ? this.shore.depthAt(x, z) : Infinity
  }

  resolve(vessel: Vessel, dt: number) {
    const p = vessel.position
    const sn = Math.sin(vessel.heading),
      cs = Math.cos(vessel.heading)
    const grad: [number, number] = [0, 0]
    let hit = 0
    for (const [lx, lz] of PROBES) {
      const x = p.x + cs * lx - sn * lz,
        z = p.z + sn * lx + cs * lz
      const d = this.distance(x, z)
      if (d >= HULL_RADIUS) continue
      this.gradient(x, z, grad)
      const push = HULL_RADIUS - d
      p.x += grad[0] * push
      p.z += grad[1] * push
      hit = Math.max(hit, Math.min(1, push))
    }
    if (hit > 0) {
      // Scrape along the solid: lose way quickly, and the hull takes a blow
      // when it arrives fast.
      const way = Math.abs(vessel.speed)
      vessel.speed *= Math.exp(-dt * 7)
      vessel.impact = Math.max(vessel.impact, smooth(1.5, 9, way) * 0.9)
      this.contact = Math.max(this.contact, hit * smooth(0.3, 6, way))
    }
    // Grounding on charted shallows (outside the basin, where the chart has data).
    const depth = this.depth(p.x, p.z)
    let grounded = false
    const draft = (vessel.stage ? hulls[vessel.stage.hull] : hulls.stock).draftM
    if (depth > 0.05 && depth < draft && !this.inBasin(p.x, p.z)) {
      vessel.speed *= Math.exp(-dt * 2.5)
      grounded = true
    }
    this.contact *= Math.exp(-dt * 3)
    return { hit, grounded, depth }
  }
}

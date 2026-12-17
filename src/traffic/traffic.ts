import { Group, Mesh, type ShaderMaterial } from 'three'
import type { Sea } from '../water/spectrum.ts'
import type { Spray } from '../environment/spray.ts'
import type { Capsule } from '../navigation/collisions.ts'
import type { Route } from '../geo/data.ts'
import { shipGeometry, shipSpecs, type ShipKind, type ShipSpec } from './ships.ts'

// Ship traffic (features.md §7 G): other vessels under way on lanes along
// the coast, at anchor off the towns, and in and out of the Béni Khiar
// basin. They ride the sea, throw bow spray, show on the minimap and are
// solid to the player's hull (capsule chains fed to the Collider). Lanes are
// derived from the route data (tier 1 shore, tier 5 lanes: no AIS data was
// used); the ships are generic (ships.ts, tier 5).

const KNOT_MS = 0.514444
export const VISIBLE_M = 2200 // ships farther than this from the eye are not drawn or simulated in detail
export const SOLID_M = 700 // ships closer than this to the player are solid
const SPRAY_M = 520

export interface LanePoint {
  x: number
  z: number
}

export type LaneMode = 'shuttle' | 'port'

export interface Lane {
  key: string
  points: LanePoint[]
  mode: LaneMode
  // port lanes: the index the visitor stops at (the basin end is index 0)
  waitIndex: number
}

export interface ShipGoal {
  x: number
  z: number
  speedMs: number
}

export type ShipState = 'sail' | 'wait' | 'away' | 'anchored' | 'goal'

export interface Ship {
  id: number
  kind: ShipKind
  spec: ShipSpec
  mesh: Mesh
  x: number
  z: number
  heading: number
  speed: number // m/s over the ground
  y: number
  pitch: number
  roll: number
  lane: Lane | null
  next: number
  dir: 1 | -1
  state: ShipState
  until: number // wait / away: the time the state ends
  goal: ShipGoal | null
  arrived: boolean
  anchorHeading: number
  phase: number
  lastSpray: number
  capsules: Capsule[]
}

export interface Blip {
  x: number
  z: number
  heading: number
  colour: string
  big: boolean
}

// Game heading (0 = -z, clockwise seen from above) from a to b.
export function headingTo(ax: number, az: number, bx: number, bz: number) {
  return Math.atan2(bx - ax, -(bz - az))
}

export function wrapAngle(a: number) {
  return a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI
}

// Turn `heading` towards `want` at most `rate` rad/s over dt.
export function turnToward(heading: number, want: number, rate: number, dt: number) {
  const diff = wrapAngle(want - heading)
  const step = Math.max(-rate * dt, Math.min(rate * dt, diff))
  return heading + step
}

// Push a polyline `offsetM` metres to the seaward side: for each point the
// perpendicular side with more water (`water(x, z)` is the distance to the
// shore, positive over water) is the sea side.
export function offsetSeaward(points: LanePoint[], offsetM: number, water: (x: number, z: number) => number): LanePoint[] {
  const n = points.length
  if (n < 2) return points.map((p) => ({ ...p }))
  const out: LanePoint[] = []
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(n - 1, i + 1)]
    let dx = b.x - a.x,
      dz = b.z - a.z
    const len = Math.hypot(dx, dz) || 1
    dx /= len
    dz /= len
    const nx = dz,
      nz = -dx
    const p = points[i]
    const probe = Math.max(150, offsetM * 0.5)
    const side = water(p.x + nx * probe, p.z + nz * probe) >= water(p.x - nx * probe, p.z - nz * probe) ? 1 : -1
    out.push({ x: p.x + nx * side * offsetM, z: p.z + nz * side * offsetM })
  }
  return out
}

// Thin a dense polyline to points at least `spacingM` apart (the ends kept).
export function thin(points: LanePoint[], spacingM: number): LanePoint[] {
  if (points.length < 3) return points.map((p) => ({ ...p }))
  const out: LanePoint[] = [{ ...points[0] }]
  for (let i = 1; i < points.length - 1; i++) {
    const last = out[out.length - 1]
    if (Math.hypot(points[i].x - last.x, points[i].z - last.z) >= spacingM) out.push({ ...points[i] })
  }
  out.push({ ...points[points.length - 1] })
  return out
}

export interface TrafficPlan {
  lanes: Lane[]
  // kinds placed on each lane key, in order; shuttle lanes get them spread out
  fleet: { lane: string; kinds: ShipKind[] }[]
  anchored: { kind: ShipKind; x: number; z: number; heading: number }[]
}

// The lanes: the two legs of the route (800 m offshore, tier 1 shore / tier
// 5 offset) carry the small craft; the same legs pushed another 900 m out
// carry the ships; the harbour exit path (route.harbour_exit) is the port
// lane. Anchorages sit 1.3 km off the towns.
export function planTraffic(route: Route, water: (x: number, z: number) => number, entrance: LanePoint): TrafficPlan {
  const legs = Object.entries(route.legs)
  const lanes: Lane[] = []
  const fleet: TrafficPlan['fleet'] = []
  const anchored: TrafficPlan['anchored'] = []
  const smallKinds: ShipKind[][] = [
    ['yacht', 'pirate', 'trawler', 'police', 'yacht', 'zodiac', 'pirate'],
    ['police', 'yacht', 'trawler', 'zodiac', 'yacht'],
  ]
  const bigKinds: ShipKind[][] = [
    ['container', 'cruise', 'navy', 'carrier', 'submarine', 'container'],
    ['container', 'navy', 'cruise'],
  ]
  legs.forEach(([name, pts], i) => {
    const points = thin(
      pts.map(([x, z]) => ({ x, z })),
      120,
    )
    const inshore: Lane = { key: `inshore-${i}`, points, mode: 'shuttle', waitIndex: 0 }
    const offshore: Lane = { key: `offshore-${i}`, points: offsetSeaward(points, 900, water), mode: 'shuttle', waitIndex: 0 }
    lanes.push(inshore, offshore)
    fleet.push({ lane: inshore.key, kinds: smallKinds[i % smallKinds.length] })
    fleet.push({ lane: offshore.key, kinds: bigKinds[i % bigKinds.length] })
    // Anchorage: a third of the way and near the far end of each leg, 1.3 km out.
    const anchorage = offsetSeaward(points, 1300, water)
    const k1 = Math.floor(points.length * 0.35),
      k2 = Math.max(1, points.length - 3)
    const along = (k: number) => headingTo(points[Math.max(0, k - 1)].x, points[Math.max(0, k - 1)].z, points[k].x, points[k].z)
    if (i === 0) {
      anchored.push({ kind: 'cruise', x: anchorage[k1].x, z: anchorage[k1].z, heading: along(k1) + 0.4 })
      anchored.push({ kind: 'yacht', x: anchorage[k1].x + 260, z: anchorage[k1].z - 140, heading: along(k1) - 0.3 })
      anchored.push({ kind: 'container', x: anchorage[k2].x, z: anchorage[k2].z, heading: along(k2) + 0.2 })
      anchored.push({ kind: 'navy', x: anchorage[k2].x - 420, z: anchorage[k2].z + 160, heading: along(k2) - 0.5 })
    } else {
      anchored.push({ kind: 'yacht', x: anchorage[k1].x, z: anchorage[k1].z, heading: along(k1) })
      anchored.push({ kind: 'trawler', x: anchorage[k1].x + 180, z: anchorage[k1].z + 90, heading: along(k1) + 0.6 })
      anchored.push({ kind: 'yacht', x: anchorage[k2].x, z: anchorage[k2].z, heading: along(k2) + 0.9 })
    }
    void name
  })
  // The port lane: the harbour exit, basin end first. Visitors wait 150 m
  // inside the entrance.
  const exit = route.harbour_exit.map(([x, z]) => ({ x, z }))
  if (exit.length > 2) {
    let nearest = 0,
      best = Infinity
    for (let i = 0; i < exit.length; i++) {
      const d = Math.hypot(exit[i].x - entrance.x, exit[i].z - entrance.z)
      if (d < best) (best = d), (nearest = i)
    }
    let wait = nearest,
      run = 0
    while (wait > 1 && run < 150) {
      run += Math.hypot(exit[wait].x - exit[wait - 1].x, exit[wait].z - exit[wait - 1].z)
      wait--
    }
    const points = thin(exit, 25)
    // Map the wait index onto the thinned line.
    let waitIndex = 0,
      bestW = Infinity
    for (let i = 0; i < points.length; i++) {
      const d = Math.hypot(points[i].x - exit[wait].x, points[i].z - exit[wait].z)
      if (d < bestW) (bestW = d), (waitIndex = i)
    }
    lanes.push({ key: 'port', points, mode: 'port', waitIndex: Math.max(1, waitIndex) })
    fleet.push({ lane: 'port', kinds: ['trawler', 'police', 'zodiac'] })
  }
  return { lanes, fleet, anchored }
}

export class Traffic {
  readonly group = new Group()
  readonly ships: Ship[] = []
  private readonly material: ShaderMaterial
  private readonly random: () => number
  private nextId = 1

  constructor(material: ShaderMaterial, seed: number) {
    this.material = material
    let s = seed >>> 0 || 1
    this.random = () => {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      return ((s >>> 0) % 100000) / 100000
    }
  }

  private make(kind: ShipKind, x: number, z: number, heading: number): Ship {
    const spec = shipSpecs[kind]
    const mesh = new Mesh(shipGeometry(kind), this.material)
    mesh.frustumCulled = true
    this.group.add(mesh)
    const ship: Ship = {
      id: this.nextId++,
      kind,
      spec,
      mesh,
      x,
      z,
      heading,
      speed: 0,
      y: 0,
      pitch: 0,
      roll: 0,
      lane: null,
      next: 0,
      dir: 1,
      state: 'sail',
      until: 0,
      goal: null,
      arrived: false,
      anchorHeading: heading,
      phase: this.random() * 6.283,
      lastSpray: 0,
      capsules: [],
    }
    mesh.position.set(x, 0, z)
    mesh.rotation.y = -heading
    this.ships.push(ship)
    return ship
  }

  // Populate the lanes and anchorages from a plan.
  populate(plan: TrafficPlan, t: number) {
    for (const entry of plan.fleet) {
      const lane = plan.lanes.find((l) => l.key === entry.lane)
      if (!lane || lane.points.length < 2) continue
      const n = lane.points.length
      entry.kinds.forEach((kind, i) => {
        if (lane.mode === 'port') {
          // Visitors start out at sea, staggered: the first comes in soon.
          const sea = lane.points[n - 1]
          const ship = this.make(kind, sea.x, sea.z, headingTo(sea.x, sea.z, lane.points[n - 2].x, lane.points[n - 2].z))
          ship.lane = lane
          ship.dir = -1
          ship.next = n - 2
          ship.state = 'away'
          ship.until = t + 20 + i * 110 + this.random() * 40
          ship.mesh.visible = false
          ship.speed = 0
          return
        }
        // Spread along the lane, alternating directions.
        const at = ((i + 0.5) / entry.kinds.length) * (n - 1)
        const k = Math.floor(at)
        const f = at - k
        const a = lane.points[k],
          b = lane.points[Math.min(n - 1, k + 1)]
        const dir: 1 | -1 = i % 2 === 0 ? 1 : -1
        const x = a.x + (b.x - a.x) * f,
          z = a.z + (b.z - a.z) * f
        const next = dir > 0 ? Math.min(n - 1, k + 1) : k
        const ship = this.make(kind, x, z, headingTo(x, z, lane.points[next].x, lane.points[next].z))
        ship.lane = lane
        ship.dir = dir
        ship.next = next
        ship.speed = ship.spec.cruiseKn * KNOT_MS
      })
    }
    for (const a of plan.anchored) {
      const ship = this.make(a.kind, a.x, a.z, a.heading)
      ship.state = 'anchored'
      ship.anchorHeading = a.heading
    }
  }

  // A ship under direct orders (the rescue): it appears at x, z and goes
  // where `goal` says; `arrived` is set when it is there.
  summon(kind: ShipKind, x: number, z: number, heading: number) {
    const ship = this.make(kind, x, z, heading)
    ship.state = 'goal'
    return ship
  }

  order(ship: Ship, x: number, z: number, speedKn: number) {
    ship.goal = { x, z, speedMs: speedKn * KNOT_MS }
    ship.arrived = false
    ship.state = 'goal'
  }

  dismiss(ship: Ship) {
    const i = this.ships.indexOf(ship)
    if (i >= 0) this.ships.splice(i, 1)
    this.group.remove(ship.mesh)
  }

  // Capsule chains of every solid ship, for the Collider.
  solids(out: Capsule[]) {
    out.length = 0
    for (const s of this.ships) for (const c of s.capsules) out.push(c)
    return out
  }

  // The ship whose hull is within `r` metres of x, z (the one we hit).
  touching(x: number, z: number, r: number): Ship | null {
    for (const s of this.ships) {
      for (const c of s.capsules) {
        const vx = c.bx - c.ax,
          vz = c.bz - c.az
        const len2 = vx * vx + vz * vz || 1
        const t = Math.max(0, Math.min(1, ((x - c.ax) * vx + (z - c.az) * vz) / len2))
        const d = Math.hypot(x - (c.ax + vx * t), z - (c.az + vz * t)) - c.r
        if (d < r) return s
      }
    }
    return null
  }

  blips(out: Blip[]) {
    out.length = 0
    for (const s of this.ships) {
      if (!s.mesh.visible && s.state === 'away') continue
      out.push({ x: s.x, z: s.z, heading: s.heading, colour: s.spec.blip, big: s.spec.lengthM > 100 })
    }
    return out
  }

  update(t: number, dt: number, sea: Sea, ex: number, ez: number, px: number, pz: number, spray: Spray | null) {
    for (const s of this.ships) {
      const spec = s.spec
      const L = spec.lengthM
      // Where to go and how fast.
      let target: LanePoint | null = null
      let wantSpeed = 0
      if (s.state === 'goal' && s.goal) {
        const d = Math.hypot(s.goal.x - s.x, s.goal.z - s.z)
        const stop = Math.max(6, L * 0.2)
        if (d < stop) {
          s.arrived = true
          wantSpeed = 0
        } else {
          target = s.goal
          wantSpeed = Math.min(s.goal.speedMs, Math.max(1.5, (d - stop) / 5))
        }
      } else if (s.state === 'anchored') {
        s.heading = s.anchorHeading + 0.12 * Math.sin(t * 0.04 + s.phase)
      } else if (s.state === 'wait' || s.state === 'away') {
        if (t >= s.until) {
          if (s.state === 'wait') {
            s.dir = 1
            s.next = Math.min(s.lane!.points.length - 1, s.next + 1)
          } else {
            s.dir = -1
            s.next = s.lane!.points.length - 2
            s.mesh.visible = true
          }
          s.state = 'sail'
        }
      } else if (s.lane) {
        const lane = s.lane
        const n = lane.points.length
        target = lane.points[s.next]
        wantSpeed = spec.cruiseKn * KNOT_MS
        const reach = Math.max(30, L * 0.6)
        if (Math.hypot(target.x - s.x, target.z - s.z) < reach) {
          if (lane.mode === 'port') {
            if (s.dir < 0 && s.next <= lane.waitIndex) {
              s.state = 'wait'
              s.until = t + 45 + this.random() * 60
              target = null
            } else if (s.dir > 0 && s.next >= n - 1) {
              s.state = 'away'
              s.until = t + 60 + this.random() * 120
              s.mesh.visible = false
              s.speed = 0
              target = null
            } else s.next += s.dir
          } else {
            s.next += s.dir
            if (s.next >= n || s.next < 0) {
              s.dir = s.dir > 0 ? -1 : 1
              s.next += 2 * s.dir
            }
          }
        }
        if (lane.mode === 'port') wantSpeed = Math.min(wantSpeed, 5 * KNOT_MS) // harbour speed
      }
      // Steer and move.
      if (target) {
        const want = headingTo(s.x, s.z, target.x, target.z)
        const rate = spec.turnRadS * Math.max(0.35, Math.min(1, s.speed / (spec.cruiseKn * KNOT_MS)))
        s.heading = turnToward(s.heading, want, rate, dt)
      }
      const accel = L < 40 ? 0.8 : L < 120 ? 0.25 : 0.08
      s.speed += Math.max(-accel * dt * 2, Math.min(accel * dt, wantSpeed - s.speed))
      if (s.speed < 0) s.speed = 0
      s.x += Math.sin(s.heading) * s.speed * dt
      s.z -= Math.cos(s.heading) * s.speed * dt
      // Only ships near the eye ride the sea and are drawn; those near the
      // player are solid and throw spray.
      const dEye = Math.hypot(s.x - ex, s.z - ez)
      const dPlayer = Math.hypot(s.x - px, s.z - pz)
      const shown = dEye < VISIBLE_M && s.state !== 'away'
      s.mesh.visible = shown
      if (shown) {
        const sn = Math.sin(s.heading),
          cs = Math.cos(s.heading)
        const hl = L * 0.4,
          hb = spec.beamM * 0.4
        const bow = sea.height(s.x + sn * hl, s.z - cs * hl)
        const stern = sea.height(s.x - sn * hl, s.z + cs * hl)
        const stbd = sea.height(s.x + cs * hb, s.z + sn * hb)
        const port = sea.height(s.x - cs * hb, s.z - sn * hb)
        const damp = Math.max(0.12, Math.min(1, 50 / L))
        s.y = ((bow + stern + stbd + port) / 4) * damp + sea.height(s.x, s.z) * (1 - damp) * 0.5
        s.pitch = Math.atan2(bow - stern, 2 * hl) * damp
        s.roll = Math.atan2(stbd - port, 2 * hb) * damp
        s.mesh.position.set(s.x, s.y, s.z)
        s.mesh.rotation.set(s.pitch, -s.heading, s.roll, 'YXZ')
        if (spray && s.speed > 2.5 && dPlayer < SPRAY_M && t - s.lastSpray > 0.3) {
          s.lastSpray = t
          const bx = s.x + sn * L * 0.47,
            bz = s.z - cs * L * 0.47
          spray.splash(bx, bz, bow, t, Math.min(3, 0.35 + s.speed / 7), Math.min(5, 0.6 + spec.beamM * 0.25))
        }
      }
      // Collision capsules: a chain along the hull.
      if (dPlayer < SOLID_M && s.state !== 'away') {
        const n = Math.max(1, Math.ceil(L / 30))
        const sn = Math.sin(s.heading),
          cs = Math.cos(s.heading)
        const r = spec.beamM / 2 + 0.6
        if (s.capsules.length !== n) {
          s.capsules.length = 0
          for (let i = 0; i < n; i++) s.capsules.push({ ax: 0, az: 0, bx: 0, bz: 0, r })
        }
        for (let i = 0; i < n; i++) {
          const z0 = -L / 2 + (i / n) * L + r * 0.5,
            z1 = -L / 2 + ((i + 1) / n) * L - r * 0.5
          const c = s.capsules[i]
          c.ax = s.x + sn * z0
          c.az = s.z - cs * z0
          c.bx = s.x + sn * z1
          c.bz = s.z - cs * z1
          c.r = r
        }
      } else s.capsules.length = 0
    }
  }
}

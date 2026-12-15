import type { GeoIndex, Route } from '../geo/data.ts'
import type { Helm } from '../boat/vessel.ts'
import { clamp } from '../core/math.ts'

// Route following (features.md §8). The legs come from tools/geo/route.py;
// the navigator keeps the next waypoint of the chosen leg, reports bearing
// and distance for the HUD, and can steer through the ordinary Helm input.
// It never touches the vessel directly.

export interface LegInfo {
  key: string
  name: string
  points: [number, number][]
  view: [number, number] | null // what to face once arrived (the leg's landmark)
}

export class Navigator {
  readonly legs: LegInfo[]
  leg: LegInfo
  next = 0 // index of the next waypoint on the leg
  autopilot = false
  private readonly landmarks: { name: string; x: number; z: number }[]

  constructor(route: Route, index: GeoIndex) {
    this.landmarks = Object.values(index.landmarks)
    this.legs = Object.entries(route.legs).map(([name, points]) => {
      const goal = name.split('→')[1]?.trim().toLowerCase() ?? ''
      const lm = this.landmarks.find((l) => goal && l.name.toLowerCase() === goal) ?? this.landmarks.find((l) => goal && goal.includes(l.name.toLowerCase().split(' ')[0]))
      return { key: slug(name), name, points, view: lm ? [lm.x, lm.z] : null }
    })
    this.leg = this.legs[0]
  }

  select(key: string) {
    const leg = this.legs.find((l) => l.key === key)
    if (!leg || leg === this.leg) return
    this.leg = leg
    this.next = 0
  }

  // Advance past waypoints the boat has reached; skip back to the nearest
  // upcoming point if the boat left the line.
  update(x: number, z: number) {
    const pts = this.leg.points
    while (this.next < pts.length - 1 && dist(pts[this.next], x, z) < 60) this.next++
    if (this.next === pts.length - 1 && dist(pts[this.next], x, z) < 60) this.next = pts.length - 1
  }

  get target() {
    return this.leg.points[this.next]
  }

  get arrived() {
    return this.next === this.leg.points.length - 1
  }

  distance(x: number, z: number) {
    return dist(this.target, x, z)
  }

  // Game heading of the target: 0 = north (-z), clockwise.
  bearing(x: number, z: number) {
    const [tx, tz] = this.target
    return Math.atan2(tx - x, -(tz - z))
  }

  remaining(x: number, z: number) {
    const pts = this.leg.points
    let d = dist(pts[this.next], x, z)
    for (let i = this.next; i < pts.length - 1; i++) d += dist(pts[i], pts[i + 1][0], pts[i + 1][1])
    return d
  }

  nearest(x: number, z: number) {
    let best = this.landmarks[0],
      bd = Infinity
    for (const lm of this.landmarks) {
      const d = Math.hypot(lm.x - x, lm.z - z)
      if (d < bd) {
        bd = d
        best = lm
      }
    }
    return { name: best.name, distance: bd }
  }

  // Heading error (radians, signed) from the heading to the leg's sight.
  viewError(x: number, z: number, heading: number) {
    const v = this.leg.view
    if (!v) return 0
    const e = Math.atan2(v[0] - x, -(v[1] - z)) - heading
    return Math.atan2(Math.sin(e), Math.cos(e))
  }

  // True once the boat has arrived and lies facing the sight.
  posed(x: number, z: number, heading: number) {
    return this.arrived && this.distance(x, z) < 60 && Math.abs(this.viewError(x, z, heading)) < 0.12
  }

  // Steering through the Helm: turn towards the next waypoint, cruise, and
  // stop at the end of the leg, swung round to face the landmark so the
  // camera frames the town or the beach. Any player input disengages.
  steer(x: number, z: number, heading: number, speed: number, out: Helm) {
    const d = this.distance(x, z)
    if (this.arrived && d < 60) {
      const e = this.viewError(x, z, heading)
      if (Math.abs(e) > 0.1) {
        // Pivot slowly: a touch of throttle for steerage, brake if moving.
        out.turn = clamp(e * 2, -1, 1)
        out.thrust = speed > 2.5 ? -0.25 : speed < 1 ? 0.18 : 0
      } else {
        out.thrust = speed > 0.5 ? -0.3 : 0
        out.turn = 0
      }
      return out
    }
    let error = this.bearing(x, z) - heading
    error = Math.atan2(Math.sin(error), Math.cos(error))
    out.turn = clamp(error * 1.6, -1, 1)
    // Slow down for sharp turns and for the last leg.
    const eager = 1 - Math.min(1, Math.abs(error) / 1.2)
    out.thrust = clamp(0.25 + 0.5 * eager, 0.25, 0.75) * (this.arrived ? clamp(d / 200, 0.2, 1) : 1)
    return out
  }
}

function dist(p: [number, number], x: number, z: number) {
  return Math.hypot(p[0] - x, p[1] - z)
}

export function slug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function degrees(heading: number) {
  return ((Math.round((heading * 180) / Math.PI) % 360) + 360) % 360
}

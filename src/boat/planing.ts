// Hull resistance shape (features.md §8): the displacement wall, the planing
// transition with its hump, and the relief once the hull is on plane. Pure
// functions of speed in metres per second and the hull configuration.
import { KNOT_MS, hullSpeedKn, type HullConfig } from './engine-config.ts'

const smooth01 = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function planeStartMs(hull: HullConfig) {
  return (hull.planeStartKn > 0 ? hull.planeStartKn : hullSpeedKn(hull.waterlineM)) * KNOT_MS
}

// 0 in displacement mode, hull.planeMax once fully on plane. planeCap is the
// sea-state gate: 0 when the waves are too high for the hull to plane.
export function planeFactor(speedMs: number, hull: HullConfig, planeCap = 1) {
  return smooth01(planeStartMs(hull), hull.planeEndKn * KNOT_MS, Math.abs(speedMs)) * hull.planeMax * planeCap
}

// Where in the transition the hull is, 0..1, for the hump shape.
function transition(speedMs: number, hull: HullConfig) {
  return smooth01(planeStartMs(hull), hull.planeEndKn * KNOT_MS, Math.abs(speedMs))
}

// Multiplier on k·v²: the displacement wall (1 + (v/wall)^6), the hump that
// peaks mid transition, and the drop in wetted surface on plane.
export function dragFactor(speedMs: number, hull: HullConfig, planeCap = 1, wallKn = hull.wallSpeedKn) {
  const v = Math.abs(speedMs)
  const wall = 1 + Math.pow(v / (wallKn * KNOT_MS), 6)
  const p = transition(v, hull)
  const hump = hull.humpDrag * 4 * p * (1 - p)
  const relief = 1 - hull.planeRelief * planeFactor(v, hull, planeCap)
  return wall * relief + hump
}

export function dragN(k: number, speedMs: number, hull: HullConfig, planeCap = 1, wallKn = hull.wallSpeedKn) {
  return k * speedMs * speedMs * dragFactor(speedMs, hull, planeCap, wallKn)
}

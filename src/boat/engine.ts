// Engine and drivetrain model (features.md §8): thrust from power, drag from
// the hull, heat, fuel, hull damage and the HAR9A launch sequence. Everything
// here is a pure function of its inputs so it can be unit tested; the Vessel
// integrates the result and the renderer reads the state.
import { KNOT_MS, HP_W, drive, hulls, type HullConfig } from './engine-config.ts'
import { dragFactor, dragN, planeFactor } from './planing.ts'
import type { Stage } from './motors.ts'

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

// --- thrust and drag -------------------------------------------------------

// Propeller thrust in newtons: power over speed, floored at low speed and
// capped by the static pull a propeller of that size can deliver.
export function thrustN(powerW: number, speedMs: number, hull: HullConfig, hp: number) {
  const floor = hull.thrustFloorKn * KNOT_MS
  const byPower = (powerW * drive.propEfficiency) / Math.max(Math.abs(speedMs), floor)
  return Math.min(byPower, hull.bollardNPerHp * hp)
}

// k such that the design power holds the design top speed on this hull.
export function calibrateDrag(hull: HullConfig) {
  const v = hull.designTopSpeedKn * KNOT_MS
  const t = thrustN(hull.designPowerHp * HP_W, v, hull, hull.designPowerHp)
  return t / (v * v * dragFactor(v, hull))
}

const dragConstant = new Map<HullConfig, number>()
export function dragK(hull: HullConfig) {
  let k = dragConstant.get(hull)
  if (k === undefined) dragConstant.set(hull, (k = calibrateDrag(hull)))
  return k
}

// Net force over mass for a throttle setting (-1..1; astern has a fraction of
// the power). planeCap gates planing by the sea state, damage adds drag.
export function accelerationMs2(
  speedMs: number,
  throttle: number,
  stage: Stage,
  thrustMul = 1,
  damage = 0,
  planeCap = 1,
) {
  const hull = hulls[stage.hull]
  const open = clamp(Math.abs(throttle), 0, 1) * (throttle < 0 ? drive.asternPowerFraction : 1)
  const powerW = stage.totalHp * HP_W * open * thrustMul
  const thrust = open > 0 ? Math.sign(throttle) * thrustN(powerW, speedMs, hull, stage.totalHp * thrustMul * open) : 0
  const drag =
    dragN(dragK(hull), speedMs, hull, planeCap) * (1 + damage * drive.damageDragMul) * (speedMs < 0 ? drive.asternDragMul : 1)
  return (thrust - drag * Math.sign(speedMs)) / stage.massKg
}

// The first speed, scanning up from rest, where thrust no longer beats drag:
// a hull that cannot climb the hump stops there.
export function steadySpeedMs(stage: Stage, throttle = 1, thrustMul = 1) {
  let v = 0
  const step = 0.1
  for (let i = 0; i < 1000; i++) {
    const next = v + step
    if (accelerationMs2(next, throttle, stage, thrustMul) <= 0) {
      let lo = v,
        hi = next
      for (let j = 0; j < 30; j++) {
        const mid = (lo + hi) / 2
        if (accelerationMs2(mid, throttle, stage, thrustMul) > 0) lo = mid
        else hi = mid
      }
      return (lo + hi) / 2
    }
    v = next
  }
  return v
}

export const steadySpeedKn = (stage: Stage, throttle = 1, thrustMul = 1) => steadySpeedMs(stage, throttle, thrustMul) / KNOT_MS

export function planeOf(speedMs: number, stage: Stage, planeCap = 1) {
  return planeFactor(speedMs, hulls[stage.hull], planeCap)
}

// --- engine speed, heat and fuel ---------------------------------------------

export function rpm(throttle: number, speedMs: number, stage: Stage, armed = 0) {
  const top = Math.max(...stage.list.map((m) => m.maxRpm))
  const vTop = hulls[stage.hull].designTopSpeedKn * KNOT_MS
  const load = 0.72 + 0.28 * clamp(Math.abs(speedMs) / vTop, 0, 1)
  const open = Math.pow(clamp(Math.abs(throttle), 0, 1), 0.7) * load
  return drive.idleRpm + (top - drive.idleRpm) * Math.max(open, armed * 0.62)
}

export interface HeatState {
  heat: number // 0..1, 1 = overheated
  overheated: boolean
}

export function stepHeat(state: HeatState, throttle: number, speedMs: number, stage: Stage, dt: number): HeatState {
  // Heating above the heat throttle against cooling water that is always
  // there (more with way on, less with the throttle open): the stock setup
  // never overheats, Stage 3 slowly, the big stages fast.
  const t = Math.abs(throttle)
  const heating = t > drive.heatThrottle
    ? drive.heatPerS * stage.heatMul * ((t - drive.heatThrottle) / (1 - drive.heatThrottle)) * (1 + 0.6 * (1 - planeOf(speedMs, stage)))
    : 0
  const cooling = drive.coolPerS * (0.6 + 0.4 * clamp(Math.abs(speedMs) / 10, 0, 1)) * (1 - t * 0.5)
  const heat = clamp(state.heat + (heating - cooling) * dt, 0, 1)
  const overheated = state.overheated ? heat > drive.overheatClear : heat >= 1
  return { heat, overheated }
}

export function burnLPerH(throttle: number, stage: Stage) {
  const t = clamp(Math.abs(throttle), 0, 1)
  return stage.burnLPerH * (drive.idleBurnFraction + (1 - drive.idleBurnFraction) * Math.pow(t, 1.6))
}

export function stepFuel(fuelL: number, throttle: number, stage: Stage, dt: number, refuel: boolean) {
  const hull = hulls[stage.hull]
  if (refuel) return Math.min(hull.tankL, fuelL + drive.refuelLPerS * dt)
  return Math.max(0, fuelL - (burnLPerH(throttle, stage) / 3600) * dt)
}

// Slamming damage: the vessel's slam signal × wave height × speed².
export function slamDamage(slam: number, waveHeightM: number, speedMs: number, stage: Stage) {
  const v = Math.abs(speedMs) / KNOT_MS / 30 // normalised to 30 kn
  return slam * waveHeightM * v * v * hulls[stage.hull].slamDamageMul
}

export function planingAllowed(waveHeightM: number, stage: Stage) {
  return waveHeightM <= hulls[stage.hull].maxPlaningWaveM
}

// --- the HAR9A launch -------------------------------------------------------

export type LaunchPhase = 'idle' | 'arming' | 'ignite' | 'liftoff' | 'cooldown' | 'failed'

export interface LaunchState {
  phase: LaunchPhase
  t: number // seconds in the phase
  charge: number // 0..1, a launch spends it all
  spin: number // yaw kick handed to the hull when a launch fails in a turn
}

export const launchIdle = (): LaunchState => ({ phase: 'idle', t: 0, charge: 1, spin: 0 })

export interface LaunchInput {
  held: boolean
  speedMs: number
  rudder: number
  plane: number
  seaOk: boolean
  stage: Stage
}

export function stepLaunch(s: LaunchState, input: LaunchInput, dt: number): LaunchState {
  const canLaunch = hulls[input.stage.hull].key === 'har9a'
  const charge = s.phase === 'ignite' || s.phase === 'liftoff' ? s.charge : Math.min(1, s.charge + dt / drive.launchRechargeS)
  const t = s.t + dt
  switch (s.phase) {
    case 'idle':
      if (input.held && canLaunch && charge >= 1 && input.seaOk && Math.abs(input.speedMs) < drive.launchArmMaxSpeedKn * KNOT_MS)
        return { phase: 'arming', t: 0, charge, spin: 0 }
      return { ...s, t, charge, spin: 0 }
    case 'arming':
      if (!input.held) {
        if (t < drive.launchArmMinS) return { phase: 'idle', t: 0, charge, spin: 0 }
        if (Math.abs(input.rudder) > drive.launchMaxRudder) return { phase: 'failed', t: 0, charge: 0, spin: Math.sign(input.rudder) * 1.4 }
        return { phase: 'ignite', t: 0, charge: 0, spin: 0 }
      }
      if (t > drive.launchArmMaxS) return { phase: 'failed', t: 0, charge: charge * 0.5, spin: 0 }
      return { ...s, t, charge, spin: 0 }
    case 'ignite':
      if (t >= drive.launchBurstS) return { phase: 'liftoff', t: 0, charge: 0, spin: 0 }
      return { ...s, t, spin: 0 }
    case 'liftoff':
      if (input.plane >= 0.9 || t > drive.liftoffMaxS) return { phase: 'cooldown', t: 0, charge: 0, spin: 0 }
      return { ...s, t, spin: 0 }
    case 'cooldown':
      if (charge >= 1) return { phase: 'idle', t: 0, charge, spin: 0 }
      return { ...s, t, charge, spin: 0 }
    case 'failed':
      if (t > 1.2) return { phase: 'cooldown', t: 0, charge, spin: 0 }
      return { ...s, t, charge, spin: 0 }
  }
}

export function launchThrustMul(s: LaunchState) {
  return s.phase === 'ignite' ? drive.launchBurstThrustMul : 1
}

// Arming holds the throttle at idle with the motors spooling; ignition and
// lift-off hold it open. Returns null when the launch leaves the throttle alone.
export function launchThrottle(s: LaunchState): number | null {
  if (s.phase === 'arming') return 0
  if (s.phase === 'ignite' || s.phase === 'liftoff') return 1
  return null
}

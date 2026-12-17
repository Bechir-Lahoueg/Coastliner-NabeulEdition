import { Euler, Quaternion, Vector3 } from 'three'
import { clamp, damp, smooth } from '../core/math.ts'
import type { Sea } from '../water/spectrum.ts'
import { stages, type Stage } from './motors.ts'
import { drive, hulls, KNOT_MS } from './engine-config.ts'
import {
  accelerationMs2,
  launchIdle,
  launchThrottle,
  launchThrustMul,
  planeOf,
  planeCapFor,
  planingAllowed,
  rpm,
  slamDamage,
  stepFuel,
  stepHeat,
  stepLaunch,
  type HeatState,
  type LaunchState,
} from './engine.ts'

export interface Helm {
  thrust: number
  turn: number
  launch?: boolean // the HAR9A launch key, held
}

// Local frame in metres, bow towards -Z. Stations run from transom to stem.
const probes: { x: number; z: number; weight: number }[] = []
for (const [z, halfBeam, weight] of [
  [5.55, 1.7, 0.94],
  [3.42, 1.86, 1.06],
  [1.18, 1.9, 1.1],
  [-1.18, 1.8, 1.1],
  [-3.42, 1.52, 1.06],
  [-5.55, 0.78, 0.94],
]) {
  for (const ratio of [-1, -0.39, 0.39, 1]) probes.push({ x: halfBeam * ratio, z, weight })
}
const area = probes.reduce((a, p) => a + p.weight, 0)
const momentX = probes.reduce((a, p) => a + p.weight * p.x * p.x, 0)
const momentZ = probes.reduce((a, p) => a + p.weight * p.z * p.z, 0)

// Keep the throttle, coasting and steering curves in their original units.
// World-space velocity (including the propeller wake) runs at the new pace.
export const speedScale = 1.75

export class Vessel {
  readonly position = new Vector3()
  readonly attitude = new Quaternion()
  private euler = new Euler(0, 0, 0, 'YXZ')
  speed = 8.6 * speedScale
  throttle = 0.54
  rudder = 0
  heading = 0
  yawRate = 0
  pitch = 0
  roll = 0
  heaveVelocity = 0
  sinkM = 0 // apocalypse: the hull is pulled this far under (hydrostatic target)
  capsizeRad = 0 // apocalypse: roll added to the hull
  private pitchRate = 0
  private rollRate = 0
  private drift = 0
  private level = 0
  private bowWater = 0
  private previousDepth = 0
  private carrier = 0
  private initialized = false
  private autoCruise = true
  private clock = 0
  // Engine power multiplier (features.md §8): totalHp / stock hp of the stage
  // in use, kept for the HUD. The drivetrain below is what moves the boat.
  power = 1
  stage: Stage = stages[0]
  heat: HeatState = { heat: 0, overheated: false }
  fuelL = hulls.stock.tankL
  damage = 0 // 0..1 hull damage from slamming
  launch: LaunchState = launchIdle()
  plane = 0 // planeFactor after the sea-state gate
  rpm: number = drive.idleRpm
  trim = 0 // running trim added to the pitch (rad, bow up positive)
  lift = 0 // rise out of the water on plane (m)
  waveHeightM = 0 // significant wave height from the weather (set by main)
  refuelling = false // alongside at the berth (set by main)
  impact = 0
  slam = 0
  bowContact = 0
  readonly course = new Vector3()

  get knots() {
    return this.speed / KNOT_MS
  }

  // Swap the stage: fuel keeps its fraction of the tank, everything else
  // carries on. Power is derived from the motors, never written by hand.
  setStage(stage: Stage) {
    const fraction = this.fuelL / hulls[this.stage.hull].tankL
    this.stage = stage
    this.power = stage.powerMul
    this.fuelL = fraction * hulls[stage.hull].tankL
  }

  // Start stopped at a berth (features.md §7 D): no automatic cruise and no
  // way on. The physics below is unchanged.
  moor() {
    this.autoCruise = false
    this.speed = 0
    this.throttle = 0
  }

  // Integrate steering separately from buoyancy, so an unpowered boat still drifts.
  private advance(dt: number, control: Helm) {
    this.clock += dt
    const hull = hulls[this.stage.hull]
    if (control.thrust !== 0) this.autoCruise = false
    let command = this.autoCruise ? 0.54 : control.thrust
    // The HAR9A launch: arming holds the motors at idle, ignition opens them.
    const seaOk = planingAllowed(this.waveHeightM, this.stage)
    this.launch = stepLaunch(
      this.launch,
      { held: control.launch === true, speedMs: this.speed, rudder: this.rudder, plane: this.plane, seaOk, stage: this.stage },
      dt,
    )
    const forced = launchThrottle(this.launch)
    if (forced !== null) {
      command = forced
      this.autoCruise = false
    }
    if (this.launch.spin !== 0) this.yawRate += this.launch.spin
    this.throttle = damp(this.throttle, command, command < this.throttle ? 3.8 : 2.4, dt)
    this.rudder = damp(this.rudder, control.turn, 4.8, dt)
    // Heat, fuel and the thrust left after them.
    this.heat = stepHeat(this.heat, this.throttle, this.speed, this.stage, dt)
    this.fuelL = stepFuel(this.fuelL, this.throttle, this.stage, dt, this.refuelling)
    if (this.refuelling) this.damage = Math.max(0, this.damage - dt * 0.05)
    const thrustMul =
      launchThrustMul(this.launch) * (this.heat.overheated ? drive.overheatPowerMul : 1) * (this.fuelL > 0 ? 1 : 0)
    const planeCap = planeCapFor(this.waveHeightM, this.stage)
    this.plane = planeOf(this.speed, this.stage, planeCap)
    this.rpm = rpm(this.throttle, this.speed, this.stage, this.launch.phase === 'arming' ? smooth(0, drive.launchArmMinS, this.launch.t) : 0)
    // Running head-on into a wall of water spends forward momentum. The
    // running trim is the hull's own attitude, not a wave face, so it is
    // taken out of the pitch these losses see.
    const wavePitch = this.pitch - this.trim - smooth(3, 12, this.speed / speedScale) * 0.058
    const entryDrag =
      this.speed > 0 ? (0.47 * smooth(0.18, 0.48, wavePitch) + this.impact * 0.24 * this.bowContact) * hull.waveEntryMul : 0
    let pace = this.speed / speedScale
    // Thrust against the hull's resistance (engine.ts), in world metres per
    // second; the wave-entry, rudder and pitch losses keep their original form.
    const engine = accelerationMs2(this.speed, this.throttle, this.stage, thrustMul, this.damage, planeCap)
    const losses = pace * (entryDrag + Math.abs(this.rudder) * 0.069) + wavePitch * Math.min(4, Math.abs(pace) * 0.64)
    pace += (engine / speedScale - losses) * dt
    this.speed = pace * speedScale
    // Rudder authority grows with way on, then falls off again on plane; a
    // hard turn on plane skids. Mismatched props pull to one side.
    const vTop = this.stage.topSpeedKn * KNOT_MS
    const onPlane = this.plane * smooth(0.3, 1, Math.abs(this.speed) / vTop)
    const steer = (clamp(Math.abs(pace) / 7, 0.155, 1.15) * hull.turnRateMul) / (1 + onPlane * hull.skidOnPlane * 2)
    const wobble = this.stage.mismatch * 0.05 * Math.sin(this.clock * 1.7) * smooth(0, 10, Math.abs(this.speed))
    this.yawRate = damp(this.yawRate, this.rudder * steer * 0.48 * (pace < -0.28 ? -1 : 1) + wobble, 2.6, dt)
    this.heading += this.yawRate * dt
    const skid = 1 + this.plane * hull.skidOnPlane * Math.abs(this.rudder) * 2.5 + this.stage.mismatch * 0.4
    // The skid is bounded to half the way on, so the arcade hull does not
    // slide sideways faster than it runs.
    const skidCap = 0.5 * Math.abs(pace) + 0.5
    this.drift = damp(this.drift, clamp(-pace * this.yawRate * 0.24 * skid - this.roll * 1.72, -skidCap, skidCap), 1.6, dt)
    const sine = Math.sin(this.heading),
      cosine = Math.cos(this.heading)
    this.course
      .set(pace * sine + this.drift * cosine - 0.23, 0, -pace * cosine + this.drift * sine + 0.47)
      .multiplyScalar(speedScale)
    this.position.addScaledVector(this.course, dt)
    // Running trim: the stern squats through the hump and the hull lifts and
    // flattens on plane. Both feed the hydrostatics below.
    const p = this.plane / Math.max(0.01, hull.planeMax)
    const humpShape = 4 * p * (1 - p)
    const humpWeight = Math.min(1, hull.humpDrag / 1.6)
    const armDig = this.launch.phase === 'arming' ? smooth(0, drive.launchArmMinS, this.launch.t) * 0.08 : 0
    this.trim = damp(this.trim, drive.humpTrimRad * humpShape * humpWeight + 0.02 * this.plane + armDig, 3, dt)
    this.lift = damp(this.lift, drive.planeLiftM * this.plane * (hull.planeMax < 1 ? 0.35 : 1), 2.5, dt)
  }

  followWave(sea: Sea) {
    const p = this.position
    // Integrate the short-period heave in a frame riding the long wave. Its
    // vertical motion alone can exceed the local slamming speed limit.
    const carrier = sea.rogue?.height(p.x, p.z) ?? 0
    const change = carrier - this.carrier
    this.carrier = carrier
    p.y += change
    this.level += change
    this.bowWater += change
  }

  step(dt: number, sea: Sea, control: Helm) {
    this.advance(dt, control)
    this.followWave(sea)
    const sn = Math.sin(this.heading),
      cs = Math.cos(this.heading)
    const p = this.position
    const steep = smooth(0, 18, Math.abs(this.carrier))
    let mean = 0,
      xx = 0,
      zz = 0,
      bow = 0
    for (const probe of probes) {
      const { x, z, weight } = probe
      const h = sea.height(p.x + cs * x - sn * z, p.z + sn * x + cs * z)
      mean += weight * h
      xx += weight * x * h
      zz += weight * z * h
      if (z < -5) bow += h * 0.25
    }
    const water = mean / area
    const planing = smooth(3, 12, this.speed / speedScale)
    const targetLevel = water - 0.153 + planing * 0.082 + this.lift - this.sinkM
    const targetPitch = clamp(
      Math.atan(-zz / momentZ) * 0.94 + planing * 0.058 + this.trim,
      -0.52 - 0.49 * steep,
      0.55 + 0.5 * steep,
    )
    const targetRoll =
      clamp(
        Math.atan(xx / momentX) * 0.76 - ((this.yawRate * this.speed) / speedScale) * 0.037,
        -0.72 - 0.24 * steep,
        0.72 + 0.24 * steep,
      ) + this.capsizeRad
    if (!this.initialized) {
      p.y = this.level = targetLevel
      this.pitch = targetPitch
      this.roll = targetRoll
      this.bowWater = bow
      this.previousDepth = bow - p.y - 5.55 * Math.sin(this.pitch)
      this.initialized = true
    }
    // Damped hydrostatic heave and pitch/roll moments. The falling hull is
    // gravity-limited, while entry into a steep face has a shorter response.
    const dtSafe = Math.max(0.001, dt)
    const rise = clamp((targetLevel - this.level) / dtSafe, -9, 9)
    const slammingSpeed = (bow - this.bowWater) / dtSafe - this.heaveVelocity - 5.55 * this.pitchRate
    this.bowWater = bow
    this.level = targetLevel
    const steps = Math.max(1, Math.ceil(dt * 100))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      const submerged = targetLevel - p.y
      const lift = submerged * 88 + (rise * 0.69 - this.heaveVelocity) * 12.7
      this.heaveVelocity += clamp(lift, -9.81 - 13 * smooth(0.1, 1.2, -submerged), 38) * h
      this.heaveVelocity = clamp(this.heaveVelocity, -10.5, 8.5)
      p.y += this.heaveVelocity * h
      const deflection = targetPitch - this.pitch
      this.pitchRate += (deflection * 77 - this.pitchRate * 11.45) * h
      this.rollRate += ((targetRoll - this.roll) * 34 - this.rollRate * 6.1) * h
      this.pitch += this.pitchRate * h
      this.roll += this.rollRate * h
    }
    // A breaking crest can be much thinner than the waterplane. Limit
    // separation softly instead of extrapolating its speed into free flight.
    const separation = p.y - targetLevel
    if (separation > 0.54) {
      const excess = separation - 0.54
      const tension = 1 - Math.exp(-12 * dt * excess)
      p.y -= excess * tension
      this.heaveVelocity = damp(this.heaveVelocity, Math.min(rise, 0), tension * 22, dt)
    }
    // Extra displacement reserve for short-period breaking seas.
    if (p.y < targetLevel - 0.67) {
      p.y = targetLevel - 0.67
      this.heaveVelocity = Math.max(this.heaveVelocity, Math.min(4, rise * 0.55))
    }
    const depth = bow - p.y - 5.55 * Math.sin(this.pitch)
    const reentry = smooth(-0.97, 0.12, depth)
    this.bowContact = smooth(-1.4, -0.25, depth)
    this.slam = Math.max(
      0,
      smooth(1.9, 10, slammingSpeed) * reentry * smooth(0, 0.3, depth - this.previousDepth + 0.16),
    )
    this.impact = Math.max(this.slam, this.impact * Math.exp(-dt * 3.1))
    this.previousDepth = depth
    // Slamming on plane damages the hull and knocks speed off (features.md §8).
    // The loss is a rate, so sub-stepping does not multiply it; the arcade
    // hull (HAR9A) skims and only takes the damage.
    if (this.slam > 0.2) {
      const rate = slamDamage(this.slam, this.waveHeightM, this.speed, this.stage)
      this.damage = Math.min(1, this.damage + rate * dt)
      if (this.stage.arcadeMul <= 1) this.speed *= Math.exp(-Math.min(rate * 40, 21) * dt * this.plane)
    }
    this.attitude.setFromEuler(this.euler.set(this.pitch, -this.heading, this.roll))
  }

  local(point: Vector3, x: number, y: number, z: number) {
    return point.set(x, y, z).applyQuaternion(this.attitude).add(this.position)
  }
}

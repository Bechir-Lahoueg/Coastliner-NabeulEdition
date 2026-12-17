import { PerspectiveCamera, Vector3 } from 'three'
import { clamp, damp } from '../core/math.ts'
import type { Sea } from '../water/spectrum.ts'
import type { Vessel } from '../boat/vessel.ts'

const nearRange = 8.8
const farRange = 55
const zoomSpan = Math.log(farRange / nearRange)

export class Chase {
  readonly camera = new PerspectiveCamera(44, 1, 0.11, 1900)
  private target = new Vector3()
  private yaw = 0.623
  private tilt = 0.093
  private range = 18.65
  private currentYaw = this.yaw
  private currentTilt = this.tilt
  private currentRange = this.range
  private lift = 0
  private track = 0
  private height = 0
  private started = false
  private baseFov = 44
  private fovExtra = 0
  private shakeLevel = 0
  private seed = 0
  private aimUp = 0
  private aimUpTarget = 0
  // Driven by the drivetrain (features.md §8): extra field of view on plane
  // and a shake that settles after the HAR9A lift-off.
  fovTarget = 0 // degrees
  shake = 0 // 0..1

  resize(aspect: number) {
    this.camera.aspect = aspect
    this.baseFov = clamp(44 + (1.45 - aspect) * 31, 44, 78)
    this.camera.fov = this.baseFov + this.fovExtra
    this.camera.updateProjectionMatrix()
  }

  pan(dx: number, dy: number) {
    this.yaw -= dx * 0.0047
    this.tilt = clamp(this.tilt + dy * 0.0038, -0.179, 1.31)
  }

  // Equal distances along the ruler should give equal changes in magnification.
  get zoomRatio() {
    return Math.log(farRange / this.range) / zoomSpan
  }

  set zoomRatio(value: number) {
    this.range = clamp(farRange * Math.exp(-clamp(value, 0, 1) * zoomSpan), nearRange, farRange)
  }

  // Scripted camera (apocalypse cinema): orbit, tilt and range set directly.
  // `lookHeading` (game heading) eases the orbit so the lens faces that way;
  // `aimUp` raises the aim above the hull so the sky fills the frame.
  cinematic(yawDelta: number, tilt: number, range: number, aimUp = 0, lookHeading?: number, dt = 0) {
    this.yaw += yawDelta
    if (lookHeading !== undefined) {
      // The view heading is the boat's course minus the orbit angle.
      let want = this.track - lookHeading
      want += Math.round((this.yaw - want) / (2 * Math.PI)) * 2 * Math.PI
      this.yaw = damp(this.yaw, want, 2.5, dt)
    }
    this.tilt = clamp(tilt, -0.45, 1.31)
    this.range = clamp(range, nearRange, 140)
    this.aimUpTarget = aimUp
  }

  zoom(delta: number) {
    this.range = clamp(this.range * Math.exp(clamp(delta, -1, 1)), nearRange, farRange)
  }

  reset() {
    this.aimUpTarget = 0
    this.yaw = Math.round(this.yaw / (2 * Math.PI)) * 2 * Math.PI + 0.623
    this.tilt = 0.093
    this.range = 18.65
  }

  update(boat: Vessel, sea: Sea, dt: number) {
    const { camera, target } = this
    this.currentYaw = damp(this.currentYaw, this.yaw, 19, dt)
    this.currentTilt = damp(this.currentTilt, this.tilt, 18, dt)
    this.currentRange = damp(this.currentRange, this.range, 11, dt)
    this.track = damp(this.track, boat.heading, 4.8, dt)
    const a = this.currentYaw - this.track
    const d = this.currentRange * clamp(0.52 / camera.aspect, 1, 1.5)
    const dist = d * Math.cos(this.currentTilt)
    const x = boat.position.x + dist * Math.sin(a)
    const z = boat.position.z + dist * Math.cos(a)
    const carrier = sea.rogue?.height(boat.position.x, boat.position.z) ?? 0
    const base = boat.position.y - carrier
    if (!this.started) this.height = base
    this.height = damp(this.height, base, 5.7, dt)
    this.aimUp = damp(this.aimUp, this.aimUpTarget, 3, dt)
    const targetY = carrier + 2.53 + 0.55 * this.height + 0.45 * base + this.aimUp
    const cameraY = carrier + 2.53 + this.height * 0.81 + d * Math.sin(this.currentTilt)
    const floor = sea.height(x, z) + 1.04
    let safety = floor
    for (let i = 1; i <= 6; i++) {
      const t = i * 0.103
      const hill = sea.height(x + (boat.position.x - x) * t, z + (boat.position.z - z) * t)
      const clearance = (hill + 0.65 - t * targetY) / (1 - t)
      safety = Math.max(safety, clearance)
    }
    const extra = Math.max(0, safety - cameraY)
    this.lift = this.started ? damp(this.lift, extra, extra > this.lift ? 11 : 2.7, dt) : extra
    this.started = true
    target.set(boat.position.x, targetY, boat.position.z)
    camera.position.set(x, Math.max(floor, cameraY + this.lift), z)
    // Field of view eases out on plane; the shake is a small jitter of the
    // eye and the aim that decays with the level handed in.
    this.fovExtra = damp(this.fovExtra, this.fovTarget, 4, dt)
    this.shakeLevel = damp(this.shakeLevel, this.shake, 9, dt)
    if (Math.abs(this.camera.fov - (this.baseFov + this.fovExtra)) > 0.01) {
      camera.fov = this.baseFov + this.fovExtra
      camera.updateProjectionMatrix()
    }
    if (this.shakeLevel > 0.002) {
      this.seed += dt * 37
      const s = this.shakeLevel * 0.22
      camera.position.x += Math.sin(this.seed * 1.7) * s
      camera.position.y += Math.sin(this.seed * 2.3 + 1.1) * s * 0.7
      target.x += Math.sin(this.seed * 2.9 + 2) * s * 0.5
      target.y += Math.cos(this.seed * 3.7) * s * 0.4
    }
    camera.lookAt(target)
  }
}

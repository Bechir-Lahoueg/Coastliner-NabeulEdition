import { Group, Vector3, type ShaderMaterial } from 'three'
import type { Ship, Traffic } from './traffic.ts'
import { headingTo } from './traffic.ts'
import { Rope } from './rope.ts'
import { Officer } from './officers.ts'

// The rescue (features.md §7 H): when the boat is out of fuel or stuck on
// the sand, the water police launch comes out from free water, an officer
// jumps across and makes a tow line fast on our bow, the launch runs ahead
// and tows us to deep water on the line while the second officer hauls, the
// line is cast off, the tank topped up, and the launch leaves. The timeline
// is a small state machine kept pure here; main.ts drives the camera and
// the hull with it. All tunables with units.
export const rescueConfig = {
  distressS: 20, // seconds out of fuel / aground before the rescue calls itself
  spawnM: 520, // the launch appears this far out, in free water
  approachKn: 26, // launch speed on the way in
  towKn: 6.5, // tow speed
  standOffM: 16, // the launch stops this far off our bow
  towLineM: 22, // launch stern to our bow under tow
  lineS: 9, // seconds to pass the line: 2 s across, 5 s at the bitt, 2 s back
  releaseS: 7, // seconds to cast off: 2 s across, 3 s at the bitt, 2 s back
  freeDepthM: 4, // the tow ends in water at least this deep …
  freeClearM: 70, // … and this far from any solid
  fuelGiftFrac: 0.25, // share of the tank handed over if we were dry
  shallowZodiacM: 0, // a zodiac comes instead if the water is shallower than this (owner: always the launch)
}

export type RescuePhase = 'off' | 'approach' | 'line' | 'tow' | 'release' | 'leave'

export interface RescueState {
  phase: RescuePhase
  t: number // seconds into the phase
  zodiac: boolean
  dry: boolean // we were out of fuel when the call went out
}

export const rescueOff = (): RescueState => ({ phase: 'off', t: 0, zodiac: false, dry: false })

// One step of the timeline. `arrived` says the launch reached the point the
// phase is driving it to (the boat, the free water, the horizon).
export function stepRescue(s: RescueState, dt: number, arrived: boolean): RescueState {
  const t = s.t + dt
  switch (s.phase) {
    case 'off':
      return s
    case 'approach':
      return arrived ? { ...s, phase: 'line', t: 0 } : { ...s, t }
    case 'line':
      return t >= rescueConfig.lineS ? { ...s, phase: 'tow', t: 0 } : { ...s, t }
    case 'tow':
      return arrived ? { ...s, phase: 'release', t: 0 } : { ...s, t }
    case 'release':
      return t >= rescueConfig.releaseS ? { ...s, phase: 'leave', t: 0 } : { ...s, t }
    case 'leave':
      return arrived ? rescueOff() : { ...s, t }
  }
}

// Is the line made fast at `t` seconds into the line / release phase? It is
// bent on after the officer's first crossing and cast off before the last.
export function lineFast(phase: RescuePhase, t: number) {
  if (phase === 'tow') return true
  if (phase === 'line') return t >= 2
  if (phase === 'release') return t < 5
  return false
}

// March from x, z along `toward` (unit, pointing at free water) until the
// water is deep and clear enough; the last point tried if never.
export function freeWater(
  x: number,
  z: number,
  toward: [number, number],
  depthAt: (x: number, z: number) => number,
  clearAt: (x: number, z: number) => number,
  maxM = 1500,
): [number, number] {
  let px = x,
    pz = z
  for (let d = 20; d <= maxM; d += 20) {
    px = x + toward[0] * d
    pz = z + toward[1] * d
    if (depthAt(px, pz) >= rescueConfig.freeDepthM && clearAt(px, pz) >= rescueConfig.freeClearM) return [px, pz]
  }
  return [px, pz]
}

export interface RescueScene {
  depthAt: (x: number, z: number) => number
  clearAt: (x: number, z: number) => number // distance to the nearest solid
  seaward: (x: number, z: number) => [number, number] // unit vector towards free water
  bow: (out: Vector3) => Vector3 // world position of our stem head, where the line leads aboard
  foredeck: (out: Vector3) => Vector3 // world position of the deck behind our bow bitts, where the officer stands
}

// What main.ts needs each frame: where the hull is held while on the line
// and under tow, and the text for the HUD.
export interface RescueFrame {
  hold: { x: number; z: number; heading: number; speed: number } | null
  text: string
  launch: Ship | null
}

export class Rescue {
  state = rescueOff()
  readonly group = new Group()
  private launch: Ship | null = null
  private free: [number, number] = [0, 0]
  private readonly traffic: Traffic
  private readonly scene: RescueScene
  private readonly rope: Rope
  private readonly hauler: Officer
  private readonly runner: Officer
  private readonly bow = new Vector3()
  private readonly stand = new Vector3()
  private readonly post = new Vector3()
  private readonly deck = new Vector3()
  private clock = 0

  constructor(traffic: Traffic, scene: RescueScene, material: ShaderMaterial) {
    this.traffic = traffic
    this.scene = scene
    this.rope = new Rope(material)
    this.hauler = new Officer(material)
    this.runner = new Officer(material)
    this.group.add(this.rope.mesh, this.hauler.group, this.runner.group)
    this.group.visible = false
  }

  get active() {
    return this.state.phase !== 'off'
  }

  // The call goes out: the launch appears out at sea and heads in.
  call(x: number, z: number, dry: boolean) {
    if (this.active) return
    const dir = this.scene.seaward(x, z)
    this.free = freeWater(x, z, dir, this.scene.depthAt, this.scene.clearAt)
    const zodiac = this.scene.depthAt(x, z) < rescueConfig.shallowZodiacM
    const sx = x + dir[0] * rescueConfig.spawnM,
      sz = z + dir[1] * rescueConfig.spawnM
    this.launch = this.traffic.summon(zodiac ? 'zodiac' : 'police', sx, sz, headingTo(sx, sz, x, z))
    this.state = { phase: 'approach', t: 0, zodiac, dry }
    this.group.visible = true
    this.rope.hide()
  }

  // Skip ahead: straight to the release in free water.
  skip() {
    if (!this.active || this.state.phase === 'release' || this.state.phase === 'leave') return
    this.state = { ...this.state, phase: 'release', t: 0 }
    if (this.launch) {
      this.launch.x = this.free[0]
      this.launch.z = this.free[1]
      this.launch.speed = 0
    }
  }

  // A point on the launch in its own frame (bow -z, water line y = 0).
  private onLaunch(out: Vector3, x: number, y: number, z: number) {
    return this.launch!.mesh.localToWorld(out.set(x, y, z))
  }

  update(dt: number, bx: number, bz: number, bHeading: number): RescueFrame {
    const s = this.state
    const launch = this.launch
    if (s.phase === 'off' || !launch) return { hold: null, text: '', launch: null }
    this.clock += dt
    const t = this.clock
    const c = rescueConfig
    let arrived = false
    let hold: RescueFrame['hold'] = null
    let text = ''
    const dir = this.scene.seaward(bx, bz)
    const L = launch.spec.lengthM
    const deckY = launch.spec.freeboardM
    switch (s.phase) {
      case 'approach': {
        // Stop off our bow, on the free-water side.
        const gx = bx + dir[0] * c.standOffM,
          gz = bz + dir[1] * c.standOffM
        this.traffic.order(launch, gx, gz, c.approachKn)
        arrived = launch.arrived
        const d = Math.hypot(launch.x - bx, launch.z - bz)
        text = `${launch.spec.name} on the way · ${Math.round(d)} m`
        break
      }
      case 'line':
        launch.goal = null
        launch.speed = 0
        text = s.t < 2 ? 'An officer jumps across' : s.t < 7 ? 'Making the line fast on the bow' : 'Line fast · taking the strain'
        break
      case 'tow': {
        this.traffic.order(launch, this.free[0], this.free[1], c.towKn)
        arrived = launch.arrived
        // The hull hangs one line length behind the launch, pointing after it.
        const sn = Math.sin(launch.heading),
          cs = Math.cos(launch.heading)
        const back = L * 0.5 + c.towLineM
        hold = { x: launch.x - sn * back, z: launch.z + cs * back, heading: launch.heading, speed: launch.speed }
        const left = Math.hypot(this.free[0] - bx, this.free[1] - bz)
        text = `Under tow · ${Math.round(left)} m to free water`
        break
      }
      case 'release':
        launch.goal = null
        launch.speed = 0
        text = s.t < 5 ? 'Casting off the line' : s.dry ? `Released · ${Math.round(c.fuelGiftFrac * 100)} % of the tank from the launch` : 'Released · you are free to go'
        break
      case 'leave': {
        const ax = launch.x + dir[0] * 900,
          az = launch.z + dir[1] * 900
        if (!launch.goal) this.traffic.order(launch, ax, az, c.approachKn)
        arrived = launch.arrived || Math.hypot(launch.x - bx, launch.z - bz) > 800
        text = ''
        break
      }
    }
    // The crew and the line. The hauler works the aft deck; the runner
    // crosses to our bow for the line and again to cast off.
    const bow = this.scene.bow(this.bow)
    const stand = this.scene.foredeck(this.stand)
    launch.mesh.updateMatrixWorld() // traffic moved it this frame; the render has not caught up yet
    const post = this.onLaunch(this.post, 0, deckY + 0.7, L * 0.5 - 1.2)
    this.onLaunch(this.deck, -0.9, deckY, L * 0.5 - 3.2)
    this.hauler.place(this.deck.x, this.deck.y, this.deck.z, launch.heading + Math.PI)
    this.hauler.pose = lineFast(s.phase, s.t) && s.phase !== 'release' ? 'haul' : 'stand'
    this.hauler.update(t)
    const crossing = (s.phase === 'line' || s.phase === 'release') && s.t < 2
    const back = (s.phase === 'line' && s.t >= 7) || (s.phase === 'release' && s.t >= 5)
    const atBow = (s.phase === 'line' && s.t >= 2 && s.t < 7) || (s.phase === 'release' && s.t >= 2 && s.t < 5)
    if (crossing && !this.runner.jumping && s.t < 0.5) this.runner.leap(t, stand.x, stand.y, stand.z, 2)
    else if (back && !this.runner.jumping && this.runner.pose !== 'stand') {
      this.onLaunch(this.deck, 0.9, deckY, L * 0.5 - 2.4)
      this.runner.leap(t, this.deck.x, this.deck.y, this.deck.z, 2)
    } else if (!this.runner.jumping) {
      if (atBow) {
        this.runner.place(stand.x, stand.y, stand.z, bHeading)
        this.runner.pose = 'work'
      } else if (s.phase === 'approach' || s.phase === 'leave' || (s.phase === 'line' && s.t < 2) || s.phase === 'tow' || (s.phase === 'release' && s.t >= 7)) {
        this.onLaunch(this.deck, 0.9, deckY, L * 0.5 - 2.4)
        this.runner.place(this.deck.x, this.deck.y, this.deck.z, launch.heading + Math.PI)
        this.runner.pose = 'stand'
      }
    }
    this.runner.update(t)
    if (lineFast(s.phase, s.t)) {
      const slack = s.phase === 'tow' ? 0.35 : 1.6
      this.rope.set(post.x, post.y, post.z, bow.x, bow.y, bow.z, slack)
    } else this.rope.hide()
    this.state = stepRescue(s, dt, arrived)
    if (this.state.phase === 'off') {
      this.traffic.dismiss(launch)
      this.launch = null
      this.group.visible = false
      this.rope.hide()
    }
    return { hold, text, launch }
  }
}

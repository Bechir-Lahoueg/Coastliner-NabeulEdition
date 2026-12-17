import { Group, Mesh, type ShaderMaterial } from 'three'
import { Yard, type Finish } from '../boat/yard.ts'
import type { Sea } from './spectrum.ts'
import type { Spray } from '../environment/spray.ts'
import { creatureGeometry } from './wildlife.ts'

// Rare dangers (features.md §7 I, owner request 2026-12-16): out in deep
// water a megalodon may start hunting the boat, or a giant octopus rise
// round it. A red warning says to run. Speed or distance shakes them off; a
// boat that stays slow is bitten (the megalodon, hull damage each bite) or
// wrapped (the octopus), and when it is lost a short cinematic takes it
// under, fades, and the boat wakes at the berth. Both creatures are fiction,
// tier 5. The timeline is pure (stepDanger) so it can be tested; the class
// animates the creatures and reports what the hull should do.

export const dangerConfig = {
  minDepthM: 30, // only in water at least this deep
  rollEveryS: 40, // how often fate is consulted while nothing is happening
  chance: 0.22, // share of rolls that start a hunt (both kinds together)
  minGapS: 240, // seconds after a hunt before the next can start
  warnS: 5, // the red warning stays this long, then the HUD row carries it
  slowKn: 3, // slower than this counts as not moving
  fastKn: 9, // faster than this counts as running
  escapeFastS: 18, // seconds of running that shake the hunter off
  escapeM: 380, // or this far from it
  biteEveryS: 7, // megalodon: seconds between bites while the boat is slow
  biteDamage: 0.34, // hull damage per bite (three bites and it is over)
  grabHoldS: 6, // octopus: seconds slow inside the ring before it grabs
  eatS: 10, // the cinematic
  respawnS: 3, // fade back in at the berth
  sharkSpeedMs: 7.5, // circling speed
  krakenSpeedMs: 3.2, // how fast the octopus drifts after the boat
  ringM: 16, // radius of the tentacle ring
}

export type DangerKind = 'megalodon' | 'kraken'
export type DangerPhase = 'off' | 'hunt' | 'eat' | 'respawn'

export interface DangerState {
  phase: DangerPhase
  kind: DangerKind
  t: number // seconds into the phase
  slowS: number // seconds the boat has been slow (and, for the octopus, inside the ring)
  fastS: number // seconds the boat has been running
  bites: number
}

export const dangerOff = (): DangerState => ({ phase: 'off', kind: 'megalodon', t: 0, slowS: 0, fastS: 0, bites: 0 })

export interface DangerInput {
  slow: boolean // boat under slowKn (octopus: and inside the ring)
  fast: boolean // boat over fastKn
  far: boolean // boat farther than escapeM from the creature
  damage: number // hull damage 0..1 after this frame's bites
}

// One step. The escape (far, or fast for escapeFastS) ends the hunt; the
// grab (octopus) or a hull with no damage left (megalodon) starts the end.
export function stepDanger(s: DangerState, dt: number, i: DangerInput): DangerState {
  const t = s.t + dt
  switch (s.phase) {
    case 'off':
      return s
    case 'hunt': {
      const slowS = i.slow ? s.slowS + dt : 0
      const fastS = i.fast ? s.fastS + dt : 0
      if (i.far || fastS >= dangerConfig.escapeFastS) return { ...s, phase: 'off', t: 0, slowS: 0, fastS: 0 }
      const lost = s.kind === 'kraken' ? slowS >= dangerConfig.grabHoldS : i.damage >= 1
      return lost ? { ...s, phase: 'eat', t: 0, slowS, fastS } : { ...s, t, slowS, fastS }
    }
    case 'eat':
      return t >= dangerConfig.eatS ? { ...s, phase: 'respawn', t: 0 } : { ...s, t }
    case 'respawn':
      return t >= dangerConfig.respawnS ? dangerOff() : { ...s, t }
  }
}

export const dangerName: Record<DangerKind, string> = { megalodon: 'Megalodon', kraken: 'Giant octopus' }

// What main.ts applies each frame.
export interface DangerFrame {
  warn: boolean // the red warning is up
  text: string // HUD row
  bite: number // hull damage dealt this frame
  shake: number
  fade: number // to black
  sinkM: number // hull pulled under (cinematic)
  capsizeRad: number
  held: boolean // the hull cannot move (wrapped / in the jaws)
  respawn: boolean // this frame the boat wakes at the berth
  rumble: number
  sub: number
}

const skinKraken: Finish = [0x5a2d3a, 0.55, 0.05]
const sucker: Finish = [0xc98f8f, 0.6, 0.03]
const eye: Finish = [0xf2d24a, 0.3, 0.1, 3]
const SEGMENTS = 9
const ARMS = 8

interface Tentacle {
  root: Group
  joints: Group[]
  angle: number
}

const KN = 0.514444

export class Danger {
  readonly group = new Group()
  state = dangerOff()
  private readonly material: ShaderMaterial
  private readonly random: () => number
  private nextRoll = 60
  private lastEnd = -1e9
  private clock = 0
  // The megalodon.
  private shark: Mesh | null = null
  private sx = 0
  private sz = 0
  private sHeading = 0
  private circle = 0 // angle round the boat
  private charge = -1 // time a charge began, or -1
  private lastBite = -1e9
  // The octopus.
  private kraken: Group | null = null
  private mantle: Mesh | null = null
  private tentacles: Tentacle[] = []
  private kx = 0
  private kz = 0

  constructor(material: ShaderMaterial, seed: number) {
    this.material = material
    let s = seed >>> 0 || 3
    this.random = () => {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      return ((s >>> 0) % 100000) / 100000
    }
  }

  get active() {
    return this.state.phase !== 'off'
  }

  private buildKraken() {
    const g = new Group()
    const y = new Yard()
    y.sphere([0, 0, 0], [5.2, 4.2, 5.6], skinKraken)
    y.sphere([0, 2.6, -1.5], [3.4, 2.4, 3.2], skinKraken) // the dome of the mantle
    for (const s of [-1, 1]) {
      y.sphere([s * 2.4, 1.2, -3.8], [0.9, 0.9, 0.7], eye)
      y.sphere([s * 2.4, 1.2, -4.45], [0.35, 0.5, 0.2], [0x101010, 0.3, 0.1])
    }
    const mg = y.finish()
    mg.computeBoundingSphere()
    this.mantle = new Mesh(mg, this.material)
    g.add(this.mantle)
    // Segment geometries, tapering towards the tip, with a row of suckers.
    const segs: Mesh[][] = []
    for (let i = 0; i < ARMS; i++) {
      const root = new Group()
      const angle = (i / ARMS) * Math.PI * 2
      root.position.set(Math.cos(angle) * 4.2, -0.8, Math.sin(angle) * 4.2)
      let parent: Group = root
      const joints: Group[] = []
      const chain: Mesh[] = []
      for (let k = 0; k < SEGMENTS; k++) {
        const len = 2.4 - k * 0.16
        const r0 = 0.95 - k * 0.09,
          r1 = 0.85 - k * 0.09
        const yd = new Yard()
        yd.rod([0, 0, 0], [0, len, 0], Math.max(0.12, r0), skinKraken, Math.max(0.1, r1), 10)
        for (let q = 0; q < 3; q++) yd.sphere([0, len * (0.2 + 0.3 * q), -Math.max(0.1, r0) * 0.95], [0.16, 0.12, 0.16], sucker)
        const sg = yd.finish()
        sg.computeBoundingSphere()
        const mesh = new Mesh(sg, this.material)
        const joint = new Group()
        joint.add(mesh)
        parent.add(joint)
        const next = new Group()
        next.position.set(0, len, 0)
        joint.add(next)
        parent = next
        joints.push(joint)
        chain.push(mesh)
      }
      g.add(root)
      this.tentacles.push({ root, joints, angle })
      segs.push(chain)
    }
    g.visible = false
    this.group.add(g)
    this.kraken = g
  }

  // Begin a hunt now (also from the console, window.__sp.danger.start).
  start(kind: DangerKind, bx: number, bz: number, heading: number) {
    if (this.active) return
    this.state = { phase: 'hunt', kind, t: 0, slowS: 0, fastS: 0, bites: 0 }
    const sn = Math.sin(heading),
      cs = Math.cos(heading)
    if (kind === 'megalodon') {
      if (!this.shark) {
        this.shark = new Mesh(creatureGeometry('megalodon'), this.material)
        this.group.add(this.shark)
      }
      this.shark.visible = true
      // From astern, 120 m back.
      this.circle = Math.PI
      this.sx = bx - sn * 120
      this.sz = bz + cs * 120
      this.charge = -1
      this.lastBite = -1e9
    } else {
      if (!this.kraken) this.buildKraken()
      this.kraken!.visible = true
      // Rising 60 m ahead, where the boat is going.
      this.kx = bx + sn * 60
      this.kz = bz - cs * 60
    }
  }

  private end() {
    if (this.shark) this.shark.visible = false
    if (this.kraken) this.kraken.visible = false
    this.lastEnd = this.clock
    this.state = dangerOff()
  }

  // bx, bz, heading, speedMs: the boat; depth: water under it.
  update(t: number, dt: number, bx: number, bz: number, heading: number, speedMs: number, damage: number, depth: number, sea: Sea, spray: Spray | null, allowed: boolean): DangerFrame {
    this.clock = t
    const c = dangerConfig
    const frame: DangerFrame = { warn: false, text: '', bite: 0, shake: 0, fade: 0, sinkM: 0, capsizeRad: 0, held: false, respawn: false, rumble: 0, sub: 0 }
    const s = this.state
    if (s.phase === 'off') {
      if (allowed && t > this.nextRoll) {
        this.nextRoll = t + c.rollEveryS
        if (depth >= c.minDepthM && t - this.lastEnd > c.minGapS && this.random() < c.chance) this.start(this.random() < 0.6 ? 'megalodon' : 'kraken', bx, bz, heading)
      }
      return frame
    }
    const kn = Math.abs(speedMs) / KN
    const water = sea.height(bx, bz)
    let bite = 0
    if (s.kind === 'megalodon' && this.shark) {
      const sh = this.shark
      const L = 17
      if (s.phase === 'hunt') {
        // Circling, tighter the longer the boat sits still; a charge and a
        // bite when it has been slow long enough.
        const r = 45 - 27 * Math.min(1, s.slowS / 6)
        const w = c.sharkSpeedMs / r
        this.circle += w * dt
        const cx = bx + Math.cos(this.circle) * r,
          cz = bz + Math.sin(this.circle) * r
        const tangent = Math.atan2(-Math.sin(this.circle), Math.cos(this.circle)) // game heading along the circle
        let y = water - L * 0.1 + Math.sin(t * 0.9) * 0.25
        let pitch = 0
        if (this.charge < 0 && kn < c.slowKn && s.slowS > 2 && t - this.lastBite > c.biteEveryS) this.charge = t
        if (this.charge >= 0) {
          const q = Math.min(1, (t - this.charge) / 2.2)
          // Straight at the hull, then up through the surface at it.
          const ax = this.sx,
            az = this.sz
          this.sx = ax + (bx - ax) * Math.min(1, q * 1.15)
          this.sz = az + (bz - az) * Math.min(1, q * 1.15)
          this.sHeading = Math.atan2(bx - ax, -(bz - az))
          y = water - L * 0.1 + Math.sin(q * Math.PI) * 4.5
          pitch = -0.6 * Math.sin(q * Math.PI)
          if (q >= 1) {
            this.charge = -1
            this.lastBite = t
            bite = c.biteDamage
            this.state = { ...this.state, bites: s.bites + 1 }
            frame.shake = 1
            if (spray) spray.splash(bx, bz, water, t, 5, 7)
            // Back out to the circle.
            this.sx = cx
            this.sz = cz
          }
        } else {
          this.sx += (cx - this.sx) * Math.min(1, dt * 2)
          this.sz += (cz - this.sz) * Math.min(1, dt * 2)
          this.sHeading = tangent
        }
        sh.position.set(this.sx, y, this.sz)
        sh.rotation.set(pitch, -this.sHeading, Math.sin(t * 1.3) * 0.1, 'YXZ')
        frame.rumble = 0.3
        frame.sub = 0.2 + 0.5 * Math.min(1, s.slowS / 6)
      } else if (s.phase === 'eat') {
        // Up under the hull, thrashing; the boat rolls over and goes down.
        const q = s.t / c.eatS
        const rise = Math.sin(Math.min(1, q * 2.5) * Math.PI * 0.5)
        this.sx = bx
        this.sz = bz
        sh.position.set(bx, water - 6 + rise * 7 - q * 4, bz)
        sh.rotation.set(-1.1 * rise + q * 0.6, -heading + Math.sin(t * 2.1) * 0.5, Math.sin(t * 3.7) * 0.4 * rise, 'YXZ')
        if (spray && Math.floor(t * 3) !== Math.floor((t - dt) * 3) && q < 0.7) spray.splash(bx, bz, water, t, 4, 8)
        frame.held = true
        frame.shake = 0.8 * (1 - q)
        frame.capsizeRad = 1.3 * Math.min(1, q * 1.6)
        frame.sinkM = 8 * Math.max(0, (q - 0.3) / 0.7)
        frame.fade = Math.max(0, (q - 0.7) / 0.3)
        frame.rumble = 1
        frame.sub = 1
      }
    } else if (s.kind === 'kraken' && this.kraken) {
      const k = this.kraken
      if (s.phase === 'hunt') {
        // Drifts after the boat; the ring tightens while the boat is slow.
        const dx = bx - this.kx,
          dz = bz - this.kz
        const d = Math.hypot(dx, dz) || 1
        const step = Math.min(d, c.krakenSpeedMs * dt)
        this.kx += (dx / d) * step
        this.kz += (dz / d) * step
        frame.rumble = 0.4
        frame.sub = 0.3 + 0.6 * Math.min(1, s.slowS / c.grabHoldS)
      } else if (s.phase === 'eat') {
        this.kx += (bx - this.kx) * Math.min(1, dt * 1.5)
        this.kz += (bz - this.kz) * Math.min(1, dt * 1.5)
        const q = s.t / c.eatS
        frame.held = true
        frame.shake = 0.6
        frame.capsizeRad = 0.9 * Math.min(1, q * 2)
        frame.sinkM = 9 * Math.max(0, (q - 0.25) / 0.75)
        frame.fade = Math.max(0, (q - 0.7) / 0.3)
        frame.rumble = 1
        frame.sub = 1
      }
      const inside = Math.hypot(bx - this.kx, bz - this.kz) < c.ringM + 4
      const kw = sea.height(this.kx, this.kz)
      k.position.set(this.kx, kw - 2.2 + Math.sin(t * 0.5) * 0.3, this.kz)
      k.rotation.y = -Math.atan2(bx - this.kx, -(bz - this.kz))
      // Tentacles: up out of the water in a ring, curling inward over the
      // boat as the grab closes; writhing all the while.
      const close = s.phase === 'eat' ? Math.min(1, s.t / 3) : 0.25 * Math.min(1, s.slowS / c.grabHoldS) * (inside ? 1 : 0.3)
      const ring = c.ringM * (1 - 0.8 * close)
      for (let i = 0; i < this.tentacles.length; i++) {
        const tn = this.tentacles[i]
        const a = tn.angle + Math.sin(t * 0.3 + i) * 0.15
        tn.root.position.set(Math.cos(a) * 4.2, -0.8, Math.sin(a) * 4.2)
        // The root leans outward to reach the ring, then the joints bend up and over.
        tn.root.rotation.set(0, -a + Math.PI / 2, 0)
        const reach = Math.atan2(ring - 4.2, 6)
        for (let j = 0; j < tn.joints.length; j++) {
          const f = j / (tn.joints.length - 1)
          const writhe = Math.sin(t * 1.7 + i * 1.3 + j * 0.8) * 0.12 + Math.sin(t * 0.7 + j * 0.5) * 0.08
          // Lean out along the ring first, then rise, then curl back in over the centre.
          const bend = j === 0 ? -reach : f < 0.45 ? 0.22 : 0.3 + 0.55 * close
          tn.joints[j].rotation.set(bend + writhe, 0, Math.cos(t * 1.1 + i + j) * 0.06)
        }
      }
      if (spray && s.phase === 'hunt' && Math.floor(t * 2) !== Math.floor((t - dt) * 2)) {
        const i = Math.floor(this.random() * ARMS)
        const a = this.tentacles[i].angle
        spray.splash(this.kx + Math.cos(a) * ring * 0.8, this.kz + Math.sin(a) * ring * 0.8, kw, t, 1.2, 2)
      }
    }
    // The step.
    const d = Math.hypot(bx - (s.kind === 'megalodon' ? this.sx : this.kx), bz - (s.kind === 'megalodon' ? this.sz : this.kz))
    const insideRing = s.kind === 'kraken' ? d < c.ringM + 4 : true
    const after = stepDanger(this.state, dt, { slow: kn < c.slowKn && insideRing, fast: kn > c.fastKn, far: d > c.escapeM, damage: Math.min(1, damage + bite) })
    frame.bite = bite
    if (after.phase === 'off' && s.phase === 'hunt') {
      this.end()
      frame.text = `Escaped the ${dangerName[s.kind].toLowerCase()}`
      return frame
    }
    if (after.phase === 'respawn' && s.phase === 'eat') frame.respawn = true
    if (after.phase === 'respawn') frame.fade = 1 - after.t / c.respawnS
    if (after.phase === 'off') this.end()
    else this.state = after
    const name = dangerName[s.kind]
    if (after.phase === 'hunt') {
      frame.warn = after.t < c.warnS
      const left = Math.max(0, c.escapeFastS - after.fastS)
      frame.text = `RARE · ${name} · ${Math.round(d)} m · hold ${c.fastKn} kn for ${Math.ceil(left)} s or get ${c.escapeM} m away` + (s.kind === 'megalodon' ? ` · bites ${after.bites}/3` : after.slowS > 0 ? ` · grab in ${Math.ceil(c.grabHoldS - after.slowS)} s` : '')
    } else if (after.phase === 'eat') frame.text = s.kind === 'megalodon' ? 'The megalodon has the hull' : 'Wrapped and pulled under'
    return frame
  }
}

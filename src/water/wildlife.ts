import { Group, Mesh, type BufferGeometry, type ShaderMaterial } from 'three'
import { Yard, type Finish, type Pt } from '../boat/yard.ts'
import type { Sea } from './spectrum.ts'
import type { Spray } from '../environment/spray.ts'
import { pickSighting, species, type Species } from './wildlife-table.ts'

// Surface wildlife: procedural bodies built with the boat yard so they take
// the fleet finish, animated above the water (the water is opaque, so only
// what breaks the surface is seen): porpoising dolphins, whales that surface,
// blow and sometimes breach, a shark fin circling, and the megalodon.

const skinDolphin: Finish = [0x5c6670, 0.55, 0.05]
const bellyDolphin: Finish = [0xb9bfc4, 0.6, 0.03]
const skinWhale: Finish = [0x3a4450, 0.6, 0.04]
const skinGiant: Finish = [0x4a5a74, 0.6, 0.04]
const skinShark: Finish = [0x5a5f5a, 0.62, 0.04]
const skinMeg: Finish = [0x3b3f3d, 0.65, 0.04]

function fin(y: Yard, base: Pt[], tip: Pt, finish: Finish) {
  const tip2: Pt = [tip[0] + 0.01, tip[1], tip[2] + 0.01]
  y.panel(base, [tip, tip2], finish)
  y.panel(base, [tip, tip2], finish, true)
}

// Body along z (nose towards -z), water line through y = 0 when at rest.
export function creatureGeometry(kind: Species): BufferGeometry {
  const y = new Yard()
  const L = species[kind].length
  if (kind === 'dolphins') {
    y.sphere([0, 0, 0], [0.24, 0.27, L * 0.46], skinDolphin)
    y.sphere([0, -0.05, 0.05], [0.2, 0.2, L * 0.4], bellyDolphin)
    y.sphere([0, 0.02, -L * 0.48], [0.08, 0.08, 0.22], skinDolphin)
    fin(y, [[0, 0.2, -0.15], [0, 0.2, 0.3]], [0, 0.6, 0.28], skinDolphin)
    fin(y, [[-0.12, 0.02, L * 0.42], [0.12, 0.02, L * 0.42]], [0, 0.0, L * 0.42], skinDolphin)
    y.box([0, 0.02, L * 0.46], [0.9, 0.04, 0.3], skinDolphin, 0.01)
    for (const s of [-1, 1]) y.box([s * 0.3, -0.08, -0.2], [0.4, 0.04, 0.2], skinDolphin, 0.01, [0, 0, s * 0.5])
  } else if (kind === 'whale' || kind === 'giant') {
    const skin = kind === 'whale' ? skinWhale : skinGiant
    const w = L * 0.075
    y.sphere([0, 0, 0], [w, w * 1.1, L * 0.5], skin)
    y.sphere([0, -0.2 * w, -L * 0.3], [w * 0.9, w * 0.8, L * 0.22], skin)
    fin(y, [[0, w * 0.9, L * 0.2], [0, w * 0.9, L * 0.32]], [0, w * 1.5, L * 0.33], skin)
    y.box([0, 0, L * 0.5], [L * 0.22, w * 0.2, L * 0.06], skin, 0.05)
    for (const s of [-1, 1]) y.box([s * w * 1.2, -w * 0.5, -L * 0.15], [L * 0.1, w * 0.15, L * 0.06], skin, 0.03, [0, 0, s * 0.4])
  } else {
    const skin = kind === 'shark' ? skinShark : skinMeg
    const w = L * 0.09
    y.sphere([0, 0, 0], [w, w * 1.2, L * 0.5], skin)
    y.sphere([0, 0, -L * 0.42], [w * 0.6, w * 0.6, L * 0.14], skin)
    fin(y, [[0, w, -L * 0.08], [0, w, L * 0.14]], [0, w + L * 0.17, L * 0.12], skin)
    fin(y, [[0, 0, L * 0.42], [0, 0, L * 0.5]], [0, L * 0.2, L * 0.55], skin)
    fin(y, [[0, 0, L * 0.44], [0, 0, L * 0.5]], [0, -L * 0.11, L * 0.53], skin)
    for (const s of [-1, 1]) fin(y, [[s * w * 0.8, -w * 0.3, -L * 0.15], [s * w * 0.8, -w * 0.3, -L * 0.02]], [s * (w + L * 0.14), -w * 0.5, L * 0.08], skin)
  }
  const g = y.finish()
  g.computeBoundingSphere()
  return g
}

interface Animal {
  mesh: Mesh
  // path state
  x: number
  z: number
  heading: number
  speed: number
  phase: number
  lane: number
  wasUp: boolean
}

interface Sighting {
  kind: Species
  animals: Animal[]
  born: number
  ends: number
  breachAt: number // time of a breach, or -1
}

const geometryCache = new Map<Species, BufferGeometry>()
function geometry(kind: Species) {
  let g = geometryCache.get(kind)
  if (!g) geometryCache.set(kind, (g = creatureGeometry(kind)))
  return g
}

export class Wildlife {
  readonly group = new Group()
  private sighting: Sighting | null = null
  private nextRoll = 25
  private readonly material: ShaderMaterial
  private readonly random: () => number
  onSighting: ((name: string) => void) | null = null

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

  get current() {
    return this.sighting?.kind ?? null
  }

  private spawn(kind: Species, bx: number, bz: number, heading: number, t: number) {
    const info = species[kind]
    const count = kind === 'dolphins' ? 3 + Math.floor(this.random() * 3) : 1
    const animals: Animal[] = []
    // Ahead and to one side of the boat, moving roughly the same way.
    const side = this.random() < 0.5 ? -1 : 1
    const ahead = 70 + this.random() * 60
    const off = side * (25 + this.random() * 30)
    const sn = Math.sin(heading),
      cs = Math.cos(heading)
    for (let i = 0; i < count; i++) {
      const mesh = new Mesh(geometry(kind), this.material)
      mesh.visible = false
      this.group.add(mesh)
      const lane = (i - (count - 1) / 2) * 3.5
      animals.push({
        mesh,
        x: bx + sn * ahead + cs * (off + lane),
        z: bz - cs * ahead + sn * (off + lane),
        heading: heading + (this.random() - 0.5) * 0.4,
        speed: kind === 'dolphins' ? 6 : kind === 'shark' ? 3 : kind === 'megalodon' ? 3.5 : 2.2,
        phase: this.random() * 6.283,
        lane,
        wasUp: false,
      })
    }
    const breach = (kind === 'whale' || kind === 'giant') && this.random() < 0.35 ? t + 15 + this.random() * 20 : kind === 'megalodon' ? t + 12 + this.random() * 15 : -1
    this.sighting = { kind, animals, born: t, ends: t + info.duration, breachAt: breach }
    this.onSighting?.(info.name)
  }

  private clear() {
    if (!this.sighting) return
    for (const a of this.sighting.animals) this.group.remove(a.mesh)
    this.sighting = null
  }

  // depth: metres of water under the boat (from the shore field).
  update(t: number, dt: number, bx: number, bz: number, heading: number, depth: number, sea: Sea, spray: Spray | null) {
    if (dt <= 0) return
    if (!this.sighting) {
      if (t > this.nextRoll) {
        this.nextRoll = t + 20 + this.random() * 15
        const kind = pickSighting(depth, this.random())
        if (kind) this.spawn(kind, bx, bz, heading, t)
      }
      return
    }
    const s = this.sighting
    const far = s.animals.every((a) => Math.hypot(a.x - bx, a.z - bz) > 700)
    if (t > s.ends || far) {
      this.clear()
      this.nextRoll = t + 10
      return
    }
    const kind = s.kind
    const L = species[kind].length
    for (const a of s.animals) {
      // Drift along the heading; sharks circle the boat instead.
      if (kind === 'shark' || kind === 'megalodon') {
        const r = kind === 'shark' ? 28 : 45
        const ang = t * (a.speed / r) + a.phase
        a.x = bx + Math.cos(ang) * r
        a.z = bz + Math.sin(ang) * r
        a.heading = Math.atan2(-Math.sin(ang), -Math.cos(ang)) + Math.PI / 2 // tangent, game heading
      } else {
        a.heading += Math.sin(t * 0.13 + a.phase) * 0.08 * dt
        a.x += Math.sin(a.heading) * a.speed * dt
        a.z -= Math.cos(a.heading) * a.speed * dt
      }
      const water = sea.height(a.x, a.z)
      let y = water,
        pitch = 0,
        roll = 0
      let visible = true
      if (kind === 'dolphins') {
        // Porpoising: a leap every 2.2 s, under water between leaps.
        const p = (t * 2.86 + a.phase) % 6.283
        const arc = Math.sin(p)
        y = water + (arc > 0 ? arc * 1.7 - 0.2 : arc * 1.2 - 0.3)
        pitch = -Math.cos(p) * 0.9 * (arc > -0.2 ? 1 : 0.3)
        const up = arc > 0
        if (up !== a.wasUp && spray) spray.splash(a.x, a.z, water, t, up ? 0.6 : 1.1, 1.2)
        a.wasUp = up
        visible = y > water - 0.6
      } else if (kind === 'whale' || kind === 'giant') {
        const breaching = s.breachAt > 0 && t > s.breachAt && t < s.breachAt + 4.5
        if (breaching) {
          const q = (t - s.breachAt) / 4.5
          const arc = Math.sin(q * Math.PI)
          y = water + arc * L * 0.45 - L * 0.1
          pitch = -1.1 + q * 2.4
          roll = q * 0.9
          if (q > 0.55 && !a.wasUp && spray) {
            spray.splash(a.x, a.z, water, t, 4 + L * 0.15, L * 0.5)
            a.wasUp = true
          }
          visible = true
        } else {
          // Slow surfacing cycle: back and dorsal out for a few seconds, then down.
          const p = Math.sin(t * 0.45 + a.phase)
          y = water + (p > 0.3 ? -L * 0.055 + (p - 0.3) * L * 0.07 : -L * 0.12 - (0.3 - p) * L * 0.3)
          const blow = p > 0.75 && Math.sin(t * 0.45 + a.phase + 0.02) < p
          if (blow && spray && Math.floor(t * 8) % 8 === 0) spray.blow(a.x - Math.sin(a.heading) * L * 0.3, a.z + Math.cos(a.heading) * L * 0.3, y + L * 0.07, t, L * 0.4)
          a.wasUp = false
          visible = y > water - L * 0.12
        }
      } else {
        // Fin cutting the surface; the megalodon breaches once.
        const breaching = s.breachAt > 0 && t > s.breachAt && t < s.breachAt + 3.6
        if (breaching) {
          const q = (t - s.breachAt) / 3.6
          const arc = Math.sin(q * Math.PI)
          y = water + arc * L * 0.5 - L * 0.12
          pitch = -1.0 + q * 2.0
          if (q > 0.6 && !a.wasUp && spray) {
            spray.splash(a.x, a.z, water, t, 3 + L * 0.2, L * 0.45)
            a.wasUp = true
          }
        } else {
          y = water - L * 0.1 + Math.sin(t * 0.7 + a.phase) * L * 0.015
          a.wasUp = false
        }
        visible = true
      }
      a.mesh.visible = visible
      a.mesh.position.set(a.x, y, a.z)
      a.mesh.rotation.set(pitch, -a.heading, roll, 'YXZ')
    }
  }
}

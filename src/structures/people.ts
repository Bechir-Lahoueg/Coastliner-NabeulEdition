import { Group, Mesh, type BufferGeometry, type ShaderMaterial } from 'three'
import { Builder, type Color } from './builder.ts'

// Walkers on the Es-Sqala pier (features.md §3): a few simple figures that
// stroll out to the end and back, lean on the rail and turn round. Built with
// the structure builder so they take the structure material. Tier 5 colour.

const skin: Color[] = [
  [0.78, 0.6, 0.48],
  [0.62, 0.45, 0.32],
  [0.46, 0.32, 0.22],
]
const shirts: Color[] = [
  [0.9, 0.9, 0.88],
  [0.2, 0.32, 0.6],
  [0.76, 0.22, 0.2],
  [0.95, 0.8, 0.3],
  [0.25, 0.5, 0.35],
  [0.1, 0.1, 0.12],
  [0.85, 0.5, 0.65],
]
const trousers: Color[] = [
  [0.2, 0.22, 0.3],
  [0.5, 0.45, 0.36],
  [0.1, 0.1, 0.12],
  [0.7, 0.7, 0.68],
]

function torsoGeometry(height: number, shirt: Color, face: Color, hair: Color): BufferGeometry {
  const b = new Builder()
  const h = height
  const legs = h * 0.47
  b.box(0, legs + h * 0.21, 0, 0.38 * (h / 1.7), h * 0.42, 0.22 * (h / 1.7), 0, shirt) // torso
  b.box(0, legs + h * 0.47, 0, 0.5 * (h / 1.7), h * 0.08, 0.2 * (h / 1.7), 0, shirt) // shoulders
  for (const s of [-1, 1]) b.box(s * 0.25 * (h / 1.7), legs + h * 0.24, 0, 0.09, h * 0.36, 0.09, 0, face) // arms
  b.box(0, legs + h * 0.47 + h * 0.08, 0, 0.17, h * 0.13, 0.19, 0, face) // head
  b.box(0, legs + h * 0.47 + h * 0.15, -0.01, 0.19, h * 0.04, 0.21, 0, hair)
  return b.build()
}

function legGeometry(height: number, color: Color): BufferGeometry {
  const b = new Builder()
  const legs = height * 0.47
  b.box(0, -legs / 2, 0, 0.12, legs, 0.14, 0, color)
  return b.build()
}

interface Walker {
  group: Group
  left: Mesh
  right: Mesh
  s: number // metres along the pier
  t: number // metres across
  speed: number // m/s, sign = direction
  phase: number
  pause: number // seconds left standing at the rail
  height: number
}

export interface Promenade {
  length: number
  width: number
  // Deck position and height at s along, t across.
  at(s: number, t: number): [number, number, number]
  heading: number // game heading of the pier
}

export class People {
  readonly group = new Group()
  private readonly walkers: Walker[] = []
  private readonly deck: Promenade
  private random: () => number

  constructor(material: ShaderMaterial, deck: Promenade, count: number, seed: number) {
    this.deck = deck
    let s = seed >>> 0 || 7
    this.random = () => {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      return ((s >>> 0) % 100000) / 100000
    }
    const r = this.random
    for (let i = 0; i < count; i++) {
      const height = 1.5 + r() * 0.35
      const shirt = shirts[Math.floor(r() * shirts.length)]
      const face = skin[Math.floor(r() * skin.length)]
      const hair: Color = r() < 0.7 ? [0.08, 0.06, 0.05] : [0.3, 0.2, 0.12]
      const trouser = trousers[Math.floor(r() * trousers.length)]
      const g = new Group()
      const body = new Mesh(torsoGeometry(height, shirt, face, hair), material)
      const left = new Mesh(legGeometry(height, trouser), material)
      const right = new Mesh(legGeometry(height, trouser), material)
      const hip = height * 0.47
      left.position.set(-0.08, hip, 0)
      right.position.set(0.08, hip, 0)
      g.add(body, left, right)
      this.group.add(g)
      this.walkers.push({
        group: g,
        left,
        right,
        s: 2 + r() * (deck.length - 4),
        t: (r() - 0.5) * (deck.width - 1.6),
        speed: (0.7 + r() * 0.7) * (r() < 0.5 ? -1 : 1),
        phase: r() * 6.283,
        pause: 0,
        height,
      })
    }
  }

  update(time: number, dt: number) {
    const d = this.deck
    for (const w of this.walkers) {
      if (w.pause > 0) {
        w.pause -= dt
      } else {
        w.s += w.speed * dt
        if (w.s > d.length - 1.5 || w.s < 1.5) {
          w.s = Math.max(1.5, Math.min(d.length - 1.5, w.s))
          // Linger at the end or the root, then walk back.
          w.pause = 4 + this.random() * 12
          w.speed = -w.speed
          w.t = (this.random() - 0.5) * (d.width - 1.6)
        } else if (this.random() < dt * 0.02) {
          // Stop at the rail for a while.
          w.pause = 5 + this.random() * 15
          w.t = Math.sign(w.t || 1) * (d.width / 2 - 0.5)
        }
      }
      const [x, y, z] = d.at(w.s, w.t)
      w.group.position.set(x, y, z)
      const walking = w.pause <= 0
      // Face the way of travel, or the sea when standing at the rail.
      const facing = walking ? d.heading + (w.speed > 0 ? 0 : Math.PI) : d.heading + (w.t > 0 ? Math.PI / 2 : -Math.PI / 2)
      w.group.rotation.y = -facing
      const swing = walking ? Math.sin(time * 6 + w.phase) * 0.55 : 0
      w.left.rotation.x = swing
      w.right.rotation.x = -swing
      w.group.position.y += walking ? Math.abs(Math.sin(time * 6 + w.phase)) * 0.03 : 0
    }
  }
}

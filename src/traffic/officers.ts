import { Group, Mesh, type ShaderMaterial } from 'three'
import { Yard, type Finish } from '../boat/yard.ts'

// The rescue crew (features.md §7 H): two officers of the water police built
// in the boat yard (so they take the fleet finish like their launch), with
// arms and legs that swing. One hauls the line on the launch's aft deck, the
// other jumps across to make the line fast on our bow and back again.
// Figures are generic (tier 5): dark blue uniform, white cap, orange life
// jacket.

const uniform: Finish = [0x1d2a4a, 0.8, 0.02]
const jacket: Finish = [0xe8641a, 0.7, 0.02]
const skin: Finish = [0xb98a66, 0.75, 0.02]
const cap: Finish = [0xf0f0ea, 0.7, 0.02]
const boot: Finish = [0x15181c, 0.6, 0.05]

export type Pose = 'stand' | 'haul' | 'work' | 'jump'

function part(build: (y: Yard) => void, material: ShaderMaterial) {
  const y = new Yard()
  build(y)
  const g = y.finish()
  g.computeBoundingSphere()
  return new Mesh(g, material)
}

export class Officer {
  readonly group = new Group()
  private readonly armL: Mesh
  private readonly armR: Mesh
  private readonly legL: Mesh
  private readonly legR: Mesh
  private readonly body: Mesh
  pose: Pose = 'stand'
  // A jump in progress: from, to, start time, duration.
  private jump: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; t0: number; dur: number } | null = null
  phase = Math.random() * 6.283

  constructor(material: ShaderMaterial) {
    const H = 1.78
    const hip = H * 0.47
    this.body = part((y) => {
      y.box([0, hip + H * 0.2, 0], [0.4, H * 0.4, 0.24], uniform, 0.03)
      y.box([0, hip + H * 0.22, 0], [0.44, H * 0.3, 0.3], jacket, 0.04) // life jacket
      y.box([0, hip + H * 0.46, 0], [0.5, 0.1, 0.22], uniform, 0.02) // shoulders
      y.sphere([0, hip + H * 0.47 + 0.19, 0], [0.11, 0.13, 0.12], skin) // head
      y.box([0, hip + H * 0.47 + 0.3, 0.01], [0.26, 0.07, 0.27], cap, 0.02) // cap
      y.box([0, hip + H * 0.47 + 0.27, -0.14], [0.24, 0.02, 0.1], boot) // peak
    }, material)
    const arm = (side: number) =>
      part((y) => {
        y.box([0, -H * 0.17, 0], [0.1, H * 0.34, 0.1], uniform, 0.02)
        y.sphere([0, -H * 0.36, 0], [0.055, 0.06, 0.055], skin)
        void side
      }, material)
    const leg = () =>
      part((y) => {
        y.box([0, -hip * 0.5, 0], [0.14, hip, 0.15], uniform, 0.02)
        y.box([0, -hip + 0.05, 0.03], [0.14, 0.1, 0.24], boot, 0.02)
      }, material)
    this.armL = arm(-1)
    this.armR = arm(1)
    this.legL = leg()
    this.legR = leg()
    this.armL.position.set(-0.3, hip + H * 0.44, 0)
    this.armR.position.set(0.3, hip + H * 0.44, 0)
    this.legL.position.set(-0.1, hip, 0)
    this.legR.position.set(0.1, hip, 0)
    this.group.add(this.body, this.armL, this.armR, this.legL, this.legR)
  }

  // Stand at x, y, z facing `heading` (game heading, 0 = -z).
  place(x: number, y: number, z: number, heading: number) {
    this.group.position.set(x, y, z)
    this.group.rotation.set(0, -heading, 0)
  }

  // Start a jump from the current place to x, y, z over `dur` seconds.
  leap(t: number, bx: number, by: number, bz: number, dur = 2) {
    const p = this.group.position
    this.jump = { ax: p.x, ay: p.y, az: p.z, bx, by, bz, t0: t, dur }
    this.pose = 'jump'
    this.group.rotation.y = -Math.atan2(bx - p.x, -(bz - p.z))
  }

  get jumping() {
    return this.jump !== null
  }

  update(t: number) {
    const j = this.jump
    if (j) {
      const q = Math.min(1, (t - j.t0) / j.dur)
      const arc = Math.sin(q * Math.PI) * 1.6
      this.group.position.set(j.ax + (j.bx - j.ax) * q, j.ay + (j.by - j.ay) * q + arc, j.az + (j.bz - j.az) * q)
      // Arms out, legs tucked.
      this.armL.rotation.set(-2.6, 0, 0.5)
      this.armR.rotation.set(-2.6, 0, -0.5)
      this.legL.rotation.x = -0.9
      this.legR.rotation.x = -0.5
      if (q >= 1) {
        this.jump = null
        this.pose = 'stand'
      }
      return
    }
    const w = t * 4.2 + this.phase
    switch (this.pose) {
      case 'haul': {
        // Hand over hand on the line: arms forward, alternating pull.
        const pull = Math.sin(w)
        this.armL.rotation.set(-1.3 + 0.5 * pull, 0, 0.15)
        this.armR.rotation.set(-1.3 - 0.5 * pull, 0, -0.15)
        this.legL.rotation.x = 0.35
        this.legR.rotation.x = -0.35
        this.body.rotation.x = 0.18 + 0.08 * pull
        break
      }
      case 'work': {
        // Bent over the bitt, hands busy.
        const busy = Math.sin(w * 1.6)
        this.body.rotation.x = 0.55
        this.armL.rotation.set(-1.9 + 0.3 * busy, 0, 0.3)
        this.armR.rotation.set(-1.9 - 0.3 * busy, 0, -0.3)
        this.legL.rotation.x = 0.5
        this.legR.rotation.x = 0.5
        break
      }
      default: {
        // Standing, a small sway, one hand on the rail.
        const sway = Math.sin(t * 0.9 + this.phase) * 0.05
        this.body.rotation.x = sway
        this.armL.rotation.set(0.1 + sway, 0, 0.12)
        this.armR.rotation.set(-0.6, 0, -0.12)
        this.legL.rotation.x = 0
        this.legR.rotation.x = 0
      }
    }
  }
}

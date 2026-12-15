// Outboards on the transom (features.md §8): one to four motors built with
// the boat yard, scaled by the motor's size class, spaced across the transom
// and tilted with the running trim. Shared finishes from the hull.
import { Group, Mesh, type BufferGeometry, type ShaderMaterial } from 'three'
import { Yard, black, iron, rubber, steel, type Finish, type Pt } from './yard.ts'
import type { Stage } from './motors.ts'

const cowlYamaha: Finish = [0x2a2f36, 0.42, 0.28]
const cowlSuzuki: Finish = [0x1d1f22, 0.4, 0.3]
const cowlMercury: Finish = [0x16181b, 0.36, 0.34]
const stripe: Finish = [0xc9ccd0, 0.4, 0.3]
const lid: Finish = [0x4a5058, 0.42, 0.3]

// Transom face: the hull's stern plate sits near z 6.2 and is 1.9 m to each
// side at the sheer; the bracket hangs the motors just behind it.
const TRANSOM_Z = 6.32
const BRACKET_Y = 1.05

function cowlFor(brand: string): Finish {
  if (brand === 'Suzuki') return cowlSuzuki
  if (brand.startsWith('Mercury')) return cowlMercury
  return cowlYamaha
}

// One motor at the origin, propeller shaft along +z (astern), scaled by s.
function motor(y: Yard, x: number, s: number, brand: string) {
  const cowl = cowlFor(brand)
  const at = (px: number, py: number, pz: number): Pt => [x + px * s, BRACKET_Y + py * s, TRANSOM_Z + pz * s]
  // Mounting bracket and swivel.
  y.box(at(0, 0.05, 0.08), [0.46 * s, 0.42 * s, 0.16 * s], iron, 0.02)
  y.rod(at(0, -0.2, 0.26), at(0, 0.45, 0.26), 0.07 * s, steel)
  // Midsection and lower unit down to the propeller.
  y.box(at(0, -0.35, 0.34), [0.3 * s, 0.9 * s, 0.42 * s], iron, 0.05)
  y.box(at(0, -0.98, 0.3), [0.12 * s, 0.5 * s, 0.56 * s], black, 0.04)
  y.sphere(at(0, -1.28, 0.42), [0.11 * s, 0.11 * s, 0.34 * s], black)
  y.box(at(0, -1.12, 0.1), [0.02 * s, 0.26 * s, 0.6 * s], black, 0) // skeg/anti-ventilation plate
  // Three propeller blades on a hub.
  y.rod(at(0, -1.28, 0.62), at(0, -1.28, 0.78), 0.05 * s, steel)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    y.box(at(Math.sin(a) * 0.14, -1.28 + Math.cos(a) * 0.14, 0.73), [0.26 * s, 0.07 * s, 0.03 * s], steel, 0.01, [0.35, 0, a])
  }
  // Cowl with a lighter top panel and a brand stripe.
  y.box(at(0, 0.62, 0.3), [0.5 * s, 0.72 * s, 0.68 * s], cowl, 0.08)
  y.box(at(0, 1.02, 0.3), [0.44 * s, 0.1 * s, 0.6 * s], lid, 0.03)
  y.box(at(0, 0.55, 0.65), [0.42 * s, 0.05 * s, 0.03 * s], stripe, 0.005)
  // Tiller cover and the rubber boot at the transom.
  y.box(at(0, 0.3, -0.06), [0.2 * s, 0.16 * s, 0.1 * s], rubber, 0.03)
}

export function outboardGeometry(stage: Stage): BufferGeometry {
  const y = new Yard()
  const n = stage.list.length
  const widest = Math.max(...stage.list.map((m) => m.size))
  const pitch = Math.min(0.92, 3.2 / Math.max(1, n)) * (0.6 + 0.4 * widest) // centre to centre
  stage.list.forEach((m, i) => {
    const x = (i - (n - 1) / 2) * pitch
    motor(y, x, 0.78 * m.size, m.brand)
  })
  const g = y.finish()
  g.computeBoundingSphere()
  return g
}

export class Outboards {
  readonly group = new Group()
  private mesh: Mesh | null = null
  private key = ''
  private readonly material: ShaderMaterial

  constructor(material: ShaderMaterial) {
    this.material = material
  }

  set(stage: Stage) {
    if (stage.key === this.key) return
    this.key = stage.key
    if (this.mesh) {
      this.group.remove(this.mesh)
      this.mesh.geometry.dispose()
    }
    this.mesh = new Mesh(outboardGeometry(stage), this.material)
    this.group.add(this.mesh)
  }

  // Motors swing with the helm and trim out as the hull climbs on plane.
  update(rudder: number, plane: number) {
    this.group.position.set(0, 0, TRANSOM_Z)
    this.group.rotation.set(-plane * 0.12, -rudder * 0.5, 0, 'YXZ')
    if (this.mesh) this.mesh.position.set(0, 0, -TRANSOM_Z)
  }
}

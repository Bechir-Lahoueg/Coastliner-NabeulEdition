import { BufferAttribute, BufferGeometry, Mesh, type ShaderMaterial } from 'three'

// A tow line (features.md §7 H): a tube of `segments` rings between two
// points, rebuilt every frame with a catenary sag, in the fleet finish so it
// shades like the boats' own rope. Only the vertex positions and normals
// change; the index is fixed.
const SIDES = 6
const ROPE_COLOUR = [0.78, 0.76, 0.6]

// The sag at parameter s (0..1) of a line `length` metres long: a parabola,
// `slack` metres deep at the middle.
export function sagAt(s: number, slack: number) {
  return -4 * slack * s * (1 - s)
}

export class Rope {
  readonly mesh: Mesh
  private readonly segments: number
  private readonly positions: Float32Array
  private readonly normals: Float32Array
  private readonly radius: number

  constructor(material: ShaderMaterial, segments = 22, radius = 0.075) {
    this.segments = segments
    this.radius = radius
    const rings = segments + 1
    const n = rings * SIDES
    this.positions = new Float32Array(n * 3)
    this.normals = new Float32Array(n * 3)
    const albedo = new Float32Array(n * 3)
    const surface = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      albedo.set(ROPE_COLOUR, i * 3)
      surface.set([0.9, 0, 0], i * 3)
    }
    const index: number[] = []
    for (let r = 0; r < segments; r++) {
      for (let k = 0; k < SIDES; k++) {
        const a = r * SIDES + k,
          b = r * SIDES + ((k + 1) % SIDES),
          c = a + SIDES,
          d = b + SIDES
        index.push(a, c, b, b, c, d)
      }
    }
    const geometry = new BufferGeometry()
    // BufferAttribute (not Float32BufferAttribute, which copies) so the
    // arrays written in set() are the ones the GPU reads.
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(this.normals, 3))
    geometry.setAttribute('albedo', new BufferAttribute(albedo, 3))
    geometry.setAttribute('surface', new BufferAttribute(surface, 3))
    geometry.setIndex(index)
    this.mesh = new Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  hide() {
    this.mesh.visible = false
  }

  // Lay the line from a to b with `slack` metres of sag.
  set(ax: number, ay: number, az: number, bx: number, by: number, bz: number, slack: number) {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az
    const len = Math.hypot(dx, dz) || 1
    // A frame across the line: u horizontal, v up.
    const ux = -dz / len,
      uz = dx / len
    const pos = this.positions,
      nor = this.normals
    const r = this.radius
    for (let i = 0; i <= this.segments; i++) {
      const s = i / this.segments
      const cx = ax + dx * s,
        cy = ay + dy * s + sagAt(s, slack),
        cz = az + dz * s
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2
        const nx = Math.cos(a) * ux,
          ny = Math.sin(a),
          nz = Math.cos(a) * uz
        const j = (i * SIDES + k) * 3
        pos[j] = cx + nx * r
        pos[j + 1] = cy + ny * r
        pos[j + 2] = cz + nz * r
        nor[j] = nx
        nor[j + 1] = ny
        nor[j + 2] = nz
      }
    }
    const g = this.mesh.geometry
    g.getAttribute('position').needsUpdate = true
    g.getAttribute('normal').needsUpdate = true
    this.mesh.visible = true
  }
}

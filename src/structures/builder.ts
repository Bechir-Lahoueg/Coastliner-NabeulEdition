import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Uint32BufferAttribute, Vector2 } from 'three'

// A small geometry builder for extruded footprints and simple parts: every
// vertex carries a position, a flat normal and an albedo. Walls are built from
// rings in the local frame (x east, z south; y up), so the same code serves
// OSM buildings, quays, moles, the Kasbah and the procedural Medina houses.

export type Color = [number, number, number]

function signedArea(ring: number[]) {
  let a = 0
  for (let i = 0, n = ring.length / 2; i < n; i++) {
    const j = (i + 1) % n
    a += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1]
  }
  return a / 2
}

function reversed(ring: number[]) {
  const out: number[] = []
  for (let i = ring.length - 2; i >= 0; i -= 2) out.push(ring[i], ring[i + 1])
  return out
}

// Exterior rings run counter-clockwise in the (x, z) plane and holes clockwise,
// so an edge's outward normal is always (dz, -dx).
export function orient(rings: number[][]) {
  return rings.map((ring, k) => {
    const ccw = signedArea(ring) > 0
    return (k === 0) === ccw ? ring : reversed(ring)
  })
}

export class Builder {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly colors: number[] = []
  readonly indices: number[] = []

  get vertexCount() {
    return this.positions.length / 3
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: Color) {
    this.positions.push(x, y, z)
    this.normals.push(nx, ny, nz)
    this.colors.push(c[0], c[1], c[2])
    return this.vertexCount - 1
  }

  // A flat triangle a-b-c (counter-clockwise seen from the normal side).
  tri(a: number[], b: number[], c: number[], color: Color) {
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len
    ny /= len
    nz /= len
    const i = this.vertexCount
    for (const p of [a, b, c]) this.vertex(p[0], p[1], p[2], nx, ny, nz, color)
    this.indices.push(i, i + 1, i + 2)
  }

  // An armour stone: an icosahedron with every vertex pushed in or out by a
  // seeded amount, stretched to (rx, ry, rz) and turned, flat shaded so the
  // facets catch the light like quarried rock.
  rock(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, seed: number, color: Color) {
    const rnd = (k: number) => {
      const s = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453
      return s - Math.floor(s)
    }
    const yaw = rnd(1) * 6.2832,
      pitch = (rnd(2) - 0.5) * 0.9
    const cy1 = Math.cos(yaw),
      sy1 = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch)
    const pts: number[][] = []
    for (let k = 0; k < 12; k++) {
      const [x, y, z] = ICO[k]
      const m = 0.72 + 0.56 * rnd(10 + k)
      let px = x * m * rx,
        py = y * m * ry,
        pz = z * m * rz
      // pitch about x, then yaw about y
      const ty = py * cp - pz * sp,
        tz = py * sp + pz * cp
      py = ty
      pz = tz
      const wx = px * cy1 + pz * sy1,
        wz = -px * sy1 + pz * cy1
      pts.push([cx + wx, cy + py, cz + wz])
    }
    for (let f = 0; f < 20; f++) {
      const [a, b, c] = ICO_FACES[f]
      const k = 0.9 + 0.2 * rnd(40 + f)
      this.tri(pts[a], pts[b], pts[c], [color[0] * k, color[1] * k, color[2] * k])
    }
  }

  // A flat quad a-b-c-d (counter-clockwise seen from the normal side).
  quad(a: number[], b: number[], c: number[], d: number[], color: Color) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2]
    const vx = d[0] - a[0],
      vy = d[1] - a[1],
      vz = d[2] - a[2]
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len
    ny /= len
    nz /= len
    const i = this.vertexCount
    for (const p of [a, b, c, d]) this.vertex(p[0], p[1], p[2], nx, ny, nz, color)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  // Walls of a footprint between two heights. `batter` pushes the base of every
  // wall outward (metres) for the sloped foot of a fortification; corners are
  // mitred so neighbouring walls keep meeting.
  walls(rings: number[][], base: number, top: number, color: Color, batter = 0) {
    for (const ring of orient(rings)) {
      const n = ring.length / 2
      if (n < 3) continue
      const offsets: number[] = []
      for (let i = 0; i < n; i++) {
        const p = (i + n - 1) % n,
          q = (i + 1) % n
        // Outward normals of the two edges meeting at vertex i.
        let ax = ring[i * 2 + 1] - ring[p * 2 + 1],
          az = -(ring[i * 2] - ring[p * 2])
        let bx = ring[q * 2 + 1] - ring[i * 2 + 1],
          bz = -(ring[q * 2] - ring[i * 2])
        const la = Math.hypot(ax, az) || 1,
          lb = Math.hypot(bx, bz) || 1
        ax /= la
        az /= la
        bx /= lb
        bz /= lb
        let mx = ax + bx,
          mz = az + bz
        const lm = Math.hypot(mx, mz)
        if (lm < 1e-6) {
          mx = ax
          mz = az
        } else {
          const scale = Math.min(3, 2 / lm) // 1/cos(half angle), limited at sharp corners
          mx = (mx / lm) * scale
          mz = (mz / lm) * scale
        }
        offsets.push(mx * batter, mz * batter)
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const x0 = ring[i * 2],
          z0 = ring[i * 2 + 1],
          x1 = ring[j * 2],
          z1 = ring[j * 2 + 1]
        this.quad(
          [x1 + offsets[j * 2], base, z1 + offsets[j * 2 + 1]],
          [x0 + offsets[i * 2], base, z0 + offsets[i * 2 + 1]],
          [x0, top, z0],
          [x1, top, z1],
          color,
        )
      }
    }
  }

  // Flat cap of a footprint (with holes) at a height, facing up.
  cap(rings: number[][], y: number, color: Color) {
    const oriented = orient(rings)
    const contour = toVector2(oriented[0])
    const holes = oriented.slice(1).map(toVector2)
    if (contour.length < 3) return
    let faces: number[][]
    try {
      faces = ShapeUtils.triangulateShape(contour, holes)
    } catch {
      return
    }
    const all = [contour, ...holes].flat()
    const start = this.vertexCount
    for (const p of all) this.vertex(p.x, y, p.y, 0, 1, 0, color)
    for (const [a, b, c] of faces) {
      // Ensure the face points up.
      const ax = all[a].x,
        az = all[a].y,
        bx = all[b].x,
        bz = all[b].y,
        cx = all[c].x,
        cz = all[c].y
      const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
      if (cross < 0) this.indices.push(start + a, start + b, start + c)
      else this.indices.push(start + a, start + c, start + b)
    }
  }

  prism(rings: number[][], base: number, top: number, wall: Color, roof: Color, batter = 0) {
    this.walls(rings, base, top, wall, batter)
    this.cap(rings, top, roof)
  }

  // An axis-aligned box rotated by `heading` about y (game heading: 0 = -z).
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, heading: number, color: Color) {
    const sn = Math.sin(heading),
      cs = Math.cos(heading)
    const p = (x: number, y: number, z: number): number[] => [cx + cs * x - sn * z, cy + y, cz + sn * x + cs * z]
    const hx = sx / 2,
      hy = sy / 2,
      hz = sz / 2
    const v = [
      p(-hx, -hy, -hz),
      p(hx, -hy, -hz),
      p(hx, -hy, hz),
      p(-hx, -hy, hz),
      p(-hx, hy, -hz),
      p(hx, hy, -hz),
      p(hx, hy, hz),
      p(-hx, hy, hz),
    ]
    this.quad(v[4], v[7], v[6], v[5], color) // top
    this.quad(v[0], v[1], v[2], v[3], color) // bottom
    this.quad(v[0], v[4], v[5], v[1], color) // -z
    this.quad(v[2], v[6], v[7], v[3], color) // +z
    this.quad(v[1], v[5], v[6], v[2], color) // +x
    this.quad(v[3], v[7], v[4], v[0], color) // -x
  }

  cylinder(cx: number, cz: number, y0: number, y1: number, r0: number, r1: number, segments: number, color: Color, cap = true) {
    const start = this.vertexCount
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      const nx = Math.cos(a),
        nz = Math.sin(a)
      this.vertex(cx + nx * r0, y0, cz + nz * r0, nx, 0, nz, color)
      this.vertex(cx + nx * r1, y1, cz + nz * r1, nx, 0, nz, color)
    }
    for (let i = 0; i < segments; i++) {
      const a = start + i * 2
      this.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
    if (cap && r1 > 0) {
      const c = this.vertex(cx, y1, cz, 0, 1, 0, color)
      for (let i = 0; i < segments; i++) {
        const a = start + i * 2 + 1
        this.indices.push(c, a + 2, a)
      }
    }
  }

  // Crenellations along the top of each ring: merlons `w` wide, `h` high,
  // spaced `gap`, inset from the edge.
  merlons(rings: number[][], top: number, color: Color, w = 0.8, h = 1.2, gap = 0.6, inset = 0.5, thick = 0.5) {
    for (const ring of orient(rings)) {
      const n = ring.length / 2
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const x0 = ring[i * 2],
          z0 = ring[i * 2 + 1],
          x1 = ring[j * 2],
          z1 = ring[j * 2 + 1]
        const len = Math.hypot(x1 - x0, z1 - z0)
        if (len < w) continue
        const dx = (x1 - x0) / len,
          dz = (z1 - z0) / len
        const nx = dz,
          nz = -dx // outward
        const heading = Math.atan2(dx, -dz) + Math.PI / 2
        const count = Math.floor((len - w) / (w + gap))
        const pitch = count > 0 ? (len - w) / count : 0
        for (let k = 0; k <= count; k++) {
          const s = w / 2 + k * pitch
          const cx = x0 + dx * s - nx * inset,
            cz = z0 + dz * s - nz * inset
          this.box(cx, top + h / 2, cz, w, h, thick, heading, color)
        }
      }
    }
  }

  build() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(new Uint32BufferAttribute(this.indices, 1))
    geometry.computeBoundingSphere()
    return geometry
  }
}

const PHI = (1 + Math.sqrt(5)) / 2
const ICO_N = Math.hypot(1, PHI)
const ICO: number[][] = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
].map((v) => v.map((c) => c / ICO_N))
const ICO_FACES: number[][] = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
]

function toVector2(ring: number[]) {
  const out: Vector2[] = []
  for (let i = 0; i < ring.length; i += 2) out.push(new Vector2(ring[i], ring[i + 1]))
  return out
}

// Deterministic per-footprint variation so neighbouring houses differ a little.
export function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}

export function shade(c: Color, k: number): Color {
  return [c[0] * k, c[1] * k, c[2] * k]
}

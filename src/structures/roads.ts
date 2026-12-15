import { Group, Mesh, type ShaderMaterial, type Vector3 } from 'three'
import { fetchJson, type GeoIndex } from '../geo/data.ts'
import type { Terrain } from '../terrain/terrain.ts'
import { chunkDistance, NEAR_RADIUS } from '../terrain/heightfield.ts'
import { Builder, shade, type Color } from './builder.ts'
import { palette } from './palette.ts'

// Road records from tools/geo/structures.py: [class, width_m, x, z, x, z, ...]
// per terrain chunk. Classes: 0 motorway/trunk, 1 primary, 2 secondary,
// 3 tertiary, 4 residential, 5 service, 6 track. The centre lines are OSM
// (tier 1); the widths and markings are typical values (tier 5).
export type RoadRecord = [number, number, ...number[]]

interface Chunk {
  i: number
  j: number
  records: RoadRecord[] | null
  loading: boolean
  mesh: Mesh | null
}

const LIFT = 0.14 // above the terrain, under the buildings' 0.3 m plinth
const SEGMENT = 10 // metres between terrain samples along a road

const dirt: Color = [0.56, 0.5, 0.4]
const kerb: Color = [0.7, 0.69, 0.66]
const paint: Color = [0.86, 0.86, 0.82]

export class Roads {
  readonly group = new Group()
  private readonly chunks = new Map<string, Chunk>()
  private readonly known = new Set<string>()
  private readonly index: GeoIndex
  private readonly terrain: Terrain
  private readonly material: ShaderMaterial

  constructor(index: GeoIndex, terrain: Terrain, material: ShaderMaterial) {
    this.index = index
    this.terrain = terrain
    this.material = material
    for (const [i, j] of index.roads?.chunks ?? []) this.known.add(`${i}_${j}`)
  }

  private async load(chunk: Chunk) {
    chunk.loading = true
    try {
      const data = await fetchJson<{ r: RoadRecord[] }>(`roads/${chunk.i}_${chunk.j}.json`)
      chunk.records = data.r
    } catch (error) {
      console.warn(`roads ${chunk.i}_${chunk.j}`, error)
      chunk.records = []
    }
    chunk.loading = false
  }

  update(eye: Vector3) {
    const size = this.index.terrain.chunk
    const ci = Math.floor(eye.x / size),
      cj = Math.floor(eye.z / size)
    const reach = Math.ceil(NEAR_RADIUS / size)
    for (let j = cj - reach; j <= cj + reach; j++) {
      for (let i = ci - reach; i <= ci + reach; i++) {
        const key = `${i}_${j}`
        if (!this.known.has(key)) continue
        let chunk = this.chunks.get(key)
        if (!chunk) {
          chunk = { i, j, records: null, loading: false, mesh: null }
          this.chunks.set(key, chunk)
        }
        const near = chunkDistance(i, j, size, eye.x, eye.z) <= NEAR_RADIUS
        if (chunk.mesh) {
          chunk.mesh.visible = near
          continue
        }
        if (!near) continue
        if (!chunk.records) {
          if (!chunk.loading) void this.load(chunk)
          continue
        }
        if (this.terrain.height((i + 0.5) * size, (j + 0.5) * size) === null) continue
        chunk.mesh = this.build(chunk)
        this.group.add(chunk.mesh)
      }
    }
  }

  private height(x: number, z: number) {
    const h = this.terrain.height(x, z)
    return (h === null ? 0.3 : Math.max(0.3, h)) + LIFT
  }

  private build(chunk: Chunk) {
    const b = new Builder()
    for (const record of chunk.records!) {
      const [cls, width, ...pts] = record
      if (pts.length < 4) continue
      // Resample so the ribbon follows the terrain.
      const line: number[] = []
      for (let k = 0; k + 3 < pts.length; k += 2) {
        const x0 = pts[k],
          z0 = pts[k + 1],
          x1 = pts[k + 2],
          z1 = pts[k + 3]
        const len = Math.hypot(x1 - x0, z1 - z0)
        const n = Math.max(1, Math.ceil(len / SEGMENT))
        for (let s = 0; s < n; s++) line.push(x0 + ((x1 - x0) * s) / n, z0 + ((z1 - z0) * s) / n)
      }
      line.push(pts[pts.length - 2], pts[pts.length - 1])
      const surface = cls === 6 ? dirt : shade(palette.asphalt, cls <= 1 ? 0.9 : cls >= 5 ? 1.15 : 1)
      ribbon(b, line, width, (x, z) => this.height(x, z), surface, 0)
      if (cls <= 3) {
        // Pale kerbs and, on the main roads, a dashed centre line.
        ribbon(b, line, width + 0.7, (x, z) => this.height(x, z) - 0.02, kerb, 0)
        if (cls <= 2) ribbon(b, line, 0.18, (x, z) => this.height(x, z) + 0.015, paint, 1)
      }
    }
    const mesh = new Mesh(b.build(), this.material)
    mesh.matrixAutoUpdate = false
    return mesh
  }
}

// A flat strip of quads along a polyline, mitred at the joints; `dash` 1
// leaves every second segment out.
function ribbon(b: Builder, line: number[], width: number, h: (x: number, z: number) => number, color: Color, dash: number) {
  const n = line.length / 2
  if (n < 2) return
  const half = width / 2
  const left: number[][] = [],
    right: number[][] = []
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 1),
      q = Math.min(n - 1, i + 1)
    let dx = line[q * 2] - line[p * 2],
      dz = line[q * 2 + 1] - line[p * 2 + 1]
    const len = Math.hypot(dx, dz) || 1
    dx /= len
    dz /= len
    const x = line[i * 2],
      z = line[i * 2 + 1]
    const y = h(x, z)
    left.push([x - dz * half, y, z + dx * half])
    right.push([x + dz * half, y, z - dx * half])
  }
  for (let i = 0; i + 1 < n; i++) {
    if (dash && i % 2) continue
    b.quad(left[i], left[i + 1], right[i + 1], right[i], color)
  }
}

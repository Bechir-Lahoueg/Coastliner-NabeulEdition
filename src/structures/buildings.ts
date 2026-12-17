import { Group, Mesh, type ShaderMaterial, type Vector3 } from 'three'
import { fetchJson, type GeoIndex } from '../geo/data.ts'
import type { Terrain } from '../terrain/terrain.ts'
import { chunkDistance, NEAR_RADIUS } from '../terrain/heightfield.ts'
import { Builder, hash, shade, type Color } from './builder.ts'
import { palette } from './palette.ts'
import { facade, STYLE } from './facade.ts'

// Building records as written by tools/geo/structures.py:
// [kind, height_m, height_src, style, outer_ring, ...hole_rings]; rings are
// flat x,z. style is what the OSM tags say the building is (facade.ts).
export type BuildingRecord = [number, number, number, number, ...number[][]]

export const KIND = { building: 0, kasbah: 1, tower: 2, lighthouse: 3, cityWall: 4, generated: 5 } as const

interface Chunk {
  i: number
  j: number
  records: BuildingRecord[] | null
  loading: boolean
  mesh: Mesh | null
}

export interface BuildingOptions {
  generated: boolean // show the procedural Medina infill (kind 5, tier 5)
}

// OSM footprints (and the flagged procedural Medina houses) stream in per
// terrain chunk and are merged into one mesh each. Bases follow the terrain
// under the footprint, so nothing floats or sinks on a slope.
export class Buildings {
  readonly group = new Group()
  private readonly chunks = new Map<string, Chunk>()
  private readonly known = new Set<string>()

  private readonly index: GeoIndex
  private readonly terrain: Terrain
  private readonly material: ShaderMaterial
  private readonly options: BuildingOptions

  constructor(index: GeoIndex, terrain: Terrain, material: ShaderMaterial, options: BuildingOptions) {
    this.index = index
    this.terrain = terrain
    this.material = material
    this.options = options
    for (const [i, j] of index.buildings?.chunks ?? []) this.known.add(`${i}_${j}`)
  }

  private async load(chunk: Chunk) {
    chunk.loading = true
    try {
      const data = await fetchJson<{ b: BuildingRecord[] }>(`buildings/${chunk.i}_${chunk.j}.json`)
      chunk.records = data.b
    } catch (error) {
      console.warn(`buildings ${chunk.i}_${chunk.j}`, error)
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
        // Wait for the terrain heights of this chunk before building.
        if (this.terrain.height((i + 0.5) * size, (j + 0.5) * size) === null) continue
        chunk.mesh = this.build(chunk)
        this.group.add(chunk.mesh)
      }
    }
  }

  private base(ring: number[]) {
    let low = Infinity
    for (let k = 0; k < ring.length; k += 2) {
      const h = this.terrain.height(ring[k], ring[k + 1])
      if (h !== null && h < low) low = h
    }
    return Number.isFinite(low) ? Math.max(0.3, low) - 0.4 : 0.3
  }

  private build(chunk: Chunk) {
    const b = new Builder()
    for (const record of chunk.records!) {
      const [kind, height, , style, ...rings] = record
      if (kind === KIND.generated && !this.options.generated) continue
      const outer = rings[0]
      const base = this.base(outer)
      const top = base + Math.max(2.5, height)
      const seed = hash(outer[0], outer[1])
      const tone = 0.9 + 0.2 * seed
      switch (kind) {
        case KIND.kasbah:
          // Curtain 12 m (AMVPPC) at its real size on a sloped foot (the
          // batter, the string course and the merlons are photographic
          // estimates, tier 4): a heavier parapet of wide merlons on the
          // outer face, a low inner parapet along the wall walk, and a
          // string course two-thirds of the way up.
          b.prism(rings, base - 1, top, palette.stone, palette.stoneTop, 1.3)
          b.merlons([rings[0]], top, palette.stone, 1.1, 1.6, 0.7, 0.3, 0.7)
          if (rings.length > 1) b.merlons([rings[1]], top, shade(palette.stone, 0.96), 0.9, 0.7, 0.5, -0.1, 0.4)
          stringCourse(b, rings[0], base + (top - base) * 0.66, 0.25, 0.3, shade(palette.stone, 1.06))
          stringCourse(b, rings[0], top - 0.05, 0.2, 0.25, shade(palette.stone, 1.04))
          break
        case KIND.tower:
          // The towers (17 m, tier 4) carry the same parapet and a flagpole
          // on the tallest, the flag of Tunisia (red, a white disc).
          b.prism(rings, base - 1, top, shade(palette.stone, 0.95), palette.stoneTop, 0.8)
          b.merlons([rings[0]], top, palette.stone, 0.9, 1.3, 0.5, 0.3, 0.6)
          stringCourse(b, rings[0], top - 0.05, 0.2, 0.25, shade(palette.stone, 1.02))
          if (polygonArea(outer) === largestTower(chunk.records!)) {
            const [cx, cz] = centre(outer)
            b.cylinder(cx, cz, top, top + 7, 0.08, 0.06, 6, palette.iron)
            b.box(cx + 1.0, top + 6.3, cz, 2.0, 1.3, 0.04, 0, flagRed)
            b.cylinder(cx + 1.0, cz + 0.03, top + 5.85, top + 6.75, 0.35, 0.35, 8, palette.wall, false)
          }
          break
        case KIND.cityWall:
          b.prism(rings, base - 0.5, top, shade(palette.stone, 1.05), palette.stoneTop)
          break
        case KIND.lighthouse:
          b.prism(rings, base, top, palette.lighthouse, palette.concrete)
          b.cylinder(centre(outer)[0], centre(outer)[1], top, top + 1.6, 1.1, 1.1, 10, palette.iron)
          break
        default: {
          // Whitewash with a little variety; hotels and apartment blocks a
          // touch cooler, sheds greyer. Facade detail from the style.
          const cool = style === STYLE.hotel || style === STYLE.apartments
          const wall: Color = style === STYLE.industrial ? shade(palette.shed, tone) : cool ? [0.88 * tone, 0.88 * tone, 0.86 * tone] : shade(palette.wall, tone)
          const roof: Color = shade(palette.roof, 0.92 + 0.16 * seed)
          b.prism(rings, base, top, wall, roof)
          facade(b, rings, base, top, { style, seed, wall })
        }
      }
    }
    const mesh = new Mesh(b.build(), this.material)
    mesh.matrixAutoUpdate = false
    return mesh
  }

  get visibleCount() {
    let n = 0
    for (const chunk of this.chunks.values()) if (chunk.mesh?.visible) n++
    return n
  }
}

const flagRed: Color = [0.78, 0.08, 0.1]

// A thin ledge running round the outside of a ring at height y.
function stringCourse(b: Builder, ring: number[], y: number, out: number, thick: number, color: Color) {
  const n = ring.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const x0 = ring[i * 2],
      z0 = ring[i * 2 + 1],
      x1 = ring[j * 2],
      z1 = ring[j * 2 + 1]
    const len = Math.hypot(x1 - x0, z1 - z0)
    if (len < 0.5) continue
    const dx = (x1 - x0) / len,
      dz = (z1 - z0) / len
    const heading = Math.atan2(dx, -dz) + Math.PI / 2
    b.box((x0 + x1) / 2, y, (z0 + z1) / 2, len + out, thick, out, heading, color)
  }
}

function polygonArea(ring: number[]) {
  let a = 0
  const n = ring.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    a += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1]
  }
  return Math.abs(a / 2)
}

function largestTower(records: BuildingRecord[]) {
  let best = 0
  for (const r of records) if (r[0] === KIND.tower) best = Math.max(best, polygonArea(r[4]))
  return best
}

function centre(ring: number[]) {
  let x = 0,
    z = 0
  const n = ring.length / 2
  for (let k = 0; k < ring.length; k += 2) {
    x += ring[k]
    z += ring[k + 1]
  }
  return [x / n, z / n]
}

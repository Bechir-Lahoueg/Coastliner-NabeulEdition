import { Group, Mesh, ShaderMaterial, Vector3 } from 'three'
import type { World } from '../render/world.ts'
import { fetchInt16, type GeoIndex } from '../geo/data.ts'
import { chunkDistance, heightfield, lodFor, LOD_STEPS, NEAR_RADIUS, SKIRT } from './heightfield.ts'
import common from '../render/common.glsl?raw'
import vertex from './terrain.vert.glsl?raw'
import fragment from './terrain.frag.glsl?raw'

// Heightfield terrain from Copernicus DEM GLO-30. Land chunks of 960 m (33 x 33
// samples at 30 m) stream in around the camera at three levels of detail and
// live in the near scene (camera far plane 1.9 km). A single coarse mesh of the
// whole outer box (120 m) is drawn first in the far pass; the near chunks are
// drawn over it. Every mesh carries a skirt so no cracks open between levels.

interface Chunk {
  i: number
  j: number
  heights: Int16Array | null
  loading: boolean
  meshes: (Mesh | null)[]
  shown: number
}

export class Terrain {
  readonly near = new Group()
  readonly far = new Group()
  private readonly index: GeoIndex
  private readonly material: ShaderMaterial
  private readonly farMaterial: ShaderMaterial
  private readonly chunks = new Map<string, Chunk>()
  private readonly known = new Set<string>()
  private lastKey = ''

  constructor(world: World, index: GeoIndex, compact: boolean) {
    this.index = index
    const make = (far: number) =>
      new ShaderMaterial({
        uniforms: { ...world, uFar: { value: far } },
        vertexShader: common + vertex,
        fragmentShader: common + fragment,
      })
    this.material = make(0)
    this.farMaterial = make(1)
    for (const [i, j] of index.terrain.chunks) this.known.add(`${i}_${j}`)
    void this.loadOuter(compact)
  }

  private async loadOuter(compact: boolean) {
    const { outer } = this.index
    const data = await fetchInt16(outer.file)
    // The outer grid is one heightfield; sub-sample it on small devices.
    const stride = compact ? 2 : 1
    const geometry = heightfield(data, outer.nx, outer.scale, outer.x0, outer.z0, outer.step, stride, 60, outer.nz)
    const mesh = new Mesh(geometry, this.farMaterial)
    mesh.frustumCulled = false
    this.far.add(mesh)
  }

  private async load(chunk: Chunk) {
    chunk.loading = true
    try {
      chunk.heights = await fetchInt16(`terrain/${chunk.i}_${chunk.j}.bin`)
    } catch (error) {
      console.warn(`terrain chunk ${chunk.i}_${chunk.j}`, error)
    }
    chunk.loading = false
  }

  private mesh(chunk: Chunk, lod: number) {
    const existing = chunk.meshes[lod]
    if (existing) return existing
    const t = this.index.terrain
    const stride = LOD_STEPS[lod]
    const geometry = heightfield(
      chunk.heights!,
      t.n,
      t.scale,
      chunk.i * t.chunk,
      chunk.j * t.chunk,
      t.step,
      stride,
      SKIRT * stride,
    )
    const mesh = new Mesh(geometry, this.material)
    mesh.visible = false
    this.near.add(mesh)
    chunk.meshes[lod] = mesh
    return mesh
  }

  // Called every frame with the camera position. Cheap unless the camera
  // crossed into another chunk or a download finished.
  update(eye: Vector3) {
    const t = this.index.terrain
    const ci = Math.floor(eye.x / t.chunk),
      cj = Math.floor(eye.z / t.chunk)
    const reach = Math.ceil(NEAR_RADIUS / t.chunk)
    for (let j = cj - reach; j <= cj + reach; j++) {
      for (let i = ci - reach; i <= ci + reach; i++) {
        const key = `${i}_${j}`
        if (!this.known.has(key)) continue
        let chunk = this.chunks.get(key)
        if (!chunk) {
          chunk = { i, j, heights: null, loading: false, meshes: [null, null, null], shown: -1 }
          this.chunks.set(key, chunk)
        }
        const dist = chunkDistance(i, j, t.chunk, eye.x, eye.z)
        if (dist > NEAR_RADIUS) {
          this.show(chunk, -1)
          continue
        }
        if (!chunk.heights) {
          if (!chunk.loading) void this.load(chunk)
          continue
        }
        this.show(chunk, lodFor(dist))
      }
    }
    const key = `${ci}_${cj}`
    if (key !== this.lastKey) {
      this.lastKey = key
      for (const chunk of this.chunks.values()) {
        if (Math.abs(chunk.i - ci) > reach || Math.abs(chunk.j - cj) > reach) this.show(chunk, -1)
      }
    }
  }

  private show(chunk: Chunk, lod: number) {
    if (chunk.shown === lod) return
    if (chunk.shown >= 0) chunk.meshes[chunk.shown]!.visible = false
    if (lod >= 0) this.mesh(chunk, lod).visible = true
    chunk.shown = lod
  }

  // Terrain height at a point from the loaded chunk data, or null while the
  // chunk is not loaded. Chunks the export left out are open sea (0).
  height(x: number, z: number): number | null {
    const t = this.index.terrain
    const i = Math.floor(x / t.chunk),
      j = Math.floor(z / t.chunk)
    const key = `${i}_${j}`
    if (!this.known.has(key)) return 0
    const chunk = this.chunks.get(key)
    if (!chunk?.heights) {
      this.prefetch(i, j)
      return null
    }
    const u = Math.min(t.n - 1.0001, Math.max(0, (x - i * t.chunk) / t.step))
    const v = Math.min(t.n - 1.0001, Math.max(0, (z - j * t.chunk) / t.step))
    const a = Math.floor(u),
      b = Math.floor(v)
    const fu = u - a,
      fv = v - b
    const h = chunk.heights,
      n = t.n
    const h00 = h[b * n + a],
      h10 = h[b * n + a + 1],
      h01 = h[(b + 1) * n + a],
      h11 = h[(b + 1) * n + a + 1]
    return ((h00 * (1 - fu) + h10 * fu) * (1 - fv) + (h01 * (1 - fu) + h11 * fu) * fv) * t.scale
  }

  private prefetch(i: number, j: number) {
    const key = `${i}_${j}`
    let chunk = this.chunks.get(key)
    if (!chunk) {
      chunk = { i, j, heights: null, loading: false, meshes: [null, null, null], shown: -1 }
      this.chunks.set(key, chunk)
    }
    if (!chunk.heights && !chunk.loading) void this.load(chunk)
  }

  get visibleChunks() {
    let n = 0
    for (const chunk of this.chunks.values()) if (chunk.shown >= 0) n++
    return n
  }
}

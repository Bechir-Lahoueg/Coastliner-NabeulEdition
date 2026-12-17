import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector4 } from 'three'
import { Field, type GeoIndex } from '../geo/data.ts'

// The shore field (features.md §7 A): one damping factor per 40 m cell, built
// from the signed distance to land (OSM coastline, breakwaters, piers and the
// traced harbour structures) and the EMODnet depth. The same factor scales the
// wave displacement in the water shaders and Sea.height(), so what the boat
// floats on is what the eye sees. Inside harbours the water is calm; waves
// fade over the last ~200 m to a beach and over shallow sand.
// Beach slope under the water line (tier 5 estimate, a dissipative sand beach:
// 1 m of water about 40 m out). The EMODnet grid is 100 m cells with 0 at the
// coast cell, so on its own it reads under a metre for 300 m off every beach;
// the real nearshore is floored with this slope out to BEACH_REACH_M.
export const BEACH_SLOPE = 1 / 40
export const BEACH_REACH_M = 600

export class ShoreField {
  readonly texture: DataTexture
  readonly rect = new Vector4() // x0, z0, 1/width, 1/height
  readonly factor: Float32Array
  readonly shore: Field
  readonly depth: Field
  private readonly nx: number
  private readonly nz: number
  private readonly x0: number
  private readonly z0: number
  private readonly step: number

  private constructor(shore: Field, depth: Field) {
    this.shore = shore
    this.depth = depth
    const { nx, nz, x0, z0, step } = shore.meta
    this.nx = nx
    this.nz = nz
    this.x0 = x0
    this.z0 = z0
    this.step = step
    this.factor = new Float32Array(nx * nz)
    const pixels = new Uint8Array(nx * nz * 4)
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i
        const distance = shore.data[k] * shore.meta.scale
        const x = x0 + i * step,
          z = z0 + j * step
        const d = depthFloored(depth.sample(x, z), distance)
        // Distance term: full waves 220 m off the land, none at the water's
        // edge. Depth term: swell breaks up in less than ~6 m of water.
        const reach = smooth(0, 220, distance)
        const shoal = smooth(0.4, 6, d)
        const f = distance <= 0 ? 0 : reach * (0.12 + 0.88 * shoal)
        this.factor[k] = f
        pixels[k * 4] = Math.round(f * 255)
        pixels[k * 4 + 1] = Math.round(Math.min(255, Math.max(0, d * 4)))
        pixels[k * 4 + 2] = Math.round(Math.min(255, Math.max(0, 128 + distance / 16)))
        pixels[k * 4 + 3] = 255
      }
    }
    this.texture = new DataTexture(pixels, nx, nz, RGBAFormat, UnsignedByteType)
    this.texture.minFilter = this.texture.magFilter = LinearFilter
    this.texture.needsUpdate = true
    // Texel centres sit on the grid samples.
    this.rect.set(x0 - step / 2, z0 - step / 2, 1 / (nx * step), 1 / (nz * step))
  }

  static async load(index: GeoIndex) {
    const [shore, depth] = await Promise.all([Field.load(index.shore), Field.load(index.depth)])
    return new ShoreField(shore, depth)
  }

  // Water depth in metres: the chart floored by the beach slope (0 on land).
  depthAt(x: number, z: number) {
    return depthFloored(this.depth.sample(x, z), this.shore.sample(x, z))
  }

  // Bilinear factor at a world position, 1 outside the data box.
  sample(x: number, z: number) {
    const u = (x - this.x0) / this.step,
      v = (z - this.z0) / this.step
    if (u < 0 || v < 0 || u > this.nx - 1 || v > this.nz - 1) return 1
    const i = Math.min(this.nx - 2, Math.floor(u)),
      j = Math.min(this.nz - 2, Math.floor(v))
    const fu = u - i,
      fv = v - j
    const f = this.factor,
      k = j * this.nx + i
    return (f[k] * (1 - fu) + f[k + 1] * fu) * (1 - fv) + (f[k + this.nx] * (1 - fu) + f[k + this.nx + 1] * fu) * fv
  }
}

function depthFloored(chart: number, toShore: number) {
  if (toShore <= 0) return Math.min(chart, 0)
  return Math.max(chart, Math.min(toShore, BEACH_REACH_M) * BEACH_SLOPE)
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

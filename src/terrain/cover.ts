import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three'
import { fetchBytes, type GeoIndex } from '../geo/data.ts'

// Land cover bits from OSM on the shore grid (tools/geo/structures.py):
// 1 beach, 2 built-up, 4 farmland, 8 wood/scrub. Expanded to RGBA so the
// terrain shader can blend between covers with ordinary texture filtering.
export async function loadCover(index: GeoIndex) {
  const meta = index.cover
  if (!meta) return null
  const bits = await fetchBytes(meta.file)
  const pixels = new Uint8Array(meta.nx * meta.nz * 4)
  for (let k = 0; k < bits.length; k++) {
    const v = bits[k]
    pixels[k * 4] = v & 1 ? 255 : 0
    pixels[k * 4 + 1] = v & 2 ? 255 : 0
    pixels[k * 4 + 2] = v & 4 ? 255 : 0
    pixels[k * 4 + 3] = v & 8 ? 255 : 0
  }
  const texture = new DataTexture(pixels, meta.nx, meta.nz, RGBAFormat, UnsignedByteType)
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

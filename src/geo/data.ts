// Runtime access to the processed geographic data in public/geo (written by
// tools/geo/export.py). All coordinates are local metres from the Béni Khiar
// port node: x east, z south, y up. Grids are little-endian Int16, row-major
// with rows along +z.

export interface GridMeta {
  file: string
  x0: number
  z0: number
  nx: number
  nz: number
  step: number
  scale: number
}

export interface TerrainMeta {
  chunk: number
  step: number
  n: number
  scale: number
  chunks: [number, number, number, number][] // i, j, min, max (scaled units)
  range: [number, number, number, number]
}

export interface GeoIndex {
  origin: { lat: number; lon: number; crs: string }
  bbox: [number, number, number, number] // x0, z0, x1, z1
  outer_bbox: [number, number, number, number]
  landmarks: Record<string, { name: string; x: number; z: number }>
  attribution: string[]
  terrain: TerrainMeta
  outer: GridMeta
  depth: GridMeta
  shore: GridMeta
  route?: string
  // Stage 4 (tools/geo/structures.py)
  buildings?: { chunks: [number, number, number][]; kinds: string[]; src: string[] }
  harbour?: string
  basin?: GridMeta
  cover?: CoverMeta
  boats?: string
  rotonde?: string
  roads?: { chunks: [number, number, number][]; classes: string[] }
}

export interface CoverMeta {
  file: string
  x0: number
  z0: number
  nx: number
  nz: number
  step: number
  bits: string[]
}

export interface Route {
  harbour_exit: [number, number][]
  legs: Record<string, [number, number][]>
  waypoints: { x: number; z: number; [key: string]: unknown }[]
  spawn: [number, number] | null
}

// Vite fills in the base URL; under Node (tests) it falls back to the root.
const env = (import.meta as { env?: { BASE_URL?: string } }).env
export const geoBase = `${env?.BASE_URL ?? '/'}geo/`

export async function fetchJson<T>(file: string): Promise<T> {
  const response = await fetch(geoBase + file)
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  return (await response.json()) as T
}

export async function fetchInt16(file: string): Promise<Int16Array> {
  const response = await fetch(geoBase + file)
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  return new Int16Array(await response.arrayBuffer())
}

export async function fetchBytes(file: string): Promise<Uint8Array> {
  const response = await fetch(geoBase + file)
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

export function loadIndex() {
  return fetchJson<GeoIndex>('index.json')
}

// Bilinear sampling of a scalar grid in local metres. Outside the grid the
// nearest edge value is returned.
export class Field {
  readonly meta: GridMeta
  readonly data: Int16Array

  constructor(meta: GridMeta, data: Int16Array) {
    this.meta = meta
    this.data = data
  }

  static async load(meta: GridMeta) {
    return new Field(meta, await fetchInt16(meta.file))
  }

  sample(x: number, z: number) {
    const { x0, z0, nx, nz, step, scale } = this.meta
    const u = Math.min(nx - 1.0001, Math.max(0, (x - x0) / step))
    const v = Math.min(nz - 1.0001, Math.max(0, (z - z0) / step))
    const i = Math.floor(u),
      j = Math.floor(v)
    const fu = u - i,
      fv = v - j
    const d = this.data
    const a = d[j * nx + i],
      b = d[j * nx + i + 1],
      c = d[(j + 1) * nx + i],
      e = d[(j + 1) * nx + i + 1]
    return ((a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + e * fu) * fv) * scale
  }
}

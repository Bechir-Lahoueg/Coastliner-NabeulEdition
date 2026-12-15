import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from 'three'

// Pure geometry and streaming rules for the heightfield terrain, kept free of
// shader imports so they run under Node in the tests.

export const NEAR_RADIUS = 2100 // metres: chunks beyond this are not loaded
export const LOD_RANGES = [650, 1250] // LOD 0 within 650 m, LOD 1 within 1250 m, then LOD 2
export const LOD_STEPS = [1, 2, 4]
export const SKIRT = 12 // metres, scaled by the LOD step

export function lodFor(distance: number) {
  return distance < LOD_RANGES[0] ? 0 : distance < LOD_RANGES[1] ? 1 : 2
}

// Distance from a point to the footprint of chunk (i, j).
export function chunkDistance(i: number, j: number, size: number, x: number, z: number) {
  const dx = Math.max(i * size - x, 0, x - (i + 1) * size)
  const dz = Math.max(j * size - z, 0, z - (j + 1) * size)
  return Math.hypot(dx, dz)
}

// A grid of nx x nz samples (row-major, rows along +z) at `step` metres,
// sub-sampled by `stride`, with a skirt around the edge so that neighbouring
// levels of detail never show a crack. Normals use central differences at the
// full resolution, so they are identical across levels.
export function heightfield(
  heights: Int16Array,
  n: number,
  scale: number,
  x0: number,
  z0: number,
  step: number,
  stride: number,
  skirt: number,
  nz = n,
) {
  const m = Math.floor((n - 1) / stride) + 1 // columns
  const mz = Math.floor((nz - 1) / stride) + 1 // rows
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  const h = (a: number, b: number) => {
    a = Math.max(0, Math.min(n - 1, a))
    b = Math.max(0, Math.min(nz - 1, b))
    return heights[b * n + a] * scale
  }
  for (let b = 0; b < mz; b++) {
    for (let a = 0; a < m; a++) {
      const sa = a * stride,
        sb = b * stride
      positions.push(x0 + sa * step, h(sa, sb), z0 + sb * step)
      const dx = (h(sa + 1, sb) - h(sa - 1, sb)) / (2 * step)
      const dz = (h(sa, sb + 1) - h(sa, sb - 1)) / (2 * step)
      const len = Math.hypot(dx, 1, dz)
      normals.push(-dx / len, 1 / len, -dz / len)
    }
  }
  for (let b = 0; b < mz - 1; b++) {
    for (let a = 0; a < m - 1; a++) {
      const p = b * m + a
      indices.push(p, p + m, p + 1, p + 1, p + m, p + m + 1)
    }
  }
  const edge: number[] = []
  for (let a = 0; a < m; a++) edge.push(a)
  for (let b = 1; b < mz; b++) edge.push(b * m + m - 1)
  for (let a = m - 2; a >= 0; a--) edge.push((mz - 1) * m + a)
  for (let b = mz - 2; b >= 1; b--) edge.push(b * m)
  const base = positions.length / 3
  for (const v of edge) {
    positions.push(positions[v * 3], positions[v * 3 + 1] - skirt, positions[v * 3 + 2])
    normals.push(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2])
  }
  for (let k = 0; k < edge.length; k++) {
    const next = (k + 1) % edge.length
    indices.push(edge[k], base + k, edge[next], edge[next], base + k, base + next)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setIndex(new Uint32BufferAttribute(indices, 1))
  geometry.computeBoundingSphere()
  return geometry
}

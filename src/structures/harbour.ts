import { Mesh, type ShaderMaterial } from 'three'
import { fetchJson, type GeoIndex } from '../geo/data.ts'
import type { Terrain } from '../terrain/terrain.ts'
import { Builder, hash, orient, shade } from './builder.ts'
import { palette } from './palette.ts'

// Harbour solids as written by tools/geo/structures.py: OSM piers and
// breakwaters (tier 1 outlines, estimated tops) and the traced Béni Khiar
// structures and port buildings (tier 4, data/custom/beni-khiar-estimates.geojson).
export interface Solid {
  kind: string
  name: string | null
  tier: number
  top: number
  base: number
  source: string
  rings: number[][]
  height_src?: string
}

export interface HarbourData {
  solids: Solid[]
}

export async function loadHarbour(index: GeoIndex) {
  if (!index.harbour) return null
  return fetchJson<HarbourData>(index.harbour)
}

// Armour stones along a rubble-mound slope (tier 4: the real breakwaters at
// Béni Khiar are rock-armoured in the photographs; stone sizes are typical
// 1–3 m quarry rock). Rows run from just under the water line to the crown;
// each row sits on the slope between the toe (the outline pushed out by the
// batter at the base) and the outline at the top, staggered row to row.
export const ARMOUR_BATTER = 3.2
const ROCK_SPACING = 2.1
const ROW_HEIGHT = 1.25
const stoneColors: [number, number, number][] = [
  [0.42, 0.40, 0.37],
  [0.47, 0.44, 0.39],
  [0.36, 0.35, 0.34],
  [0.49, 0.42, 0.34],
]

export function armour(b: Builder, rings: number[][], base: number, top: number, batter: number) {
  const lowest = Math.max(base, -1.4)
  for (const ring of orient(rings)) {
    const n = ring.length / 2
    if (n < 3) continue
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const x0 = ring[i * 2],
        z0 = ring[i * 2 + 1],
        x1 = ring[j * 2],
        z1 = ring[j * 2 + 1]
      const L = Math.hypot(x1 - x0, z1 - z0)
      if (L < 1.5) continue
      const dx = (x1 - x0) / L,
        dz = (z1 - z0) / L
      const ox = dz,
        oz = -dx // outward normal (rings are oriented counter-clockwise)
      let row = 0
      for (let y = lowest; y < top; y += ROW_HEIGHT, row++) {
        const f = (top - y) / (top - base) // 0 at the crown, 1 at the toe
        const out = batter * f
        const shift = (row % 2) * ROCK_SPACING * 0.5
        for (let t = shift + 0.6; t < L - 0.4; t += ROCK_SPACING) {
          const px = x0 + dx * t,
            pz = z0 + dz * t
          const h = hash(px, pz)
          const h2 = hash(pz * 1.7, px * 0.3)
          const r = 0.9 + 0.75 * h
          // Embed the stone a little into the slope so none floats.
          const cx = px + ox * (out + r * 0.35 + (h2 - 0.5) * 0.6) + dx * (h - 0.5) * 0.7
          const cz = pz + oz * (out + r * 0.35 + (h2 - 0.5) * 0.6) + dz * (h - 0.5) * 0.7
          const cy = y + (h2 - 0.5) * 0.4
          const color = stoneColors[Math.floor(h2 * stoneColors.length)]
          b.rock(cx, cy, cz, r * (0.85 + 0.4 * h2), r * (0.6 + 0.3 * h), r * (0.8 + 0.45 * (1 - h)), h * 1000 + h2 * 77, color)
        }
      }
    }
  }
}

// Marine structures stand from below the water line; buildings sit on the
// quay. Everything is one mesh: the basin is small and always close to the
// boat when it is in view.
export function buildHarbour(data: HarbourData, material: ShaderMaterial, terrain: Terrain | null) {
  const b = new Builder()
  for (const s of data.solids) {
    const outer = s.rings[0]
    switch (s.kind) {
      case 'mole':
      case 'breakwater':
      case 'jetty': {
        // Rubble-mound slopes: a wide foot under water armoured with large
        // quarried stones, a concrete crown. The batter wall under the stones
        // closes the mound so nothing shows through between them.
        b.walls(s.rings, s.base, s.top - 0.6, shade(palette.rubble, 0.75), ARMOUR_BATTER)
        b.prism(s.rings, s.top - 0.6, s.top, palette.concrete, palette.concreteTop)
        armour(b, s.rings, s.base, s.top - 0.25, ARMOUR_BATTER)
        break
      }
      case 'revetment': {
        // Rock band on the shore: a low dark core so nothing shows through,
        // stones on both edges rising to the crest.
        b.prism(s.rings, s.base, s.top - 1.0, shade(palette.rubble, 0.7), shade(palette.rubble, 0.8), 1.2)
        armour(b, s.rings, s.base, s.top, 1.6)
        break
      }
      case 'pier':
      case 'groyne':
        b.prism(s.rings, s.base, s.top, palette.concrete, palette.concreteTop)
        break
      case 'boatyard':
        b.prism(s.rings, s.base, s.top, palette.concrete, shade(palette.asphalt, 1.3))
        break
      case 'building': {
        let base = 0.6
        if (terrain) {
          const h = terrain.height(outer[0], outer[1])
          if (h !== null) base = Math.max(0.6, h - 0.3)
        }
        const name = s.name ?? ''
        const roof = name.includes('blue') ? palette.shedRoofBlue : name.includes('white') ? palette.shedRoofWhite : palette.roof
        b.prism(s.rings, base, base + Math.max(2.5, s.top), shade(palette.shed, 0.95 + 0.1 * hash(outer[0], outer[1])), roof)
        break
      }
      default:
        b.prism(s.rings, s.base, s.top, palette.concrete, palette.concreteTop)
    }
  }
  const mesh = new Mesh(b.build(), material)
  mesh.matrixAutoUpdate = false
  return mesh
}

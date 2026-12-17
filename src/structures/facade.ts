import { orient, shade, type Builder, type Color } from './builder.ts'
import { palette } from './palette.ts'

// Facade detail for OSM footprints (features.md §3): parapets, window rows,
// balconies, doors, a minaret and dome for mosques. The footprints and
// heights are the data; the detail is typical of the Nabeul–Hammamet coast
// (whitewash, flat roofs with parapets, blue-grey shutters) and tier 5.

export const STYLE = { generic: 0, hotel: 1, apartments: 2, house: 3, mosque: 4, retail: 5, industrial: 6, roof: 7 } as const

const LEVEL = 3.2
const glass: Color = [0.16, 0.2, 0.26]
const shutter: Color = [0.24, 0.36, 0.52]
const door: Color = [0.3, 0.26, 0.2]
const doorBlue: Color = [0.14, 0.32, 0.6] // the painted doors of the coast
const slab: Color = [0.8, 0.79, 0.75]
const tankWhite: Color = [0.9, 0.9, 0.88]
const tankBlack: Color = [0.12, 0.12, 0.13]
const dish: Color = [0.82, 0.82, 0.8]

interface Edge {
  x0: number
  z0: number
  x1: number
  z1: number
  len: number
  nx: number // outward unit normal
  nz: number
  dx: number // unit direction
  dz: number
}

function edges(ring: number[]): Edge[] {
  const out: Edge[] = []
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
    out.push({ x0, z0, x1, z1, len, nx: dz, nz: -dx, dx, dz })
  }
  return out
}

// A flat panel on a wall: `w` wide, from y0 to y1, centred `s` metres along
// the edge, standing `off` metres proud of the wall.
function panel(b: Builder, e: Edge, s: number, w: number, y0: number, y1: number, off: number, color: Color) {
  const cx = e.x0 + e.dx * s + e.nx * off,
    cz = e.z0 + e.dz * s + e.nz * off
  const hx = e.dx * (w / 2),
    hz = e.dz * (w / 2)
  b.quad([cx - hx, y0, cz - hz], [cx + hx, y0, cz + hz], [cx + hx, y1, cz + hz], [cx - hx, y1, cz - hz], color)
}

// A slab sticking out of the wall (balcony, canopy).
function ledge(b: Builder, e: Edge, s0: number, s1: number, y: number, depth: number, thick: number, color: Color) {
  const ax = e.x0 + e.dx * s0,
    az = e.z0 + e.dz * s0,
    bx = e.x0 + e.dx * s1,
    bz = e.z0 + e.dz * s1
  const ox = e.nx * depth,
    oz = e.nz * depth
  const top = y,
    bot = y - thick
  b.quad([ax, top, az], [bx, top, bz], [bx + ox, top, bz + oz], [ax + ox, top, az + oz], color) // top
  b.quad([ax + ox, bot, az + oz], [bx + ox, bot, bz + oz], [bx, bot, bz], [ax, bot, az], color) // underside
  b.quad([ax + ox, bot, az + oz], [ax + ox, top, az + oz], [bx + ox, top, bz + oz], [bx + ox, bot, bz + oz], color) // front
  b.quad([ax, bot, az], [ax + ox, bot, az + oz], [ax + ox, top, az + oz], [ax, top, az], color) // ends
  b.quad([bx + ox, bot, bz + oz], [bx, bot, bz], [bx, top, bz], [bx + ox, top, bz + oz], color)
}

export interface FacadeOptions {
  style: number
  seed: number // 0..1
  wall: Color
}

// Detail on a building whose walls run from `base` to `top`. `rings[0]` is
// the outer ring. Nothing is added to tiny or very low footprints.
export function facade(b: Builder, rings: number[][], base: number, top: number, o: FacadeOptions) {
  const outer = orient(rings)[0]
  const es = edges(outer)
  const height = top - base
  const style = o.style
  if (style === STYLE.roof || height < 2.6 || es.length < 3) return
  const floors = Math.max(1, Math.round((height - 0.4) / LEVEL))
  const floorH = (height - 0.4) / floors
  const longest = es.reduce((m, e) => (e.len > m.len ? e : m), es[0])
  const rich = style === STYLE.hotel || style === STYLE.apartments
  const shutterTone = shade(shutter, 0.8 + 0.4 * o.seed)
  // Parapet around the roof: a thin wall above the roof slab.
  const parapet = style === STYLE.industrial ? 0 : 0.5 + 0.3 * (rich ? 1 : o.seed)
  if (parapet > 0) {
    const inset = 0.25
    for (const e of es) {
      const ax = e.x0 - e.nx * inset,
        az = e.z0 - e.nz * inset,
        bx = e.x1 - e.nx * inset,
        bz = e.z1 - e.nz * inset
      b.quad([ax, top, az], [ax, top + parapet, az], [bx, top + parapet, bz], [bx, top, bz], o.wall) // inner face
      b.quad([ax, top, az], [bx, top, bz], [bx + e.nx * inset, top, bz + e.nz * inset], [ax + e.nx * inset, top, az + e.nz * inset], shade(o.wall, 0.95))
    }
    // The outer face of the parapet continues the wall.
    const ring = [...outer]
    const n = ring.length / 2
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      b.quad([ring[j * 2], top, ring[j * 2 + 1]], [ring[i * 2], top, ring[i * 2 + 1]], [ring[i * 2], top + parapet, ring[i * 2 + 1]], [ring[j * 2], top + parapet, ring[j * 2 + 1]], o.wall)
      const ax = ring[i * 2] - (ring[j * 2 + 1] - ring[i * 2 + 1]) / Math.max(1e-6, Math.hypot(ring[j * 2] - ring[i * 2], ring[j * 2 + 1] - ring[i * 2 + 1])) * 0
      void ax
    }
    // Cap of the parapet.
    for (const e of es) {
      b.quad(
        [e.x0 - e.nx * inset, top + parapet, e.z0 - e.nz * inset],
        [e.x1 - e.nx * inset, top + parapet, e.z1 - e.nz * inset],
        [e.x1, top + parapet, e.z1],
        [e.x0, top + parapet, e.z0],
        shade(o.wall, 1.04),
      )
    }
  }
  // Windows per floor along every edge long enough; a door on the longest.
  const winW = rich ? 1.5 : 1.1
  const winH = rich ? 1.5 : 1.2
  const pitch = rich ? 3.2 : 2.8
  let doorDone = false
  for (const e of es) {
    const count = Math.floor((e.len - 1.2) / pitch)
    if (count < 1) continue
    const start = (e.len - (count - 1) * pitch) / 2
    for (let f = 0; f < floors; f++) {
      const y0 = base + 0.4 + f * floorH + (floorH - winH) / 2
      for (let k = 0; k < count; k++) {
        const s = start + k * pitch
        const isDoor = !doorDone && e === longest && f === 0 && k === Math.floor(count / 2) && style !== STYLE.industrial
        if (isDoor) {
          // Houses on this coast often have a blue door with a pale frame.
          const blue = style === STYLE.house && o.seed < 0.6
          if (blue) panel(b, e, s, 1.4, base + 0.05, base + 0.4 + 2.35, 0.025, shade(o.wall, 0.92))
          panel(b, e, s, 1.1, base + 0.05, base + 0.4 + 2.2, 0.035, blue ? doorBlue : door)
          doorDone = true
          continue
        }
        panel(b, e, s, winW, y0, y0 + winH, 0.03, glass)
        if (!rich && style !== STYLE.industrial && style !== STYLE.retail) {
          // Shutters either side of a house window.
          panel(b, e, s - winW / 2 - 0.22, 0.4, y0, y0 + winH, 0.05, shutterTone)
          panel(b, e, s + winW / 2 + 0.22, 0.4, y0, y0 + winH, 0.05, shutterTone)
        }
      }
      // Balconies on hotels and apartments from the first floor up, on the
      // long sides; a continuous slab with a low front.
      if (rich && f > 0 && e.len > 6) {
        const y = base + 0.4 + f * floorH + 0.02
        ledge(b, e, 0.6, e.len - 0.6, y, 1.3, 0.18, slab)
        panel(b, e, e.len / 2, e.len - 1.2, y, y + 1.0, 1.3, shade(o.wall, 0.9))
      }
    }
    // Shop front: a canopy over the ground floor on retail.
    if (style === STYLE.retail && e === longest) ledge(b, e, 0.3, e.len - 0.3, base + 0.4 + floorH - 0.1, 1.4, 0.12, shade(o.wall, 0.85))
  }
  if (style === STYLE.mosque) {
    // Minaret at the first corner, dome over the middle.
    const cx = outer[0],
      cz = outer[1]
    const mx = cx + (longest.nx + longest.dx) * -0.5 * 0,
      mz = cz
    const mh = top + 10
    b.cylinder(mx, mz, base, mh, 1.3, 1.1, 8, o.wall)
    b.cylinder(mx, mz, mh, mh + 1.2, 1.5, 1.5, 8, shade(o.wall, 0.92))
    b.cylinder(mx, mz, mh + 1.2, mh + 3.6, 0.9, 0.2, 8, palette.shedRoofBlue)
    let sx = 0,
      sz = 0
    const n = outer.length / 2
    for (let i = 0; i < n; i++) {
      sx += outer[i * 2]
      sz += outer[i * 2 + 1]
    }
    const r = Math.min(5, Math.sqrt(polygonArea(outer)) * 0.22)
    dome(b, sx / n, sz / n, top, r, palette.shedRoofBlue)
  }
  // Rooftops on this coast: polyethylene water tanks and satellite dishes
  // on most houses and flats (tier 5, from the Commons street photos).
  if (style !== STYLE.industrial && style !== STYLE.mosque && height >= 3 && longest.len > 5) {
    const inset = 1.6
    const tx = longest.x0 + longest.dx * (longest.len * (0.2 + 0.5 * o.seed)) - longest.nx * inset,
      tz = longest.z0 + longest.dz * (longest.len * (0.2 + 0.5 * o.seed)) - longest.nz * inset
    if (o.seed > 0.25) b.cylinder(tx, tz, top + parapet * 0.3, top + parapet * 0.3 + 1.1, 0.55, 0.55, 8, o.seed > 0.7 ? tankBlack : tankWhite)
    if (o.seed > 0.4 && !rich) {
      // A dish on a short pole, facing the long side.
      const dx = tx + longest.dx * 1.6,
        dz = tz + longest.dz * 1.6
      const heading = Math.atan2(longest.nx, -longest.nz)
      b.box(dx, top + 0.6, dz, 0.08, 1.2, 0.08, heading, slab)
      b.box(dx + longest.nx * 0.2, top + 1.05, dz + longest.nz * 0.2, 0.7, 0.7, 0.05, heading, dish)
    }
  }
  if (rich) {
    // Roof plant: a lift motor room and a water tank.
    const s = longest.len * (0.3 + 0.4 * o.seed)
    const px = longest.x0 + longest.dx * s - longest.nx * 3,
      pz = longest.z0 + longest.dz * s - longest.nz * 3
    const heading = Math.atan2(longest.dx, -longest.dz)
    b.box(px, top + 1.2, pz, 3.2, 2.4, 2.6, heading, shade(o.wall, 0.95))
    b.cylinder(px + longest.dx * 4, pz + longest.dz * 4, top, top + 1.6, 0.9, 0.9, 8, slab)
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

// A dome as stacked rings.
function dome(b: Builder, cx: number, cz: number, y: number, r: number, color: Color) {
  const steps = 5
  for (let i = 0; i < steps; i++) {
    const a0 = (i / steps) * (Math.PI / 2),
      a1 = ((i + 1) / steps) * (Math.PI / 2)
    b.cylinder(cx, cz, y + Math.sin(a0) * r, y + Math.sin(a1) * r, Math.cos(a0) * r, Math.cos(a1) * r, 12, color, i === steps - 1)
  }
}

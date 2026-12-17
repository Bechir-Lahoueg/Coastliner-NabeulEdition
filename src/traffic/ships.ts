import { BufferGeometry } from 'three'
import { black, bronze, iron, orange, rope, steel, trim, Yard, type Finish, type Pt } from '../boat/yard.ts'
import { zodiac } from '../structures/fleet-geometry.ts'

// Traffic ships: the vessels that cruise, moor and get rammed off Cap Bon.
// All of it is tier 5: generic ships in the proportions of their class
// (a carrier after the Nimitz class, a corvette after the 90 m European
// designs, the wooden "bateau pirate" excursion boats of Hammamet and
// Nabeul), no real vessel modelled individually, no names or marks.
// Conventions: bow towards -z, stern +z, x to starboard, water line y = 0,
// hull length centred on z = 0, metres.

export type ShipKind =
  | 'zodiac'
  | 'police'
  | 'navy'
  | 'carrier'
  | 'submarine'
  | 'container'
  | 'cruise'
  | 'pirate'
  | 'yacht'
  | 'trawler'

export interface ShipSpec {
  kind: ShipKind
  name: string
  lengthM: number // length over all
  beamM: number
  draftM: number
  cruiseKn: number // usual speed under way
  maxKn: number
  turnRadS: number // yaw rate at cruise, rad/s
  freeboardM: number // deck height above the water line at midships
  blip: string // CSS colour for a minimap dot
  note: string // one line on the source / estimate
}

export const shipKinds: readonly ShipKind[] = [
  'zodiac',
  'police',
  'navy',
  'carrier',
  'submarine',
  'container',
  'cruise',
  'pirate',
  'yacht',
  'trawler',
]

// Speeds and turn rates are typical published figures for the class; the
// yaw rates are rough (a 5 m RIB spins in a few seconds, a carrier needs
// minutes for a half turn).
export const shipSpecs: Record<ShipKind, ShipSpec> = {
  zodiac: {
    kind: 'zodiac',
    name: 'Rescue inflatable',
    lengthM: 6.0, // 5 m tubes plus the outboard over the transom
    beamM: 2.1,
    draftM: 0.4,
    cruiseKn: 25,
    maxKn: 35,
    turnRadS: 0.6,
    freeboardM: 0.65,
    blip: '#e8a33c',
    note: '5 m rigid inflatable with a single outboard, typical of harbour rescue craft; 6 m over all',
  },
  police: {
    kind: 'police',
    name: 'Police patrol boat',
    lengthM: 22,
    beamM: 5.6,
    draftM: 1.4,
    cruiseKn: 24,
    maxKn: 32,
    turnRadS: 0.25,
    freeboardM: 1.8,
    blip: '#4a8dff',
    note: '22 m coastal patrol boat, white with a blue stripe; speeds after common 20-25 m patrol craft',
  },
  navy: {
    kind: 'navy',
    name: 'Navy corvette',
    lengthM: 90,
    beamM: 12,
    draftM: 3.6,
    cruiseKn: 16,
    maxKn: 26,
    turnRadS: 0.06,
    freeboardM: 6,
    blip: '#9aa3a8',
    note: '90 m corvette in haze grey, proportions after the European 90 m designs',
  },
  carrier: {
    kind: 'carrier',
    name: 'Aircraft carrier',
    lengthM: 333,
    beamM: 77,
    draftM: 11.3,
    cruiseKn: 20,
    maxKn: 30,
    turnRadS: 0.025,
    freeboardM: 20,
    blip: '#b8bfc4',
    note: 'Nimitz-class proportions: 333 m over all, 41 m hull, 77 m flight deck, 11.3 m draught',
  },
  submarine: {
    kind: 'submarine',
    name: 'Submarine',
    lengthM: 75,
    beamM: 7.5,
    draftM: 5.8,
    cruiseKn: 10,
    maxKn: 12,
    turnRadS: 0.05,
    freeboardM: 1.7,
    blip: '#3c4248',
    note: '75 m diesel-electric boat surfaced, after the Kilo / Type 209 proportions; only the top of the hull shows',
  },
  container: {
    kind: 'container',
    name: 'Container ship',
    lengthM: 220,
    beamM: 32,
    draftM: 10,
    cruiseKn: 14,
    maxKn: 20,
    turnRadS: 0.03,
    freeboardM: 8,
    blip: '#d9843a',
    note: '220 m Panamax feeder: 32 m beam, 10 m draught, accommodation aft, stacks 4-6 high',
  },
  cruise: {
    kind: 'cruise',
    name: 'Cruise ship',
    lengthM: 240,
    beamM: 32,
    draftM: 8,
    cruiseKn: 16,
    maxKn: 21,
    turnRadS: 0.03,
    freeboardM: 10,
    blip: '#f2f0e6',
    note: '240 m mid-size cruise ship, nine passenger decks; speeds after the 1990s-2000s classes',
  },
  pirate: {
    kind: 'pirate',
    name: 'Pirate excursion boat',
    lengthM: 30,
    beamM: 7.5,
    draftM: 2.2,
    cruiseKn: 7,
    maxKn: 9,
    turnRadS: 0.15,
    freeboardM: 2.2,
    blip: '#c0392b',
    note: 'Wooden three-masted "bateau pirate" of the Hammamet and Nabeul marinas, motor driven; 26 m hull plus bowsprit',
  },
  yacht: {
    kind: 'yacht',
    name: 'Motor yacht',
    lengthM: 35,
    beamM: 7.6,
    draftM: 2,
    cruiseKn: 12,
    maxKn: 24,
    turnRadS: 0.18,
    freeboardM: 2.6,
    blip: '#f7f5ec',
    note: '35 m planing motor yacht with a flybridge; proportions after the common 35 m production yachts',
  },
  trawler: {
    kind: 'trawler',
    name: 'Fishing trawler',
    lengthM: 18,
    beamM: 6,
    draftM: 2.4,
    cruiseKn: 8,
    maxKn: 10,
    turnRadS: 0.22,
    freeboardM: 1.8,
    blip: '#3f7fd6',
    note: '18 m wooden-style coastal trawler, wheelhouse forward and net drum aft, as in the Kélibia fleet',
  },
}

// Finishes: [hex, roughness, metalness, emissive?]
const white: Finish = [0xe8e6df, 0.45, 0.1]
const yachtWhite: Finish = [0xf0efe8, 0.35, 0.15]
const glass: Finish = [0x111a24, 0.2, 0.4]
const haze: Finish = [0x7d868c, 0.6, 0.25]
const deckGrey: Finish = [0x4e5357, 0.85, 0.08]
const antifoul: Finish = [0x5a2a24, 0.75, 0.05]
const navyBlue: Finish = [0x1e2d4a, 0.6, 0.15]
const darkGrey: Finish = [0x3a3f45, 0.7, 0.1]
const subBlack: Finish = [0x1a1d20, 0.5, 0.2]
const containerHull: Finish = [0x2a3a52, 0.55, 0.3]
const wood: Finish = [0x5a3a22, 0.7, 0.05]
const deckWood: Finish = [0x9a7a52, 0.7, 0.03]
const sail: Finish = [0xe6dcc2, 0.85, 0]
const redBand: Finish = [0x9a2b22, 0.5, 0.15]
const funnelRed: Finish = [0xb8322a, 0.5, 0.2]
const policeBlue: Finish = [0x1d4e9a, 0.4, 0.2]
const blueLight: Finish = [0x3a8cff, 0.3, 0.1, 6]
const trawlerBlue: Finish = [0x1f4e8c, 0.55, 0.15]
const pool: Finish = [0x2fa3d9, 0.2, 0.1]
const gold: Finish = [0xc9a24a, 0.35, 0.8]
const containerPaint: Finish[] = [
  [0x9b2f27, 0.6, 0.2],
  [0x2a6ea8, 0.6, 0.2],
  [0x3f7f3f, 0.6, 0.2],
  [0xd98b2b, 0.6, 0.2],
  [0x8a8f94, 0.6, 0.2],
  [0xe0dfd8, 0.6, 0.2],
]

// A ship hull as ruled strips between longitudinal lines. Each line runs
// from the stem (set back by `rake` metres, so the stem leans forward at the
// deck) to the stern at a height `y` and a half-width factor `w` of B/2; the
// keel line has w = 0. The strip between line i and i+1 wears finishes[i], so
// boot-top bands and window rows follow the hull. The deck is closed at
// lines[deck]; lines above it make a bulwark. Half-width tapers with a
// parabola over `bow` metres at the stem and to `sternW` over `stern` metres.
interface HullLine {
  y: number
  w: number
  rake?: number
}
interface HullSpec {
  L: number
  B: number
  lines: HullLine[]
  finishes: Finish[]
  bow: number
  stern: number
  sternW: number
  sheer?: number // bow rise of the top line, metres
  deck?: number // index of the deck line (default 0)
  deckFinish?: Finish
  n?: number
}

function hull(yard: Yard, h: HullSpec) {
  const n = h.n ?? 28
  const zBow = -h.L / 2
  const zStern = h.L / 2
  const deckAt = h.deck ?? 0
  const factor = (t: number, len: number) => {
    const tb = h.bow / len
    const ts = h.stern / len
    let f = 1
    if (t < tb) {
      const u = 1 - t / tb
      f = 1 - u * u
    }
    if (t > 1 - ts) {
      const u = (t - (1 - ts)) / ts
      f *= 1 - (1 - h.sternW) * u * u
    }
    return Math.max(0, f)
  }
  const line = (l: HullLine, side: number, top: boolean): Pt[] => {
    const rake = l.rake ?? 0
    const z0 = zBow + rake
    const len = zStern - z0
    const pts: Pt[] = []
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const f = l.w > 0 ? factor(t, len) : 0
      const y = l.y + (top && h.sheer ? h.sheer * (1 - t) * (1 - t) : 0)
      pts.push([side * (h.B / 2) * l.w * f, y, z0 + t * len])
    }
    return pts
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i + 1 < h.lines.length; i++) {
      yard.panel(line(h.lines[i], side, i === 0), line(h.lines[i + 1], side, false), h.finishes[i], side > 0)
    }
  }
  // Deck and transom.
  yard.panel(line(h.lines[deckAt], -1, deckAt === 0), line(h.lines[deckAt], 1, deckAt === 0), h.deckFinish ?? h.finishes[deckAt], true)
  const transom = (side: number) => h.lines.map((l): Pt => [side * (h.B / 2) * l.w * h.sternW, l.y, zStern])
  yard.panel(transom(-1), transom(1), h.finishes[Math.max(0, deckAt - 1)], true)
  // Half-width at the deck line for fittings along the side.
  const top = h.lines[deckAt]
  return (z: number) => {
    const z0 = zBow + (top.rake ?? 0)
    const len = zStern - z0
    return (h.B / 2) * top.w * factor(Math.min(1, Math.max(0, (z - z0) / len)), len)
  }
}

// Box with a stripe of dark glass just proud of its faces: a wheelhouse.
function house(yard: Yard, p: Pt, size: Pt, body: Finish, windowY: number, windowH: number, front = true, sides = true) {
  yard.box(p, size, body, Math.min(0.12, size[0] * 0.03))
  const y = p[1] - size[1] / 2 + windowY
  if (front) yard.box([p[0], y, p[2] - size[2] / 2], [size[0] - 0.3, windowH, 0.1], glass)
  if (sides) for (const s of [-1, 1]) yard.box([p[0] + (s * size[0]) / 2, y, p[2]], [0.1, windowH, size[2] - 0.4], glass)
}

// Lattice mast: four legs to an apex with two rings of cross-bracing.
function lattice(yard: Yard, base: Pt, half: number, height: number, finish: Finish, radius = 0.1) {
  const top: Pt = [base[0], base[1] + height, base[2]]
  const corners: Pt[] = [
    [base[0] - half, base[1], base[2] - half],
    [base[0] + half, base[1], base[2] - half],
    [base[0] + half, base[1], base[2] + half],
    [base[0] - half, base[1], base[2] + half],
  ]
  for (const c of corners) yard.rod(c, top, radius, finish, radius * 0.5, 6)
  for (const f of [0.35, 0.7]) {
    const ring = corners.map((c): Pt => [c[0] + (top[0] - c[0]) * f, c[1] + height * f, c[2] + (top[2] - c[2]) * f])
    for (let i = 0; i < 4; i++) yard.rod(ring[i], ring[(i + 1) % 4], radius * 0.6, finish, radius * 0.6, 5)
  }
  return top
}

// Rotating radar bar on a short post.
function radar(yard: Yard, p: Pt, width: number, finish: Finish) {
  yard.rod([p[0], p[1] - width * 0.15, p[2]], [p[0], p[1], p[2]], width * 0.03, finish, width * 0.03, 6)
  yard.box([p[0], p[1] + width * 0.04, p[2]], [width, width * 0.08, width * 0.12], finish, 0, [0, 0.4, 0])
}

// Fenders hung along the side at deck level.
function fenders(yard: Yard, hw: (z: number) => number, y: number, z0: number, z1: number, step: number, r: number) {
  for (let z = z0; z <= z1; z += step) for (const s of [-1, 1]) yard.sphere([s * (hw(z) + r * 0.6), y, z], [r, r, r * 2.2], black)
}

function policeBoat(y: Yard) {
  const s = shipSpecs.police
  const fb = s.freeboardM
  const hw = hull(y, {
    L: s.lengthM,
    B: s.beamM,
    lines: [
      { y: fb, w: 1 },
      { y: 1.35, w: 1, rake: 0.6 },
      { y: 0.8, w: 0.99, rake: 1.2 },
      { y: 0.3, w: 0.98, rake: 1.5 },
      { y: 0, w: 0.95, rake: 1.8 },
      { y: -0.9, w: 0.7, rake: 3 },
      { y: -s.draftM, w: 0, rake: 4.5 },
    ],
    finishes: [white, policeBlue, white, redBand, darkGrey, darkGrey],
    bow: 8,
    stern: 3,
    sternW: 0.8,
    sheer: 0.9,
    deckFinish: trim,
  })
  // The police slash at the bow: a red and a blue diagonal on each side.
  for (const side of [-1, 1]) {
    y.box([side * (hw(-6.2) + 0.03), 1.05, -6.2], [0.05, 1.5, 0.45], redBand, 0, [0.55 * side, 0, 0])
    y.box([side * (hw(-5.4) + 0.03), 1.05, -5.4], [0.05, 1.5, 0.3], policeBlue, 0, [0.55 * side, 0, 0])
  }
  // Deckhouse: a long cabin with a window strip all round, a wheelhouse on
  // top with a raked windscreen and a light bar, then an open flybridge aft.
  house(y, [0, fb + 1.1, 0.5], [4.6, 2.2, 10], white, 1.2, 0.7)
  y.box([0, fb + 2.27, 0.5], [4.9, 0.14, 10.4], white) // deckhouse roof with an overhang
  house(y, [0, fb + 3.3, -0.8], [3.8, 1.9, 4.6], white, 0.9, 0.85, false, true)
  y.box([0, fb + 3.45, -3.05], [3.5, 1.05, 0.08], glass, 0, [0.42, 0, 0]) // raked windscreen
  for (const side of [-1, 1]) y.rod([side * 1.75, fb + 2.9, -3.0], [side * 1.75, fb + 4.0, -2.6], 0.03, white, 0.03, 5) // windscreen pillars
  y.box([0, fb + 4.3, -0.8], [4.1, 0.14, 5.0], white)
  y.box([0, fb + 4.5, -2.0], [2.2, 0.2, 0.4], blueLight, 0.06) // blue light bar
  y.box([0, fb + 4.5, -2.0], [0.5, 0.26, 0.3], darkGrey, 0.04)
  // Searchlight on the wheelhouse roof, horn, GPS domes and whip aerials.
  y.rod([0.9, fb + 4.37, -1.2], [0.9, fb + 4.7, -1.2], 0.05, steel, 0.05, 6)
  y.rod([0.9, fb + 4.75, -0.95], [0.9, fb + 4.75, -1.45], 0.18, darkGrey, 0.2, 10)
  y.rod([-1.0, fb + 4.5, -1.2], [-1.0, fb + 4.5, -1.65], 0.06, steel, 0.12, 8) // horn
  for (const side of [-1, 1]) y.sphere([side * 1.4, fb + 4.5, 0.6], [0.17, 0.12, 0.17], white)
  for (const side of [-1, 1]) y.rod([side * 1.9, fb + 4.37, 0.9], [side * 2.1, fb + 8.2, 0.7], 0.018, black, 0.008, 4)
  // Tripod mast with the radar, a nav light box and the ensign staff aft.
  const apex: Pt = [0, fb + 7.4, 1.6]
  for (const [dx, dz] of [[-1.1, 0.6], [1.1, 0.6], [0, -0.9]] as [number, number][]) y.rod([dx, fb + 4.37, 1.2 + dz], apex, 0.06, white, 0.04, 6)
  y.rod(apex, [0, fb + 8.6, 1.6], 0.05, white, 0.03, 6)
  radar(y, [0, fb + 6.4, 1.3], 1.8, white)
  y.box([0, fb + 7.9, 1.6], [0.5, 0.25, 0.3], darkGrey, 0.03)
  y.sphere([0, fb + 8.7, 1.6], [0.1, 0.1, 0.1], [0xffffff, 0.3, 0.1, 3])
  y.rod([0, fb + 0.2, 10.4], [0, fb + 2.4, 10.4], 0.03, white, 0.03, 5)
  y.box([0.22, fb + 2.1, 10.4], [0.42, 0.28, 0.02], redBand)
  // Flybridge: rails round the open upper deck, a console and two seats.
  const fly: Pt[] = []
  for (const [x, z] of [[-2.1, 1.7], [-2.1, 5.3], [2.1, 5.3], [2.1, 1.7]] as [number, number][]) {
    y.rod([x, fb + 2.34, z], [x, fb + 3.3, z], 0.025, steel, 0.025, 5)
    fly.push([x, fb + 3.3, z])
  }
  y.wire(fly, 0.025, steel, 12, false, 5)
  y.box([0, fb + 2.75, 2.2], [1.4, 0.8, 0.5], white, 0.06, [-0.35, 0, 0])
  for (const side of [-1, 1]) y.box([side * 0.55, fb + 2.75, 3.1], [0.5, 0.8, 0.5], darkGrey, 0.1)
  // Foredeck: anchor windlass, bollards, hatch; aft deck: the towing post, a
  // davit with the RIB on the roof, bollards, a hatch and the deck rails.
  y.box([0, fb + 0.3, -7.6], [0.9, 0.55, 0.9], darkGrey, 0.06)
  y.rod([-0.45, fb + 0.45, -7.6], [0.45, fb + 0.45, -7.6], 0.16, iron, 0.16, 8)
  y.box([0, fb + 0.08, -5.5], [1.6, 0.16, 1.6], white, 0.03)
  for (const z of [-8.6, 9.6]) for (const side of [-1, 1]) y.rod([side * 1.2, fb, z], [side * 1.2, fb + 0.55, z], 0.11, iron, 0.11, 8)
  y.rod([0, fb, 8.9], [0, fb + 1.0, 8.9], 0.17, iron, 0.17, 10) // the towing post
  y.rod([-0.42, fb + 0.75, 8.9], [0.42, fb + 0.75, 8.9], 0.06, iron, 0.06, 6)
  y.ring([0, fb + 0.2, 8.9], 0.5, 0.045, rope, [Math.PI / 2, 0, 0])
  y.box([1.6, fb + 2.65, 3.6], [1.5, 0.55, 3.3], orange, 0.22) // the RIB on the deckhouse roof
  y.box([1.6, fb + 2.5, 3.6], [1.0, 0.3, 2.6], darkGrey, 0.05)
  y.rod([2.5, fb + 2.34, 5.6], [2.5, fb + 4.4, 5.6], 0.06, white, 0.05, 6) // davit
  y.rod([2.5, fb + 4.4, 5.6], [1.6, fb + 4.4, 4.0], 0.05, white, 0.05, 6)
  for (const side of [-1, 1]) {
    const rail: Pt[] = []
    for (let z = -8; z <= 10; z += 2) {
      const x = side * (hw(z) - 0.14)
      y.rod([x, fb, z], [x, fb + 0.95, z], 0.022, steel, 0.022, 5)
      rail.push([x, fb + 0.95, z])
    }
    y.wire(rail, 0.024, steel, 14, false, 5)
    y.wire(rail.map((r): Pt => [r[0], r[1] - 0.45, r[2]]), 0.016, steel, 14, false, 4)
    for (const z of [-2.2, 1.2, 4.6]) y.ring([side * (hw(z) - 0.1), fb + 0.9, z], 0.32, 0.07, orange, [0, Math.PI / 2, 0]) // lifebuoys
  }
  fenders(y, hw, 1.25, -5, 8, 2.6, 0.2)
}

function corvette(y: Yard) {
  const s = shipSpecs.navy
  const fb = s.freeboardM
  hull(y, {
    L: s.lengthM,
    B: s.beamM,
    lines: [
      { y: fb, w: 1 },
      { y: 0, w: 0.97, rake: 4 },
      { y: -2.4, w: 0.72, rake: 9 },
      { y: -s.draftM, w: 0, rake: 15 },
    ],
    finishes: [haze, antifoul, antifoul],
    bow: 32,
    stern: 10,
    sternW: 0.85,
    sheer: 1.6,
    deckFinish: deckGrey,
  })
  // Forward gun: turret on a barbette, barrel.
  y.box([0, fb + 0.9, -28], [3.6, 1.8, 4.2], haze, 0.45)
  y.rod([0, fb + 1.5, -30], [0, fb + 1.9, -37.5], 0.17, haze, 0.12)
  // Bridge block, upper bridge, mast, dome, funnel.
  house(y, [0, fb + 2.2, -10], [10.5, 4.4, 15], haze, 3.1, 0.9)
  house(y, [0, fb + 5.8, -8.5], [7.5, 2.8, 8], haze, 1.7, 0.8)
  for (const side of [-1, 1]) y.box([side * 5.4, fb + 5.4, -12], [1.2, 1.1, 2.6], haze, 0.1)
  const apex = lattice(y, [0, fb + 7.2, -6], 1.6, 10, haze, 0.12)
  radar(y, [apex[0], apex[1] + 0.3, apex[2]], 4.5, haze)
  y.sphere([0, fb + 9.4, -1], [1.6, 1.3, 1.6], white)
  y.rod([0, fb + 7.2, -2], [0, fb + 8.3, -2], 0.5, haze, 0.5, 8)
  y.box([0, fb + 2.4, 4], [3.2, 4.8, 5.5], haze, 0.3)
  y.box([0, fb + 4.9, 4], [3.3, 0.4, 5.6], black, 0.1)
  // Missile canisters amidships, then the hangar and the helicopter deck.
  for (const side of [-1, 1]) for (let i = 0; i < 2; i++) y.rod([side * 2.2, fb + 0.6, 8 + i * 1.6], [side * 3.6, fb + 2.4, 2 + i * 1.6], 0.45, haze, 0.45, 8)
  house(y, [0, fb + 2.3, 16], [8.4, 4.6, 13], haze, 2.4, 0.6, false, true)
  y.box([0, fb + 0.08, 33.5], [11.2, 0.16, 20], deckGrey)
  y.ring([0, fb + 0.2, 33.5], 4.2, 0.08, white, [Math.PI / 2, 0, 0])
  for (const side of [-1, 1]) {
    for (let z = -20; z <= 40; z += 10) y.sphere([side * 5.2, fb + 0.9, z], [0.5, 0.45, 0.9], white)
    for (let z = -30; z <= 42; z += 4) y.rod([side * 5.8, fb, z], [side * 5.8, fb + 1.1, z], 0.03, haze, 0.03, 5)
  }
}

function carrier(y: Yard) {
  const s = shipSpecs.carrier
  const hullB = 41
  const deckTop = s.freeboardM // flight deck surface
  hull(y, {
    L: s.lengthM,
    B: hullB,
    lines: [
      { y: deckTop - 2.4, w: 1.22 },
      { y: 13, w: 1 },
      { y: 0, w: 0.98, rake: 10 },
      { y: -7, w: 0.72, rake: 22 },
      { y: -s.draftM, w: 0, rake: 36 },
    ],
    finishes: [haze, haze, antifoul, antifoul],
    bow: 110,
    stern: 30,
    sternW: 0.8,
    n: 40,
    deckFinish: haze,
  })
  // Flight deck: the straight deck and the angled landing deck to port.
  y.box([0, deckTop - 1.2, 0], [50, 2.4, 325], deckGrey)
  const angle = 8 * (Math.PI / 180)
  const aL = 200
  // Stern end of the landing area near the centreline, its forward end out
  // over the port side: a +yaw about y leans the box's bow end to port.
  y.box([-2 - (aL / 2) * Math.sin(angle), deckTop - 1.25, 45], [30, 2.3, aL], deckGrey, 0, [0, angle, 0])
  // Deck edge lines and elevator outlines, thin and pale.
  for (const side of [-1, 1]) y.box([side * 24.6, deckTop + 0.02, 0], [0.4, 0.04, 318], white)
  // Island to starboard: block, bridge, mast and radars, funnel aft of it.
  house(y, [18, deckTop + 4.5, 15], [9, 9, 26], haze, 7.2, 1.0)
  house(y, [18, deckTop + 11.5, 13], [8.5, 5, 15], haze, 3.6, 1.1)
  for (const side of [-1, 1]) y.box([18 + side * 5.2, deckTop + 12.2, 10], [1.5, 1.2, 4], haze, 0.1)
  y.box([18, deckTop + 15.5, 22], [4, 5, 5], haze, 0.3)
  const apex = lattice(y, [18, deckTop + 14, 14], 2.6, 18, haze, 0.18)
  radar(y, [apex[0], apex[1] + 0.4, apex[2]], 9, haze)
  y.box([18, deckTop + 18, 11], [5.5, 0.5, 5.5], haze, 0, [0, 0.6, 0])
  y.sphere([18, deckTop + 16.5, 25], [1.6, 1.4, 1.6], white)
  // Parked aircraft: a row on the bow and a pack aft of the island.
  const jet = (p: Pt, yaw: number) => {
    const c = Math.cos(yaw),
      sn = Math.sin(yaw)
    const at = (dx: number, dy: number, dz: number): Pt => [p[0] + dx * c + dz * sn, p[1] + dy, p[2] - dx * sn + dz * c]
    const r: Pt = [0, yaw, 0]
    y.box(at(0, 1.3, 0), [1.6, 1.5, 16], haze, 0.5, r)
    y.box(at(0, 1.1, 1.5), [11, 0.25, 5], haze, 0.08, r)
    y.box(at(0, 1.2, 6.5), [5.5, 0.2, 2.4], haze, 0.06, r)
    for (const side of [-1, 1]) y.box(at(side * 0.9, 2.6, 6), [0.2, 2.4, 3], haze, 0.04, [0, yaw, side * 0.3])
    y.box(at(0, 1.6, -5.5), [1.2, 0.5, 2.2], glass, 0.2, r)
  }
  const jets: [number, number, number][] = [
    [-14, -140, 0.1],
    [-5, -142, -0.1],
    [4, -144, 0.1],
    [13, -140, 0],
    [12, 50, 0.9],
    [12, 66, 0.9],
    [12, 82, 0.9],
    [-8, 100, 0.3],
  ]
  for (const [x, z, yaw] of jets) jet([x, deckTop, z], yaw)
  // Sponsons under the deck edge.
  for (const [x, z] of [
    [26, 60],
    [26, -60],
    [-26, -30],
  ])
    y.box([x, deckTop - 4, z], [4, 3, 14], haze, 0.3)
}

function submarine(y: Yard) {
  const s = shipSpecs.submarine
  const r = s.beamM / 2
  const yc = s.freeboardM - r // hull axis
  y.sphere([0, yc, 0], [r, r, s.lengthM / 2], subBlack)
  y.sphere([0, yc, -8], [r * 0.97, r * 0.97, 27], subBlack)
  y.sphere([0, yc, 8], [r * 0.97, r * 0.97, 27], subBlack)
  // Casing walkway, sail with fairwater planes, masts.
  y.box([0, s.freeboardM - 0.2, 2], [1.8, 0.5, 48], subBlack, 0.1)
  y.box([0, s.freeboardM + 2.4, -6], [2.4, 5.6, 9.5], subBlack, 0.45)
  y.box([0, s.freeboardM + 3.9, -7], [8.5, 0.32, 2.2], subBlack, 0.08)
  y.rod([0.5, s.freeboardM + 5.1, -8], [0.5, s.freeboardM + 8.5, -8], 0.12, iron, 0.1, 6)
  y.rod([-0.5, s.freeboardM + 5.1, -6.5], [-0.5, s.freeboardM + 7.8, -6.5], 0.14, iron, 0.14, 6)
  y.rod([0, s.freeboardM + 5.1, -4.5], [0, s.freeboardM + 7.0, -4.5], 0.1, iron, 0.08, 6)
  // Stern: rudder, planes and a shrouded propeller.
  y.box([0, yc + 0.6, 34.5], [0.45, 5.6, 4], subBlack, 0.1)
  y.box([0, yc - 0.3, 34], [7.6, 0.32, 3], subBlack, 0.08)
  y.ring([0, yc, 37.2], 1.3, 0.14, bronze, [0, 0, 0])
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    y.box([Math.cos(a) * 0.7, yc + Math.sin(a) * 0.7, 37.4], [0.9, 0.08, 0.5], bronze, 0.02, [0, 0, a + 0.6])
  }
}

function containerShip(y: Yard) {
  const s = shipSpecs.container
  const fb = s.freeboardM
  const hw = hull(y, {
    L: s.lengthM,
    B: s.beamM,
    lines: [
      { y: fb, w: 1 },
      { y: 0, w: 0.98, rake: 6 },
      { y: -6, w: 0.8, rake: 10 },
      { y: -s.draftM, w: 0, rake: 14 },
    ],
    finishes: [containerHull, antifoul, antifoul],
    bow: 55,
    stern: 28,
    sternW: 0.7,
    sheer: 2.2,
    n: 32,
    deckFinish: deckGrey,
  })
  // Bulbous bow and forecastle.
  y.sphere([0, -6, -104], [2.8, 3, 10], antifoul)
  y.box([0, fb + 1.4, -100], [hw(-100) * 1.9, 1.4, 12], containerHull, 0.1)
  // Hatch coaming and the stacks: 12 bays of 40 ft boxes, up to 12 across.
  y.box([0, fb + 0.9, -19], [30, 1.8, 158], darkGrey)
  const rows = 12
  const rowW = 2.44
  const tier = 2.59
  let seed = 7
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  for (let bay = 0; bay < 12; bay++) {
    const z = -92 + bay * 12.9
    const high = 4 + Math.floor(rnd() * 3)
    for (let row = 0; row < rows; row++) {
      const x = (row - (rows - 1) / 2) * rowW
      const stack = Math.max(2, high - (rnd() < 0.25 ? 1 + Math.floor(rnd() * 2) : 0))
      for (let t = 0; t < stack; t++) {
        y.box([x, fb + 1.8 + (t + 0.5) * tier, z], [rowW - 0.08, tier - 0.06, 12.2], containerPaint[Math.floor(rnd() * containerPaint.length)])
      }
    }
  }
  // Accommodation block aft with window rows, bridge wings, funnel, mast.
  y.box([0, fb + 9, 72], [26, 18, 14], white, 0.1)
  for (let i = 0; i < 6; i++) y.box([0, fb + 2.4 + i * 2.8, 72], [26.1, 0.8, 14.1], glass)
  y.box([0, fb + 19.3, 70], [33, 2.6, 4.5], white, 0.1)
  y.box([0, fb + 19.3, 67.6], [32.6, 1.1, 0.1], glass)
  y.box([0, fb + 22, 80], [4.5, 8, 6.5], darkGrey, 0.3)
  y.box([0, fb + 25.6, 80], [4.6, 1.2, 6.6], funnelRed, 0.1)
  y.rod([0, fb + 20.6, 71], [0, fb + 30, 71], 0.15, white, 0.08)
  radar(y, [0, fb + 27, 71], 5, white)
  for (const side of [-1, 1]) y.box([side * 11.5, fb + 4, 82], [2.6, 2.4, 7], orange, 0.6)
  y.rod([0, fb + 2.8, -100], [0, fb + 16, -100], 0.2, white, 0.1)
}

function cruiseShip(y: Yard) {
  const s = shipSpecs.cruise
  const fb = s.freeboardM
  hull(y, {
    L: s.lengthM,
    B: s.beamM,
    lines: [
      { y: fb, w: 1 },
      { y: 6.5, w: 1, rake: 2 },
      { y: 5.4, w: 1, rake: 3 },
      { y: 0, w: 0.98, rake: 10 },
      { y: -5, w: 0.8, rake: 16 },
      { y: -s.draftM, w: 0, rake: 24 },
    ],
    finishes: [white, glass, white, navyBlue, navyBlue],
    bow: 70,
    stern: 30,
    sternW: 0.75,
    sheer: 2.8,
    n: 32,
    deckFinish: white,
  })
  // Nine decks stepping in and shortening towards the top, each with a
  // window band; lifeboats hung two decks up; bridge wings; funnel; pool.
  const deckH = 2.9
  const widths = [30, 30, 30, 30, 29, 28, 26, 22, 18]
  const lengths = [200, 200, 196, 190, 184, 174, 160, 132, 92]
  const centres = [8, 8, 9, 10, 11, 13, 15, 18, 14]
  for (let i = 0; i < 9; i++) {
    const yc = fb + (i + 0.5) * deckH
    y.box([0, yc, centres[i]], [widths[i], deckH, lengths[i]], white, 0.08)
    y.box([0, yc + 0.2, centres[i]], [widths[i] + 0.1, 1.1, lengths[i] - 8], glass)
    y.box([0, yc + 0.2, centres[i] - lengths[i] / 2], [widths[i] - 2, 1.1, 0.1], glass)
  }
  // Promenade overhang and the lifeboats along it.
  y.box([0, fb + 3 * deckH, 10], [33, 0.3, 186], white)
  for (const side of [-1, 1]) for (let z = -60; z <= 72; z += 12) y.box([side * 16.6, fb + 3 * deckH + 1.5, z], [2.8, 2.3, 8.4], orange, 0.6)
  // Bridge with wings on deck seven, mast on the foredeck above it.
  y.box([0, fb + 6.5 * deckH, -62], [36, 2.6, 5], white, 0.2)
  y.box([0, fb + 6.5 * deckH, -64.6], [35.5, 1.2, 0.1], glass)
  y.rod([0, fb + 7 * deckH, -60], [0, fb + 9 * deckH + 10, -58], 0.25, white, 0.1)
  radar(y, [0, fb + 9 * deckH + 6, -59], 5, white)
  // Funnel aft, swept, with a red top; the pool and sun deck forward of it.
  y.box([0, fb + 9 * deckH + 4.5, 52], [6.5, 9, 12], white, 0.6, [0, 0, 0])
  y.box([0, fb + 9 * deckH + 8.3, 52], [6.7, 1.6, 12.2], funnelRed, 0.1)
  y.box([0, fb + 9 * deckH + 9.3, 50], [3, 0.8, 7], black, 0.2)
  y.box([0, fb + 9 * deckH + 0.2, 14], [8, 0.3, 16], pool)
  y.box([0, fb + 9 * deckH + 0.1, -22], [14, 0.2, 40], deckWood)
  for (const side of [-1, 1]) for (let z = -40; z <= 0; z += 8) y.box([side * 5, fb + 9 * deckH + 0.5, z], [1.8, 0.5, 0.7], white, 0.1)
}

function pirateBoat(y: Yard) {
  const s = shipSpecs.pirate
  const hullL = 26
  const fb = s.freeboardM
  const hw = hull(y, {
    L: hullL,
    B: s.beamM,
    lines: [
      { y: fb + 0.9, w: 1 },
      { y: fb, w: 1 },
      { y: 1.5, w: 1, rake: 0.6 },
      { y: 1.0, w: 1, rake: 1.0 },
      { y: 0.5, w: 0.99, rake: 1.4 },
      { y: 0, w: 0.97, rake: 1.8 },
      { y: -1.4, w: 0.72, rake: 3 },
      { y: -s.draftM, w: 0, rake: 4 },
    ],
    finishes: [wood, wood, redBand, black, wood, black, black],
    bow: 9,
    stern: 5,
    sternW: 0.7,
    sheer: 1.0,
    deck: 1,
    deckFinish: deckWood,
  })
  // Stern castle with its gallery windows and lanterns; bowsprit; figurehead.
  y.box([0, fb + 1.5, 9.5], [6.6, 3.0, 7], wood, 0.1)
  y.box([0, fb + 3.1, 9.5], [6.9, 0.25, 7.3], deckWood)
  y.box([0, fb + 1.8, 13.05], [5, 0.8, 0.1], glass)
  y.box([0, fb + 0.9, 6.0], [6.0, 1.2, 0.1], glass)
  for (const side of [-1, 1]) y.box([side * 2.9, fb + 3.9, 13], [0.35, 0.6, 0.35], gold, 0.08)
  y.rod([0, fb + 1.2, -12.5], [0, fb + 2.6, -18], 0.16, wood, 0.08)
  y.sphere([0, fb + 1.0, -13.3], [0.42, 0.6, 0.5], gold)
  // Three masts with yards, furled sails, shrouds and stays.
  const masts: [number, number, number[]][] = [
    [-7.5, 15, [8.5, 7]],
    [0.5, 17.5, [9, 7.5, 5.5]],
    [8.5, 12.5, [6.5, 5]],
  ]
  const tops: Pt[] = []
  for (const [z, h, yards] of masts) {
    const base = z > 6 ? fb + 3.2 : fb
    y.rod([0, base, z], [0, base + h, z], 0.24, wood, 0.1)
    y.box([0, base + h * 0.62, z], [1.4, 0.2, 0.9], wood, 0.05)
    yards.forEach((w, i) => {
      const yy = base + h * (0.5 + i * 0.2)
      y.rod([-w / 2, yy, z], [w / 2, yy, z], 0.1, wood, 0.06)
      y.box([0, yy - 0.35, z], [w * 0.92, 0.55, 0.6], sail, 0.25)
    })
    for (const side of [-1, 1]) for (const dz of [-1.2, 0, 1.2]) y.rod([side * (hw(z + dz) - 0.1), fb + 0.9, z + dz], [side * 0.3, base + h * 0.85, z], 0.025, rope, 0.025, 4)
    tops.push([0, base + h, z])
  }
  y.rod(tops[0], [0, fb + 2.6, -18], 0.03, rope, 0.03, 4)
  y.rod(tops[0], tops[1], 0.03, rope, 0.03, 4)
  y.rod(tops[1], tops[2], 0.03, rope, 0.03, 4)
  y.rod(tops[2], [0, fb + 3.3, 13], 0.03, rope, 0.03, 4)
  // Cannons through the bulwark, a rudder and the skull-free stern lantern.
  for (const side of [-1, 1]) for (const z of [-4, -1, 2]) y.rod([side * (hw(z) - 0.6), fb + 0.6, z], [side * (hw(z) + 0.5), fb + 0.7, z], 0.14, iron, 0.12, 6)
  y.box([0, 0.2, 13.2], [0.25, 2.6, 1.2], wood, 0.05)
  y.sphere([0, fb + 4.6, 12.5], [0.3, 0.4, 0.3], gold)
}

function motorYacht(y: Yard) {
  const s = shipSpecs.yacht
  const fb = s.freeboardM
  const hullL = 33.5
  const hw = hull(y, {
    L: hullL,
    B: s.beamM,
    lines: [
      { y: fb, w: 1 },
      { y: 1.9, w: 1, rake: 0.8 },
      { y: 1.3, w: 1, rake: 1.4 },
      { y: 0, w: 0.97, rake: 2.6 },
      { y: -1.1, w: 0.7, rake: 4.5 },
      { y: -s.draftM, w: 0, rake: 7 },
    ],
    finishes: [yachtWhite, glass, yachtWhite, darkGrey, darkGrey],
    bow: 12,
    stern: 4,
    sternW: 0.85,
    sheer: 0.8,
    deckFinish: deckWood,
  })
  // Main deck saloon with a raked windscreen, the flybridge, radar arch.
  y.box([0, fb + 1.2, 1.5], [6.2, 2.4, 17], yachtWhite, 0.3)
  for (const side of [-1, 1]) y.box([side * 3.12, fb + 1.5, 1.5], [0.1, 0.9, 15], glass)
  y.box([0, fb + 1.6, -7.2], [5.4, 1.0, 0.1], glass, 0, [0, 0, 0.5])
  y.box([0, fb + 3.3, 4.5], [4.8, 1.8, 9.5], yachtWhite, 0.3)
  y.box([0, fb + 3.5, -0.3], [4.2, 0.9, 0.1], glass, 0, [0, 0, 0.4])
  for (const side of [-1, 1]) {
    y.rod([side * 2.3, fb + 4.2, 8], [side * 1.6, fb + 6.4, 7.4], 0.12, yachtWhite, 0.1)
  }
  y.box([0, fb + 6.4, 7.4], [3.4, 0.25, 0.8], yachtWhite, 0.1)
  y.sphere([0, fb + 6.9, 7.4], [0.5, 0.4, 0.5], white)
  y.rod([0, fb + 6.5, 7.0], [0, fb + 8.2, 7.0], 0.04, steel, 0.03, 5)
  // Sun pad and seats on the flybridge, tender on the aft deck, swim platform.
  y.box([0, fb + 4.4, 1.2], [3.2, 0.35, 2.6], sail, 0.12)
  y.box([0, fb + 4.5, 6.5], [1.2, 0.6, 2.2], sail, 0.1)
  y.box([0, fb + 0.4, 13.5], [2.0, 0.7, 4.2], darkGrey, 0.3)
  y.box([0, 1.0, hullL / 2 + 0.6], [5.6, 0.22, 1.6], deckWood, 0.05)
  for (const side of [-1, 1]) for (let z = -12; z <= 10; z += 3) y.rod([side * (hw(z) - 0.1), fb, z], [side * (hw(z) - 0.1), fb + 0.95, z], 0.02, steel, 0.02, 5)
  y.box([0, fb + 0.3, -13.5], [1.2, 0.6, 1.4], yachtWhite, 0.1)
}

function trawler(y: Yard) {
  const s = shipSpecs.trawler
  const fb = s.freeboardM
  const hw = hull(y, {
    L: s.lengthM,
    B: s.beamM,
    lines: [
      { y: fb + 0.8, w: 1 },
      { y: fb, w: 1 },
      { y: 0.45, w: 1, rake: 0.4 },
      { y: -0.25, w: 0.97, rake: 0.8 },
      { y: -1.6, w: 0.72, rake: 2 },
      { y: -s.draftM, w: 0, rake: 3.5 },
    ],
    finishes: [trawlerBlue, trawlerBlue, trawlerBlue, black, antifoul],
    bow: 7,
    stern: 4,
    sternW: 0.75,
    sheer: 0.9,
    deck: 1,
    deckFinish: deckWood,
  })
  // Wheelhouse forward, mast with two booms, gallows and net drum aft.
  house(y, [0, fb + 1.25, -3.5], [3.6, 2.5, 4.5], white, 1.7, 0.8)
  y.box([0, fb + 2.6, -3.5], [3.8, 0.15, 4.7], white)
  y.box([0, fb + 2.0, -3.5], [3.4, 1.0, 0.1], glass, 0, [0, 0, 0])
  y.rod([0, fb + 2.6, -2.2], [0, fb + 9, -2.2], 0.1, white, 0.05)
  for (const side of [-1, 1]) {
    y.rod([0, fb + 4.8, -2.2], [side * 2.9, fb + 7.6, 2.4], 0.07, white, 0.05)
    y.rod([side * 2.9, fb + 7.6, 2.4], [side * 2.4, fb + 0.9, 6.5], 0.015, steel, 0.015, 4)
    y.rod([side * 1.6, fb, 8.2], [side * 1.1, fb + 3.2, 7.8], 0.09, iron, 0.09, 6)
  }
  y.rod([-1.1, fb + 3.2, 7.8], [1.1, fb + 3.2, 7.8], 0.09, iron, 0.09, 6)
  y.rod([-1.3, fb + 1.0, 5.5], [1.3, fb + 1.0, 5.5], 0.65, rope, 0.65, 10)
  for (const side of [-1, 1]) y.box([side * 1.45, fb + 0.6, 5.5], [0.12, 1.2, 1.6], iron, 0.02)
  y.box([0, fb + 0.3, 1.5], [1.6, 0.6, 2.2], darkGrey, 0.1)
  y.box([0, fb + 1.0, -2.2], [1.0, 0.25, 1.6], orange, 0.1)
  fenders(y, hw, fb + 0.1, -4, 7, 2.2, 0.22)
  y.sphere([0, fb + 2.7, -5.2], [0.2, 0.2, 0.2], blueLight)
}

const builders: Record<Exclude<ShipKind, 'zodiac'>, (y: Yard) => void> = {
  police: policeBoat,
  navy: corvette,
  carrier,
  submarine,
  container: containerShip,
  cruise: cruiseShip,
  pirate: pirateBoat,
  yacht: motorYacht,
  trawler,
}

const cache = new Map<ShipKind, BufferGeometry>()

export function shipGeometry(kind: ShipKind): BufferGeometry {
  let g = cache.get(kind)
  if (g) return g
  if (kind === 'zodiac') {
    g = zodiac(5.0)
  } else {
    const yard = new Yard()
    builders[kind](yard)
    g = yard.finish()
    g.computeBoundingSphere()
  }
  cache.set(kind, g)
  return g
}

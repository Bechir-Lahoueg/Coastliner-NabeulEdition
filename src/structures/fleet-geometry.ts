import { BufferGeometry, Color } from 'three'
import { black, enamel, iron, orange, steel, Yard, type Finish, type Pt } from '../boat/yard.ts'
import { hull } from '../boat/hull.ts'
import { cabin, rigging } from '../boat/cabin.ts'

// Geometry for the boats moored in the Béni Khiar basin (features.md §7 D).
// Sister ships of the player's boat reuse its hull, deckhouse and rigging
// builders (so they match it in every detail) with repainted hull and cabin;
// inflatables are built here. All of it is tier 5: real boats of the fleet
// are not modelled individually.

export const SISTER_LENGTH = 13.02 // metres, stem to transom, of the player's hull

export interface Livery {
  name: string
  hull: number
  cabin: number
}

export const liveries: Livery[] = [
  { name: 'navy', hull: 0x192c41, cabin: 0xdd5119 },
  { name: 'white', hull: 0xe6e3d8, cabin: 0x2b5f9e },
  { name: 'green', hull: 0x2f6b4a, cabin: 0xe8e4da },
  { name: 'red', hull: 0x9a2b22, cabin: 0xe8e4da },
]

// Replace one baked colour with another in the albedo attribute.
function repaint(geometry: BufferGeometry, from: number, to: number) {
  const a = new Color(from),
    b = new Color(to)
  const albedo = geometry.getAttribute('albedo')
  for (let i = 0; i < albedo.count; i++) {
    if (Math.abs(albedo.getX(i) - a.r) < 1e-4 && Math.abs(albedo.getY(i) - a.g) < 1e-4 && Math.abs(albedo.getZ(i) - a.b) < 1e-4) {
      albedo.setXYZ(i, b.r, b.g, b.b)
    }
  }
  albedo.needsUpdate = true
}

// The player's boat without its loose working gear: hull, deckhouse, mast
// and rigging. One geometry per livery, shared by every ship that wears it.
export function sisterShip(livery: Livery) {
  const yard = new Yard()
  hull(yard)
  cabin(yard)
  rigging(yard)
  const geometry = yard.finish()
  if (livery.hull !== enamel[0]) repaint(geometry, enamel[0], livery.hull)
  if (livery.cabin !== orange[0]) repaint(geometry, orange[0], livery.cabin)
  geometry.computeBoundingSphere()
  return geometry
}

const tube: Finish = [0x80837a, 0.74, 0.04]
const tubeDark: Finish = [0x3a3d3c, 0.7, 0.04]
const floor: Finish = [0x4a4d4a, 0.66, 0.08]
const plywood: Finish = [0x8a7452, 0.62, 0.05]

// A rigid inflatable: two tube sides joined round a raised bow, a flat floor,
// a transom board with an outboard engine, a thwart and a console on the
// longer ones. Length over all `length` metres, bow towards -z.
export function zodiac(length = 4.6) {
  const yard = new Yard()
  const r = 0.11 + 0.035 * length // tube radius
  const W = length * 0.42
  const hw = W / 2 - r
  const bowR = hw
  const zBow = -length / 2 + bowR
  const zStern = length / 2
  const path: Pt[] = []
  const yTube = r + 0.08
  for (let i = 0; i <= 6; i++) path.push([hw, yTube, zStern - (i / 6) * (zStern - zBow - 0.2)])
  for (let k = 0; k <= 10; k++) {
    const a = (k / 10) * Math.PI
    path.push([hw * Math.cos(a), yTube + 0.12 * Math.sin(a), zBow - bowR * 1.15 * Math.sin(a)])
  }
  for (let i = 0; i <= 6; i++) path.push([-hw, yTube, zBow + 0.2 + (i / 6) * (zStern - zBow - 0.2)])
  yard.wire(path, r, tube, path.length * 2, false, 12)
  // Rubbing strake along each tube and the end caps at the transom.
  for (const s of [-1, 1]) {
    yard.wire([[s * (hw + r * 0.9), yTube - 0.02, zStern - 0.05], [s * (hw + r * 0.9), yTube - 0.02, zBow]], 0.02, tubeDark, 6, false, 5)
    yard.sphere([s * hw, yTube, zStern], [r * 0.98, r * 0.98, r * 0.5], tubeDark)
  }
  yard.box([0, 0.1, (zStern + zBow) / 2 - 0.1], [W - 2 * r + 0.05, 0.08, zStern - zBow + 0.1], floor)
  yard.box([0, 0.36, zStern - 0.06], [W - 2 * r, 0.6, 0.07], plywood)
  // Outboard engine: cowling, shaft and skeg.
  yard.box([0, 0.72, zStern + 0.26], [0.34, 0.42, 0.5], black, 0.04)
  yard.rod([0, 0.52, zStern + 0.3], [0, -0.3, zStern + 0.34], 0.055, iron)
  yard.box([0, -0.32, zStern + 0.38], [0.08, 0.1, 0.34], iron, 0.02)
  // Thwart and, on the longer boats, a steering console.
  yard.box([0, 0.34, zStern - length * 0.3], [W - 2 * r, 0.05, 0.28], plywood)
  if (length > 4.9) {
    yard.box([0, 0.5, zBow + 0.9], [0.5, 0.7, 0.4], tubeDark, 0.03)
    yard.rod([0, 0.86, zBow + 0.75], [0, 1.0, zBow + 0.6], 0.015, steel)
  }
  const geometry = yard.finish()
  geometry.computeBoundingSphere()
  return geometry
}

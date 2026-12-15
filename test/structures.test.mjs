import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { Vector3 } from 'three'
import { Field, loadIndex } from '../src/geo/data.ts'
import { Builder, orient } from '../src/structures/builder.ts'
import { fishingBoat } from '../src/structures/boats.ts'
import { pierEnd } from '../src/structures/rotonde.ts'
import { Collider } from '../src/navigation/collisions.ts'
import { ShoreField } from '../src/water/shore.ts'

const root = path.resolve(import.meta.dirname, '..', 'public')
globalThis.fetch = async (url) => {
  const file = path.join(root, String(url).replace(/^\//, ''))
  try {
    const data = await readFile(file)
    return {
      ok: true,
      status: 200,
      json: async () => JSON.parse(data.toString('utf-8')),
      arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    }
  } catch {
    return { ok: false, status: 404 }
  }
}

const index = await loadIndex()

test('orient makes the outer ring counter-clockwise and holes clockwise', () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10] // ccw in (x, z)
  const hole = [2, 2, 8, 2, 8, 8, 2, 8]
  const [o, h] = orient([square, hole])
  assert.deepEqual(o, square)
  assert.deepEqual(h, [2, 8, 8, 8, 8, 2, 2, 2])
  const [r] = orient([[0, 10, 10, 10, 10, 0, 0, 0]])
  assert.deepEqual(r, square)
})

test('a prism has outward wall normals and an upward roof', () => {
  const b = new Builder()
  b.prism([[0, 0, 10, 0, 10, 10, 0, 10]], 0, 5, [1, 1, 1], [0.5, 0.5, 0.5])
  const geometry = b.build()
  const normals = geometry.getAttribute('normal')
  const positions = geometry.getAttribute('position')
  let up = 0
  for (let i = 0; i < normals.count; i++) {
    const nx = normals.getX(i),
      ny = normals.getY(i),
      nz = normals.getZ(i)
    if (ny > 0.99) up++
    else {
      // A side wall's normal points away from the centre (5, 5).
      const dx = positions.getX(i) - 5,
        dz = positions.getZ(i) - 5
      assert.ok(nx * dx + nz * dz > 0, `normal ${nx},${nz} at ${dx},${dz}`)
    }
  }
  assert.equal(up, 4)
  assert.equal(geometry.index.count, 4 * 6 + 2 * 3)
})

test('the Kasbah batter keeps the base outside the top', () => {
  const b = new Builder()
  b.walls([[0, 0, 50, 0, 50, 50, 0, 50]], 0, 12, [1, 1, 1], 1.3)
  const p = b.build().getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) === 0) {
      const x = p.getX(i),
        z = p.getZ(i)
      assert.ok(x < -1 || x > 51, `base x ${x}`)
      assert.ok(z < -1 || z > 51, `base z ${z}`)
    }
  }
})

test('a fishing boat builds finite geometry at a heading', () => {
  const b = new Builder()
  fishingBoat(b, { x: 10, z: -20, h: 1.2, len: 9.5 }, 0, [0.1, 0.3, 0.6])
  const g = b.build()
  assert.ok(g.index.count > 100)
  for (const v of g.getAttribute('position').array) assert.ok(Number.isFinite(v))
  assert.ok(g.boundingSphere.radius > 4 && g.boundingSphere.radius < 8)
})

test('the pier end lies along the bearing from the root', () => {
  const end = pierEnd({ root: [0, 0], bearing_deg: 180, length_m: 80 })
  assert.ok(Math.abs(end[0]) < 1e-9 && Math.abs(end[1] - 80) < 1e-9)
  const east = pierEnd({ root: [0, 0], bearing_deg: 90, length_m: 10 })
  assert.ok(Math.abs(east[0] - 10) < 1e-9 && Math.abs(east[1]) < 1e-9)
})

test('exported structures: harbour, boats, pier and buildings are consistent', async () => {
  const harbour = await (await fetch('/geo/harbour.json')).json()
  assert.ok(harbour.solids.length >= 50)
  const kinds = new Set(harbour.solids.map((s) => s.kind))
  for (const k of ['pier', 'breakwater', 'mole', 'jetty', 'building']) assert.ok(kinds.has(k), k)
  for (const s of harbour.solids) {
    assert.ok(s.rings[0].length >= 6)
    assert.ok(s.top > s.base)
    assert.ok([1, 4, 5].includes(s.tier))
    if (s.kind === "revetment") assert.equal(s.tier, 5, "shore rocks are an owner request, tier 5")
  }
  const boats = await (await fetch('/geo/boats.json')).json()
  assert.ok(boats.moored.length >= 20 && boats.moored.length <= 74)
  assert.ok(boats.beached.length >= 1 && boats.beached.length <= 8)
  const rotonde = await (await fetch('/geo/rotonde.json')).json()
  // The deck length over water stays in the photo range; the setback over
  // the sand (owner's request) is added on top.
  const overWater = rotonde.length_m - (rotonde.root_setback_m ?? 0)
  assert.ok(overWater >= 60 && overWater <= 120)
  assert.ok(rotonde.deck_height_m >= 1.5 && rotonde.deck_height_m <= 2.5)
  assert.ok(rotonde.assumed.root)
  // The Kasbah chunk holds the castle (kind 1) and its towers (kind 2).
  const k = index.landmarks.kasbah
  const i = Math.floor(k.x / index.terrain.chunk),
    j = Math.floor(k.z / index.terrain.chunk)
  const chunk = await (await fetch(`/geo/buildings/${i}_${j}.json`)).json()
  const kasbah = chunk.b.filter((r) => r[0] === 1)
  const towers = chunk.b.filter((r) => r[0] === 2)
  const generated = chunk.b.filter((r) => r[0] === 5)
  assert.equal(kasbah.length, 1)
  assert.equal(kasbah[0][1], 12)
  assert.equal(kasbah[0][2], 3) // official source
  assert.ok(kasbah[0].length >= 5, 'courtyard hole present')
  assert.equal(towers.length, 3)
  assert.ok(generated.length > 100 && generated.every((r) => r[2] === 5))
})

test('the collider pushes the hull out of the mole and stops it in the basin', async () => {
  const [basin, shore] = await Promise.all([Field.load(index.basin), ShoreField.load(index)])
  const collider = new Collider(basin, shore)
  const route = await (await fetch('/geo/route.json')).json()
  const [sx, sz] = route.spawn
  assert.ok(collider.distance(sx, sz) > 3, `spawn clearance ${collider.distance(sx, sz)}`)
  // A point inside the traced mole is solid.
  assert.ok(collider.distance(160, 40) < 0)
  const vessel = { position: new Vector3(sx, 0, sz), heading: 0, speed: 6, impact: 0 }
  // Walk the hull into the nearest solid and resolve.
  const grad = collider.gradient(sx, sz, [0, 0])
  const d = collider.distance(sx, sz)
  vessel.position.x -= grad[0] * (d + 0.5)
  vessel.position.z -= grad[1] * (d + 0.5)
  const before = collider.distance(vessel.position.x, vessel.position.z)
  assert.ok(before < 2)
  const result = collider.resolve(vessel, 1 / 60)
  assert.ok(result.hit > 0)
  assert.ok(collider.distance(vessel.position.x, vessel.position.z) > before)
  assert.ok(vessel.speed < 6)
  // Capsules count as solids too (placed in open water, clear of the shore field).
  assert.ok(collider.distance(4050, 9010) > 50)
  collider.capsules.push({ ax: 4000, az: 9000, bx: 4100, bz: 9000, r: 3 })
  assert.ok(collider.distance(4050, 9001) < 0)
  assert.ok(Math.abs(collider.distance(4050, 9010) - 7) < 1e-6)
})

test('a rock is a closed finite boulder of the asked size and the armour stays on the slope', async () => {
  const { Builder } = await import('../src/structures/builder.ts')
  const { armour, ARMOUR_BATTER } = await import('../src/structures/harbour.ts')
  const b = new Builder()
  b.rock(10, 2, -5, 1.5, 1, 1.2, 3, [0.5, 0.5, 0.5])
  assert.equal(b.indices.length, 60)
  let maxR = 0
  for (let i = 0; i < b.positions.length; i += 3) {
    const d = Math.hypot(b.positions[i] - 10, b.positions[i + 1] - 2, b.positions[i + 2] + 5)
    assert.ok(Number.isFinite(d) && d < 2.2, `vertex at ${d} from the centre`)
    maxR = Math.max(maxR, d)
  }
  assert.ok(maxR > 0.8)
  // A 40 x 8 m breakwater strip: stones must lie outside the outline and within the batter plus a stone.
  const a = new Builder()
  armour(a, [[0, 0, 40, 0, 40, 8, 0, 8]], -4, 2.5, ARMOUR_BATTER)
  assert.ok(a.indices.length / 3 > 200, 'enough stones')
  for (let i = 0; i < a.positions.length; i += 3) {
    const x = a.positions[i], y = a.positions[i + 1], z = a.positions[i + 2]
    assert.ok(x > -ARMOUR_BATTER - 3 && x < 40 + ARMOUR_BATTER + 3 && z > -ARMOUR_BATTER - 3 && z < 8 + ARMOUR_BATTER + 3)
    assert.ok(y > -4 && y < 4.5)
  }
})

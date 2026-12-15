import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { Field, loadIndex } from '../src/geo/data.ts'
import { chunkDistance, heightfield, lodFor, NEAR_RADIUS } from '../src/terrain/heightfield.ts'
import { ShoreField } from '../src/water/shore.ts'

// Serve public/geo to the runtime loaders without a web server.
const root = new URL('../public/', import.meta.url)
globalThis.fetch = async (url) => {
  const path = new URL(String(url).replace(/^\//, ''), root)
  try {
    return new Response(await readFile(path))
  } catch {
    return new Response(null, { status: 404 })
  }
}

const index = await loadIndex()

test('index describes the data box around the port', () => {
  const [x0, z0, x1, z1] = index.bbox
  assert.ok(x0 < 0 && z0 < 0 && x1 > 0 && z1 > 0, 'the port is inside the box')
  assert.ok(x1 - x0 > 25000 && z1 - z0 > 25000)
  assert.equal(index.terrain.n, 33)
  assert.ok(index.terrain.chunks.length > 300)
  assert.ok(index.landmarks.kasbah.x < -15000, 'the Kasbah lies to the west')
  assert.ok(index.landmarks.tazarka.z < -9000, 'Tazarka lies to the north')
})

test('every listed chunk exists with 33 x 33 samples', async () => {
  for (const [i, j] of index.terrain.chunks) {
    const size = (await stat(new URL(`geo/terrain/${i}_${j}.bin`, root))).size
    assert.equal(size, 33 * 33 * 2, `chunk ${i}_${j}`)
  }
})

test('heightfield geometry has a closed skirt and finite heights', async () => {
  const t = index.terrain
  const [i, j] = t.chunks.find(([, , , max]) => max > 1000) // a chunk with a hill
  const data = new Int16Array((await readFile(new URL(`geo/terrain/${i}_${j}.bin`, root))).buffer)
  for (const stride of [1, 2, 4]) {
    const m = Math.floor((t.n - 1) / stride) + 1
    const g = heightfield(data, t.n, t.scale, i * t.chunk, j * t.chunk, t.step, stride, 12 * stride)
    const positions = g.getAttribute('position')
    assert.equal(positions.count, m * m + 4 * (m - 1))
    assert.equal(g.getIndex().count, 6 * (m - 1) * (m - 1) + 6 * 4 * (m - 1))
    for (let k = 0; k < positions.count; k++) assert.ok(Number.isFinite(positions.getY(k)))
    assert.ok(g.boundingSphere.radius > 600 && g.boundingSphere.radius < 800)
  }
})

test('the shore field is calm on land and in the harbour, open at sea', async () => {
  const shore = await ShoreField.load(index)
  assert.equal(shore.sample(-300, 0), 0, 'town behind the port')
  assert.ok(shore.sample(60, 100) < 0.2, 'inside the harbour basin')
  assert.ok(shore.sample(0, 3000) > 0.95, '3 km offshore')
  assert.equal(shore.sample(99999, 99999), 1, 'outside the data box')
  assert.ok(shore.depth.sample(0, 3000) > 5, 'depth offshore')
})

test('the outer grid covers the far ring and the streaming plan stays small', async () => {
  const outer = await Field.load(index.outer)
  assert.ok(outer.sample(-5000, -20000) >= -1)
  const t = index.terrain
  const eye = { x: 0, z: 500 }
  let visible = 0
  const lods = [0, 0, 0]
  for (const [i, j] of t.chunks) {
    const d = chunkDistance(i, j, t.chunk, eye.x, eye.z)
    if (d > NEAR_RADIUS) continue
    visible++
    lods[lodFor(d)]++
  }
  assert.ok(visible > 3 && visible < 40, `${visible} chunks`)
  assert.ok(lods[0] >= 1 && lods[2] >= 1, `LOD mix ${lods}`)
  assert.equal(chunkDistance(0, 0, 960, 480, 480), 0)
  assert.equal(chunkDistance(1, 0, 960, 0, 0), 960)
})

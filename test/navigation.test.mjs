import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { loadIndex } from '../src/geo/data.ts'
import { Navigator, degrees, slug } from '../src/navigation/navigator.ts'

const root = path.resolve(import.meta.dirname, '..', 'public')
globalThis.fetch = async (url) => {
  const file = path.join(root, String(url).replace(/^\//, ''))
  try {
    const data = await readFile(file)
    return { ok: true, status: 200, json: async () => JSON.parse(data.toString('utf-8')), arrayBuffer: async () => data.buffer }
  } catch {
    return { ok: false, status: 404 }
  }
}

const index = await loadIndex()
const route = await (await fetch('/geo/route.json')).json()

test('headings in degrees and leg slugs', () => {
  assert.equal(degrees(0), 0)
  assert.equal(degrees(Math.PI / 2), 90)
  assert.equal(degrees(-Math.PI / 2), 270)
  assert.equal(slug('Port → Kasbah of Hammamet'), 'port-kasbah-of-hammamet')
})

test('the navigator follows a leg from the spawn to its end', () => {
  const nav = new Navigator(route, index)
  assert.equal(nav.legs.length, 2)
  const [sx, sz] = route.spawn
  nav.update(sx, sz)
  assert.ok(nav.distance(sx, sz) > 0)
  const start = nav.remaining(sx, sz)
  assert.ok(start > 15000 && start < 30000, `remaining ${start}`)
  // Simulate the autopilot: move 20 m a step towards the steering target.
  let x = sx,
    z = sz,
    heading = 0
  const helm = { thrust: 0, turn: 0 }
  for (let i = 0; i < 4000 && !(nav.arrived && nav.distance(x, z) < 60); i++) {
    nav.update(x, z)
    nav.steer(x, z, heading, 8, helm)
    assert.ok(Math.abs(helm.turn) <= 1 && helm.thrust <= 0.75)
    heading += helm.turn * 0.25
    x += Math.sin(heading) * 20
    z += -Math.cos(heading) * 20
  }
  assert.ok(nav.arrived, 'reached the end of the leg')
  const end = nav.leg.points[nav.leg.points.length - 1]
  assert.ok(Math.hypot(end[0] - index.landmarks.kasbah.x, end[1] - index.landmarks.kasbah.z) < 1500)
  // The other leg ends off Tazarka beach.
  nav.select(nav.legs[1].key)
  assert.equal(nav.next, 0)
  const t = nav.leg.points[nav.leg.points.length - 1]
  assert.ok(Math.hypot(t[0] - index.landmarks.tazarka_beach.x, t[1] - index.landmarks.tazarka_beach.z) < 1500)
  const near = nav.nearest(sx, sz)
  assert.equal(near.name, 'Port de Béni Khiar')
})

test('on arrival the autopilot swings the boat to face the leg landmark and stops', async () => {
  const { Navigator } = await import('../src/navigation/navigator.ts')
  const { loadIndex, fetchJson } = await import('../src/geo/data.ts')
  const index = await loadIndex()
  const route = await fetchJson(index.route)
  const nav = new Navigator(route, index)
  const leg = nav.legs.find((l) => l.name.includes('Kasbah'))
  assert.ok(leg.view, 'the Kasbah leg knows its sight')
  nav.select(leg.key)
  const end = leg.points[leg.points.length - 1]
  nav.next = leg.points.length - 1
  nav.update(end[0], end[1])
  assert.ok(nav.arrived)
  // Facing away from the Kasbah: the helm turns, with a touch of throttle.
  const away = Math.atan2(end[0] - leg.view[0], -(end[1] - leg.view[1]))
  const out = { thrust: 0, turn: 0 }
  nav.steer(end[0], end[1], away, 0, out)
  assert.ok(Math.abs(out.turn) > 0.5 && out.thrust > 0)
  assert.ok(!nav.posed(end[0], end[1], away))
  // Facing it: stop.
  const toward = away + Math.PI
  nav.steer(end[0], end[1], toward, 0, out)
  assert.equal(out.turn, 0)
  assert.equal(out.thrust, 0)
  assert.ok(nav.posed(end[0], end[1], toward))
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { headingTo, offsetSeaward, planTraffic, thin, turnToward, wrapAngle } from '../src/traffic/traffic.ts'
import { freeWater, rescueConfig, rescueOff, stepRescue } from '../src/traffic/rescue.ts'

test('headings: game heading 0 is -z, turning is rate-limited and wraps', () => {
  assert.ok(Math.abs(headingTo(0, 0, 0, -10)) < 1e-9)
  assert.ok(Math.abs(headingTo(0, 0, 10, 0) - Math.PI / 2) < 1e-9)
  assert.ok(Math.abs(wrapAngle(3 * Math.PI) - Math.PI) < 1e-9 || Math.abs(wrapAngle(3 * Math.PI) + Math.PI) < 1e-9)
  // 0.1 rad/s for 1 s towards a target 1 rad away: 0.1 rad closer.
  assert.ok(Math.abs(turnToward(0, 1, 0.1, 1) - 0.1) < 1e-9)
  // The short way round: from 3.0 to -3.0 is +0.28, not -6.
  assert.ok(turnToward(3.0, -3.0, 10, 1) > 3.0)
})

test('lanes are pushed to the side with more water and thinned', () => {
  // A straight leg along x; water is to +z.
  const pts = []
  for (let i = 0; i <= 10; i++) pts.push({ x: i * 100, z: 0 })
  const water = (x, z) => z // distance to the shore grows with z
  const out = offsetSeaward(pts, 500, water)
  assert.equal(out.length, pts.length)
  for (const p of out) assert.ok(Math.abs(p.z - 500) < 1e-6)
  const sparse = thin(pts, 250)
  assert.ok(sparse.length < pts.length && sparse.length >= 4)
  assert.deepEqual(sparse[0], pts[0])
  assert.deepEqual(sparse[sparse.length - 1], pts[pts.length - 1])
})

test('the plan has inshore, offshore and port lanes with ships and anchorages', () => {
  const leg = []
  for (let i = 0; i <= 40; i++) leg.push([-i * 400, 800 + i * 10])
  const exit = []
  for (let i = 0; i <= 200; i++) exit.push([0, i * 3]) // basin end at z = 0, sea at z = 600
  const route = { harbour_exit: exit, legs: { 'Port → A': leg, 'Port → B': leg.map(([x, z]) => [-x, z]) }, waypoints: [], spawn: [0, 0] }
  const plan = planTraffic(route, (x, z) => z, { x: 0, z: 318 })
  const keys = plan.lanes.map((l) => l.key)
  assert.ok(keys.includes('inshore-0') && keys.includes('offshore-0') && keys.includes('port'))
  const port = plan.lanes.find((l) => l.key === 'port')
  // Visitors wait about 150 m inside the entrance (z = 318 - 150).
  const wait = port.points[port.waitIndex]
  assert.ok(wait.z > 120 && wait.z < 220, `wait at z ${wait.z}`)
  assert.ok(plan.fleet.some((f) => f.lane === 'port'))
  assert.ok(plan.anchored.length >= 5)
  // Offshore lanes sit farther from the shore (larger z here) than inshore.
  const inshore = plan.lanes.find((l) => l.key === 'inshore-0')
  const offshore = plan.lanes.find((l) => l.key === 'offshore-0')
  assert.ok(offshore.points[5].z > inshore.points[5].z + 800)
})

test('the rescue runs approach → line → tow → release → leave → off', () => {
  let s = rescueOff()
  assert.equal(stepRescue(s, 1, true).phase, 'off')
  s = { phase: 'approach', t: 0, zodiac: false, dry: true }
  s = stepRescue(s, 5, false)
  assert.equal(s.phase, 'approach')
  s = stepRescue(s, 1, true)
  assert.equal(s.phase, 'line')
  s = stepRescue(s, rescueConfig.lineS, false)
  assert.equal(s.phase, 'tow')
  s = stepRescue(s, 30, false)
  assert.equal(s.phase, 'tow')
  s = stepRescue(s, 1, true)
  assert.equal(s.phase, 'release')
  s = stepRescue(s, rescueConfig.releaseS, false)
  assert.equal(s.phase, 'leave')
  assert.equal(s.dry, true)
  s = stepRescue(s, 1, true)
  assert.equal(s.phase, 'off')
})

test('free water is the first point deep and clear enough along the way out', () => {
  // Depth grows 1 m per 100 m seaward (+z); nothing solid.
  const [x, z] = freeWater(0, 0, [0, 1], (_, zz) => zz / 100, () => 1000)
  assert.equal(x, 0)
  assert.ok(z >= rescueConfig.freeDepthM * 100 && z < rescueConfig.freeDepthM * 100 + 20)
  // Never deep enough: the farthest point tried.
  const [, far] = freeWater(0, 0, [0, 1], () => 1, () => 1000, 400)
  assert.equal(far, 400)
})

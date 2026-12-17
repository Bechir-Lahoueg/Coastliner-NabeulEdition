import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hulls, hullSpeedKn, KNOT_MS, drive } from '../src/boat/engine-config.ts'
import { motors, stages, stageByKey, buildStage } from '../src/boat/motors.ts'
import { planeFactor, dragFactor } from '../src/boat/planing.ts'
import {
  accelerationMs2,
  calibrateDrag,
  steadySpeedKn,
  thrustN,
  stepHeat,
  stepFuel,
  burnLPerH,
  stepLaunch,
  launchIdle,
  launchThrustMul,
  launchThrottle,
  slamDamage,
  planeCapFor,
  planingAllowed,
  rpm,
} from '../src/boat/engine.ts'

const stage = (k) => stageByKey(k)

test('power multiplier is computed from the motors, never written by hand', () => {
  for (const s of stages) {
    const hp = s.motors.reduce((a, k) => a + motors[k].hp, 0)
    assert.equal(s.totalHp, hp)
    assert.equal(s.powerMul, hp / motors.f115.hp)
    assert.equal(s.massAddKg, s.motorWeightKg - motors.f115.weightKg)
    assert.equal(s.massKg, hulls[s.hull].bareMassKg + s.motorWeightKg)
  }
  assert.equal(stage('nitro').setupName, '4× Mercury Racing 450R, 1,800 hp')
  assert.equal(stage('har9a').totalHp, 2400)
  assert.equal(stage('mixed').setupName, '3× Yamaha XTO 425 + 1× Suzuki DF350A, 1,625 hp')
  assert.equal(buildStage(stages[0]).powerMul, 1)
})

test('Froude hull speed and the planing transition', () => {
  assert.ok(Math.abs(hullSpeedKn(11.1) - 8.09) < 0.02)
  const stock = hulls.stock
  assert.equal(planeFactor(0, stock), 0)
  assert.equal(planeFactor(2 * KNOT_MS, stock), 0, 'displacement below hull speed')
  assert.ok(Math.abs(planeFactor(40 * KNOT_MS, stock) - stock.planeMax) < 1e-9, 'a semi-displacement hull never fully planes')
  const nitro = hulls.gofast
  assert.equal(planeFactor(13 * KNOT_MS, nitro), 0)
  assert.equal(planeFactor(30 * KNOT_MS, nitro), 1)
  assert.ok(planeFactor(30 * KNOT_MS, nitro, 0) === 0, 'the sea-state gate removes planing')
  // The hump: drag factor peaks mid transition and drops once on plane.
  const mid = dragFactor(19.5 * KNOT_MS, nitro)
  assert.ok(mid > dragFactor(14 * KNOT_MS, nitro) && mid > dragFactor(30 * KNOT_MS, nitro))
  assert.ok(dragFactor(30 * KNOT_MS, nitro) < 0.5, 'reduced wetted surface on plane')
  // The displacement wall: drag factor explodes past the wall speed.
  assert.ok(dragFactor(34 * KNOT_MS, stock) > 2 * dragFactor(27 * KNOT_MS, stock))
})

test('k is calibrated so stock power gives exactly the stock top speed', () => {
  const k = calibrateDrag(stage('stock'))
  assert.ok(k > 0 && Number.isFinite(k))
  assert.ok(Math.abs(steadySpeedKn(stage('stock')) - stage('stock').topSpeedKn) < 0.05)
  for (const s of stages) assert.ok(Math.abs(steadySpeedKn(s) - s.topSpeedKn) < 0.5, `${s.key} holds ${s.topSpeedKn} kn`)
  assert.ok(Math.abs(steadySpeedKn(stage('nitro')) - 99) < 0.5)
  assert.ok(Math.abs(steadySpeedKn(stage('har9a')) - 500) < 0.5, "HAR9A: the owner's 500 kn")
  assert.ok(Math.abs(steadySpeedKn(stage('mixed')) - 250) < 0.5)
})

test("the stages climb the owner's table: 22 / 32 / 43 / 56 / 99 / 500 kn", () => {
  const table = { stock: 22, one: 32, two: 43, three: 56, nitro: 99, har9a: 500, mixed: 250 }
  let last = 0
  for (const key of ['stock', 'one', 'two', 'three', 'nitro', 'mixed', 'har9a']) {
    const kn = steadySpeedKn(stage(key))
    assert.ok(Math.abs(kn - table[key]) < 0.5, `${key} ${kn.toFixed(1)} kn`)
    assert.ok(kn > last)
    last = kn
  }
  // The stage's wall sits above its top speed, so the top is reachable and
  // more motors on the same stage still add speed (no dead end at 29 kn now).
  const s = buildStage({ ...stage('three'), motors: ['df350a', 'df350a', 'df350a'] })
  assert.ok(steadySpeedKn(s) > steadySpeedKn(stage('three')))
})

test('the nitro hump is slow but passable, the HAR9A burst punches through', () => {
  const nitro = stage('nitro')
  let minA = Infinity,
    at = 0
  for (let kn = 10; kn <= 30; kn += 0.5) {
    const a = accelerationMs2(kn * KNOT_MS, 1, nitro)
    if (a < minA) (minA = a), (at = kn)
  }
  // The hump is the softest point of the pull, still well short of the
  // on-plane shove (the table's 99 kn needs the thrust).
  assert.ok(minA > 0 && minA < 12, `hump ${minA.toFixed(2)} m/s² at ${at} kn`)
  assert.ok(at > 15 && at < 25)
  assert.ok(accelerationMs2(35 * KNOT_MS, 1, nitro) > 2, 'shoots forward on plane')
  const h = stage('har9a')
  const hump = accelerationMs2(22 * KNOT_MS, 1, h)
  assert.ok(accelerationMs2(22 * KNOT_MS, 1, h, drive.launchBurstThrustMul) > hump * 1.3)
  assert.ok(steadySpeedKn(h) > steadySpeedKn(stage('nitro')), 'the arcade dial')
  assert.ok(accelerationMs2(0.1, 1, h) > accelerationMs2(0.1, 1, stage('stock')) * 10, 'heavy stock, rocket HAR9A')
  // Thrust is bounded at low speed by the propeller's static pull.
  assert.ok(thrustN(1e9, 0.1, hulls.gofast, 1800) === hulls.gofast.bollardNPerHp * 1800)
  // Astern has a fraction of the power; drag always opposes the motion.
  assert.ok(accelerationMs2(0, -1, nitro) < 0)
  assert.ok(accelerationMs2(-3, 0, nitro) > 0)
  // Damage slows the boat, the sea-state gate removes planing speed.
  assert.ok(steadySpeedKn(stage('har9a')) > steadySpeedKn({ ...stage('har9a') }, 1, 1) - 1e-9)
  assert.ok(accelerationMs2(50 * KNOT_MS, 1, h, 1, 1) < accelerationMs2(50 * KNOT_MS, 1, h))
  // Without planing the Nitro hull drags like a displacement boat: the
  // 99 kn of the table needs the plane, the sea state takes most of it away.
  let vNoPlane = 0
  while (vNoPlane < 120 * KNOT_MS && accelerationMs2(vNoPlane + 0.125, 1, stage('nitro'), 1, 0, 0) > 0) vNoPlane += 0.25
  assert.ok(vNoPlane / KNOT_MS < 65, `no plane: ${(vNoPlane / KNOT_MS).toFixed(1)} kn`)
})

test('heat builds slogging at full throttle, forces a throttle-back and clears', () => {
  let s = { heat: 0, overheated: false }
  let t = 0
  // Off plane at 5 m/s there is little cooling water: HAR9A cooks.
  while (!s.overheated && t < 600) (s = stepHeat(s, 1, 5, stage('har9a'), 0.1)), (t += 0.1)
  assert.ok(s.overheated && t < 60, `HAR9A overheats in ${t.toFixed(0)} s`)
  // Up on plane at 30 m/s it runs cool at full throttle.
  let fast = { heat: 0, overheated: false }
  for (let i = 0; i < 6000; i++) fast = stepHeat(fast, 1, 30, stage('har9a'), 0.1)
  assert.ok(!fast.overheated, 'HAR9A on plane never overheats')
  let cool = 0
  while (s.overheated && cool < 600) (s = stepHeat(s, 0.3, 10, stage('har9a'), 0.1)), (cool += 0.1)
  assert.ok(!s.overheated && s.heat <= drive.overheatClear + 1e-9)
  let stock = { heat: 0, overheated: false }
  for (let i = 0; i < 6000; i++) stock = stepHeat(stock, 0.7, 8, stage('stock'), 0.1)
  assert.equal(stock.heat, 0, 'the stock boat at cruise never heats')
})

test('fuel burns from the motor sheets and HAR9A drinks about 500 L/h', () => {
  assert.equal(burnLPerH(1, stage('stock')), motors.f115.burnLPerH)
  assert.ok(burnLPerH(1, stage('nitro')) > 450 && burnLPerH(1, stage('nitro')) < 750)
  assert.ok(burnLPerH(1, stage('har9a')) > 800 && burnLPerH(1, stage('har9a')) < 900, 'four V12s drink about 850 L/h')
  assert.ok(burnLPerH(0, stage('nitro')) < burnLPerH(1, stage('nitro')) * 0.15)
  const after = stepFuel(100, 1, stage('har9a'), 60, false)
  assert.ok(Math.abs(100 - after - burnLPerH(1, stage('har9a')) / 60) < 1e-9)
  assert.equal(stepFuel(0, 1, stage('har9a'), 60, false), 0)
  assert.equal(stepFuel(hulls.har9a.tankL - 10, 0, stage('har9a'), 60, true), hulls.har9a.tankL)
})

test('the launch arms, ignites on release, lifts off and cannot be spammed', () => {
  const h = stage('har9a')
  const input = (held, extra = {}) => ({ held, speedMs: 1, rudder: 0, plane: 0, seaOk: true, stage: h, ...extra })
  let s = launchIdle()
  s = stepLaunch(s, input(true), 0.1)
  assert.equal(s.phase, 'arming')
  assert.equal(launchThrottle(s), 0, 'arming holds idle')
  s = stepLaunch(s, input(false), 0.1)
  assert.equal(s.phase, 'idle', 'too short a hold does nothing')
  s = stepLaunch(s, input(true), 0.1)
  for (let i = 0; i < 20; i++) s = stepLaunch(s, input(true), 0.1)
  s = stepLaunch(s, input(false), 0.1)
  assert.equal(s.phase, 'ignite')
  assert.equal(launchThrustMul(s), drive.launchBurstThrustMul)
  assert.equal(launchThrottle(s), 1)
  for (let i = 0; i < 40; i++) s = stepLaunch(s, input(false), 0.1)
  assert.equal(s.phase, 'liftoff')
  s = stepLaunch(s, input(false, { plane: 1 }), 0.1)
  assert.equal(s.phase, 'cooldown')
  assert.equal(s.charge, 0)
  s = stepLaunch(s, input(true), 0.1)
  assert.equal(s.phase, 'cooldown', 'no second launch until recharged')
  for (let i = 0; i < drive.launchRechargeS * 10 + 5; i++) s = stepLaunch(s, input(false), 0.1)
  assert.equal(s.phase, 'idle')
  assert.equal(s.charge, 1)
  // A hard turn on release fails and spins the boat.
  s = stepLaunch(s, input(true), 0.1)
  for (let i = 0; i < 20; i++) s = stepLaunch(s, input(true), 0.1)
  s = stepLaunch(s, input(false, { rudder: 0.9 }), 0.1)
  assert.equal(s.phase, 'failed')
  assert.ok(s.spin > 0)
  // Only the HAR9A hull launches, and not in a sea too high to plane.
  assert.equal(stepLaunch(launchIdle(), { ...input(true), stage: stage('nitro') }, 0.1).phase, 'idle')
  assert.equal(stepLaunch(launchIdle(), input(true, { seaOk: false }), 0.1).phase, 'idle')
  assert.equal(stepLaunch(launchIdle(), input(true, { speedMs: 20 }), 0.1).phase, 'idle')
  const g = stage('nitro')
  assert.ok(!planingAllowed(3.5, g) && planingAllowed(1.5, g) && planingAllowed(2, stage('stock')))
  assert.ok(planeCapFor(0, g) === 1 && planeCapFor(1.8, g) > 0.95 && planeCapFor(3.2, g) < 0.7 && planeCapFor(5, g) > 0.29)
})

test('slamming damage rises with wave height and speed squared; rpm spans the sheet range', () => {
  const h = stage('har9a')
  const base = slamDamage(1, 1, 30 * KNOT_MS, h)
  assert.ok(Math.abs(slamDamage(1, 2, 30 * KNOT_MS, h) - 2 * base) < 1e-12)
  assert.ok(Math.abs(slamDamage(1, 1, 60 * KNOT_MS, h) - 4 * base) < 1e-12)
  assert.ok(slamDamage(1, 1, 30 * KNOT_MS, stage('stock')) < base)
  assert.equal(rpm(0, 0, h), drive.idleRpm)
  assert.equal(rpm(1, 500 * KNOT_MS, h), motors.verado600.maxRpm)
  assert.equal(rpm(1, 99 * KNOT_MS, stage('nitro')), motors.racing450r.maxRpm)
  assert.ok(rpm(0, 0, h, 1) > 3500, 'arming spools the motors')
})

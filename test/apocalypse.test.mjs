import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  APOCALYPSE,
  BEATS,
  CINEMA_S,
  COUNTDOWN_S,
  RESPAWN_S,
  apocalypseOff,
  beatAt,
  cinemaConfig,
  cinemaFrame,
  secondsLeft,
  skipForward,
  startApocalypse,
  stepApocalypse,
} from '../src/environment/apocalypse.ts'

test('the phases run countdown → cinema → respawn → off on the configured clock', () => {
  let s = startApocalypse()
  assert.equal(s.phase, 'countdown')
  assert.equal(secondsLeft(s), COUNTDOWN_S)
  s = stepApocalypse(s, COUNTDOWN_S - 0.5)
  assert.equal(secondsLeft(s), 1)
  s = stepApocalypse(s, 1)
  assert.equal(s.phase, 'cinema')
  assert.ok(Math.abs(s.t - 0.5) < 1e-9)
  s = stepApocalypse(s, CINEMA_S)
  assert.equal(s.phase, 'respawn')
  s = stepApocalypse(s, RESPAWN_S)
  assert.deepEqual(s, apocalypseOff())
  assert.equal(stepApocalypse(apocalypseOff(), 10).phase, 'off')
  assert.equal(APOCALYPSE, 'apocalypse')
  assert.equal(CINEMA_S, cinemaConfig.cinemaS)
})

test('the beats are ordered and the skip key walks them', () => {
  for (let i = 1; i < BEATS.length; i++) assert.ok(BEATS[i].startS > BEATS[i - 1].startS)
  assert.ok(BEATS[BEATS.length - 1].startS < CINEMA_S)
  assert.equal(beatAt(0).beat.key, 'drawin')
  assert.equal(beatAt(26).beat.key, 'monster')
  assert.equal(skipForward(startApocalypse()).phase, 'cinema')
  let s = { phase: 'cinema', t: 0 }
  for (let i = 1; i < BEATS.length; i++) {
    s = skipForward(s)
    assert.equal(s.t, BEATS[i].startS)
  }
  assert.equal(skipForward(s).phase, 'respawn')
  assert.equal(skipForward(apocalypseOff()).phase, 'off')
})

test('the cinema builds: deck, beam crest, monster, under, black', () => {
  const start = cinemaFrame(0)
  assert.equal(start.vortex, 0)
  assert.equal(start.sinkM, 0)
  assert.equal(start.fade, 0)
  const deck = cinemaFrame(6)
  assert.ok(deck.vortex > 0.99 && deck.frenzy > 0.99, 'the hurricane is up by 6 s')
  // The beam crest crosses the boat (distance ~0) while it is still tall and slews her round.
  let crossed = false
  for (let t = 5; t < 14; t += 0.1) {
    const f = cinemaFrame(t)
    if (f.crestFromBeam && Math.abs(f.crestDistanceM) < 15 && f.crestAmplitudeM > cinemaConfig.beamCrestM * 0.8) crossed = true
  }
  assert.ok(crossed, 'the beam crest passes over the boat')
  assert.ok(cinemaFrame(11).spinRadS > cinemaConfig.spinRadS * 0.9)
  // The monster comes from ahead and crosses near 26 s at full height.
  const m = cinemaFrame(26)
  assert.equal(m.crestFromBeam, false)
  assert.ok(Math.abs(m.crestDistanceM) < 20, `monster at ${m.crestDistanceM.toFixed(0)} m`)
  assert.ok(m.crestAmplitudeM > cinemaConfig.monsterCrestM * 0.95)
  assert.ok(m.shake > 0.8)
  // Then she goes under and the screen goes black, the sea surge full.
  const under = cinemaFrame(34)
  assert.ok(under.sinkM > cinemaConfig.sinkM * 0.9)
  assert.ok(under.capsizeRad > cinemaConfig.capsizeRad * 0.99)
  assert.ok(under.surgeM === cinemaConfig.surgeM)
  const end = cinemaFrame(CINEMA_S)
  assert.ok(end.fade > 0.999)
  assert.ok(end.frenzy < 0.001 && end.sub < 0.001)
  for (let t = 0; t <= CINEMA_S; t += 0.25) {
    const f = cinemaFrame(t)
    assert.ok(f.shake >= 0 && f.shake <= cinemaConfig.shakeMax)
    assert.ok(f.crestAmplitudeM >= 0 && f.sea >= 0 && f.vortex >= 0 && f.vortex <= 1)
  }
})

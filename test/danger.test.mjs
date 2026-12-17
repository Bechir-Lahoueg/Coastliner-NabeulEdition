import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dangerConfig, dangerOff, stepDanger } from '../src/water/danger.ts'
import { lineFast, rescueConfig } from '../src/traffic/rescue.ts'
import { sagAt } from '../src/traffic/rope.ts'

const calm = { slow: false, fast: false, far: false, damage: 0 }

test('a hunt is shaken off by running long enough or getting far away', () => {
  let s = { ...dangerOff(), phase: 'hunt', kind: 'megalodon' }
  s = stepDanger(s, 5, { ...calm, fast: true })
  assert.equal(s.phase, 'hunt')
  assert.ok(Math.abs(s.fastS - 5) < 1e-9)
  // Slowing down resets the running clock.
  s = stepDanger(s, 1, calm)
  assert.equal(s.fastS, 0)
  s = stepDanger(s, dangerConfig.escapeFastS, { ...calm, fast: true })
  assert.equal(s.phase, 'off')
  const far = stepDanger({ ...dangerOff(), phase: 'hunt' }, 1, { ...calm, far: true })
  assert.equal(far.phase, 'off')
})

test('the megalodon takes a hull with no damage left; the octopus a boat that sits still in the ring', () => {
  let s = { ...dangerOff(), phase: 'hunt', kind: 'megalodon' }
  s = stepDanger(s, 1, { ...calm, slow: true, damage: 0.68 })
  assert.equal(s.phase, 'hunt')
  s = stepDanger(s, 1, { ...calm, slow: true, damage: 1 })
  assert.equal(s.phase, 'eat')
  s = stepDanger(s, dangerConfig.eatS, calm)
  assert.equal(s.phase, 'respawn')
  s = stepDanger(s, dangerConfig.respawnS, calm)
  assert.equal(s.phase, 'off')
  let k = { ...dangerOff(), phase: 'hunt', kind: 'kraken' }
  k = stepDanger(k, dangerConfig.grabHoldS - 0.5, { ...calm, slow: true })
  assert.equal(k.phase, 'hunt')
  k = stepDanger(k, 0.5, { ...calm, slow: false })
  assert.equal(k.slowS, 0, 'moving again resets the grab')
  k = stepDanger(k, dangerConfig.grabHoldS, { ...calm, slow: true })
  assert.equal(k.phase, 'eat')
  assert.equal(stepDanger(dangerOff(), 1, calm).phase, 'off')
})

test('the tow line is bent on after the first crossing and cast off before the last', () => {
  assert.equal(lineFast('line', 1), false)
  assert.equal(lineFast('line', 3), true)
  assert.equal(lineFast('tow', 0), true)
  assert.equal(lineFast('release', 4), true)
  assert.equal(lineFast('release', 6), false)
  assert.equal(lineFast('approach', 0), false)
  assert.ok(rescueConfig.lineS > 7 && rescueConfig.releaseS > 5)
  // The line sags most in the middle and not at all at the ends.
  assert.ok(Math.abs(sagAt(0, 2)) < 1e-12)
  assert.ok(Math.abs(sagAt(1, 2)) < 1e-12)
  assert.ok(Math.abs(sagAt(0.5, 2) + 2) < 1e-9)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickSighting, species } from '../src/water/wildlife-table.ts'
import { creatureGeometry } from '../src/water/wildlife.ts'
import { boostLevels, boostByKey, nextBoost } from '../src/core/boost.ts'

test('sightings follow the depth priorities: dolphins near the coast, megalodon only in the deepest water', () => {
  const count = (depth) => {
    const c = {}
    for (let i = 0; i < 4000; i++) {
      const k = pickSighting(depth, i / 4000)
      c[k ?? 'none'] = (c[k ?? 'none'] ?? 0) + 1
    }
    return c
  }
  const shallow = count(6)
  assert.ok(shallow.dolphins > 0 && !shallow.whale && !shallow.shark && !shallow.megalodon)
  assert.ok(shallow.none > 2000, 'most rolls are quiet')
  const mid = count(30)
  assert.ok(mid.whale > 0 && mid.shark > 0 && !mid.giant && !mid.megalodon)
  const deep = count(60)
  assert.ok(deep.megalodon > 0 && deep.megalodon < deep.dolphins / 10, 'megalodon is the rarest')
  assert.ok(deep.giant < deep.whale)
  assert.equal(pickSighting(2, 0.01), null, 'nothing in 2 m of water')
})

test('every creature builds finite geometry about its length', () => {
  for (const kind of Object.keys(species)) {
    const g = creatureGeometry(kind)
    const p = g.getAttribute('position')
    assert.ok([...p.array].every(Number.isFinite), kind)
    g.computeBoundingBox()
    const len = g.boundingBox.max.z - g.boundingBox.min.z
    assert.ok(len > species[kind].length * 0.8 && len < species[kind].length * 1.4, `${kind} length ${len}`)
  }
})

test('engine stages rise to HAR9A and cycle back to stock', () => {
  assert.equal(boostLevels[0].powerMul, 1)
  assert.equal(boostByKey('har9a').name, 'HAR9A Mode')
  assert.ok(boostByKey('har9a').powerMul > 10, 'four 450R over one F115')
  assert.equal(boostByKey('on').key, 'one')
  assert.equal(boostByKey('nonsense').key, 'stock')
  let l = boostLevels[0]
  for (let i = 0; i < boostLevels.length; i++) l = nextBoost(l)
  assert.equal(l.key, 'stock')
})

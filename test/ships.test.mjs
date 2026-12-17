import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shipGeometry, shipKinds, shipSpecs } from '../src/traffic/ships.ts'

const finite = (g) => [...g.getAttribute('position').array].every(Number.isFinite)

test('every kind has a spec with plausible figures', () => {
  assert.equal(shipKinds.length, 10)
  for (const kind of shipKinds) {
    const s = shipSpecs[kind]
    assert.equal(s.kind, kind)
    assert.ok(s.name.length > 3)
    assert.ok(s.lengthM > 0 && s.beamM > 0 && s.draftM > 0 && s.freeboardM > 0)
    assert.ok(s.lengthM > s.beamM, `${kind} is longer than it is wide`)
    assert.ok(s.cruiseKn > 0 && s.maxKn >= s.cruiseKn, `${kind} max speed >= cruise`)
    assert.ok(s.turnRadS > 0 && s.turnRadS < 1)
    assert.ok(s.blip.startsWith('#'))
    assert.ok(s.note.length > 10)
  }
  // Big ships turn slower than small ones.
  assert.ok(shipSpecs.carrier.turnRadS < shipSpecs.police.turnRadS)
  assert.ok(shipSpecs.container.turnRadS < shipSpecs.zodiac.turnRadS)
})

for (const kind of shipKinds) {
  test(`${kind}: geometry matches its spec, sits on the water line and is cached`, () => {
    const s = shipSpecs[kind]
    const g = shipGeometry(kind)
    assert.ok(finite(g), 'all positions finite')
    assert.ok(g.getAttribute('albedo'), 'albedo attribute')
    assert.ok(g.getAttribute('surface'), 'surface attribute')
    assert.ok(g.index && g.index.count > 0, 'indexed')
    assert.equal(g.index.count % 3, 0)
    assert.ok(g.boundingSphere, 'bounding sphere computed')
    g.computeBoundingBox()
    const bb = g.boundingBox
    const length = bb.max.z - bb.min.z
    const width = bb.max.x - bb.min.x
    assert.ok(
      Math.abs(length - s.lengthM) <= 0.15 * s.lengthM,
      `${kind} length ${length.toFixed(1)} m within 15 % of ${s.lengthM} m`,
    )
    assert.ok(
      Math.abs(width - s.beamM) <= 0.25 * s.beamM,
      `${kind} width ${width.toFixed(1)} m within 25 % of ${s.beamM} m`,
    )
    assert.ok(bb.min.y < 0, `${kind} has hull below the water line (${bb.min.y.toFixed(2)})`)
    assert.ok(bb.max.y > 0, `${kind} rises above the water line`)
    assert.ok(bb.min.y > -s.draftM * 1.3, `${kind} draft ${(-bb.min.y).toFixed(2)} m is near ${s.draftM} m`)
    assert.ok(bb.max.y > s.freeboardM, `${kind} superstructure rises above the freeboard`)
    assert.equal(shipGeometry(kind), g, 'second call returns the cached geometry')
  })
}

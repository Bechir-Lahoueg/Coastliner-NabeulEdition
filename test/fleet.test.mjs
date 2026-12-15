import { test } from 'node:test'
import assert from 'node:assert/strict'
import { liveries, sisterShip, zodiac, SISTER_LENGTH } from '../src/structures/fleet-geometry.ts'
import { heightfield } from '../src/terrain/heightfield.ts'

const finite = (g) => [...g.getAttribute('position').array].every(Number.isFinite)

test('a sister ship is the player hull repainted: finite, 13 m long, with the livery colour baked in', () => {
  const g = sisterShip(liveries[1])
  assert.ok(finite(g))
  g.computeBoundingBox()
  const length = g.boundingBox.max.z - g.boundingBox.min.z
  assert.ok(Math.abs(length - SISTER_LENGTH) < 0.6, `length ${length}`)
  const albedo = g.getAttribute('albedo')
  let white = 0
  for (let i = 0; i < albedo.count; i++) if (albedo.getX(i) > 0.7 && albedo.getZ(i) > 0.6) white++
  assert.ok(white > 1000, 'the white hull paint is present')
})

test('an inflatable is small, finite and sits with its tubes above the floor', () => {
  const g = zodiac(4.6)
  assert.ok(finite(g))
  g.computeBoundingBox()
  assert.ok(g.boundingBox.max.z - g.boundingBox.min.z < 5.8)
  assert.ok(g.boundingBox.max.x - g.boundingBox.min.x < 2.4)
  assert.ok(g.boundingBox.max.y > 0.6 && g.boundingBox.min.y < -0.2)
})

test('a rectangular heightfield (the outer grid) has no NaN vertex and the right count', () => {
  const nx = 7, nz = 5
  const data = new Int16Array(nx * nz)
  for (let i = 0; i < data.length; i++) data[i] = (i % nx) * 3 - 10
  const g = heightfield(data, nx, 0.1, 0, 0, 120, 1, 60, nz)
  assert.ok(finite(g))
  assert.ok(Number.isFinite(g.boundingSphere.radius))
  const ring = 2 * (nx + nz) - 4
  assert.equal(g.getAttribute('position').count, nx * nz + ring)
})

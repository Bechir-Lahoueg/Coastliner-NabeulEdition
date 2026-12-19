import assert from 'node:assert/strict'
import test from 'node:test'
import { ChartView, overlaps, placeLabels } from '../src/navigation/chartview.ts'

const box = [-20640, -14080, 7720, 13120]
const outer = [-36120, -30000, 23400, 29040]
const screens = [
  [390, 844],
  [360, 640],
  [844, 390],
  [1920, 1080],
]
const none = { top: 0, right: 0, bottom: 0, left: 0 }
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`)

test('zooming keeps the point under the finger in place', () => {
  const view = new ChartView(box, outer)
  view.resize(390, 844)
  view.centre(0, 0, 0.05)
  const wx = (100 - view.x(0)) / view.scale,
    wz = (300 - view.y(0)) / view.scale
  view.zoom(100, 300, 1.7)
  near(view.scale, 0.085)
  near(view.x(wx), 100)
  near(view.y(wz), 300)
})

test('no zoom or drag shows past the land on any screen', () => {
  for (const [w, h] of screens) {
    const view = new ChartView(box, outer)
    view.resize(w, h)
    for (const [dx, dy] of [[1e6, 1e6], [-1e6, -1e6], [1e6, -1e6]]) {
      view.zoom(w / 2, h / 2, 1e-6)
      view.pan(dx, dy)
      assert.ok(view.x(outer[0]) <= 1e-6 && view.x(outer[2]) >= w - 1e-6, `${w}x${h} across`)
      assert.ok(view.y(outer[1]) <= 1e-6 && view.y(outer[3]) >= h - 1e-6, `${w}x${h} down`)
    }
  }
})

test('a fitted route stays clear of the controls', () => {
  const route = [-17205, 700, 700, 7400]
  const inset = { top: 70, right: 70, bottom: 80, left: 24 }
  for (const [w, h] of screens) {
    const view = new ChartView(box, outer)
    view.resize(w, h)
    view.fit(route, inset)
    assert.ok(view.x(route[0]) >= inset.left - 1e-6 && view.x(route[2]) <= w - inset.right + 1e-6, `${w}x${h} across`)
    assert.ok(view.y(route[1]) >= inset.top - 1e-6 && view.y(route[3]) <= h - inset.bottom + 1e-6, `${w}x${h} down`)
  }
})

test('names never cover each other, a control or the edge', () => {
  const view = new ChartView(box, outer)
  view.resize(390, 844)
  view.fit(box, none)
  const button = { x: 330, y: 400, w: 60, h: 60 }
  const labels = Array.from({ length: 40 }, (_, i) => ({ x: (i * 97) % 390, y: 380 + ((i * 31) % 90), w: 60 + (i % 5) * 20 }))
  const placed = placeLabels(labels, 18, [button], 390, 844)
  assert.ok(placed.length > 3 && placed.length < labels.length)
  const rects = placed.map((p) => ({ x: p.x, y: p.y - 9, w: p.label.w, h: 18 }))
  rects.forEach((r, i) => {
    assert.ok(r.x >= 0 && r.x + r.w <= 390)
    assert.ok(!overlaps(r, button))
    for (const other of rects.slice(i + 1)) assert.ok(!overlaps(r, other))
  })
})

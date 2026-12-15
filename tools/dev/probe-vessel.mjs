import { Vessel } from '../../src/boat/vessel.ts'
const still = { height: () => 0, rogue: null }
for (const thrust of [0, 1, -1]) {
  const boat = new Vessel()
  for (let i = 0; i < 3600; i++) boat.step(1 / 60, still, { thrust, turn: 0 })
  console.log('thrust', thrust, 'speed', boat.speed.toFixed(3), 'kn', (boat.speed/0.5144).toFixed(1), 'z', boat.position.z.toFixed(1))
}
const left = new Vessel(), right = new Vessel()
for (let i = 0; i < 140; i++) { left.step(1/60, still, { thrust: 1, turn: -1 }); right.step(1/60, still, { thrust: 1, turn: 1 }) }
console.log('turn x', left.position.x.toFixed(2), right.position.x.toFixed(2), 'heading', left.heading.toFixed(2), right.heading.toFixed(2), 'speed', left.speed.toFixed(2))
const speed = left.speed
for (let i = 0; i < 130; i++) left.step(1/60, still, { thrust: 0, turn: 0 })
console.log('coast', left.speed.toFixed(2), '<', speed.toFixed(2))
for (let i = 0; i < 360; i++) left.step(1/60, still, { thrust: -1, turn: 0 })
console.log('astern', left.speed.toFixed(2))
const h = left.heading
for (let i = 0; i < 80; i++) left.step(1/60, still, { thrust: -1, turn: 1 })
console.log('astern turn', left.heading.toFixed(3), '<', h.toFixed(3))
{
  const boat = new Vessel()
  for (let i = 0; i < 240 * 60; i++) boat.step(1 / 60, still, { thrust: 1, turn: 0 })
  console.log('full 240 s', boat.knots.toFixed(2), 'kn heat', boat.heat.heat.toFixed(2), 'pitch', boat.pitch.toFixed(3), 'trim', boat.trim.toFixed(3), 'plane', boat.plane.toFixed(2))
  const b2 = new Vessel(); b2.moor()
  for (let i = 0; i < 120 * 60; i++) b2.step(1 / 60, still, { thrust: -1, turn: 0 })
  console.log('astern from rest 120 s', b2.knots.toFixed(2))
  const b3 = new Vessel()
  for (let i = 0; i < 140; i++) b3.step(1/60, still, { thrust: 1, turn: 1 })
  for (let i = 0; i < 130; i++) b3.step(1/60, still, { thrust: 0, turn: 0 })
  for (let i = 0; i < 1500; i++) b3.step(1/60, still, { thrust: -1, turn: 0 })
  console.log('astern after coast 25 s', b3.speed.toFixed(2))
}

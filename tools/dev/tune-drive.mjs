import { stages } from '../../src/boat/motors.ts'
import { steadySpeedKn, accelerationMs2, dragK, planeOf } from '../../src/boat/engine.ts'
import { hulls, KNOT_MS, hullSpeedKn } from '../../src/boat/engine-config.ts'
for (const s of stages) {
  const top = steadySpeedKn(s), burst = steadySpeedKn(s, 1, 1.4), cruise = steadySpeedKn(s, 0.54)
  const line = []
  for (const kn of [5,10,14,16,18,20,22,25,28,30,35,40,45,50,60,70]) line.push(kn + ':' + accelerationMs2(kn*KNOT_MS, 1, s).toFixed(2))
  console.log(`${s.key.padEnd(6)} ${s.setupName.padEnd(36)} mass ${s.massKg} kg  k ${dragK(hulls[s.hull]).toFixed(0)}  top ${top.toFixed(1)} kn  burst ${burst.toFixed(1)}  cruise54 ${cruise.toFixed(1)}  a0 ${accelerationMs2(0.1,1,s).toFixed(2)}`)
  console.log('   a(kn): ' + line.join(' '))
}
console.log('stock hull speed', hullSpeedKn(11.1).toFixed(2))

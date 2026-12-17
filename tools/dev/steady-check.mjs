import { stages } from '../../src/boat/motors.ts'
import { steadySpeedKn, accelerationMs2 } from '../../src/boat/engine.ts'
import { KNOT_MS } from '../../src/boat/engine-config.ts'
for (const s of stages) {
  // time to 95% of top at full throttle, flat water, no heat
  let v = 0, t = 0, dt = 0.02
  const top = s.topSpeedKn * KNOT_MS
  let tHalf = -1
  while (v < 0.95 * top && t < 600) { v += accelerationMs2(v, 1, s) * dt; t += dt; if (tHalf < 0 && v >= 0.5 * top) tHalf = t }
  console.log(s.key.padEnd(6), 'steady', steadySpeedKn(s).toFixed(1), 'kn  t50%', tHalf.toFixed(1), 's  t95%', t.toFixed(1), 's  a0', accelerationMs2(0.1, 1, s).toFixed(2))
}

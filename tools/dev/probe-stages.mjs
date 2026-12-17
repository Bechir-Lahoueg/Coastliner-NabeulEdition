// Full-throttle settling speed of a stage against the sea state. Usage:
// node --experimental-strip-types tools/dev/probe-stages.mjs [stageKey ...]
import { Vessel } from '../../src/boat/vessel.ts'
import { stages } from '../../src/boat/motors.ts'
import { steadySpeedKn } from '../../src/boat/engine.ts'
import { Sea } from '../../src/water/spectrum.ts'
const still = { height: () => 0, rogue: null }
const run = (stage, sea, waveM, s) => {
  const b = new Vessel()
  b.setStage(stage)
  b.waveHeightM = waveM
  let t = 0, pitchMax = 0, entry = 0, n = 0
  for (let i = 0; i < s * 60; i++) {
    t += 1 / 60
    if (sea.update) sea.update(t, 1 / 60)
    b.step(1 / 60, sea, { thrust: 1, turn: 0 })
    if (t > s - 20) { pitchMax = Math.max(pitchMax, b.pitch - b.trim); n++ }
  }
  return { kn: b.knots, plane: b.plane, pitchMax, damage: b.damage }
}
const keys = process.argv.slice(2)
const t0 = Date.now()
for (const stage of stages) {
  if (keys.length && !keys.includes(stage.key)) continue
  const line = [`${stage.key.padEnd(6)} ideal ${steadySpeedKn(stage).toFixed(1).padStart(5)}`]
  for (const waveM of [0, 3.2]) line.push(`still/w${waveM}: ${run(stage, still, waveM, 90).kn.toFixed(1).padStart(5)}`)
  for (const w of [0.4, 0.6, 0.75, 1]) {
    const sea = new Sea()
    sea.weather = w
    const r = run(stage, sea, w * w * 3.2, 90)
    line.push(`sea${w}: ${r.kn.toFixed(1).padStart(5)} p${r.plane.toFixed(2)} pitch${r.pitchMax.toFixed(2)} dmg${r.damage.toFixed(2)}`)
  }
  console.log(line.join(' | '), `(${((Date.now() - t0) / 1000).toFixed(0)} s)`)
}

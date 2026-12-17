// The Apocalypse (features.md §6): the one weather that is a scripted event.
// Choosing it starts a 30 s countdown with a warning, then 40 s of chaos: the
// cloud deck wheels up into a hurricane with a black eye overhead, lightning
// goes continuous, the sea climbs past the heaviest storm and a surge lifts
// it over the quays, a first crest from the beam slews the boat round, the
// monster crest rolls over her and the hull is dragged under; the screen
// fades to black and the boat respawns where it was, at night, under
// overcast. The timeline is pure so it can be tested; main.ts drives the
// scene with it.
import { clamp, smooth } from '../core/math.ts'

// Every tunable, with units. Times are seconds into the cinema.
export const cinemaConfig = {
  countdownS: 30, // the warning
  cinemaS: 40, // the chaos, non-interactive
  respawnS: 3, // fade back in
  seaExtra: 0.7, // sea factor added over the storm's 1 (dimensionless)
  surgeM: 3.5, // storm surge: the whole sea rises this far, the beach included (m)
  beamCrestM: 55, // the first crest, from the beam (m)
  beamCrestSpeedMs: 26,
  beamCrestStartM: 156, // so it crosses the boat near 11 s
  monsterCrestM: 170, // the one that rolls her over (m)
  monsterSpeedMs: 34,
  monsterStartM: 320, // crosses the boat near 26 s
  spinRadS: 0.9, // the beam crest slews the boat round at this rate (rad/s)
  sinkM: 9, // how far the hull is dragged under (m)
  capsizeRad: 1.35, // roll added to the hull (rad)
  shakeMax: 1, // camera shake ceiling (0..1)
  vortexSpin: 1, // multiplier on the sky's swirl rate (shader)
}

export const COUNTDOWN_S = cinemaConfig.countdownS
export const CINEMA_S = cinemaConfig.cinemaS
export const RESPAWN_S = cinemaConfig.respawnS
export const APOCALYPSE = 'apocalypse'
export const AFTER_PRESET = 'overcast'
export const AFTER_TIME = 'night'

// The beats, for the debug row and the skip key. Pure data.
export interface Beat {
  key: string
  title: string
  startS: number
}
export const BEATS: readonly Beat[] = [
  { key: 'drawin', title: 'The deck draws in', startS: 0 },
  { key: 'beam', title: 'A crest from the beam', startS: 5 },
  { key: 'eye', title: 'Under the eye', startS: 12 },
  { key: 'monster', title: 'The monster crest', startS: 17 },
  { key: 'under', title: 'Dragged under', startS: 27 },
  { key: 'black', title: 'Black', startS: 36 },
]

export function beatAt(t: number): { index: number; beat: Beat } {
  let index = 0
  for (let i = 0; i < BEATS.length; i++) if (t >= BEATS[i].startS) index = i
  return { index, beat: BEATS[index] }
}

export type ApocalypsePhase = 'off' | 'countdown' | 'cinema' | 'respawn'

export interface ApocalypseState {
  phase: ApocalypsePhase
  t: number // seconds into the phase
}

export const apocalypseOff = (): ApocalypseState => ({ phase: 'off', t: 0 })

export function startApocalypse(): ApocalypseState {
  return { phase: 'countdown', t: 0 }
}

export function stepApocalypse(s: ApocalypseState, dt: number): ApocalypseState {
  const t = s.t + dt
  switch (s.phase) {
    case 'off':
      return s
    case 'countdown':
      return t >= COUNTDOWN_S ? { phase: 'cinema', t: t - COUNTDOWN_S } : { phase: 'countdown', t }
    case 'cinema':
      return t >= CINEMA_S ? { phase: 'respawn', t: t - CINEMA_S } : { phase: 'cinema', t }
    case 'respawn':
      return t >= RESPAWN_S ? apocalypseOff() : { phase: 'respawn', t }
  }
}

// The skip key: the countdown jumps to the cinema, the cinema to its next
// beat (the last beat runs out into the respawn).
export function skipForward(s: ApocalypseState): ApocalypseState {
  if (s.phase === 'countdown') return { phase: 'cinema', t: 0 }
  if (s.phase === 'cinema') {
    const { index } = beatAt(s.t)
    const next = BEATS[index + 1]
    return next ? { phase: 'cinema', t: next.startS } : { phase: 'respawn', t: 0 }
  }
  return s
}

export const secondsLeft = (s: ApocalypseState) => (s.phase === 'countdown' ? Math.ceil(COUNTDOWN_S - s.t - 1e-6) : 0)

// What the scene does at `t` seconds into the cinema. Everything 0..1 unless
// a unit is given.
export interface CinemaFrame {
  index: number // beat
  vortex: number // hurricane swirl in the cloud deck, the eye overhead
  sea: number // extra sea factor over the storm's 1
  frenzy: number // lightning rate boost
  surgeM: number // the whole sea rises (m)
  crestFromBeam: boolean // which way the rogue crest comes: from the beam, else from ahead
  crestDistanceM: number // the crest's distance ahead of the boat along its normal (m)
  crestAmplitudeM: number
  spinRadS: number // the boat slewed round (rad/s)
  sinkM: number // metres the hull is pulled under
  capsizeRad: number // roll added to the hull
  fade: number // to black
  orbitRadS: number // camera orbit rate
  rangeM: number // camera distance
  tiltRad: number
  shake: number
  fovExtra: number // degrees
  wind: number // wind bed level (1 = the storm's)
  rumble: number // low rumble in the mix
  sub: number // sub-bass swell
}

export function cinemaFrame(t: number): CinemaFrame {
  const c = cinemaConfig
  const x = clamp(t, 0, CINEMA_S)
  const drawIn = smooth(0, 5, x)
  // 5–14 s: the beam crest, crossing near 11 s and slewing the boat round.
  const beam = smooth(5, 6.5, x) * (1 - smooth(12, 14, x))
  const beamDistance = c.beamCrestStartM - clamp(x - 5, 0, 9) * c.beamCrestSpeedMs
  // 17–31 s: the monster, crossing near 26 s; then she goes under.
  const monster = smooth(17, 20, x) * (1 - smooth(27, 31, x))
  const monsterDistance = c.monsterStartM - clamp(x - 17, 0, 16) * c.monsterSpeedMs
  const monsterNear = monster * (1 - smooth(0, 120, Math.abs(monsterDistance)))
  const drown = 0.2 * smooth(25, 28, x) + 0.8 * smooth(29, 35, x) // awash while she rolls, then the plunge
  const fade = smooth(36, 40, x)
  const crestFromBeam = x < 15.5
  return {
    index: beatAt(x).index,
    vortex: drawIn,
    sea: c.seaExtra * smooth(0, 10, x),
    frenzy: drawIn * (1 - smooth(35, 40, x)),
    surgeM: c.surgeM * smooth(3, 14, x),
    crestFromBeam,
    crestDistanceM: crestFromBeam ? beamDistance : monsterDistance,
    crestAmplitudeM: crestFromBeam ? c.beamCrestM * beam : c.monsterCrestM * monster,
    spinRadS: c.spinRadS * smooth(9.5, 11, x) * (1 - smooth(13, 16, x)),
    sinkM: c.sinkM * drown,
    capsizeRad: c.capsizeRad * smooth(25, 31, x),
    fade,
    orbitRadS: 0.25 + 0.2 * drawIn,
    rangeM: 20 + 30 * smooth(0, 25, x),
    tiltRad: 0.2 + 0.2 * Math.sin(x * 0.35) + 0.15 * smooth(25, 33, x),
    shake: clamp(c.shakeMax * (0.3 * drawIn + 0.7 * beam + 0.9 * monsterNear + 0.4 * drown), 0, c.shakeMax),
    fovExtra: 12 * drawIn,
    wind: 1 + 0.8 * drawIn * (1 - fade),
    rumble: 0.5 * drawIn + 0.5 * monsterNear,
    sub: smooth(17, 27, x) * (1 - fade),
  }
}

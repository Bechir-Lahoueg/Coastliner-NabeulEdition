// Engine stages (features.md §8): real outboards on the transom, from the
// stock Yamaha F115 to four Mercury Racing 450R in HAR9A Mode. The power
// multiplier is totalHp / stock hp, computed in motors.ts, never written by
// hand; the hull physics (engine.ts) turns it into speed.
import { stages, stageByKey, type Stage } from '../boat/motors.ts'

export type BoostLevel = Stage

export const boostLevels: BoostLevel[] = stages

export function boostByKey(key: string | null | undefined) {
  return stageByKey(key)
}

export function nextBoost(current: BoostLevel) {
  const i = boostLevels.indexOf(current)
  return boostLevels[(i + 1) % boostLevels.length]
}

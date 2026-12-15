// Real outboards (features.md §8). Figures are from the makers' spec sheets
// where they publish them; the ones marked estimate are read from published
// performance bulletins or scaled at ~0.3 L per hp per hour and are listed
// in features.md so they can be corrected.
import { HP_W, hulls, type HullKey } from './engine-config.ts'

export interface Motor {
  brand: string
  model: string
  hp: number
  weightKg: number // lightest published rigging, dry
  cylinders: number
  displacementL: number
  maxRpm: number // top of the full-throttle operating range
  wotRpmLow: number // bottom of the full-throttle operating range
  burnLPerH: number // at full throttle
  burnEstimated: boolean
  sound: { pitch: number; growl: number } // relative fundamental and roughness
  // Visual size on the transom, relative to the F115 cowl.
  size: number
}

export const motors = {
  f115: {
    brand: 'Yamaha', model: 'F115', hp: 115, weightKg: 171, cylinders: 4, displacementL: 1.832,
    maxRpm: 6300, wotRpmLow: 5300, burnLPerH: 36, burnEstimated: true,
    sound: { pitch: 1, growl: 0.2 }, size: 1,
  },
  f200: {
    brand: 'Yamaha', model: 'F200', hp: 200, weightKg: 227, cylinders: 4, displacementL: 2.785,
    maxRpm: 6000, wotRpmLow: 5000, burnLPerH: 70, burnEstimated: true,
    sound: { pitch: 0.92, growl: 0.3 }, size: 1.15,
  },
  f300: {
    brand: 'Yamaha', model: 'F300', hp: 300, weightKg: 254, cylinders: 6, displacementL: 4.169,
    maxRpm: 6000, wotRpmLow: 5000, burnLPerH: 100, burnEstimated: true,
    sound: { pitch: 0.8, growl: 0.4 }, size: 1.3,
  },
  df300ap: {
    brand: 'Suzuki', model: 'DF300AP', hp: 300, weightKg: 274, cylinders: 6, displacementL: 4.028,
    maxRpm: 6300, wotRpmLow: 5700, burnLPerH: 103, burnEstimated: true,
    sound: { pitch: 0.82, growl: 0.45 }, size: 1.32,
  },
  df350a: {
    brand: 'Suzuki', model: 'DF350A', hp: 350, weightKg: 330, cylinders: 6, displacementL: 4.39,
    maxRpm: 6300, wotRpmLow: 5700, burnLPerH: 125, burnEstimated: true,
    sound: { pitch: 0.78, growl: 0.5 }, size: 1.4,
  },
  racing450r: {
    brand: 'Mercury Racing', model: '450R', hp: 450, weightKg: 313, cylinders: 8, displacementL: 4.6,
    maxRpm: 6400, wotRpmLow: 5800, burnLPerH: 165, burnEstimated: true,
    sound: { pitch: 0.7, growl: 0.85 }, size: 1.45,
  },
  xto425: {
    brand: 'Yamaha', model: 'XTO 425', hp: 425, weightKg: 453, cylinders: 8, displacementL: 5.559,
    maxRpm: 6000, wotRpmLow: 5000, burnLPerH: 160, burnEstimated: true,
    sound: { pitch: 0.66, growl: 0.7 }, size: 1.55,
  },
} satisfies Record<string, Motor>

export type MotorKey = keyof typeof motors

export interface StageSpec {
  key: string
  name: string
  badge: string
  hull: HullKey
  motors: MotorKey[]
  heatMul: number
  // Mismatched props (the gag): a yaw wobble and extra drift at speed.
  mismatch: number
  blurb: string
}

export const stageSpecs: StageSpec[] = [
  { key: 'stock', name: 'Stock', badge: '', hull: 'stock', motors: ['f115'], heatMul: 0.5, mismatch: 0, blurb: 'Calm, heavy, forgiving' },
  { key: 'one', name: 'Stage 1', badge: 'STAGE 1', hull: 'stock', motors: ['f200'], heatMul: 0.6, mismatch: 0, blurb: 'Snappier, the top speed barely moves' },
  { key: 'two', name: 'Stage 2', badge: 'STAGE 2', hull: 'stock', motors: ['f300'], heatMul: 0.8, mismatch: 0, blurb: 'Wider wake, a little bow rise' },
  { key: 'three', name: 'Stage 3', badge: 'STAGE 3', hull: 'stock', motors: ['df300ap', 'df300ap'], heatMul: 1.4, mismatch: 0, blurb: 'The pilot hull hits its wall near 29 kn' },
  { key: 'nitro', name: 'Nitro', badge: 'NITRO', hull: 'nitro', motors: ['df350a', 'df350a', 'df350a'], heatMul: 2, mismatch: 0, blurb: 'Planing hull: crawl, hump, then 45 kn' },
  { key: 'har9a', name: 'HAR9A Mode', badge: 'HAR9A', hull: 'har9a', motors: ['racing450r', 'racing450r', 'racing450r', 'racing450r'], heatMul: 3.2, mismatch: 0, blurb: 'Go-fast hull, 60–70 kn, hold Shift at idle to arm the launch' },
  { key: 'mixed', name: 'Mismatched props', badge: 'HAR9A?', hull: 'har9a', motors: ['xto425', 'xto425', 'xto425', 'df350a'], heatMul: 3.2, mismatch: 1, blurb: 'Three Yamahas and a Suzuki: it pulls to one side' },
]

export interface Stage extends StageSpec {
  list: Motor[]
  totalHp: number
  motorWeightKg: number
  massAddKg: number // over the stock motor
  massKg: number // hull + motors
  burnLPerH: number
  powerMul: number // totalHp / stock hp, never written by hand
  setupName: string // "3× Suzuki DF350A, 1,050 hp"
}

const stockHp = motors[stageSpecs[0].motors[0]].hp
const stockMotorKg = motors[stageSpecs[0].motors[0]].weightKg

function groupName(list: Motor[]) {
  const counts = new Map<string, number>()
  for (const m of list) {
    const name = `${m.brand} ${m.model}`
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].map(([name, n]) => `${n}× ${name}`).join(' + ')
}

export function buildStage(spec: StageSpec): Stage {
  const list = spec.motors.map((k) => motors[k])
  const totalHp = list.reduce((a, m) => a + m.hp, 0)
  const motorWeightKg = list.reduce((a, m) => a + m.weightKg, 0)
  const burnLPerH = list.reduce((a, m) => a + m.burnLPerH, 0)
  return {
    ...spec,
    list,
    totalHp,
    motorWeightKg,
    massAddKg: motorWeightKg - stockMotorKg,
    massKg: hulls[spec.hull].bareMassKg + motorWeightKg,
    burnLPerH,
    powerMul: totalHp / stockHp,
    setupName: `${groupName(list)}, ${totalHp.toLocaleString('en-US')} hp`,
  }
}

export const stages: Stage[] = stageSpecs.map(buildStage)

export function stageByKey(key: string | null | undefined) {
  if (key === 'on') return stages[1]
  return stages.find((s) => s.key === key) ?? stages[0]
}

export function totalPowerW(stage: Stage) {
  return stage.totalHp * HP_W
}

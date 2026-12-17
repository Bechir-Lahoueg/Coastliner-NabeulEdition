// Drivetrain tunables (features.md §8). Every number the speed model uses
// lives here, with the unit in the name: *Kn is knots, *Ms metres per second,
// *Kg kilograms, *S seconds, *L litres, *M metres. Speed is never set
// directly; it falls out of thrust against drag for the hull and motors in use.

export const KNOT_MS = 0.514444 // one knot in metres per second
export const HP_W = 745.7 // one mechanical horsepower in watts
export const FT_PER_M = 3.28084

export type HullKey = 'stock' | 'gofast' | 'har9a'

export interface HullConfig {
  key: HullKey
  name: string
  // Hull alone: structure, tanks, gear, crew. Outboards are added per stage.
  bareMassKg: number
  // Length on the waterline; the Froude hull speed is 1.34·√(ft) knots.
  waterlineM: number
  // The planing transition: planeFactor runs 0 → planeMax between these two.
  // For the stock hull the start is the Froude hull speed (planeStartKn 0).
  planeStartKn: number
  planeEndKn: number
  planeMax: number // 1 = a true planing hull, below 1 a semi-displacement hull
  // Displacement wall: drag × (1 + (v / wallSpeedKn)^6). The Froude hull speed
  // of a 13 m boat is 8 knots, far below the stage table, so the wall is
  // anchored per hull (a semi-displacement hull stalls near 30 knots).
  wallSpeedKn: number // the hull's own displacement wall; a stage's wall is never below 1.45× its top speed
  humpDrag: number // extra drag at mid transition, in units of the base drag
  planeRelief: number // fraction of drag removed when fully on plane
  // Calibration pair: this power gives exactly this top speed on this hull;
  // the drag constant k follows from it (engine.ts calibrateDrag).
  // Thrust = P / max(v, thrustFloor), capped by the propeller's static pull.
  thrustFloorKn: number
  bollardNPerHp: number
  turnRateMul: number // rudder authority relative to the stock hull
  skidOnPlane: number // how much a hard turn on plane turns into drift
  maxPlaningWaveM: number // planing fades out around this significant wave height (soft gate, engine.ts planeCapFor)
  waveEntryMul: number // how much a bow-up wave entry costs this hull (1 = the pilot hull; a deep-V cuts through)
  draftM: number // metres below the waterline, for grounding (tier 5 estimates)
  slamDamageMul: number // hull damage per slam, × wave height × speed²
  tankL: number
}

export const hulls: Record<HullKey, HullConfig> = {
  stock: {
    key: 'stock',
    name: 'Béni Khiar pilot hull',
    bareMassKg: 8200,
    waterlineM: 11.1,
    planeStartKn: 0, // 0 = the Froude hull speed (8.1 kn)
    planeEndKn: 26,
    planeMax: 0.55,
    wallSpeedKn: 27,
    humpDrag: 0.3,
    planeRelief: 0.3,
    thrustFloorKn: 7,
    bollardNPerHp: 32,
    turnRateMul: 1,
    skidOnPlane: 0.25,
    maxPlaningWaveM: 3.0,
    waveEntryMul: 1,
    draftM: 1.0,
    slamDamageMul: 0.001,
    tankL: 900,
  },
  gofast: {
    key: 'gofast',
    name: 'Go-fast hull',
    bareMassKg: 2600,
    waterlineM: 9.2,
    planeStartKn: 16,
    planeEndKn: 28,
    planeMax: 1,
    wallSpeedKn: 95,
    humpDrag: 1.6,
    planeRelief: 0.84,
    maxPlaningWaveM: 2.2,
    thrustFloorKn: 12,
    bollardNPerHp: 24,
    turnRateMul: 1.5,
    skidOnPlane: 1.1,
    waveEntryMul: 0.4,
    draftM: 0.7,
    slamDamageMul: 0.0055,
    tankL: 520,
  },
  // The same hull for HAR9A: it keeps planing in any sea and never loses
  // speed to a slam (it skims). The speed itself is the stage's.
  har9a: {
    key: 'har9a',
    name: 'HAR9A hull (arcade)',
    bareMassKg: 2600,
    waterlineM: 9.2,
    planeStartKn: 16,
    planeEndKn: 28,
    planeMax: 1,
    wallSpeedKn: 1500,
    humpDrag: 1.6,
    planeRelief: 0.84,
    maxPlaningWaveM: 3.5,
    thrustFloorKn: 12,
    bollardNPerHp: 24,
    turnRateMul: 1.5,
    skidOnPlane: 1.1,
    waveEntryMul: 0.4,
    draftM: 0.7,
    slamDamageMul: 0.0055,
    tankL: 520,
  },
}

// Shared drivetrain constants.
export const drive = {
  propEfficiency: 0.55, // shaft power to thrust power (cancels in steady state)
  asternPowerFraction: 0.55, // power available going astern
  asternDragMul: 5, // the transom going backwards
  // Running trim: bow-up angle at the hump (rad) and lift on plane (m).
  humpTrimRad: 0.11,
  planeLiftM: 0.24,
  idleRpm: 650,
  // Heat: builds above this throttle, cools below it; 1 = overheated.
  heatThrottle: 0.78,
  heatPerS: 0.02, // at full throttle (× stage heatMul), against coolPerS: the stock
  // setup never overheats; the big stages cook when they slog off plane (little
  // cooling water at low speed) and run cool once up on plane
  coolPerS: 0.07, // at coolSpeedMs and above; half of it when stopped
  coolSpeedMs: 15,
  overheatPowerMul: 0.45, // power left while overheated
  overheatClear: 0.6, // heat must fall below this before full power returns
  // Fuel burn at full throttle is the motor sheet figure; idle burns a tenth.
  idleBurnFraction: 0.1,
  refuelLPerS: 60, // alongside at the berth
  // Launch (HAR9A only): hold the launch key at idle to arm, release to fire.
  launchArmMinS: 1.6,
  launchArmMaxS: 4.5,
  launchArmMaxSpeedKn: 9,
  launchBurstS: 2.6,
  launchBurstThrustMul: 1.4,
  launchMaxRudder: 0.45, // a harder turn fails the launch and spins the boat
  launchRechargeS: 45,
  liftoffMaxS: 7,
  // Sea state: significant wave height = stormWaveHeightM × (weather sea)²,
  // so the fair-weather sea (0.48) is 0.7 m and the storm (1) is 3.2 m.
  stormWaveHeightM: 3.2,
  // Anti-tunneling: the position is advanced in sub-steps no longer than this.
  maxStepM: 1.6,
  // Hull damage slows the boat: drag × (1 + damage × this).
  damageDragMul: 0.6,
} as const

export function hullSpeedKn(waterlineM: number) {
  return 1.34 * Math.sqrt(waterlineM * FT_PER_M)
}

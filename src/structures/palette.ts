import type { Color } from './builder.ts'

// Albedos (linear-ish, matched to the terrain palette). Whitewashed walls are
// the rule on this coast; the Kasbah and the Medina walls are ochre stone.
export const palette = {
  wall: [0.86, 0.84, 0.78] as Color,
  roof: [0.70, 0.68, 0.63] as Color,
  stone: [0.62, 0.52, 0.38] as Color,
  stoneTop: [0.56, 0.47, 0.35] as Color,
  concrete: [0.60, 0.58, 0.54] as Color,
  concreteTop: [0.66, 0.64, 0.60] as Color,
  rubble: [0.46, 0.43, 0.39] as Color,
  rubbleTop: [0.52, 0.49, 0.45] as Color,
  asphalt: [0.30, 0.30, 0.29] as Color,
  shed: [0.74, 0.74, 0.72] as Color,
  shedRoofBlue: [0.22, 0.36, 0.56] as Color,
  shedRoofWhite: [0.84, 0.84, 0.82] as Color,
  lighthouse: [0.92, 0.92, 0.90] as Color,
  hullWhite: [0.90, 0.90, 0.86] as Color,
  hullBlue: [0.10, 0.28, 0.58] as Color,
  hullRed: [0.62, 0.14, 0.12] as Color,
  deck: [0.58, 0.48, 0.34] as Color,
  wood: [0.50, 0.40, 0.28] as Color,
  iron: [0.12, 0.12, 0.13] as Color,
  buoyRed: [0.85, 0.12, 0.08] as Color,
  buoyGreen: [0.08, 0.55, 0.20] as Color,
  buoyYellow: [0.90, 0.72, 0.10] as Color,
}

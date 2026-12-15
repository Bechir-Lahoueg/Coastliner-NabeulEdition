// Sea life sightings by depth (features.md §7 F, owner request 2026-12-15).
// Jellyfish (the existing deep-water encounter) are common; the surface
// species below appear by priority: dolphins close to the coast, whales
// once the water is deep, sharks rarely, and the megalodon only in the
// deepest water of the data box and almost never. Nothing here is a claim
// about real sightings off Cap Bon beyond the species that do occur there
// (bottlenose dolphins, fin whales, occasional sharks); the giant whale and
// the megalodon are fiction, tier 5.
export type Species = 'dolphins' | 'whale' | 'giant' | 'shark' | 'megalodon'

export interface SpeciesInfo {
  name: string
  minDepth: number // metres of water under the boat
  weight: number // relative chance once the depth allows it
  length: number // body length, metres
  duration: number // seconds a sighting lasts
}

export const species: Record<Species, SpeciesInfo> = {
  dolphins: { name: 'Dolphins', minDepth: 4, weight: 60, length: 2.5, duration: 55 },
  whale: { name: 'Fin whale', minDepth: 25, weight: 18, length: 18, duration: 70 },
  giant: { name: 'Giant whale', minDepth: 40, weight: 6, length: 28, duration: 80 },
  shark: { name: 'Shark', minDepth: 8, weight: 7, length: 5, duration: 45 },
  megalodon: { name: 'Megalodon', minDepth: 50, weight: 1, length: 17, duration: 60 },
}

// Which species a roll produces at a depth, or null for no sighting. `roll`
// is uniform in [0, 1); `chance` is the share of rolls that produce anything.
export function pickSighting(depth: number, roll: number, chance = 0.35): Species | null {
  if (roll >= chance) return null
  const r = roll / chance
  const open = (Object.keys(species) as Species[]).filter((k) => depth >= species[k].minDepth)
  const total = open.reduce((a, k) => a + species[k].weight, 0)
  if (!total) return null
  let acc = 0
  for (const k of open) {
    acc += species[k].weight / total
    if (r < acc) return k
  }
  return open[open.length - 1]
}

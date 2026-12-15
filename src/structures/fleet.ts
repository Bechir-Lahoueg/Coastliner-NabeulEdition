import { Group, Mesh, ShaderMaterial, type BufferGeometry } from 'three'
import type { World } from '../render/world.ts'
import type { BoatSpot } from './boats.ts'
import { hash } from './builder.ts'
import { liveries, SISTER_LENGTH, sisterShip, zodiac } from './fleet-geometry.ts'
import common from '../render/common.glsl?raw'
import fragment from './fleet.frag.glsl?raw'

// Moored boats as individual meshes so each can ride its own gentle swell:
// sister ships of the player's boat at the larger berths, inflatables at the
// smallest, the wooden boats in between stay in the batched structure mesh.

export const SISTER_MIN = 9 // metres: a berth this long gets a sister ship
export const ZODIAC_MAX = 7.6 // metres: a berth shorter than this gets an inflatable

export function fleetMaterial(world: World) {
  return new ShaderMaterial({
    uniforms: world,
    vertexShader: `
      attribute vec3 albedo, surface;
      varying vec3 vTint, vFinish, vNormal, vWorld, vLocal;
      void main() {
        vTint = albedo; vFinish = surface; vLocal = position;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vWorld = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: common + fragment,
  })
}

interface Boat {
  mesh: Mesh
  spot: BoatSpot
  y: number
  phase: number
  roll: number
}

export class Fleet {
  readonly group = new Group()
  private readonly boats: Boat[] = []

  constructor(spots: BoatSpot[], material: ShaderMaterial) {
    const ships = new Map<string, BufferGeometry>()
    const inflatables = new Map<number, BufferGeometry>()
    for (const spot of spots) {
      const pick = hash(spot.x, spot.z)
      let mesh: Mesh
      let y: number
      if (spot.len >= SISTER_MIN) {
        const livery = liveries[Math.floor(pick * liveries.length)]
        let geometry = ships.get(livery.name)
        if (!geometry) ships.set(livery.name, (geometry = sisterShip(livery)))
        const s = spot.len / SISTER_LENGTH
        mesh = new Mesh(geometry, material)
        mesh.scale.setScalar(s)
        y = -0.15 * s
      } else if (spot.len < ZODIAC_MAX) {
        const length = Math.round((3.9 + (spot.len - 7) * 1.5) * 10) / 10
        let geometry = inflatables.get(length)
        if (!geometry) inflatables.set(length, (geometry = zodiac(length)))
        mesh = new Mesh(geometry, material)
        y = -0.1
      } else continue
      mesh.position.set(spot.x, y, spot.z)
      mesh.rotation.y = -spot.h
      this.group.add(mesh)
      this.boats.push({ mesh, spot, y, phase: pick * 6.283, roll: 0.6 + pick })
    }
  }

  get count() {
    return this.boats.length
  }

  // A slow heave and roll scaled by the weather (0 calm … 1 storm): the
  // basin is sheltered, so even the storm only rocks the boats.
  update(time: number, weather: number) {
    const amp = 0.02 + 0.08 * weather
    for (const b of this.boats) {
      const t = time * 0.55 + b.phase
      b.mesh.position.y = b.y + amp * Math.sin(t) * 0.8
      b.mesh.rotation.z = amp * 0.35 * Math.sin(t * 0.83 + 1.3) * b.roll
      b.mesh.rotation.x = amp * 0.18 * Math.sin(t * 0.61 + 2.1)
    }
  }
}

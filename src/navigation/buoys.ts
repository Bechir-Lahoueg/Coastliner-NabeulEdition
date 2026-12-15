import { Group, Mesh, type ShaderMaterial, type Vector3 } from 'three'
import type { Route } from '../geo/data.ts'
import type { Sea } from '../water/spectrum.ts'
import { Builder } from '../structures/builder.ts'
import { palette } from '../structures/palette.ts'

// Route markers at the waypoints of both legs. They are game aids, not real
// buoys: no mark is claimed to exist off this coast, so they are drawn as
// yellow special marks (the IALA colour for marks that are not navigational)
// with an × topmark. They ride the water within 1.5 km of the camera.
export class Buoys {
  readonly group = new Group()
  private readonly meshes: { mesh: Mesh; x: number; z: number }[] = []

  constructor(route: Route, material: ShaderMaterial) {
    const b = new Builder()
    b.cylinder(0, 0, -0.9, 0.9, 0.75, 0.75, 10, palette.buoyYellow)
    b.cylinder(0, 0, 0.9, 1.4, 0.75, 0.45, 10, palette.buoyYellow)
    b.cylinder(0, 0, 1.4, 2.6, 0.08, 0.08, 6, palette.iron, false)
    b.box(0, 2.9, 0, 0.7, 0.08, 0.08, Math.PI / 4, palette.buoyYellow)
    b.box(0, 2.9, 0, 0.7, 0.08, 0.08, -Math.PI / 4, palette.buoyYellow)
    const geometry = b.build()
    const seen = new Set<string>()
    for (const points of Object.values(route.legs)) {
      for (const [x, z] of points) {
        const key = `${Math.round(x)}_${Math.round(z)}`
        if (seen.has(key)) continue
        seen.add(key)
        const mesh = new Mesh(geometry, material)
        mesh.position.set(x, 0, z)
        mesh.visible = false
        this.group.add(mesh)
        this.meshes.push({ mesh, x, z })
      }
    }
  }

  update(eye: Vector3, sea: Sea, time: number) {
    for (const b of this.meshes) {
      const d = Math.hypot(b.x - eye.x, b.z - eye.z)
      b.mesh.visible = d < 1500
      if (!b.mesh.visible) continue
      b.mesh.position.y = sea.height(b.x, b.z) + 0.1
      b.mesh.rotation.z = 0.06 * Math.sin(time * 1.3 + b.x * 0.01)
      b.mesh.rotation.x = 0.06 * Math.cos(time * 1.1 + b.z * 0.01)
    }
  }
}

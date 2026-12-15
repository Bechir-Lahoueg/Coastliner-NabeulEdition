import { DoubleSide, ShaderMaterial } from 'three'
import type { World } from '../render/world.ts'
import common from '../render/common.glsl?raw'
import vertex from './structure.vert.glsl?raw'
import fragment from './structure.frag.glsl?raw'

// One material for every built structure; the albedo is a vertex attribute.
export function structureMaterial(world: World) {
  return new ShaderMaterial({
    uniforms: world,
    vertexShader: common + vertex,
    fragmentShader: common + fragment,
    side: DoubleSide,
  })
}

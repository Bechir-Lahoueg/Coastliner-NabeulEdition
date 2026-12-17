import {
  BufferGeometry,
  Camera,
  ClampToEdgeWrapping,
  Float32BufferAttribute,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  TextureLoader,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import skyUrl from '../textures/sky.jpg'
import sprayUrl from '../textures/spray.jpg'
import foamUrl from '../textures/foam.jpg'
import steelUrl from '../textures/metal.jpg'
import type { Vessel } from '../boat/vessel.ts'

export async function loadMaps() {
  const loader = new TextureLoader()
  const [sky, spray, foam, steel] = await Promise.all(
    [skyUrl, sprayUrl, foamUrl, steelUrl].map((url) => loader.loadAsync(url)),
  )
  sky.wrapS = sky.wrapT = ClampToEdgeWrapping
  for (const map of [foam, steel]) {
    map.wrapS = map.wrapT = RepeatWrapping
    map.anisotropy = 4
  }
  return { sky, spray, foam, steel }
}

export function worldUniforms(maps: Awaited<ReturnType<typeof loadMaps>>) {
  return {
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uStorm: { value: 0 },
    uHaze: { value: 1 },
    uShore: { value: null as Texture | null },
    uShoreRect: { value: new Vector4() },
    uCover: { value: null as Texture | null },
    // Weather (features.md §6): 0 keeps the original storm look exactly.
    uClear: { value: 0 },
    uCloud: { value: 1 },
    // The apocalypse cinematic (environment/apocalypse.ts), all 0 outside it.
    uFade: { value: 0 }, // fade to black (apocalypse respawn)
    uVortex: { value: 0 }, // hurricane swirl in the cloud deck, the eye overhead (apocalypse)
    uSeaRise: { value: 0 }, // storm surge: the whole sea rises, metres (apocalypse)
    uStars: { value: 0 }, // star field on the clear night
    uSunColor: { value: new Vector3() },
    uSkyTint: { value: new Vector3() },
    uHorizon: { value: new Vector3() },
    uAmbient: { value: new Vector3() },
    uLight: { value: new Vector3(-0.18, 0.21, -1).normalize() },
    uBolt: { value: new Vector3() },
    uHull: { value: new Vector3() },
    uStern: { value: new Vector3() },
    uAxis: { value: new Vector4() },
    uWave: { value: new Vector4() },
    uRidge: { value: new Vector4() },
    uWhale: { value: null as Texture | null },
    uJellies: { value: null as Texture | null },
    uRuins: { value: null as Texture | null },
    uEncounter: { value: new Vector4() },
    uDeckL: { value: new Vector3() },
    uDeckR: { value: new Vector3() },
    uCabin: { value: new Vector3() },
    uSearch: { value: new Vector3() },
    uForward: { value: new Vector3() },
    uSky: { value: maps.sky },
    uSpray: { value: maps.spray },
    uFoam: { value: maps.foam },
    uSteel: { value: maps.steel },
    uSize: { value: new Vector2() },
  }
}
export type World = ReturnType<typeof worldUniforms>

export function placeLights(w: World, boat: Vessel) {
  w.uHull.value.copy(boat.position)
  w.uAxis.value.set(Math.cos(boat.heading), Math.sin(boat.heading), boat.speed, boat.impact)
  boat.local(w.uStern.value, 0, 0.93, 6.34)
  boat.local(w.uDeckL.value, -1.36, 2.62, 4.54)
  boat.local(w.uDeckR.value, 1.36, 2.62, 4.54)
  boat.local(w.uCabin.value, 0, 3.04, -0.71)
  boat.local(w.uSearch.value, 0, 4.501, -2.405)
  w.uForward.value.set(0, -0.227, -1).normalize().applyQuaternion(boat.attitude)
}

export const clipCamera = new Camera()
const screen = new BufferGeometry()
screen.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
export function fullScreen(fragment: string, uniforms: ShaderMaterial['uniforms']) {
  const mesh = new Mesh(
    screen,
    new ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * .5 + .5;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
      fragmentShader: 'varying vec2 vUv;\n' + fragment,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

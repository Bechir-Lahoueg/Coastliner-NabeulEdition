varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;

float hashS(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noiseS(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hashS(i), hashS(i + vec2(1., 0.)), f.x), mix(hashS(i + vec2(0., 1.)), hashS(i + vec2(1., 1.)), f.x), f.y);
}

// Built structures share the terrain's light: an overcast dome, a weak sun
// through the break in the clouds, lightning and the searchlight, then the
// same air. Walls facing away from the light are darker; roofs take the dome.
// Close up, whitewash gets a plaster grain and the ochre stone of the Kasbah
// and the Medina walls (palette.stone, recognised by its hue) is laid in
// courses of dressed blocks (tier 5: the AMVPPC photos show coursed stone,
// the block size is an estimate).
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 toEye = cameraPosition - vPos;
  float dist = length(toEye);
  float near = 1. - smoothstep(60., 400., dist);
  vec3 albedo = vColor;
  float g = max(vColor.g, 1e-3);
  bool stone = abs(vColor.r / g - 1.192) < .012 && abs(vColor.b / g - .731) < .015 && vColor.g > .49 && abs(n.y) < .3;
  if (stone && near > .001) {
    // Courses 0.75 m high, blocks 1.4 m long, staggered row to row, with a
    // dark mortar joint and a little tone per block.
    vec2 along = vec2(-n.z, n.x);
    float u = dot(vPos.xz, normalize(along + vec2(1e-5)));
    float row = floor(vPos.y / .75);
    float v = fract(vPos.y / .75);
    float uu = u / 1.4 + .5 * mod(row, 2.);
    float col = floor(uu);
    float joint = 1. - smoothstep(0., .07, v) * (1. - smoothstep(.93, 1., v)) * smoothstep(0., .05, fract(uu)) * (1. - smoothstep(.95, 1., fract(uu)));
    float tone = .9 + .2 * hashS(vec2(col, row));
    float weather = .92 + .16 * noiseS(vPos.xz * .7 + vPos.y);
    albedo *= mix(1., tone * weather * (1. - .35 * joint), near);
  } else if (near > .001 && abs(n.y) < .3) {
    albedo *= 1. - .05 * near * noiseS(vPos.xz * 2.1 + vPos.y * 1.7);
  }
  vec3 dome = mix(vec3(.036, .06, .096) * 2.6, uAmbient, uClear);
  float sun = sat(dot(n, uLight));
  vec3 light = dome * (.5 + .5 * n.y) + mix(vec3(.17, .18, .19), uSunColor, uClear) * sun;
  light += whiteFlash * uFlash * (.25 + .75 * sat(dot(n, normalize(uBolt))));
  vec3 color = albedo * light;
  // Lit windows after dark: the glass panels (facade.ts) are told by their
  // hue; about half are lit, each a slightly different warm.
  bool glass = abs(vColor.r / g - .8) < .03 && abs(vColor.b / g - 1.3) < .03 && vColor.g < .25;
  if (glass) {
    float night = 1. - smoothstep(.12, .45, length(uSunColor));
    vec2 cell = vec2(floor(vPos.x / 2.5) + 7. * floor(vPos.z / 2.5), floor(vPos.y / 3.2));
    float on = step(.45, hashS(cell));
    float warm = hashS(cell + 3.1);
    color += mix(vec3(1., .72, .4), vec3(.9, .95, 1.), warm) * on * night * (1.1 + .3 * sin(uTime * .7 + warm * 9.));
  }
  color += searchColor * searchlight(vPos) * albedo * .7;
  gl_FragColor = vec4(air(color, -toEye / dist, dist), 1.);
}

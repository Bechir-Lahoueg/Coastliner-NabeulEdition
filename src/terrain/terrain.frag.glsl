varying vec3 vPos;
varying vec3 vNormal;
uniform float uFar;
uniform sampler2D uCover;
uniform sampler2D uShore;
uniform vec4 uShoreRect;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}

// Ground colour from height and slope only. The real land cover (Sentinel-2)
// and the mapped beaches arrive in later stages; this is the Cap Bon palette:
// pale sand, dry scrub and ochre fields, grey-brown rock on the steep ground.
void main() {
  vec3 n = normalize(vNormal);
  float slope = 1. - n.y;
  float h = vPos.y;
  float grain = noise(vPos.xz * .031) * .55 + noise(vPos.xz * .17) * .45;
  float fields = noise(vPos.xz * .0045 + 3.1);
  vec3 sand = vec3(.56, .50, .38);
  vec3 scrub = mix(vec3(.29, .31, .17), vec3(.40, .33, .19), fields);
  scrub = mix(scrub, vec3(.47, .40, .25), .35 * grain);
  vec3 rock = vec3(.34, .31, .28);
  // Dry scrub with ochre fields is the ground; sand only where the land is
  // low and, inside the shore field, close to the water (the beach band).
  float sandy = 1. - smoothstep(.6, 2.2, h + grain * 1.2);
  vec3 albedo = mix(scrub, sand, sandy * .6);
  albedo = mix(albedo, rock, smoothstep(.10, .32, slope + .06 * grain));
  // Mapped land cover (OSM, tier 1): beaches, built-up areas, farmland, wood.
  if (uShoreRect.z > 0.) {
    vec2 uv = (vPos.xz - uShoreRect.xy) * uShoreRect.zw;
    if (all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) {
      vec4 cover = texture2D(uCover, uv);
      // Metres inland from the water line (the shore field's blue channel).
      float inland = (128. - texture2D(uShore, uv).b * 255.) * 16.;
      float band = (1. - smoothstep(28., 95., inland + 30. * grain)) * (1. - smoothstep(2.5, 6., h));
      float wet = 1. - smoothstep(1., 12., inland + 4. * grain);
      vec3 drySand = vec3(.86, .79, .62) * (.9 + .2 * grain) * (1. - .08 * noise(vPos.xz * .6));
      vec3 wetSand = vec3(.56, .50, .39) * (.95 + .1 * grain);
      vec3 beach = mix(drySand, wetSand, wet);
      albedo = mix(albedo, beach, max(band, cover.r));
      vec3 urban = vec3(.58, .55, .50) * (.9 + .2 * noise(vPos.xz * .09));
      float rows = .5 + .5 * sin(dot(vPos.xz, vec2(.9, .35)) * .9 + noise(vPos.xz * .02) * 4.);
      vec3 farm = mix(vec3(.42, .36, .20), vec3(.30, .36, .16), rows * fields);
      vec3 wood = vec3(.20, .26, .13) * (.85 + .3 * grain);
      albedo = mix(albedo, farm, cover.b * .8);
      albedo = mix(albedo, wood, cover.a * .85);
      albedo = mix(albedo, urban, cover.g * .75);
    }
  }
  // Overcast dome plus a weak directional term from the break in the clouds.
  vec3 dome = mix(vec3(.036, .06, .096) * 2.6, uAmbient, uClear);
  float sun = sat(dot(n, uLight));
  vec3 light = dome * (.55 + .45 * n.y) + mix(vec3(.17, .18, .19), uSunColor, uClear) * sun;
  light += whiteFlash * uFlash * (.25 + .75 * sat(dot(n, normalize(uBolt))));
  vec3 color = albedo * light;
  if (uFar < .5) color += searchColor * searchlight(vPos) * albedo * .7;
  vec3 toEye = cameraPosition - vPos;
  float dist = length(toEye);
  gl_FragColor = vec4(air(color, -toEye / dist, dist), 1.);
}

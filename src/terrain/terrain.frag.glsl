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
float fbm3(vec2 p) {
  return noise(p) * .5 + noise(p * 2.07 + 1.7) * .3 + noise(p * 4.3 + 9.1) * .2;
}

// Ground colour from height, slope and the mapped land cover (OSM, tier 1),
// with close-range detail that the 30 m DEM cannot carry (tier 5): grain
// and ripples on the sand, a wet glossy band at the water line, strata on
// the steep rock, tufted scrub and ochre fields, and a faked bump from the
// detail noise so the ground catches the light unevenly. The Cap Bon
// palette: pale sand, dry scrub and ochre fields, grey-brown rock.
void main() {
  vec3 n = normalize(vNormal);
  float slope = 1. - n.y;
  float h = vPos.y;
  vec3 toEye = cameraPosition - vPos;
  float dist = length(toEye);
  // Detail fades with distance so it never shimmers on the far ground.
  float near = 1. - smoothstep(120., 900., dist);
  float grain = noise(vPos.xz * .031) * .55 + noise(vPos.xz * .17) * .45;
  float fine = fbm3(vPos.xz * .9) * near;
  float fields = noise(vPos.xz * .0045 + 3.1);
  // Faked bump: tilt the normal by the detail noise gradient.
  vec2 e = vec2(.6, 0.);
  float dnx = fbm3((vPos.xz + e.xy) * .9) - fbm3((vPos.xz - e.xy) * .9);
  float dnz = fbm3((vPos.xz + e.yx) * .9) - fbm3((vPos.xz - e.yx) * .9);
  vec3 nb = normalize(n + vec3(-dnx, 0., -dnz) * .9 * near);
  vec3 sand = vec3(.56, .50, .38) * (.94 + .12 * fine);
  vec3 scrub = mix(vec3(.29, .31, .17), vec3(.40, .33, .19), fields);
  scrub = mix(scrub, vec3(.47, .40, .25), .35 * grain);
  // Tufts: darker clumps of scrub at 1–3 m, lighter bare earth between.
  float tuft = smoothstep(.45, .75, noise(vPos.xz * .55 + 7.3) * .6 + noise(vPos.xz * 1.9) * .4);
  scrub = mix(scrub * vec3(1.08, 1.02, .9), scrub * vec3(.72, .8, .62), tuft * near);
  vec3 rock = vec3(.34, .31, .28);
  // Strata: bands along the height on steep ground, a lichen tint on top.
  float strata = .5 + .5 * sin(h * 2.6 + noise(vPos.xz * .08) * 5.);
  rock = mix(rock * .82, rock * 1.12, strata) ;
  rock = mix(rock, vec3(.40, .38, .30), .25 * smoothstep(.5, .9, noise(vPos.xz * .21)) * n.y);
  // Dry scrub with ochre fields is the ground; sand only where the land is
  // low and, inside the shore field, close to the water (the beach band).
  float sandy = 1. - smoothstep(.6, 2.2, h + grain * 1.2);
  vec3 albedo = mix(scrub, sand, sandy * .6);
  albedo = mix(albedo, rock, smoothstep(.10, .32, slope + .06 * grain));
  float wetGloss = 0.;
  // Mapped land cover (OSM, tier 1): beaches, built-up areas, farmland, wood.
  if (uShoreRect.z > 0.) {
    vec2 uv = (vPos.xz - uShoreRect.xy) * uShoreRect.zw;
    if (all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) {
      vec4 cover = texture2D(uCover, uv);
      // Metres inland from the water line (the shore field's blue channel).
      float inland = (128. - texture2D(uShore, uv).b * 255.) * 16.;
      float band = (1. - smoothstep(28., 95., inland + 30. * grain)) * (1. - smoothstep(2.5, 6., h));
      float wet = 1. - smoothstep(1., 12., inland + 4. * grain);
      // Ripples left by the wind, running across the beach; shell and
      // pebble speckle; the dark line of the last high water.
      float ripple = .5 + .5 * sin(dot(vPos.xz, vec2(.9, .42)) * 3.1 + noise(vPos.xz * .5) * 6.);
      float speckle = step(.93, noise(vPos.xz * 7.));
      float tide = smoothstep(2., 0., abs(inland - 14. - 3. * grain)) * .5;
      vec3 drySand = vec3(.86, .79, .62) * (.9 + .2 * grain) * (1. - .08 * noise(vPos.xz * .6));
      drySand *= 1. - .07 * ripple * near + .12 * speckle * near;
      vec3 wetSand = vec3(.56, .50, .39) * (.95 + .1 * grain);
      vec3 beach = mix(drySand, wetSand, wet);
      beach *= 1. - tide * near;
      float onBeach = max(band, cover.r);
      albedo = mix(albedo, beach, onBeach);
      wetGloss = wet * onBeach;
      vec3 urban = vec3(.58, .55, .50) * (.9 + .2 * noise(vPos.xz * .09));
      float rows = .5 + .5 * sin(dot(vPos.xz, vec2(.9, .35)) * .9 + noise(vPos.xz * .02) * 4.);
      vec3 farm = mix(vec3(.42, .36, .20), vec3(.30, .36, .16), rows * fields);
      farm = mix(farm, farm * vec3(.8, .88, .7), tuft * near * .5);
      vec3 wood = vec3(.20, .26, .13) * (.85 + .3 * grain);
      wood = mix(wood, wood * .7, tuft * near);
      albedo = mix(albedo, farm, cover.b * .8);
      albedo = mix(albedo, wood, cover.a * .85);
      albedo = mix(albedo, urban, cover.g * .75);
    }
  }
  // Overcast dome plus a weak directional term from the break in the clouds.
  vec3 dome = mix(vec3(.036, .06, .096) * 2.6, uAmbient, uClear);
  float sun = sat(dot(nb, uLight));
  vec3 light = dome * (.55 + .45 * nb.y) + mix(vec3(.17, .18, .19), uSunColor, uClear) * sun;
  light += whiteFlash * uFlash * (.25 + .75 * sat(dot(nb, normalize(uBolt))));
  vec3 color = albedo * light;
  // Wet sand mirrors the sky and catches the sun.
  if (wetGloss > .001) {
    vec3 v = toEye / dist;
    vec3 r = reflect(-v, nb);
    float spec = pow(sat(dot(r, uLight)), 48.) * mix(.15, 1., uClear);
    float fres = pow(1. - sat(dot(v, nb)), 3.);
    color += (uSunColor * spec * 1.2 + dome * fres * .35) * wetGloss;
  }
  if (uFar < .5) color += searchColor * searchlight(vPos) * albedo * .7;
  gl_FragColor = vec4(air(color, -toEye / dist, dist), 1.);
}

varying vec3 vRay;
float hashC(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noiseC(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hashC(i), hashC(i + vec2(1., 0.)), f.x), mix(hashC(i + vec2(0., 1.)), hashC(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 5; i++) { v += a * noiseC(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; }
  return v;
}
// Fair-weather cloud on a plane above the dome, drifting on the wind. The
// coverage follows the preset (uCloud 0 clear … 1 full deck); the lit side
// takes the sun colour, the underside the ambient.
vec3 cumulus(vec3 sky, vec3 d) {
  if (uCloud < .01 || d.y < .005) return sky;
  vec2 cp = d.xz / (d.y + .09) * 1.45 + vec2(uTime * .0045, uTime * .0016);
  float f = fbm(cp) + .25 * fbm(cp * 3.1 + 5.) * (1. - uCloud);
  float lo = .72 - .55 * uCloud, hi = lo + .22 - .1 * uCloud;
  float cover = smoothstep(lo, hi, f);
  float thick = smoothstep(lo, hi + .25, f);
  float fade = smoothstep(.0, .16, d.y);
  float toSun = sat(dot(d, uLight));
  vec3 lit = uSunColor * (.5 + .25 * toSun) + uAmbient * 1.5 + vec3(.3);
  vec3 shade = uAmbient * 1.25 + vec3(.1, .11, .14) + uSunColor * .08;
  vec3 cloud = mix(lit, shade, thick * (.45 + .4 * uCloud));
  cloud += uSunColor * .35 * pow(toSun, 8.) * (1. - thick);
  return mix(sky, cloud, cover * fade * (.92 + .08 * uCloud));
}
// Stars on the clear night sky (uStars).
float starField(vec3 p) {
  vec3 cell = floor(p * 160.);
  vec2 k = cell.xz * 3.7 + cell.y * 11.3;
  float h = hashC(k);
  vec3 centre = (cell + .5 + (vec3(hashC(k + 1.1), hashC(k + 2.3), hashC(k + 4.7)) - .5) * .8) / 160.;
  float dd = length(p - normalize(centre)) * 160.;
  return smoothstep(.11, .0, dd) * step(.962, h) * (.35 + .65 * hashC(k + 9.1));
}
vec3 stars(vec3 d) {
  if (uStars < .001 || d.y < .02) return vec3(0.);
  return vec3(.82, .86, 1.) * starField(d) * uStars * smoothstep(.02, .2, d.y) * 1.7;
}
void main() {
  vec3 d = normalize(vRay);
  float h = max(0.,d.y);
  float a = atan(d.x, -d.z);
  vec2 sd = d.xz;
  if (uVortex > .001) {
    // The apocalypse: the whole deck wheels about the zenith, faster the
    // higher up, and the scud layer spins with it.
    float spin = uVortex * uTime * .55;
    a += spin + uVortex * 2.2 * h * h;
    float cs = cos(spin), sn = sin(spin);
    sd = mat2(cs, -sn, sn, cs) * sd;
  }
  // Blend the overscan at the back of the sky dome. Its azimuth remains
  // fixed to the world when the boat turns.
  float b = a+.18;
  float u = fract(.737 + b * .15915494 + .146*sin(b) + .044*sin(2.*b));
  float lift = min(.95,2.38*h/(1.+1.28*h));
  vec2 p = vec2(u * .93 + .07, .022 + lift);
  vec2 gust = vec2(sin(a*6. + lift*4. + uTime*.071), sin(12.*lift + a*3. + uTime*.089));
  p += gust * vec2(.0027,.0061) + vec2(.017*sin(uTime*.1), .006*cos(uTime*.05));
  vec3 clouds = texture2D(uSky, p).rgb;
  if (u > .928) {
    clouds = mix(clouds, texture2D(uSky, p-vec2(.93,0.)).rgb, smoothstep(.928,1.,u));
  }
  // A lower, wind-driven scud layer fills the lee side of the storm.
  // Project from world directions so it takes on parallax as the lens pans.
  vec2 scudUV = vec2(.48,.53)+.237*sd+.058*vec2(sin(uTime*.11),cos(uTime*.118));
  scudUV.y += .195*sin(7.2*h+.32*sd.y);
  vec3 scud = texture2D(uSky,scudUV).rgb;
  float lee = smoothstep(-.68,.54,d.z);
  clouds = mix(clouds,scud*.82,(.12+.39*lee)*smoothstep(.035,.159,h));
  float y = dot(clouds, vec3(.26,.55,.19));
  vec3 base = mix(clouds, vec3(y), .68) * vec3(.67,.824,1.00);
  vec3 color = base*base*(.32 + y*y*.93) + vec3(.0014,.0031,.0063);
  float opening = glint(d,uLight,28.);
  color += (.001+.045*opening)*vec3(.63,.77,1.);
  // The opposite horizon has no direct skylight. Expose the lower cloud
  // banks separately and let wind shear their rain curtains into the mist.
  float away = 1.-smoothstep(.16,.88,dot(d,uLight));
  vec2 bankUV = vec2(.547+.19*d.x-.227*d.z,.104+lift);
  bankUV += .047*vec2(sin(.074*uTime+a*2.+lift*5.),sin(a*6.+uTime*.052));
  float cloud = texture2D(uSky,bankUV).g;
  float billow = smoothstep(.088,.463,cloud*.79+scud.b*.21);
  float curtain = texture2D(uSky,vec2(.51+.37*sin(a+.59+.009*uTime)+.12*h,.042+.212*lift)).g;
  float downpour = smoothstep(.078,.252,curtain)*exp(-34.*sq(h-.06));
  color += vec3(.028,.042,.067)*away*billow*(.69+.31*scud.b);
  color += vec3(.01,.017,.022)*downpour*(.36+.64*away);
  float source = glint(d,uBolt,34.);
  float core = glint(d,uBolt,992.);
  color += whiteFlash * uFlash * ((.024+source*.43) * (.108+1.06*y) + .71*core);
  if (uVortex > .001) {
    // Bruised, red-lit underside, the flashes bleeding red through the deck,
    // and the eye a black hole overhead.
    color = mix(color, color * vec3(.62, .33, .3) + vec3(.07, .012, .004) * (1. - h), uVortex * .8);
    color += vec3(.3, .12, .08) * uFlash * uVortex * (1. - h);
    color *= 1. - uVortex * .9 * smoothstep(.55, .97, h);
  }
  color = mix(mist(d), color, smoothstep(-.042,.111+.036*away,d.y+.019*(downpour-.5)));
  if (uClear > 0.) {
    // Clear sky with the sun disc; the storm clouds fade out underneath.
    vec3 sky = clearSky(d);
    float disc = smoothstep(.9994, .9998, dot(d, uLight));
    sky += uSunColor * disc * 6.;
    sky += stars(d);
    sky = cumulus(sky, d);
    sky = mix(mist(d), sky, smoothstep(-.03, .08, d.y));
    color = mix(color, sky, uClear);
  }
  gl_FragColor = vec4(color+beamMist(d,1600.),1.);
}

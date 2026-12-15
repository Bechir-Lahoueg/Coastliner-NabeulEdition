varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;

// Built structures share the terrain's light: an overcast dome, a weak sun
// through the break in the clouds, lightning and the searchlight, then the
// same air. Walls facing away from the light are darker; roofs take the dome.
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 dome = mix(vec3(.036, .06, .096) * 2.6, uAmbient, uClear);
  float sun = sat(dot(n, uLight));
  vec3 light = dome * (.5 + .5 * n.y) + mix(vec3(.17, .18, .19), uSunColor, uClear) * sun;
  light += whiteFlash * uFlash * (.25 + .75 * sat(dot(n, normalize(uBolt))));
  vec3 color = vColor * light;
  color += searchColor * searchlight(vPos) * vColor * .7;
  vec3 toEye = cameraPosition - vPos;
  float dist = length(toEye);
  gl_FragColor = vec4(air(color, -toEye / dist, dist), 1.);
}

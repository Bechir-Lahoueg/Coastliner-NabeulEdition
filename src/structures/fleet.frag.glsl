uniform sampler2D uSteel;
varying vec3 vTint, vFinish, vNormal, vWorld, vLocal;

// Painted and weathered surfaces of the moored boats: the same finish model
// as the player's hull without its deck floods and shadow maps.
vec3 coat(vec3 n, vec3 v, vec3 l, vec3 base, vec3 f0, float rough) {
  vec3 h = normalize(l+v);
  float nl = sat(dot(n,l));
  float nv = max(.02,dot(v,n));
  float nh = sat(dot(n,h));
  float a2 = sq(rough*rough);
  float D = a2 / (3.14159 * sq((nh*a2-nh)*nh+1.0) + .000002);
  float gv = nl*sqrt(nv*nv*(1.-a2)+a2);
  float gl = nv*sqrt(nl*nl*(1.-a2)+a2);
  vec3 F = mix(f0,vec3(1.),fifth(1.-sat(dot(h,l))));
  vec3 spec = F*(.5*D)/(gv+gl+.0001);
  return (base * .66 + spec / (1. + spec*.46)) * nl;
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 axis = abs(n);
  vec2 uv = axis.x>axis.z ? vLocal.zy : vLocal.xy;
  if (axis.y>.67) uv = vLocal.xz;
  float patina = texture2D(uSteel,uv*.355).r;
  float bead = texture2D(uSteel,uv*1.33).r;
  float weathering = sat((.69-patina)*6. + (.64-bead)*1.6);
  float rough = clamp(vFinish.x*.77 + weathering*.2 + (bead-.62)*.43, .145,.91);
  float metal = vFinish.y;
  bool glass = vFinish.z < -.001;
  vec3 view = normalize(cameraPosition-vWorld);
  float edge = fifth(1.-sat(dot(n,view)));
  vec3 base = vTint * (.39 + patina*1.12)*(1.-weathering*.6);
  base += vec3(.093,.051,.022)*smoothstep(.58,1.,weathering)*(.38+.45*metal);
  if (glass) { base = vec3(.02,.025,.03); metal = 0.; rough = .12; }
  vec3 f0 = mix(vec3(.045),base*.77,metal);
  if (glass) f0 = vec3(.06);
  vec3 diff = base*(1.-metal*.76);
  vec3 reflectRay = reflect(-view,n);
  vec3 env = vec3(.014,.024,.043) + smoothstep(-.23,.55,reflectRay.y) * vec3(.118,.167,.216);
  env += vec3(.071,.138,.204)*exp(-16.*sq(reflectRay.y-.09))*(.55+metal);
  env += glint(reflectRay,uLight,10.)*vec3(.44,.54,.68);
  float ambient = .2+.8*sat(n.y*.52+.52);
  ambient *= mix(.45,1.,smoothstep(-.5,1.2,vLocal.y));
  vec3 color = diff*vec3(.272,.361,.494)*ambient;
  color += env*mix(f0,vec3(.91),edge)*(1.-rough*.44);
  color += vec3(.84,1.,1.33)*coat(n,view,uLight,diff,f0,max(rough,.33))*.75;
  if (uClear > 0.) {
    vec3 dayAmbient = diff*uAmbient*ambient*1.6;
    vec3 daySun = uSunColor*(diff*sat(dot(n,uLight))*.9 + 1.1*coat(n,view,uLight,diff,f0,max(rough,.3)));
    vec3 dayEnv = clearSky(vec3(reflectRay.x,max(reflectRay.y,.02),reflectRay.z))*mix(f0,vec3(.91),edge)*(1.-rough*.44);
    color = mix(color, dayAmbient + daySun + dayEnv, uClear);
  }
  color += uFlash * whiteFlash * (diff*ambient*.65 + 1.95*coat(n,view,uBolt,diff,f0,max(rough,.25)) + env*.28);
  vec3 src = normalize(uSearch-vWorld);
  color += searchColor * (2.21*searchlight(vWorld)) * coat(n,view,src,diff,f0,rough);
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  gl_FragColor = vec4(air(color, -toEye/dist, dist), 1.);
}

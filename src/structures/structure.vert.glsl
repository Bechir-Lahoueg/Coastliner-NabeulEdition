attribute vec3 color;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;
void main() {
  vPos = (modelMatrix * vec4(position, 1.)).xyz;
  vNormal = mat3(modelMatrix) * normal;
  vColor = color;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}

export const SKY_VERT = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

export const SKY_FRAG = `
precision highp float;
uniform float u_time, u_dpr, u_horizon, u_open;
uniform vec2 u_size;
uniform vec3 u_glow;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// A stage light: a soft cone from a point on the horizon, swinging slowly.
float beam(vec2 p, float x, float a) {
  vec2 d = p - vec2(x, 0.0);
  float r = length(d);
  float off = atan(d.x, d.y) - a;
  return exp(-off * off * 170.0) * exp(-r * 1.5) * smoothstep(0.0, 0.08, d.y);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x / u_dpr, u_size.y - gl_FragCoord.y / u_dpr);
  float unit = min(u_size.x, 620.0);
  vec2 p = vec2((px.x - u_size.x * 0.5) / unit, (u_horizon - px.y) / unit);
  float up = max(p.y, 0.0), down = max(-p.y, 0.0);
  vec3 c = mix(vec3(0.050, 0.052, 0.125), vec3(0.016, 0.018, 0.052), smoothstep(0.0, 1.1, up + down * 1.4));
  float haze = 0.6 + 0.8 * noise(vec2(p.x * 2.2 + u_time * 0.05, p.y * 3.5 - u_time * 0.03));
  float fall = exp(-up * 4.6) * step(0.0, p.y) + exp(-down * 7.5) * step(p.y, 0.0);
  c += u_glow * fall * haze * 0.36 * mix(0.35, 1.0, u_open);
  float b = beam(p, -0.42, -0.34 + 0.2 * sin(u_time * 0.31)) + beam(p, 0.42, 0.34 + 0.2 * sin(u_time * 0.27 + 1.0))
          + 0.8 * beam(p, -0.16, -0.1 + 0.16 * sin(u_time * 0.23 + 2.0)) + 0.8 * beam(p, 0.16, 0.1 + 0.16 * sin(u_time * 0.35 + 4.0));
  c += mix(u_glow, vec3(1.0, 0.93, 0.82), 0.35) * b * haze * 0.34 * u_open;
  vec2 cell = floor(px / 26.0);
  float s = hash(cell);
  vec2 at = (cell + 0.2 + 0.6 * vec2(hash(cell + 9.0), hash(cell + 17.0))) * 26.0;
  c += vec3(0.8, 0.85, 1.0) * step(0.8, s) * smoothstep(1.1, 0.2, distance(px, at)) * smoothstep(0.25, 0.9, up) * (0.3 + 0.25 * sin(u_time * 1.3 + s * 90.0));
  c += (hash(px + fract(u_time)) - 0.5) / 160.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export const LIGHT_VERT = `
precision highp float;
attribute vec3 a_at;
attribute vec3 a_color;
uniform vec2 u_size;
uniform float u_dpr;
varying vec3 v_color;
varying float v_core;
void main() {
  gl_Position = vec4(a_at.x / u_size.x * 2.0 - 1.0, 1.0 - a_at.y / u_size.y * 2.0, 0.0, 1.0);
  float d = a_at.z * 7.0 + 2.0;
  gl_PointSize = d * u_dpr;
  v_core = a_at.z / d;
  v_color = a_color;
}`;

/** A hot white core inside a halo of its own colour. Added to what is behind, as light is. */
export const LIGHT_FRAG = `
precision highp float;
varying vec3 v_color;
varying float v_core;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float core = 1.0 - smoothstep(v_core * 0.62, v_core * 1.05, r);
  float halo = pow(max(0.0, 1.0 - r * 2.0), 3.0) * 0.34;
  float hot = 1.0 - smoothstep(0.0, v_core * 0.8, r);
  gl_FragColor = vec4(v_color * (core + halo) + hot * 0.1 * dot(v_color, vec3(0.33)), 0.0);
}`;

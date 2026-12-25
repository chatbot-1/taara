import { hexToRgb, type RGB } from '@taara/core';
import type { Light, Post } from './figures';
import { MOODS, type MoodKey } from './moods';
import { LIGHT_FRAG, LIGHT_VERT, SKY_FRAG, SKY_VERT } from './shaders';
import { sky } from './store';

type GL = WebGLRenderingContext;
const GLOW = Object.fromEntries(Object.entries(MOODS).map(([k, v]) => [k, hexToRgb(v.glow)])) as Record<MoodKey, RGB>;
/** Per light: x, y, size, r, g, b. */
const STRIDE = 6;
/** Share of the open region that is sky; the crowd stands in the rest. */
const SKY = 0.74;

function build(gl: GL, vert: string, frag: string) {
  const program = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Sky shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Sky program: ${gl.getProgramInfoLog(program)}`);
  const u = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    u: (name: string) => {
      if (!u.has(name)) u.set(name, gl.getUniformLocation(program, name));
      return u.get(name)!;
    },
  };
}
const rand = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };

export class SkyRenderer {
  private back; private lights; private quad; private buf;
  private n = 0;
  private w = 1; private h = 1; private dpr = 1;
  private last = 0;
  private state = new Float32Array(0);
  private homes: { u: number; p: number; seed: number }[] = [];
  private posts: (Post | null)[] = [];
  private formed = '';
  private formedAt = 0;
  private horizon = 0;
  private open = 1;
  private out = new Float32Array(4);
  private light: Light = { post: null, spot: { x: 0, y: 0 }, seed: 0, t: 0 };

  constructor(private gl: GL) {
    this.back = build(gl, SKY_VERT, SKY_FRAG);
    this.lights = build(gl, LIGHT_VERT, LIGHT_FRAG);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.buf = gl.createBuffer()!;
  }

  resize(w: number, h: number, dpr: number): void {
    if (w < 1 || h < 1 || (w === this.w && h === this.h && dpr === this.dpr)) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.formed = '';
    const n = w >= 900 ? 2600 : 1500;
    if (n === this.n) return;
    this.n = n;
    // Sorted left to right, so lights rise almost straight up into a formation.
    this.homes = Array.from({ length: n }, (_, i) => ({ u: rand(i + 1), p: rand(i + 7001), seed: rand(i + 3001) })).sort((a, b) => a.u - b.u);
    this.state = new Float32Array(n * STRIDE);
    for (let i = 0; i < n; i++) { this.state[i * STRIDE] = this.homes[i]!.u * w; this.state[i * STRIDE + 1] = h * 0.7; }
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, this.state, this.gl.DYNAMIC_DRAW);
  }

  private formUp(): void {
    const { figure, region: r } = sky.scene;
    const id = `${figure.key()}|${figure.crowd}|${Math.round(r.w)}x${Math.round(r.h)}`;
    if (id === this.formed) return;
    this.formed = id;
    this.formedAt = performance.now();
    this.posts = new Array<Post | null>(this.n).fill(null);
    const posts = figure.form(r.w, figure.crowd ? r.h * SKY : r.h, Math.floor(this.n * (figure.crowd ? 0.62 : 1)));
    posts.sort((a, b) => a.x - b.x);
    // Spread the call-up evenly, so the crowd thins out instead of losing one side.
    posts.forEach((p, i) => { this.posts[Math.floor(((i + 0.5) * this.n) / posts.length)] = p; });
  }

  frame(now: number): void {
    const { gl, state, light, out, n } = this;
    const dt = Math.min(60, now - this.last || 16);
    this.last = now;
    gl.viewport(0, 0, Math.round(this.w * this.dpr), Math.round(this.h * this.dpr));
    const flood = sky.flood?.();
    if (flood) {
      gl.clearColor(flood[0], flood[1], flood[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    this.formUp();
    const { figure, region: r, mood } = sky.scene;
    const { still } = sky;
    const t = still ? 900 : now;
    const angle = Math.sin(t * 0.00055) * figure.turn;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const skyH = r.h * SKY;
    const ground = r.y + skyH + 12;
    const aimHorizon = figure.crowd ? ground : r.y + r.h;
    const settle = still ? 1 : 1 - Math.exp(-dt / 260);
    this.horizon = this.horizon ? this.horizon + (aimHorizon - this.horizon) * settle : aimHorizon;
    this.open += ((figure.crowd ? 1 : 0) - this.open) * settle;
    const ripples = still ? [] : sky.ripples.filter((q) => now - q.at < 1100);
    const kLight = 1 - Math.exp(-dt / (figure.quick ? 22 : 50));
    light.t = t;
    figure.tick?.(now);
    // Let a new formation gather first; then keep up with the sound.
    const quick = !!figure.quick && performance.now() - this.formedAt > 1100;
    const kQuick = 1 - Math.exp(-dt / 16);

    for (let i = 0; i < n; i++) {
      const home = this.homes[i]!;
      const post = this.posts[i]!;
      let x: number, y: number, fade = 1;
      if (post) {
        const push = still ? 1 : figure.push?.(post) ?? 1;
        const dx = (post.x - r.w / 2) * push;
        const depth = 1 / (1 - ((post.z * cos - dx * sin) / Math.max(r.w, 1)) * 0.7);
        x = r.x + r.w / 2 + (r.shift ?? 0) + (dx * cos + post.z * sin) * depth;
        y = r.y + skyH * 0.5 + (figure.crowd ? (post.y - skyH / 2) * push * depth : post.y - skyH * 0.5);
        if (figure.turn > 0.3) fade = Math.min(1.2, 0.4 + depth ** 3 * 0.6);
      } else {
        // Rows crowd together towards the horizon and curl up at the sides, like a stand.
        const p = home.p ** 1.5;
        const c = home.u - 0.5;
        const spread = 1.05 + p * 0.5;
        x = r.x + r.w / 2 + c * r.w * spread + (still ? 0 : Math.sin(t * 0.0011 + home.seed * 6.3) * (0.6 + p * 3));
        y = ground + p * (r.h * (1 - SKY) + 26) - c * c * 34 * (1 - p) + (still ? 0 : Math.cos(t * 0.0014 + home.seed * 9) * p * 2);
        // Let the near rows sink into the dark, where the words are.
        fade = Math.min(1, Math.max(0, (r.y + r.h + 22 - y) / 46));
      }
      light.post = post;
      light.seed = home.seed;
      light.spot.x = home.u;
      light.spot.y = home.p;
      figure.paint(light, out);
      let size = out[0]!, boost = fade;
      for (const q of ripples) {
        const d = Math.hypot(x - q.x, y - q.y) - (now - q.at) * 0.55;
        const k = Math.exp((-d * d) / 1400) * (1 - (now - q.at) / 1100);
        size += k * 2.2;
        boost += k * 0.7;
      }
      const o = i * STRIDE;
      // Everyone flies at their own pace, so a formation gathers rather than snaps.
      const kMove = still ? 1 : quick && post ? kQuick : 1 - Math.exp(-dt / (figure.brisk ? 45 + home.seed * 55 : 90 + home.seed * 170));
      state[o] = state[o]! + (x - state[o]!) * kMove;
      state[o + 1] = state[o + 1]! + (y - state[o + 1]!) * kMove;
      state[o + 2] = state[o + 2]! + ((boost > 0.01 ? size : 0) - state[o + 2]!) * kLight;
      for (let c = 0; c < 3; c++) state[o + 3 + c] = state[o + 3 + c]! + (out[c + 1]! * boost - state[o + 3 + c]!) * kLight;
    }

    const f = still ? 1 : Math.min(1, (now - sky.changedAt) / 900);
    const a = GLOW[sky.previousMood], b = GLOW[mood];
    gl.disable(gl.BLEND);
    gl.useProgram(this.back.program);
    const u = this.back.u;
    gl.uniform1f(u('u_time'), still ? 4 : (now / 1000) % 3600);
    gl.uniform1f(u('u_dpr'), this.dpr);
    gl.uniform1f(u('u_horizon'), this.horizon);
    gl.uniform1f(u('u_open'), this.open);
    gl.uniform2f(u('u_size'), this.w, this.h);
    gl.uniform3f(u('u_glow'), a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    const pos = gl.getAttribLocation(this.back.program, 'a_pos');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(pos);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.lights.program);
    gl.uniform2f(this.lights.u('u_size'), this.w, this.h);
    gl.uniform1f(this.lights.u('u_dpr'), this.dpr);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, state);
    const at = gl.getAttribLocation(this.lights.program, 'a_at');
    const color = gl.getAttribLocation(this.lights.program, 'a_color');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, STRIDE * 4, 0);
    gl.enableVertexAttribArray(color);
    gl.vertexAttribPointer(color, 3, gl.FLOAT, false, STRIDE * 4, 12);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.disableVertexAttribArray(at);
    gl.disableVertexAttribArray(color);
  }
}

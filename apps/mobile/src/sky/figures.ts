import { LIGHT_RGB, beatMs, cueColor, hexToRgb, safePeriod, type Design, type LightKey, type Look, type RGB, type Spot } from '@taara/core';
import { GLYPHS, GLYPH_ROWS } from './glyphs';

/** One light's place in a formation, in px from the region's top left. z is depth, towards the viewer. */
export interface Post { x: number; y: number; z: number; /** Free for the figure to use. */ tag: number; u: number; v: number }
export interface Light { post: Post | null; /** Place in the crowd, 0-1 each way. */ spot: Spot; seed: number; t: number }

export interface Figure {
  /** When this changes the lights fly to a new formation. */
  key: () => string;
  /** At most `max` posts for a region of this size. */
  form: (w: number, h: number, max: number) => Post[];
  /** Writes [core size in px, r, g, b]. */
  paint: (l: Light, out: Float32Array) => void;
  /** Whether the crowd stands under the formation. */
  crowd: boolean;
  /** Lights fly faster in formations that must be ready within a second. */
  brisk?: boolean;
  /** Moves with sound: once formed, lights follow at once instead of drifting. */
  quick?: boolean;
  /** Called once a frame, before any light. */
  tick?: (t: number) => void;
  /** Pushes a light out from the middle of the formation; 1 leaves it in place. */
  push?: (p: Post) => number;
  /** How far the formation turns from side to side, in radians. */
  turn: number;
}

const WARM = hexToRgb('#FFF1D6');
const GOLD = hexToRgb('#FFC23D');
const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const set = (o: Float32Array, s: number, c: RGB, k = 1) => { o[0] = s; o[1] = c[0] * k; o[2] = c[1] * k; o[3] = c[2] * k; };
const tmp: RGB = [0, 0, 0];

/** The crowd at rest: phones held up, with a slow wave of colour running through them. */
const IDLE: Look = { effect: 'wave', a: 'haldi', b: 'rani' };
function crowdLight(l: Light, o: Float32Array, look = IDLE): void {
  cueColor(look, l.t, 60, l.spot, false, tmp);
  const near = l.spot.y;
  const flicker = 0.75 + 0.25 * Math.sin(l.t * 0.002 + l.seed * TAU * 3);
  set(o, (0.9 + near * 2.6) * flicker, tmp, 0.35 + 0.65 * near);
}

export const plain: Figure = { key: () => 'plain', form: () => [], paint: crowdLight, crowd: true, turn: 0 };

/** Distance to a five-pointed star with softly rounded tips; negative inside. R is the reach of the tips. */
function starDistance(x: number, y: number, R: number): number {
  const round = R * 0.13;
  const r = R - round;
  const seg = TAU / 5;
  // Fold the plane onto half of one point, then measure to its single edge.
  let a = Math.atan2(x, -y);
  a = Math.abs(a - seg * Math.round(a / seg));
  const l = Math.hypot(x, y);
  const px = l * Math.cos(a), py = l * Math.sin(a);
  const inner = r * 0.52;
  const ex = inner * Math.cos(seg / 2) - r, ey = inner * Math.sin(seg / 2);
  const qx = px - r;
  const f = clamp01((qx * ex + py * ey) / (ex * ex + ey * ey));
  const d = Math.hypot(qx - ex * f, py - ey * f);
  const inside = ex * py - ey * qx < 0 ? 1 : -1;
  return (inside > 0 ? d : -d) - round;
}

/** Distance to a heart of about the same reach as the star. */
function heartDistance(x: number, y: number, R: number): number {
  const S = R * 1.62;
  const px = Math.abs(x) / S, py = 0.54 - y / S;
  if (px + py > 1) return (Math.hypot(px - 0.25, py - 0.75) - Math.SQRT2 / 4) * S;
  const k = 0.5 * Math.max(px + py, 0);
  return Math.min(Math.hypot(px, py - 1), Math.hypot(px - k, py - k)) * Math.sign(px - py) * S;
}
const discDistance = (x: number, y: number, R: number) => Math.hypot(x, y) - R * 0.82;

/** Shapes given as a reach for every direction. */
const polar = (reach: (a: number) => number) => (x: number, y: number, R: number) => (Math.hypot(x, y) - R * reach(Math.atan2(x, -y))) * 0.75;
const SHAPES: Record<Design, typeof starDistance> = {
  star: starDistance,
  heart: heartDistance,
  planet: discDistance,
  flower: polar((a) => 0.66 + 0.27 * Math.cos(6 * a)),
  diamond: (x, y, R) => (Math.abs(x) / 0.78 + Math.abs(y) - R * 0.98) * 0.6,
  sun: polar((a) => 0.74 + 0.17 * Math.abs(Math.cos(6 * a)) ** 3),
};
/** Walks out from the middle to the edge of a shape. */
function reachOf(distance: typeof starDistance, a: number, R: number): number {
  let lo = 0, hi = R * 1.05;
  for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (distance(Math.sin(a) * m, -Math.cos(a) * m, R) < 0) lo = m; else hi = m; }
  return lo;
}
/** The outline of a design as an SVG path, in a square of the given size. */
export function designPath(design: Design, size: number): string {
  const R = size * 0.46;
  return Array.from({ length: 120 }, (_, i) => {
    const a = (i / 120) * TAU, r = reachOf(SHAPES[design], a, R);
    return `${i ? 'L' : 'M'}${(size / 2 + Math.sin(a) * r).toFixed(1)} ${(size / 2 - Math.cos(a) * r).toFixed(1)}`;
  }).join('') + 'Z';
}

const ORBIT = 150;
/** From the bottom, 0, up either side to the top, 1. */
const around = (x: number, y: number) => Math.abs(Math.atan2(x, y)) / Math.PI;
/** tag 0 fill, 1 rim, 2 the light circling it. u is distance from the middle; v is the place on the orbit, 0-1, or `around`. */
function solidPosts(distance: typeof starDistance, w: number, h: number, max: number): Post[] {
  const R = Math.min(w * 0.37, h * 0.47);
  const cx = w / 2, cy = h / 2 + R * 0.05;
  const posts: Post[] = [];
  const add = (x: number, y: number, z: number, tag: number, v = 0) => posts.push({ x: cx + x, y: cy + y, z, tag, u: Math.hypot(x, y) / R, v });

  // The orbit: a tilted circle, nearer in front and smaller behind.
  const reach = Math.min(R * 1.34, w * 0.47);
  for (let i = 0; i < ORBIT; i++) {
    const a = (i / ORBIT) * TAU;
    const x = Math.cos(a) * reach, y = Math.sin(a) * reach * 0.24;
    const tx = x * 0.94 + y * 0.34, ty = y * 0.94 - x * 0.34;
    // Behind the star it is hidden, as it would be.
    if (Math.sin(a) < 0 && distance(tx, ty, R) < 3) continue;
    add(tx, ty, Math.sin(a) * reach * 0.5, 2, i / ORBIT);
  }

  // The rim: walk out along each ray to the edge, keeping lights evenly apart.
  const gap = Math.max(4.4, R / 27);
  let lx = Infinity, ly = Infinity;
  for (let i = 0; i < 2400; i++) {
    const a = (i / 2400) * TAU;
    const lo = reachOf(distance, a, R);
    const x = Math.sin(a) * lo, y = -Math.cos(a) * lo;
    if (Math.hypot(x - lx, y - ly) >= gap) { add(x, y, 0, 1, around(x, y)); lx = x; ly = y; }
  }

  // The fill grows from the middle like the seeds of a sunflower, and swells towards the viewer.
  const golden = Math.PI * (3 - Math.sqrt(5));
  const room = max - posts.length;
  for (let step = gap * 0.62; ; step *= 1.05) {
    const fill: Post[] = [];
    for (let i = 0; ; i++) {
      const r = step * Math.sqrt(i + 0.5);
      if (r > R) break;
      const x = Math.cos(i * golden) * r, y = Math.sin(i * golden) * r;
      const d = distance(x, y, R);
      if (d < -gap * 0.75) fill.push({ x: cx + x, y: cy + y, z: Math.sqrt(-d * R) * 0.42, tag: 0, u: r / R, v: around(x, y) });
    }
    if (fill.length <= room) return [...posts, ...fill];
  }
}

const HEART = hexToRgb('#FFE9B8');
const AMBER = hexToRgb('#FFA62B');
const ROSE = hexToRgb('#FF2E7E');
type Shades = readonly [RGB, RGB, RGB];
const SUNRISE: Shades = [HEART, AMBER, ROSE];
const blend: RGB = [0, 0, 0];
/** Warm white in the middle, through gold, to rose at the tips. */
function starColor(u: number, [core, middle, edge]: Shades): RGB {
  const near = u < 0.42;
  const f = clamp01(near ? u / 0.42 : (u - 0.42) / 0.5);
  const from = near ? core : middle, to = near ? middle : edge;
  for (let i = 0; i < 3; i++) blend[i] = from[i]! + (to[i]! - from[i]!) * f;
  return blend;
}
const star = (swellAt: (l: Light) => number, name = 'star', distance = starDistance, shades = SUNRISE, look = IDLE): Figure => ({
  key: () => name, form: (w, h, max) => solidPosts(distance, w, h, max), crowd: true, turn: 0.34,
  paint: (l, o) => {
    if (!l.post) return crowdLight(l, o, look);
    const { tag, u, v } = l.post;
    if (tag === 2) {
      // A bright head with a long tail, once round every five seconds.
      const behind = (((l.t / 5000 - v) % 1) + 1) % 1;
      const tail = Math.pow(1 - behind, 5);
      return set(o, 1 + 3.4 * tail, HEART, 0.1 + 0.9 * tail);
    }
    const s = swellAt(l);
    const glint = Math.pow(Math.max(0, Math.sin(l.t * 0.0016 + l.seed * TAU * 4)), 24);
    if (tag === 1) return set(o, 2.5 + 0.5 * s, starColor(u * 0.92, shades), 0.85 + 0.15 * s);
    set(o, 1.5 + 0.9 * s + glint * 1.8, starColor(u, shades), 0.42 + 0.45 * s + glint * 0.5);
  },
});

const outwards = (l: Light) => 0.5 + 0.5 * Math.cos(l.post!.u * 5 - l.t * 0.002);
/** A heart beats twice, then rests. */
const heartbeat = (l: Light) => { const p = (l.t % 1500) / 1500; return Math.exp(-((p - 0.12) ** 2) * 160) + 0.7 * Math.exp(-((p - 0.36) ** 2) * 160); };
const rings = (l: Light) => 0.5 + 0.5 * Math.cos(l.post!.u * 16 - l.t * 0.003);

export const starFigure = star(outwards);
/** What the front page shows, in turn. The crowd below wears the same colours. */
export const heartFigure = star(heartbeat, 'heart', heartDistance, [hexToRgb('#FFE3EC'), hexToRgb('#FF5C9A'), hexToRgb('#FF1F5A')], { effect: 'ripple', a: 'rani', b: 'jamun' });
export const planetFigure = star(rings, 'planet', discDistance, [hexToRgb('#E4FBFF'), hexToRgb('#27C6F0'), hexToRgb('#4A5BFF')], { effect: 'wave', a: 'firozi', b: 'neel' });

/**
 * The waiting room. Each light starts on its own time; as this phone's clock
 * settles they fall into step, and then breathe with every other phone here.
 */
export function syncFigure(serverNow: () => number, settled: () => number): Figure {
  return star((l) => 0.5 + 0.5 * Math.cos(((serverNow() % 2400) / 2400 + (1 - settled()) * l.seed) * TAU));
}

/** Sound as it is right now, from bass to cymbals, each 0 to 1. */
export type Sound = ArrayLike<number>;
export interface MusicFeed {
  look: () => { design: Design; a: LightKey; b: LightKey };
  sound: () => Sound | null;
  /** Milliseconds since the music's first known beat, and its tempo. */
  beat: () => { ms: number; bpm: number } | null;
}
const WHITE = hexToRgb('#FFF6E8');
const toward = (c: RGB, d: RGB, k: number): RGB => [c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k, c[2] + (d[2] - c[2]) * k];

/**
 * One object that the music moves. The whole of it jumps on the beat, a ring of light runs out from its middle, and
 * its edge is pushed out by the sound itself: bass at the foot, cymbals at the top.
 */
export function musicFigure(feed: MusicFeed): Figure {
  const level = new Float32Array(8);
  let last = 0, punch = 0, ring = 1, loud = 0, bass = 0, design: Design = 'star', shades = SUNRISE, colours = '';
  const at = (v: number) => { const f = clamp01(v) * 7, i = Math.min(6, Math.floor(f)); return level[i]! + (level[i + 1]! - level[i]!) * (f - i); };
  return {
    key: () => `music-${feed.look().design}`, crowd: true, turn: 0.34, quick: true,
    form: (w, h, max) => solidPosts(SHAPES[feed.look().design], w, h * 0.9, max).map((p) => ({ ...p, y: p.y + h * 0.05 })),
    tick: (t) => {
      const dt = Math.min(60, t - last || 16);
      last = t;
      const sound = feed.sound();
      loud = 0;
      for (let i = 0; i < 8; i++) {
        const to = sound?.[i] ?? 0;
        // Up at once, down slowly, as the eye expects of sound.
        level[i] = level[i]! + (to - level[i]!) * (1 - Math.exp(-dt / (to > level[i]! ? 18 : 170)));
        loud += level[i]! / 8;
      }
      bass = Math.max(level[0]!, level[1]!);
      const beat = feed.beat();
      const p = beat ? (((beat.ms / safePeriod(beatMs(beat.bpm))) % 1) + 1) % 1 : 1;
      punch = beat ? (1 - p) ** 3 * (sound ? 0.35 + 0.65 * loud : 1) : 0;
      ring = beat ? p * 1.25 : 2;
      const look = feed.look();
      design = look.design;
      if (colours !== look.a + look.b) {
        colours = look.a + look.b;
        const a = LIGHT_RGB[look.a], b = LIGHT_RGB[look.b];
        shades = [toward(a, WHITE, 0.7), a, b];
      }
    },
    push: (p) => (p.tag === 2 ? 1 + 0.06 * punch : 0.8 + 0.2 * punch + 0.09 * bass + 0.3 * at(p.v) * p.u ** 3 * (design === 'star' ? 0.8 : 1)),
    paint: (l, o) => {
      if (!l.post) {
        // The crowd below jumps on the same beat.
        const c = l.seed < 0.5 ? shades[1] : shades[2];
        return set(o, (0.8 + l.spot.y * 2.4) * (0.7 + 0.8 * punch), c, (0.25 + 0.5 * l.spot.y) * (0.45 + 0.9 * punch + 0.3 * loud));
      }
      const { tag, u, v } = l.post;
      if (tag === 2) {
        const behind = (((l.t / 5000 - v) % 1) + 1) % 1;
        const tail = (1 - behind) ** 5;
        return set(o, 1 + 3.4 * tail, shades[0], 0.1 + 0.9 * tail);
      }
      const hit = Math.exp(-((u - ring) ** 2) * 45) * (1 - ring * 0.6);
      const here = at(tag === 1 ? v : u);
      const glow = 0.22 + 0.55 * here + 0.75 * Math.max(0, hit) + 0.35 * punch;
      set(o, (tag === 1 ? 2 : 1.4) + 1.5 * here + 1.6 * Math.max(0, hit) + 0.7 * punch, starColor(u, shades), Math.min(1.25, glow));
    },
  };
}

/** Posts for short rows of capitals and digits, scaled to fill the region. '_' is an open place. */
function textPosts(rows: string[], w: number, h: number, max: number): Post[] {
  const GAP = 6, ROW_GAP = 9, OPEN = 20;
  const widths = rows.map((r) => [...r].reduce((n, c) => n + (GLYPHS[c]?.[0] ?? OPEN) + GAP, -GAP));
  const total = rows.length * GLYPH_ROWS + (rows.length - 1) * ROW_GAP;
  const k = Math.min((w * 0.86) / Math.max(...widths, 1), (h * 0.94) / total);
  // Fewer, wider-spaced lights until the crowd can spare enough.
  for (let step = Math.max(4.6, (GLYPH_ROWS * k) / 26); ; step *= 1.08) {
    const posts: Post[] = [];
    let y = (h - total * k) / 2;
    rows.forEach((r, i) => {
      let x = (w - widths[i]! * k) / 2;
      for (const c of r) {
        const g = GLYPHS[c];
        const gw = (g?.[0] ?? OPEN) * k, gh = GLYPH_ROWS * k;
        if (!g) for (let px = step / 2; px < gw; px += step) posts.push({ x: x + px, y: y + gh, z: 0, tag: 1, u: 0, v: 0 });
        else for (let py = step / 2; py < gh; py += step) for (let px = step / 2; px < gw; px += step) {
          const cell = g[1][Math.floor((py / gh) * GLYPH_ROWS) * g[0] + Math.floor((px / gw) * g[0])];
          if (cell && parseInt(cell, 16) > 7) posts.push({ x: x + px, y: y + py, z: 0, tag: 0, u: 0, v: 0 });
        }
        x += gw + GAP * k;
      }
      y += (GLYPH_ROWS + ROW_GAP) * k;
    });
    if (posts.length <= max) return posts;
  }
}
export function textFigure(rows: string[], color: RGB = WARM): Figure {
  const id = rows.join('/');
  return {
    key: () => id, crowd: true, turn: 0.16,
    form: (w, h, max) => textPosts(rows, w, h, max),
    paint: (l, o) => {
      if (!l.post) return crowdLight(l, o);
      const shine = 0.82 + 0.18 * Math.sin(l.t * 0.003 + l.post.x * 0.03);
      set(o, l.post.tag ? 1.8 : 2.7, color, l.post.tag ? 0.55 : shine);
    },
  };
}

/** Seats in curved rows facing the stage. tag 1 is the stage itself; u and v are the place in the crowd. */
function seatPosts(w: number, h: number, max: number): Post[] {
  const stage: Post[] = [];
  const bend = Math.min(26, h * 0.1);
  const curve = (u: number) => bend * (1 - 4 * (u - 0.5) ** 2);
  for (let i = 0; i < 44; i++) {
    const u = 0.22 + (0.56 * i) / 43;
    stage.push({ x: u * w, y: 5 + curve(u) * 0.5, z: 0, tag: 1, u, v: 0 });
  }
  const top = 24, bottom = h - bend - 8;
  const step = Math.max(7, Math.sqrt((w * (bottom - top)) / (max - stage.length - 60)) * 1.03);
  const rows = Math.max(2, Math.floor((bottom - top) / step));
  const cols = Math.max(2, Math.floor((w - 16) / step));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const u = (c + 0.5 + (r % 2 ? 0.25 : -0.25)) / cols;
    const v = r / (rows - 1);
    stage.push({ x: 8 + u * (w - 16), y: top + v * (bottom - top) + curve(u), z: 0, tag: 0, u, v });
  }
  return stage.slice(0, max);
}
const seats = { form: seatPosts, crowd: false, turn: 0 } as const;

/** The venue from above: stage at the top, a light for every phone. */
export function venueFigure(spots: () => readonly number[], mine: () => Spot | null): Figure {
  return {
    ...seats, key: () => 'seats',
    paint: (l, o) => {
      const p = l.post;
      if (!p) return set(o, 0, WARM, 0);
      if (p.tag) return set(o, 2.6, WARM);
      const me = mine();
      if (me) {
        const d = Math.hypot((p.u - me.x) * 24, (p.v - me.y) * 24);
        if (d < 0.75) return set(o, 6, GOLD);
        const ring = 2 + ((l.t * 0.0022) % 4);
        if (Math.abs(d - ring) < 0.6) return set(o, 2.4, GOLD, 1.1 - ring / 6);
      }
      const list = spots();
      for (let i = 0; i + 1 < list.length; i += 2) {
        if (Math.abs(p.u - list[i]! / 99) < 0.017 && Math.abs(p.v - list[i + 1]! / 99) < 0.025) {
          return set(o, 4.2 + 0.6 * Math.sin(l.t * 0.004 + l.seed * TAU), WARM);
        }
      }
      set(o, 1.5, WARM, 0.2 + 0.08 * Math.sin(l.t * 0.0015 + l.seed * TAU));
    },
  };
}

const seat = { x: 0, y: 0 };
/** The whole crowd at once: each light is one phone running the real show. */
export function crowdFigure(now: () => { look: Look; ms: number; bpm: number } | null, idle: Figure): Figure {
  let aspect = 1;
  return {
    ...seats, key: () => 'seats',
    form: (w, h, max) => { aspect = h / w; return seatPosts(w, h, max); },
    paint: (l, o) => {
      const n = now();
      if (!n) return idle.paint(l, o);
      const p = l.post;
      if (!p) return set(o, 0, WARM, 0);
      if (p.tag) return set(o, 2.2, WARM, 0.8);
      // Keep pictures in proportion on maps that are not square.
      const picture = n.look.effect === 'heart' || n.look.effect === 'star';
      seat.x = picture && aspect < 1 ? 0.5 + (p.u - 0.5) / aspect : p.u;
      seat.y = picture && aspect > 1 ? 0.5 + (p.v - 0.5) * aspect : p.v;
      cueColor(n.look, n.ms, n.bpm, seat, false, tmp);
      const lum = clamp01(0.4 * tmp[0] + 0.5 * tmp[1] + 0.25 * tmp[2]);
      set(o, 2 + 1.7 * lum, tmp);
    },
  };
}

/** Counts down in lights, then hands over. */
export function countdownFigure(msLeft: () => number, after: Figure): Figure {
  const digits = Array.from({ length: 10 }, (_, i) => textFigure([String(i)], i <= 3 ? GOLD : WARM));
  const now = () => { const left = msLeft(); return left > 0 ? digits[Math.min(9, Math.ceil(left / 1000))]! : after; };
  return {
    key: () => now().key(),
    form: (w, h, max) => now().form(w, h, max),
    paint: (l, o) => now().paint(l, o),
    get crowd() { return now().crowd; },
    get turn() { return now().turn; },
    brisk: true,
  };
}

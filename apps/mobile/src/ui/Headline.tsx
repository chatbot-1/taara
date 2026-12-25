import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, View, type HostInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { sky } from '../sky/store';
import { STRETCH } from './stretch';

const TEXT = 'Make the whole crowd glow';
const ROWS = { 3: ['MAKE THE', 'WHOLE CROWD', 'GLOW'], 4: ['MAKE THE', 'WHOLE', 'CROWD', 'GLOW'] } as const;
/** How far each row is stretched on average: 0 is the narrowest the letters go, 1 the widest. */
const EASE = { 3: [0.5, 0.15, 0.5], 4: [0.2, 0.34, 0.34, 0.5] } as const;
const SPACE = 260;
const GAP = 0.024;
type Count = keyof typeof ROWS;

interface Letter { ops: string; adv: readonly number[]; pts: readonly number[][] }
interface Row { letters: (Letter | null)[]; least: number; give: number; scale: number; y: number }

const layouts = new Map<Count, { rows: Row[]; height: number }>();
/** Every row is exactly as wide as the others, so the narrower the words, the taller they stand. Measured in widths. */
function layout(count: Count) {
  const done = layouts.get(count);
  if (done) return done;
  let y = 0;
  const rows = ROWS[count].map((text, r): Row => {
    const letters = [...text].map((c) => STRETCH[c] ?? null);
    const least = letters.reduce((n, l) => n + (l ? l.adv[0]! : SPACE), 0);
    const give = letters.reduce((n, l) => n + (l ? l.adv[1]! - l.adv[0]! : 0), 0);
    const scale = 1 / (least + give * EASE[count][r]!);
    y += scale * 1000 + (r ? GAP : 0);
    return { letters, least, give, scale, y };
  });
  const made = { rows, height: y };
  layouts.set(count, made);
  return made;
}
export const headlineHeight = (count: Count, width: number) => layout(count).height * width;

function outline({ ops, pts: [thin, wide] }: Letter, t: number, x: number, y: number, k: number): string {
  let d = '', i = 0;
  const point = () => {
    const px = thin![i]! + (wide![i]! - thin![i]!) * t, py = thin![i + 1]! + (wide![i + 1]! - thin![i + 1]!) * t;
    i += 2;
    return `${(x + px * k).toFixed(1)} ${(y - py * k).toFixed(1)}`;
  };
  for (const op of ops) d += op === 'Z' ? 'Z' : op === 'Q' ? `Q${point()} ${point()}` : op + point();
  return d;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Straight to the shape, past React: this happens for every letter in every frame. */
function paint(path: Path | null | undefined, d: string, fill: string) {
  if (!path) return;
  if (Platform.OS !== 'web') { path.setNativeProps({ d, fill }); return; }
  const el = (path as unknown as { elementRef: { current: SVGPathElement | null } }).elementRef.current;
  el?.setAttribute('d', d);
  el?.setAttribute('fill', fill);
}

/** The headline as a crowd: a wave runs through it, and each letter swells and lights up as it passes. */
export function Headline({ width, rows: count, light }: { width: number; rows: Count; light: string }) {
  const { rows, height } = layout(count);
  const focused = useIsFocused();
  const box = useRef<HostInstance>(null);
  const paths = useRef<(Path | null)[]>([]);
  const colour = useRef(channels(light));
  const target = useRef(light);
  target.current = light;

  useEffect(() => {
    // Near the mouse, letters swell towards it.
    const mouse = { x: -1, y: -1, on: 0 };
    let raf = 0, last = 0;
    const draw = (now: number) => {
      const dt = Math.min(60, now - last || 16);
      last = now;
      const goal = channels(target.current);
      colour.current = colour.current.map((v, i) => v + (goal[i]! - v) * (1 - Math.exp(-dt / 500)));
      let n = 0;
      rows.forEach((row, r) => {
        const mean = EASE[count][r]!;
        const reach = Math.min(0.34, mean * 0.85);
        const size = row.letters.length;
        const lift = row.letters.map((_, i) => {
          const at = (i + 0.5) / size;
          // One crest every four seconds, crossing the rows at a slant, then a rest.
          const p = sky.still ? 9 : ((now / 4000) % 1) * 2.3 - 0.4 - r * 0.18 - at;
          const wave = Math.exp(-(p * p) * 26);
          const near = mouse.on ? Math.exp(-((mouse.x - at) ** 2) * 22 - ((mouse.y - (row.y - row.scale * 500)) ** 2) * 30) : 0;
          return Math.max(wave, near);
        });
        // What some letters gain, the rest of the row gives up.
        const taken = row.letters.reduce((s, l, i) => s + (l ? (l.adv[1]! - l.adv[0]!) * lift[i]! : 0), 0) / row.give;
        let x = 0;
        row.letters.forEach((l, i) => {
          if (!l) { x += SPACE * row.scale * width; return; }
          const t = mean + reach * (lift[i]! - taken);
          const k = row.scale * width;
          const [cr, cg, cb] = colour.current.map((v) => Math.round(255 + (v - 255) * Math.min(1, lift[i]! * 1.25)));
          paint(paths.current[n++], outline(l, t, x, row.y * width, k), `rgb(${cr},${cg},${cb})`);
          x += (l.adv[0]! + (l.adv[1]! - l.adv[0]!) * t) * k;
        });
      });
      if (focused && !sky.still) raf = requestAnimationFrame(draw);
    };
    draw(performance.now());
    if (Platform.OS !== 'web') return () => cancelAnimationFrame(raf);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      box.current?.measureInWindow((x, y, w) => {
        mouse.x = (e.clientX - x) / w; mouse.y = (e.clientY - y) / w; mouse.on = 1;
      });
    };
    window.addEventListener('pointermove', move);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', move); };
  }, [rows, count, width, focused]);

  let n = 0;
  return (
    <View ref={box} accessible role="heading" accessibilityLabel={TEXT} style={{ width, height: height * width }}>
      <Svg width={width} height={height * width} style={{ overflow: 'visible' }} aria-hidden>
        {rows.flatMap((row, r) => {
          let x = 0;
          const k = row.scale * width, t = EASE[count][r]!;
          return row.letters.map((l, i) => {
            if (!l) { x += SPACE * k; return null; }
            const at = x, slot = n++;
            x += (l.adv[0]! + (l.adv[1]! - l.adv[0]!) * t) * k;
            return <Path key={`${r}-${i}`} ref={(p) => { paths.current[slot] = p; }} d={outline(l, t, at, row.y * width, k)} fill="#FFFFFF" />;
          });
        })}
      </Svg>
    </View>
  );
}

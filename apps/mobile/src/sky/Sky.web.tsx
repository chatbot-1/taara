import { useEffect, useRef } from 'react';
import { SkyRenderer } from './renderer';
import { sky } from './store';

/** The living sky behind every screen (web). */
export function Sky() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    let raf = 0;
    let renderer: SkyRenderer | null = null;
    const start = () => {
      const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
      renderer = gl ? new SkyRenderer(gl) : null;
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!renderer || !w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      sky.size = { w, h };
      renderer.resize(w, h, dpr);
      renderer.frame(performance.now());
    };
    const lost = (e: Event) => { e.preventDefault(); renderer = null; };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', start);
    start();
    loop();
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', start);
    };
  }, []);
  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', background: '#0A0B1C' }}
    />
  );
}

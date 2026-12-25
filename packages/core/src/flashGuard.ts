import type { RGB } from './color';

const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const luminance = (c: RGB) => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);

/** WCAG counts a change of a tenth of full brightness as half a flash. */
const STEP = 0.1;
const MAX_PER_SECOND = 3;

/**
 * The last word on what a screen shows. Each effect is safe alone, but a change
 * of part or a live tap can squeeze in an extra flash. When a fourth would start
 * within one second, the screen holds its colour until that second has passed.
 */
export class FlashGuard {
  private rises: number[] = [];
  private rising = false;
  private edge = 1;
  private shown: RGB = [0, 0, 0];

  apply(c: RGB, now: number): RGB {
    const l = luminance(c);
    if (this.rising) {
      this.edge = Math.max(this.edge, l);
      if (this.edge - l >= STEP) { this.rising = false; this.edge = l; }
    } else {
      this.edge = Math.min(this.edge, l);
      if (l - this.edge >= STEP) {
        this.rises = this.rises.filter((t) => now - t < 1000);
        if (this.rises.length >= MAX_PER_SECOND) return this.shown;
        this.rises.push(now);
        this.rising = true;
        this.edge = l;
      }
    }
    this.shown[0] = c[0]; this.shown[1] = c[1]; this.shown[2] = c[2];
    return this.shown;
  }
}

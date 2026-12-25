import { MIN_FLASH_MS, beatMs, mixAt, type Cue } from './effects';
import type { Spot } from './effects';

/**
 * Turns a smooth effect into a flashlight's plain on and off. Two thresholds
 * stop it chattering, and it never comes on twice within MIN_FLASH_MS, even
 * when a cue changes, so it stays under three flashes a second.
 */
export class TorchGate {
  private lit = false;
  private litAt = -Infinity;

  next(look: Pick<Cue, 'effect'> | null, ms: number, bpm: number, spot: Spot, now: number): boolean {
    const m = look ? mixAt(look.effect, ms, beatMs(bpm), spot) : 0;
    if (this.lit) {
      if (m < 0.3) this.lit = false;
    } else if (m > 0.5 && now - this.litAt >= MIN_FLASH_MS) {
      this.lit = true;
      this.litAt = now;
    }
    return this.lit;
  }
}

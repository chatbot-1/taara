import type { RGB } from '@taara/core';
import { plain, type Figure } from './figures';
import type { MoodKey } from './moods';

/** `shift` moves a formation sideways while the crowd stays put. */
export interface Rect { x: number; y: number; w: number; h: number; shift?: number }
export interface Scene { mood: MoodKey; figure: Figure; region: Rect }
export interface Ripple { x: number; y: number; at: number }

/**
 * What the sky shows. Screens write here and the renderer reads it every
 * frame, so no light ever waits for React.
 */
class SkyStore {
  scene: Scene = { mood: 'home', figure: plain, region: { x: 0, y: 0, w: 1, h: 1 } };
  previousMood: MoodKey = 'home';
  changedAt = -1e9;
  ripples: Ripple[] = [];
  size = { w: 1, h: 1 };
  still = false;
  /** Returns a colour to fill the whole screen with, or null to show the sky. */
  flood: (() => RGB | null) | null = null;

  touch(x: number, y: number): void {
    this.ripples = [...this.ripples.slice(-3), { x, y, at: performance.now() }];
  }
  show(scene: Scene): void {
    this.previousMood = this.scene.mood;
    this.scene = scene;
    this.changedAt = performance.now();
  }
  patch(part: Partial<Omit<Scene, 'mood'>>): void { this.scene = { ...this.scene, ...part }; }
}
export const sky = new SkyStore();

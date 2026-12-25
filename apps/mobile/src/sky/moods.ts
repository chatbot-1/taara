/**
 * The same night everywhere; only the glow on the horizon changes.
 * `deep` is a raised surface, `go` the main button, `slab` a chosen or lit surface and `ink` the words on both.
 */
const night = { base: '#0A0B1C', deep: '#1B1D3A', text: '#FFFFFF', soft: '#C6C9EE', slab: '#FFFFFF', ink: '#0A0B1C', go: '#FF5CB0' } as const;
export const MOODS = {
  home: { ...night, glow: '#7A2BFF' },
  join: { ...night, glow: '#2E7BFF' },
  wait: { ...night, glow: '#FF2E7E' },
  host: { ...night, glow: '#00B3A1' },
  alert: { ...night, glow: '#FF3D5E' },
  finale: { ...night, glow: '#C23DFF' },
} as const;
export type MoodKey = keyof typeof MOODS;

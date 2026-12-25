/**
 * The same night everywhere; only the glow on the horizon changes.
 * `deep` is a raised surface, `go` the main button, `slab` a chosen or lit surface and `ink` the words on both.
 */
const night = { base: '#0A0B1C', deep: '#1B1D3A', text: '#FFF6E8', soft: '#B9BAD3', slab: '#FFF6E8', ink: '#0A0B1C', go: '#FFC24A' } as const;
export const MOODS = {
  home: { ...night, glow: '#FF5A2E' },
  join: { ...night, glow: '#2E7BFF' },
  wait: { ...night, glow: '#FF2E7E' },
  host: { ...night, glow: '#00B3A1' },
  alert: { ...night, glow: '#FF8A1F' },
  finale: { ...night, glow: '#FFB81F' },
} as const;
export type MoodKey = keyof typeof MOODS;

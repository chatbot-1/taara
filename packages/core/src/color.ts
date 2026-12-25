export type RGB = [number, number, number];

/** Light a phone can throw. Keys travel over the wire; hex values never do. */
export const LIGHTS = {
  rani: { name: 'Rani pink', hex: '#FF1F7A' },
  kesari: { name: 'Saffron', hex: '#FF6A00' },
  haldi: { name: 'Haldi yellow', hex: '#FFC400' },
  mehndi: { name: 'Mehndi green', hex: '#00B86B' },
  firozi: { name: 'Turquoise', hex: '#00B4D8' },
  neel: { name: 'Indigo', hex: '#2F4BFF' },
  jamun: { name: 'Jamun purple', hex: '#8A2BFF' },
  kora: { name: 'Undyed white', hex: '#FFF3DC' },
  raat: { name: 'Dark', hex: '#0A0410' },
} as const;

export type LightKey = keyof typeof LIGHTS;
export const LIGHT_KEYS = Object.keys(LIGHTS) as [LightKey, ...LightKey[]];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const LIGHT_RGB = Object.fromEntries(
  LIGHT_KEYS.map((k) => [k, hexToRgb(LIGHTS[k].hex)]),
) as Record<LightKey, RGB>;

/** Jersey / helmet / bike colours. Index is what travels in the lobby. */
export const RIDER_COLORS = [
  { name: 'Red', hex: 0xff4b4b, trim: 0xffffff },
  { name: 'Blue', hex: 0x2f86ff, trim: 0xffe14d },
  { name: 'Yellow', hex: 0xffc91f, trim: 0x2a2738 },
  { name: 'Green', hex: 0x22b868, trim: 0xffffff },
  { name: 'Purple', hex: 0x9b5cff, trim: 0xffe14d },
  { name: 'Orange', hex: 0xff8a1f, trim: 0xffffff },
  { name: 'Pink', hex: 0xff6fb5, trim: 0xffffff },
  { name: 'Teal', hex: 0x15c5c0, trim: 0x2a2738 },
] as const;

export const colorCss = (i: number) =>
  `#${(RIDER_COLORS[i] ?? RIDER_COLORS[0]).hex.toString(16).padStart(6, '0')}`;

// Project and label colours on dark schemes (D-171). The palette is chosen for light pages; a dark
// blue like #35628A almost disappears on a dark surface. In dark mode the apps show a lighter
// variant: the colour mixed with white just until its relative luminance reaches MIN_LUMINANCE,
// which gives at least 3:1 against the darkest surfaces. Light enough colours stay as they are.
// The rule is shared with the Android app through fixtures/rules.json.

export const MIN_LUMINANCE = 0.2;

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function parse(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function relativeLuminance(hex: string): number {
  const rgb = parse(hex);
  if (!rgb) return 0;
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

const toHex = (rgb: number[]) => '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('').toUpperCase();

/** Black or white text on a filled area of this colour, whichever is easier to read (always at least 4.5:1). */
export function textOn(hex: string): '#FFFFFF' | '#000000' {
  const l = relativeLuminance(hex);
  // White stays the first choice while it is readable (WCAG AA), as D-171 has it.
  return 1.05 / (l + 0.05) >= 4.5 ? '#FFFFFF' : '#000000';
}

/** The colour as shown on a dark scheme: lightened towards white in 5 % steps until it is readable. */
export function darkVariant(hex: string): string {
  const rgb = parse(hex);
  if (!rgb) return hex;
  for (let step = 0; step <= 20; step++) {
    const mixed = rgb.map((c) => c + ((255 - c) * step) / 20);
    const out = toHex(mixed);
    if (relativeLuminance(out) >= MIN_LUMINANCE) return step === 0 ? hex : out;
  }
  return '#FFFFFF';
}

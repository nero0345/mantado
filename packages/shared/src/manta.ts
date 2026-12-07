// The manta of the easter egg (D-117). Shape and colour variants live in ../manta/manta.json, which
// the phone app reads as well, so web and Android draw the same animal. This file holds the
// geometry both sides share: flapping, the swaying tail and the paths a gliding manta follows.
import data from '../manta/manta.json' with { type: 'json' };

export type MantaPoint = [number, number];

export interface MantaLayer {
  /** tail, body (the outline), path, circle, poly, or clip (children cut to the outline). */
  t: 'tail' | 'body' | 'path' | 'circle' | 'poly' | 'clip';
  d?: string;
  c?: number[];
  r?: number;
  p?: number[][];
  fill?: string;
  stroke?: string;
  w?: number;
  opacity?: number;
  cap?: string;
  /** Also drawn mirrored on the other side of the middle line. */
  mirror?: boolean;
  layers?: MantaLayer[];
}

export interface MantaVariant {
  id: string;
  /** German name, the key for t(). */
  name: string;
  /** Colours replaced on a dark header, so the manta stands out against it. */
  dark?: Record<string, string>;
  layers: MantaLayer[];
}

interface MantaData {
  viewBox: number[];
  start: number[];
  outline: number[][][];
  wingFrom: number;
  tail: { from: number[]; length: number; sway: number };
  default: string;
  variants: MantaVariant[];
}

const MANTA = data as MantaData;

export const MANTA_VIEWBOX = MANTA.viewBox as [number, number, number, number];
export const MANTA_VARIANTS: readonly MantaVariant[] = MANTA.variants;
export const DEFAULT_MANTA = MANTA.default;
/** Width : height of the drawing. */
export const MANTA_ASPECT = MANTA_VIEWBOX[2] / MANTA_VIEWBOX[3];

export function mantaVariant(id: string | null | undefined): MantaVariant {
  return MANTA_VARIANTS.find((v) => v.id === id) ?? MANTA_VARIANTS.find((v) => v.id === DEFAULT_MANTA)!;
}

/** One wing beat in seconds; slower while dozing. */
export const FLAP_SECONDS = 3.4;
export const DOZE_FLAP_SECONDS = 5.5;

/**
 * How far the wings are spread at a moment, 1 = fully open. The wings close smoothly to
 * 1 - depth and open again; seen from above that is the whole beat.
 */
export function wingSpread(seconds: number, period = FLAP_SECONDS, depth = 0.3): number {
  return 1 - depth * (0.5 - 0.5 * Math.cos((2 * Math.PI * seconds) / period));
}

/** Phase of the tail, a little behind the wings. */
export function tailPhase(seconds: number, period = FLAP_SECONDS): number {
  return (2 * Math.PI * seconds) / period - 1.2;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Body and head stay as they are, only the part of the wings beyond `wingFrom` folds in. */
export function warpY(y: number, spread: number): number {
  const a = Math.abs(y);
  return a <= MANTA.wingFrom ? y : Math.sign(y) * (MANTA.wingFrom + (a - MANTA.wingFrom) * spread);
}

/** A path from manta.json (only absolute M, L, C, Q and Z, as "x y" pairs) with folded wings. */
export function warpPath(d: string, spread: number): string {
  return d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x: string, y: string) => `${x} ${round(warpY(Number(y), spread))}`);
}

/** Outline of the whole body: the upper half from manta.json and its mirror image. */
export function outlinePath(spread: number): string {
  const segs = MANTA.outline.map((seg) => seg.map(([x, y]) => [x!, round(warpY(y!, spread))] as MantaPoint));
  const ends: MantaPoint[] = [MANTA.start as MantaPoint, ...segs.map((s) => s[2]!)];
  const pt = ([x, y]: MantaPoint) => `${x} ${y}`;
  const mirrored = ([x, y]: MantaPoint) => `${x} ${round(-y)}`;
  let d = `M${pt(ends[0]!)}`;
  for (const s of segs) d += `C${s.map(pt).join(' ')}`;
  for (let i = segs.length - 1; i >= 0; i--) d += `C${[segs[i]![1]!, segs[i]![0]!, ends[i]!].map(mirrored).join(' ')}`;
  return `${d}Z`;
}

/** The thin tail, swinging gently from side to side. */
export function tailPath(phase: number): string {
  const [x, y] = MANTA.tail.from as MantaPoint;
  const a = round(Math.sin(phase) * MANTA.tail.sway);
  return `M${x} ${y}C${x - 14} ${a} ${x - 30} ${-a} ${x - MANTA.tail.length} ${round(a * 1.3)}`;
}

export interface MantaLook {
  /** Colour of the surroundings for the variants drawn in it ("Schatten", "Linie"). */
  ink: string;
  /** On a dark header the variants use their darker colours. */
  darkHeader?: boolean;
}

export function mantaColor(variant: MantaVariant, color: string | undefined, look: MantaLook): string | undefined {
  if (!color) return undefined;
  if (color === 'ink') return look.ink;
  return (look.darkHeader && variant.dark?.[color]) || color;
}

// --- Gliding ---------------------------------------------------------------------------------

/** A cubic Bézier curve the manta glides along. */
export interface Glide {
  from: MantaPoint;
  c1: MantaPoint;
  c2: MantaPoint;
  to: MantaPoint;
}

/** Calm start and landing: slow at both ends, never a jerk. */
export function easeGlide(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

/** Position and heading (radians, 0 = to the right) at t from 0 to 1. */
export function glideAt(g: Glide, t: number): { x: number; y: number; angle: number } {
  const u = 1 - t;
  const at = (i: 0 | 1) => u * u * u * g.from[i] + 3 * u * u * t * g.c1[i] + 3 * u * t * t * g.c2[i] + t * t * t * g.to[i];
  const slope = (i: 0 | 1) =>
    3 * u * u * (g.c1[i] - g.from[i]) + 6 * u * t * (g.c2[i] - g.c1[i]) + 3 * t * t * (g.to[i] - g.c2[i]);
  return { x: at(0), y: at(1), angle: Math.atan2(slope(1), slope(0)) };
}

/**
 * Through the blue header (scene 1): in from the left, out at the right, rising and sinking in
 * calm waves. The header is low and can be very wide, so one curve over the whole width would look
 * like a straight line on a computer. Instead the wave length follows the height: the manta always
 * turns by about 15 degrees up and down, on a phone as on a wide screen. `size` is the manta's
 * width, so it starts and ends fully outside.
 */
export interface HeaderWave {
  from: number;
  to: number;
  y: number;
  amplitude: number;
  wavelength: number;
}

/** Steepest heading of the header wave, in radians. */
export const HEADER_WAVE_SLOPE = 0.26;

export function headerGlide(width: number, height: number, size: number): HeaderWave {
  const amplitude = height * 0.18;
  return {
    from: -size,
    to: width + size,
    y: height * 0.52,
    amplitude,
    wavelength: Math.max(200, (2 * Math.PI * amplitude) / HEADER_WAVE_SLOPE),
  };
}

/** Position and heading (radians) on the header wave at t from 0 to 1; starts rising. */
export function headerWaveAt(w: HeaderWave, t: number): { x: number; y: number; angle: number } {
  const x = w.from + (w.to - w.from) * t;
  const k = (2 * Math.PI) / w.wavelength;
  const phase = k * (x - w.from);
  return { x, y: w.y - w.amplitude * Math.sin(phase), angle: Math.atan(-w.amplitude * k * Math.cos(phase)) };
}

/** Seconds for the glide through the header: calm on a phone, not endless on a wide screen. */
export function headerGlideSeconds(width: number): number {
  return Math.min(12, Math.max(7, width / 70));
}

/**
 * Now and then across the page (scene 3): from a random side to roughly the opposite one, on a
 * slightly bent line, so it comes from somewhere else each time.
 */
export function randomGlide(width: number, height: number, size: number, random: () => number = Math.random): Glide {
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.hypot(width, height) / 2 + size;
  const a = random() * 2 * Math.PI;
  const b = a + Math.PI + (random() - 0.5) * 0.9;
  const from: MantaPoint = [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
  const to: MantaPoint = [cx + radius * Math.cos(b), cy + radius * Math.sin(b)];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const bend = (random() - 0.5) * Math.min(width, height) * 0.45;
  const nx = (-dy / len) * bend;
  const ny = (dx / len) * bend;
  return {
    from,
    c1: [from[0] + dx / 3 + nx, from[1] + dy / 3 + ny],
    c2: [from[0] + (2 * dx) / 3 + nx, from[1] + (2 * dy) / 3 + ny],
    to,
  };
}

/**
 * Every this many tasks ticked off on a device, the manta crosses the screen once as a small
 * reward, wherever one is in the app.
 */
export const MANTA_AFTER_DONE = 10;
export const SURPRISE_SECONDS = 15;
/** Opacity of the manta crossing the page: there, but not in the way. */
export const SURPRISE_OPACITY = 0.4;

/** Whether the task just ticked off (the `count`-th on this device) earns a crossing. */
export function earnsManta(count: number): boolean {
  return count > 0 && count % MANTA_AFTER_DONE === 0;
}

/** Opacity over a crossing: fades in at the edge, stays, fades out before it leaves. */
export function surpriseOpacity(t: number): number {
  if (t < 0.08) return (SURPRISE_OPACITY * t) / 0.08;
  if (t > 0.9) return (SURPRISE_OPACITY * Math.max(0, 1 - t)) / 0.1;
  return SURPRISE_OPACITY;
}

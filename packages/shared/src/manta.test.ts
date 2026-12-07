import { describe, expect, it } from 'vitest';
import en from '../i18n/mantado.en.json' with { type: 'json' };
import {
  DEFAULT_MANTA,
  MANTA_VARIANTS,
  easeGlide,
  glideAt,
  headerGlide,
  headerWaveAt,
  HEADER_WAVE_SLOPE,
  mantaColor,
  mantaVariant,
  outlinePath,
  randomGlide,
  earnsManta,
  surpriseOpacity,
  tailPath,
  warpPath,
  warpY,
  wingSpread,
  type MantaLayer,
} from './manta.ts';

const layers = (list: MantaLayer[]): MantaLayer[] => list.flatMap((l) => [l, ...layers(l.layers ?? [])]);

describe('manta variants', () => {
  it('has the eleven chosen variants with Nachtschwarz as default', () => {
    expect(MANTA_VARIANTS.map((v) => v.id)).toEqual([
      'nacht', 'riff', 'aquarell', 'schatten', 'mantado', 'lagune', 'weiss', 'tiefsee', 'linie', 'origami', 'bauhaus',
    ]);
    expect(DEFAULT_MANTA).toBe('nacht');
    expect(mantaVariant('gibt-es-nicht').id).toBe('nacht');
    expect(mantaVariant(null).id).toBe('nacht');
    expect(mantaVariant('origami').id).toBe('origami');
  });

  it('names every variant in the English catalogue', () => {
    for (const v of MANTA_VARIANTS) expect((en as Record<string, string>)[v.name], v.name).toBeTruthy();
  });

  it('uses only colours the renderers understand and paths they can warp', () => {
    for (const v of MANTA_VARIANTS) {
      for (const l of layers(v.layers)) {
        for (const c of [l.fill, l.stroke]) if (c) expect(c, `${v.id} ${c}`).toMatch(/^(#[0-9a-f]{6}|ink)$/);
        if (l.d) expect(l.d, v.id).toMatch(/^[MLCQZ0-9 .-]+$/);
      }
      for (const [from, to] of Object.entries(v.dark ?? {})) {
        expect(from).toMatch(/^#[0-9a-f]{6}$/);
        expect(to).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('gives the dark header darker colours and the surroundings to "ink"', () => {
    const nacht = mantaVariant('nacht');
    expect(mantaColor(nacht, '#141c24', { ink: '#fff' })).toBe('#141c24');
    expect(mantaColor(nacht, '#141c24', { ink: '#fff', darkHeader: true })).toBe('#070b0f');
    expect(mantaColor(nacht, '#eef4f8', { ink: '#fff', darkHeader: true })).toBe('#eef4f8');
    expect(mantaColor(mantaVariant('schatten'), 'ink', { ink: '#a9cde3' })).toBe('#a9cde3');
  });
});

describe('manta shape', () => {
  it('folds only the wings, never the head or body', () => {
    expect(warpY(-10, 0.7)).toBe(-10);
    expect(warpY(17, 0.7)).toBe(17);
    expect(warpY(-61, 0.7)).toBeCloseTo(-(17 + 44 * 0.7));
    expect(warpPath('M25 -9L-22 -61', 0.5)).toBe('M25 -9L-22 -39');
  });

  it('draws a closed, symmetric outline', () => {
    const d = outlinePath(1);
    expect(d.startsWith('M23 0')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d).toContain('-22 -61');
    expect(d).toContain('-22 61');
  });

  it('beats the wings smoothly between open and folded', () => {
    expect(wingSpread(0)).toBe(1);
    expect(wingSpread(1.7)).toBeCloseTo(0.7);
    expect(wingSpread(3.4)).toBeCloseTo(1);
    expect(tailPath(0)).toMatch(/^M-33 0C/);
  });
});

describe('gliding', () => {
  it('starts and lands slowly', () => {
    expect(easeGlide(0)).toBe(0);
    expect(easeGlide(1)).toBe(1);
    expect(easeGlide(0.5)).toBeCloseTo(0.5);
    expect(easeGlide(0.05)).toBeLessThan(0.01);
  });

  it('crosses the header from outside left to outside right', () => {
    const g = headerGlide(400, 100, 80);
    expect(headerWaveAt(g, 0).x).toBe(-80);
    expect(headerWaveAt(g, 1).x).toBe(480);
    expect(headerWaveAt(g, 0).angle).toBeLessThan(0);
  });

  it('rises and sinks in the header, on a wide screen as much as on a phone', () => {
    for (const [width, height] of [[400, 100], [904, 87], [2400, 87]] as const) {
      const g = headerGlide(width, height, 80);
      const steps = Array.from({ length: 401 }, (_, i) => headerWaveAt(g, i / 400));
      const angles = steps.map((p) => p.angle);
      // Turns visibly both ways, but never steeper than the wave allows.
      expect(Math.max(...angles), `${width}`).toBeGreaterThan(0.22);
      expect(Math.min(...angles), `${width}`).toBeLessThan(-0.22);
      expect(Math.max(...angles.map(Math.abs))).toBeLessThanOrEqual(HEADER_WAVE_SLOPE + 1e-9);
      // Stays inside the bar.
      for (const p of steps) expect(Math.abs(p.y - height * 0.52)).toBeLessThanOrEqual(height * 0.18 + 1e-9);
    }
  });

  it('comes from a different side each time, always from outside the page', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const starts = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const g = randomGlide(400, 800, 150, random);
      const outside = ([x, y]: [number, number]) => x < 0 || x > 400 || y < 0 || y > 800;
      expect(outside(g.from)).toBe(true);
      expect(outside(g.to)).toBe(true);
      starts.add(g.from[0] < 0 ? 'left' : g.from[0] > 400 ? 'right' : g.from[1] < 0 ? 'top' : 'bottom');
    }
    expect(starts.size).toBe(4);
  });

  it('crosses after every tenth task ticked off, faintly', () => {
    expect(earnsManta(0)).toBe(false);
    expect(earnsManta(9)).toBe(false);
    expect(earnsManta(10)).toBe(true);
    expect(earnsManta(11)).toBe(false);
    expect(earnsManta(20)).toBe(true);
    expect(surpriseOpacity(0)).toBe(0);
    expect(surpriseOpacity(0.5)).toBeCloseTo(0.4);
    expect(surpriseOpacity(1)).toBe(0);
  });
});

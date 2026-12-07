import { describe, expect, it } from 'vitest';
import { HybridLogicalClock, compareHlc, isValidHlc, parseHlc } from './hlc.ts';

describe('HybridLogicalClock', () => {
  it('produces valid, strictly increasing timestamps even when the wall clock stands still', () => {
    let t = 1_000;
    const clock = new HybridLogicalClock('node-a', () => t);
    const a = clock.now();
    const b = clock.now();
    t = 900; // clock jumps backwards
    const c = clock.now();
    expect([a, b, c].every(isValidHlc)).toBe(true);
    expect(compareHlc(a, b)).toBe(-1);
    expect(compareHlc(b, c)).toBe(-1);
  });

  it('moves ahead of received remote timestamps', () => {
    const local = new HybridLogicalClock('a', () => 1_000);
    const remote = new HybridLogicalClock('b', () => 5_000);
    const r = remote.now();
    local.receive(r);
    expect(compareHlc(local.now(), r)).toBe(1);
  });

  it('breaks ties by node id and survives a restart', () => {
    const a = new HybridLogicalClock('aaa', () => 1).now();
    const b = new HybridLogicalClock('bbb', () => 1).now();
    expect(compareHlc(a, b)).toBe(-1);
    const restored = new HybridLogicalClock('aaa', () => 0, a);
    expect(compareHlc(restored.now(), a)).toBe(1);
  });

  it('orders by wall time across different digit counts and parses its own format', () => {
    const early = new HybridLogicalClock('x', () => 999).now();
    const late = new HybridLogicalClock('x', () => 1_000).now();
    expect(compareHlc(early, late)).toBe(-1);
    expect(parseHlc(late)).toEqual({ wall: 1_000, counter: 0, node: 'x' });
    expect(isValidHlc('nonsense')).toBe(false);
  });
});

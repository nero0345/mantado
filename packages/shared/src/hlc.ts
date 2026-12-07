// Hybrid Logical Clock.
//
// Format: <wall ms, 15 digits>-<counter, 4 chars base36>-<node id>
// Example: 001795600000000-0001-a1b2c3d4e5f60718
//
// Strings compare lexicographically in causal order, ties are broken by node id,
// so every device produces totally ordered, unique timestamps without coordination.

const WALL_DIGITS = 15;
const COUNTER_CHARS = 4;
const MAX_COUNTER = 36 ** COUNTER_CHARS - 1;

export const HLC_PATTERN = /^\d{15}-[0-9a-z]{4}-[0-9a-z]{1,32}$/;

export interface HlcParts {
  wall: number;
  counter: number;
  node: string;
}

export function formatHlc(parts: HlcParts): string {
  return `${String(parts.wall).padStart(WALL_DIGITS, '0')}-${parts.counter
    .toString(36)
    .padStart(COUNTER_CHARS, '0')}-${parts.node}`;
}

export function parseHlc(value: string): HlcParts {
  if (!HLC_PATTERN.test(value)) throw new Error(`Invalid HLC: ${value}`);
  const [wall, counter, node] = value.split('-') as [string, string, string];
  return { wall: Number(wall), counter: parseInt(counter, 36), node };
}

export function isValidHlc(value: unknown): value is string {
  return typeof value === 'string' && HLC_PATTERN.test(value);
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Node ids must match [0-9a-z]{1,32}; strips everything else from e.g. a UUID. */
export function toNodeId(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^0-9a-z]/g, '').slice(0, 16);
  if (!cleaned) throw new Error('Empty HLC node id');
  return cleaned;
}

export class HybridLogicalClock {
  private wall = 0;
  private counter = 0;
  readonly node: string;
  private readonly physicalNow: () => number;

  constructor(node: string, physicalNow: () => number = Date.now, last?: string | null) {
    this.node = toNodeId(node);
    this.physicalNow = physicalNow;
    if (last && isValidHlc(last)) {
      const parsed = parseHlc(last);
      this.wall = parsed.wall;
      this.counter = parsed.counter;
    }
  }

  /** Timestamp for a local event. */
  now(): string {
    const pt = this.physicalNow();
    if (pt > this.wall) {
      this.wall = pt;
      this.counter = 0;
    } else {
      this.bump();
    }
    return this.current();
  }

  /** Merge a timestamp received from another node (keeps local clock ahead of it). */
  receive(remote: string): void {
    if (!isValidHlc(remote)) return;
    const r = parseHlc(remote);
    const pt = this.physicalNow();
    if (pt > this.wall && pt > r.wall) {
      this.wall = pt;
      this.counter = 0;
    } else if (r.wall > this.wall) {
      this.wall = r.wall;
      this.counter = r.counter;
      this.bump();
    } else if (r.wall === this.wall) {
      this.counter = Math.max(this.counter, r.counter);
      this.bump();
    } else {
      this.bump();
    }
  }

  /** Last issued timestamp (for persisting). */
  current(): string {
    return formatHlc({ wall: this.wall, counter: this.counter, node: this.node });
  }

  private bump(): void {
    if (this.counter >= MAX_COUNTER) {
      this.wall += 1;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
  }
}

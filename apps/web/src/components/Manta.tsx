// The manta easter egg (D-117): long-press a page title and it glides through the blue header,
// on a quiet day it dozes under the empty list, and after every tenth task ticked off it crosses
// the page.
// Shape, colours and paths come from @family-tasks/shared, so it looks like the one in the app.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DOZE_FLAP_SECONDS,
  MANTA_ASPECT,
  MANTA_VARIANTS,
  MANTA_VIEWBOX,
  SURPRISE_SECONDS,
  easeGlide,
  glideAt,
  headerGlide,
  headerWaveAt,
  headerGlideSeconds,
  mantaColor,
  mantaVariant,
  outlinePath,
  randomGlide,
  surpriseOpacity,
  t,
  tailPath,
  tailPhase,
  warpPath,
  warpY,
  wingSpread,
  type Glide,
  type MantaLayer,
  type MantaLook,
  type MantaVariant,
} from '@family-tasks/shared';
import { themeColor } from '../lib/theme.ts';
import { isDarkTheme, onSurprise, prefersReducedMotion, setMantaChoice, takeSurprise, useMantaChoice } from '../lib/manta.ts';

/** Colours of the surroundings: the light header text colour, or the brand blue on the page. */
// The colours of the chosen scheme (D-118), so "Schatten" and "Linie" and the rim match it.
const HEADER_INK = () => themeColor('header-subtitle', '#cfe3ef');
const pageInk = (dark: boolean) => themeColor('primary', dark ? '#a9cde3' : '#35628a');
const RIM = () => themeColor('accent', '#a9cde3');

/** One still picture of the manta; `spread` and `phase` say where wings and tail are. */
export function MantaDrawing({
  variant,
  spread = 1,
  phase = 0,
  look,
  rim,
  className,
  style,
}: {
  variant: MantaVariant;
  spread?: number;
  phase?: number;
  look: MantaLook;
  /** A faint outline, so a dark manta stays visible on the dark page. */
  rim?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const clip = useId();
  const outline = outlinePath(spread);
  const color = (c?: string) => mantaColor(variant, c, look);

  function layer(l: MantaLayer, key: string): ReactNode {
    const paint = { opacity: l.opacity };
    switch (l.t) {
      case 'tail':
        return <path key={key} d={tailPath(phase)} fill="none" stroke={color(l.stroke)} strokeWidth={l.w} strokeLinecap="round" {...paint} />;
      case 'body':
        return (
          <path key={key} d={outline} fill={color(l.fill) ?? 'none'} stroke={color(l.stroke)} strokeWidth={l.w} strokeLinejoin="round" {...paint} />
        );
      case 'clip':
        return (
          <g key={key}>
            <clipPath id={clip}>
              <path d={outline} />
            </clipPath>
            <g clipPath={`url(#${clip})`}>{(l.layers ?? []).map((c, i) => layer(c, `${key}-${i}`))}</g>
          </g>
        );
      default: {
        let shape: ReactNode;
        if (l.t === 'path') {
          shape = (
            <path
              d={warpPath(l.d ?? '', spread)}
              fill={color(l.fill) ?? 'none'}
              stroke={color(l.stroke)}
              strokeWidth={l.w}
              strokeLinecap={l.cap === 'round' ? 'round' : undefined}
              {...paint}
            />
          );
        } else if (l.t === 'circle') {
          const [cx = 0, cy = 0] = l.c ?? [];
          shape = <circle cx={cx} cy={warpY(cy, spread)} r={l.r} fill={color(l.fill)} {...paint} />;
        } else {
          // Facets get an outline in their own colour, so no seams show between them.
          const fill = color(l.fill);
          shape = (
            <polygon
              points={(l.p ?? []).map(([x = 0, y = 0]) => `${x},${warpY(y, spread)}`).join(' ')}
              fill={fill}
              stroke={fill}
              strokeWidth={0.5}
              strokeLinejoin="round"
              {...paint}
            />
          );
        }
        return (
          <g key={key}>
            {shape}
            {l.mirror && <g transform="scale(1,-1)">{shape}</g>}
          </g>
        );
      }
    }
  }

  return (
    <svg className={className} style={style} viewBox={MANTA_VIEWBOX.join(' ')} aria-hidden focusable="false">
      {variant.layers.map((l, i) => layer(l, String(i)))}
      {/* 1.6 screen pixels at any size: in drawing units the line of the small dozing manta was
          under one pixel, and the dark body all but vanished on the dark page (D-172). */}
      {rim && (
        <path d={outline} fill="none" stroke={rim} strokeOpacity={0.85} strokeWidth={1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}

/** Seconds since mount, updated every frame while `running`. */
function useSeconds(running = true): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      setSeconds((now - start) / 1000);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running]);
  return seconds;
}

/** A dark manta gets a faint light rim on the dark page; the line and shadow kinds need none. */
const needsRim = (v: MantaVariant) => v.id !== 'schatten' && v.id !== 'linie';

/** Moves the manta along a glide and tells when it has arrived. */
function GlidingManta({
  path,
  seconds,
  size,
  look,
  rim,
  opacity,
  className,
  onDone,
}: {
  /** Position and heading (radians) at t from 0 to 1. */
  path: (t: number) => { x: number; y: number; angle: number };
  seconds: number;
  size: number;
  look: MantaLook;
  rim?: string;
  opacity?: (t: number) => number;
  className: string;
  onDone: () => void;
}) {
  const variant = mantaVariant(useMantaChoice());
  const now = useSeconds();
  const t = Math.min(1, now / seconds);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (t >= 1) done.current();
  }, [t]);
  const p = path(easeGlide(t));
  const height = size / MANTA_ASPECT;
  return (
    <MantaDrawing
      className={className}
      variant={variant}
      spread={wingSpread(now)}
      phase={tailPhase(now)}
      look={look}
      rim={rim && needsRim(variant) ? rim : undefined}
      style={{
        width: size,
        height,
        opacity: opacity?.(t),
        transform: `translate(${p.x - size / 2}px, ${p.y - height / 2}px) rotate(${p.angle}rad)`,
      }}
    />
  );
}

/**
 * Scene 1: holding the title of a main page lets the manta glide once through the header, behind
 * the title, rising and sinking in calm waves. Returns the handlers for the title and the manta to render.
 */
export function useHeaderManta(header: () => HTMLElement | null) {
  const [flight, setFlight] = useState<{ id: number; width: number; height: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const fired = useRef(false);
  const startAt = useRef<[number, number]>([0, 0]);

  const cancel = () => window.clearTimeout(timer.current);
  const start = () => {
    const box = header()?.querySelector('.wave-header__bar')?.getBoundingClientRect();
    if (!box) return;
    setFlight((f) => (f ? f : { id: Date.now(), width: box.width, height: box.height }));
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false;
      startAt.current = [e.clientX, e.clientY];
      cancel();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        start();
      }, 600);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.hypot(e.clientX - startAt.current[0], e.clientY - startAt.current[1]) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    // A long press on a phone would otherwise open the text menu.
    onContextMenu: (e: React.MouseEvent) => {
      if (fired.current) e.preventDefault();
    },
  };

  useEffect(() => cancel, []);

  // As big as the blue bar allows, so the wing tips are not cut off at the top.
  const size = flight ? Math.min(84, Math.round(flight.height * 0.95)) : 0;
  const wave = flight ? headerGlide(flight.width, flight.height, size) : null;
  const manta = flight ? (
    <GlidingManta
      key={flight.id}
      className="manta-flight"
      path={(t) => headerWaveAt(wave!, t)}
      seconds={headerGlideSeconds(flight.width)}
      size={size}
      look={{ ink: HEADER_INK(), darkHeader: isDarkTheme() }}
      onDone={() => setFlight(null)}
    />
  ) : null;
  return { handlers, manta };
}

/** Scene 2: nothing left for today, and the manta dozes under the hint, bobbing gently. */
export function DozingManta() {
  const variant = mantaVariant(useMantaChoice());
  const still = prefersReducedMotion();
  const now = useSeconds(!still);
  const dark = isDarkTheme();
  return (
    <span className={`manta-doze${still ? ' is-still' : ''}`} aria-hidden>
      <MantaDrawing
        className="manta-doze__manta"
        variant={variant}
        spread={wingSpread(now, DOZE_FLAP_SECONDS, 0.18)}
        phase={tailPhase(now, DOZE_FLAP_SECONDS)}
        look={{ ink: pageInk(dark) }}
        rim={dark && needsRim(variant) ? RIM() : undefined}
      />
      {!still && (
        <>
          <span className="manta-doze__z">z</span>
          <span className="manta-doze__z">z</span>
          <span className="manta-doze__z">z</span>
        </>
      )}
    </span>
  );
}

/**
 * Scene 3: after every tenth task ticked off here, the manta crosses the whole window once, faint
 * and slow, from a different side each time. It never catches a click.
 */
export function SurpriseManta() {
  const [glide, setGlide] = useState<{ g: Glide; size: number; id: number } | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const launch = () => {
      if (!takeSurprise()) return;
      window.clearTimeout(timer);
      // A moment after the tick, so the row has settled first.
      timer = window.setTimeout(() => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const size = Math.round(Math.min(220, Math.max(120, Math.min(w, h) * 0.32)) * (0.85 + Math.random() * 0.3));
        setGlide((g) => g ?? { g: randomGlide(w, h, size), size, id: Date.now() });
      }, 1200);
    };
    launch();
    const stop = onSurprise(launch);
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, []);
  if (!glide) return null;
  const dark = isDarkTheme();
  return (
    <div className="manta-surprise" aria-hidden>
      <GlidingManta
        key={glide.id}
        className="manta-flight"
        path={(t) => glideAt(glide.g, t)}
        seconds={SURPRISE_SECONDS}
        size={glide.size}
        look={{ ink: pageInk(dark) }}
        rim={dark ? RIM() : undefined}
        opacity={surpriseOpacity}
        onDone={() => setGlide(null)}
      />
    </div>
  );
}

/** Settings: which manta this device shows. */
export function MantaPicker() {
  const chosen = useMantaChoice();
  const now = useSeconds(!prefersReducedMotion());
  const dark = isDarkTheme();
  return (
    <div className="manta-picker" role="radiogroup" aria-label={t('Manta')}>
      {MANTA_VARIANTS.map((v) => (
        <button
          key={v.id}
          type="button"
          role="radio"
          aria-checked={v.id === chosen}
          className={`manta-picker__item${v.id === chosen ? ' is-active' : ''}`}
          onClick={() => setMantaChoice(v.id)}
        >
          <MantaDrawing
            className="manta-picker__manta"
            variant={v}
            spread={wingSpread(now)}
            phase={tailPhase(now)}
            look={{ ink: pageInk(dark) }}
            rim={dark && needsRim(v) ? RIM() : undefined}
          />
          <span>{t(v.name)}</span>
        </button>
      ))}
    </div>
  );
}

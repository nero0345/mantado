// Look of the Android app (design B, D-106, D-107), taken over by the web client in D-116:
// the main pages start with a blue header that ends in an uneven wave like the manta's wing,
// sub pages only with a narrow blue band that ends in a very flat wave.
import { useId, useRef, type ReactNode } from 'react';
import { useHeaderManta } from './Manta.tsx';

/** Edge of the wave in a 1000 × 100 box, drawn from right to left like `Wave` in Brand.kt. */
const edge = (dy: number) =>
  `C900 ${55 + dy} 800 ${95 + dy} 660 ${84 + dy}C500 ${72 + dy} 360 ${16 + dy} 200 ${22 + dy}C100 ${26 + dy} 40 ${40 + dy} 0 ${52 + dy}`;

function Wave({ line }: { line: boolean }) {
  const gradient = useId();
  return (
    <svg className="wave" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden focusable="false">
      <path className="wave__fill" d={`M0 0H1000V12${edge(0)}Z`} />
      {line && (
        <>
          <defs>
            {/* The light line under the edge fades in from the left, like the bright wing tip. */}
            <linearGradient id={gradient} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0.15" className="wave__stop" stopOpacity="0" />
              <stop offset="0.55" className="wave__stop" />
            </linearGradient>
          </defs>
          <path className="wave__line" d={`M1000 24${edge(12)}`} stroke={`url(#${gradient})`} />
        </>
      )}
    </svg>
  );
}

/**
 * Header of the main pages: title, an optional short line under it, actions on the right.
 * Holding the title lets the manta glide through (D-117).
 */
export function WaveHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const { handlers, manta } = useHeaderManta(() => ref.current);
  return (
    <header className="wave-header" ref={ref}>
      {manta}
      <div className="wave-header__bar">
        <div className="wave-header__inner">
          <div className="wave-header__titles">
            <h1 {...handlers}>{title}</h1>
            {subtitle && <p className="wave-header__subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="wave-header__actions">{actions}</div>}
        </div>
      </div>
      <Wave line />
    </header>
  );
}

/** Top of sub pages (project, task on phones): only a hint of the main header. */
export function FlatWaveBand() {
  return (
    <div className="wave-band" aria-hidden>
      <Wave line={false} />
    </div>
  );
}

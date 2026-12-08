// Toasts sit at the bottom of the page. On phones the bottom navigation and the quick-add
// field are there too, and a toast with "Rückgängig" must not cover the field you type into.
// So the toasts move up above whatever is fixed or sticky at the bottom.
import { useEffect, useState } from 'react';

/** Bars that can sit at the bottom of the window. */
const BOTTOM_BARS = '.sidebar, .quick-add';

/** Space between the bar and the toast, in pixels. */
export const TOAST_GAP = 12;

type Box = Pick<DOMRect, 'top' | 'bottom' | 'height'>;

/**
 * The `bottom` (in pixels) the toasts need so they stay above the bars, or null if no bar is
 * at the bottom. A bar counts if it is visible and starts in the lower half of the window, so
 * the full-height sidebar on wide screens is left alone.
 */
export function toastBottom(bars: Box[], viewportHeight: number, gap = TOAST_GAP): number | null {
  const tops = bars
    .filter((b) => b.height > 0 && b.top >= viewportHeight / 2 && b.top < viewportHeight)
    .map((b) => b.top);
  if (tops.length === 0) return null;
  return Math.round(viewportHeight - Math.min(...tops) + gap);
}

function measure(): number | null {
  const bars = Array.from(document.querySelectorAll<HTMLElement>(BOTTOM_BARS), (el) => el.getBoundingClientRect());
  return toastBottom(bars, window.innerHeight);
}

/** Keeps the measured offset up to date while toasts are shown (focus opens the quick-add wider). */
export function useToastBottom(active: boolean): number | null {
  const [bottom, setBottom] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setBottom(measure()));
    };
    update();
    const observer = new ResizeObserver(update);
    document.querySelectorAll(BOTTOM_BARS).forEach((el) => observer.observe(el));
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, [active]);
  return active ? bottom : null;
}

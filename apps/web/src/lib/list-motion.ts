// Task lists glide instead of jumping (D-171), like the Android app (D-155): a task that leaves
// fades out where it was, the ones below slide up, a new one fades in. Positions are measured
// during render, just before React changes the list, and compared after the change (FLIP). The
// leaving row is a copy placed over the page, so React's own nodes are never touched. With
// "reduce motion" in the system, or when most of the list changes at once (another filter,
// another page), nothing moves.
import { useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE_MS = 260;
const FADE_MS = 200;
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

interface Snapshot {
  el: HTMLElement;
  rect: DOMRect;
}

function measure(list: HTMLElement | null): Map<string, Snapshot> {
  const out = new Map<string, Snapshot>();
  if (!list) return out;
  for (const el of Array.from(list.children)) {
    if (el instanceof HTMLElement && el.dataset.id) out.set(el.dataset.id, { el, rect: el.getBoundingClientRect() });
  }
  return out;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A copy of the row that fades out at its old place, in a wrapper with the list's look. */
function ghost(list: HTMLElement, { el, rect }: Snapshot) {
  const wrap = document.createElement(list.tagName);
  wrap.className = list.className;
  wrap.setAttribute('aria-hidden', 'true');
  Object.assign(wrap.style, {
    position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
    margin: '0', border: 'none', borderRadius: '0', boxShadow: 'none', pointerEvents: 'none', zIndex: '5', overflow: 'hidden',
  });
  wrap.appendChild(el.cloneNode(true));
  document.body.appendChild(wrap);
  const anim = wrap.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'scale(0.98)' },
    ],
    { duration: FADE_MS, easing: 'ease-out' },
  );
  anim.onfinish = anim.oncancel = () => wrap.remove();
  // A tab in the background does not advance animations; the copy must not stay.
  setTimeout(() => wrap.remove(), FADE_MS + 150);
}

export function useListMotion<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  // Measured on every render, while the DOM still shows the old list.
  const before = measure(ref.current);
  const snapshot = useRef(before);
  snapshot.current = before;

  useLayoutEffect(() => {
    const list = ref.current;
    const old = snapshot.current;
    if (!list || old.size === 0 || typeof Element.prototype.animate !== 'function' || reduced()) return;
    const now = measure(list);
    const gone = [...old.keys()].filter((id) => !now.has(id));
    const added = [...now.keys()].filter((id) => !old.has(id));
    // A different list rather than a change of this one.
    if (gone.length + added.length > Math.max(3, old.size / 2)) return;
    for (const id of gone) ghost(list, old.get(id)!);
    for (const [id, { el, rect }] of now) {
      const prev = old.get(id);
      if (!prev) {
        el.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: FADE_MS, easing: EASE });
        continue;
      }
      const dy = prev.rect.top - rect.top;
      if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: EASE });
    }
  });

  return ref;
}

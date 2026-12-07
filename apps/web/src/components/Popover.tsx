// Menus that must not be cut off by the list or column they sit in. They are drawn into
// document.body: on phones as a sheet from the bottom, elsewhere next to the button that
// opened them, above it when there is no room below. Opened from a modal dialog (quick view of
// reminders), they go into that dialog, because everything outside it cannot be clicked.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

const PHONE = '(max-width: 719px)';
const GAP = 4;
const EDGE = 8;

export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() => typeof matchMedia === 'function' && matchMedia(PHONE).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(PHONE);
    const onChange = () => setPhone(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return phone;
}

export function Popover({
  anchor,
  onClose,
  title,
  subtitle,
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Heading of the sheet on phones; next to the button the menu speaks for itself. */
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const phone = useIsPhone();
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    if (phone) return;
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const m = menu.current;
      if (!a || !m) return;
      const w = m.offsetWidth;
      const h = m.offsetHeight;
      let top = a.bottom + GAP;
      if (top + h > innerHeight - EDGE && a.top - GAP - h >= EDGE) top = a.top - GAP - h;
      top = Math.max(EDGE, Math.min(top, innerHeight - EDGE - h));
      const left = Math.max(EDGE, Math.min(a.right - w, innerWidth - EDGE - w));
      setPos({ top, left });
    };
    place();
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    return () => {
      removeEventListener('resize', place);
      removeEventListener('scroll', place, true);
    };
  }, [phone, anchor]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !anchor.current?.contains(t)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the menu closes, not a dialog it was opened from.
      e.preventDefault();
      close.current();
      anchor.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    menu.current?.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [anchor]);

  const host = anchor.current?.closest('dialog') ?? document.body;
  if (phone) {
    return createPortal(
      <>
        <div className="sheet-backdrop" aria-hidden />
        <div className="sheet" ref={menu} role="menu" aria-label={title}>
          <div className="sheet__handle" aria-hidden />
          <div className="sheet__header">
            <span className="sheet__title">{title}</span>
            {subtitle && <span className="sheet__subtitle">{subtitle}</span>}
          </div>
          {children}
        </div>
      </>,
      host,
    );
  }
  return createPortal(
    <div
      className="popover__menu"
      ref={menu}
      role="menu"
      aria-label={title}
      style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
    >
      {children}
    </div>,
    host,
  );
}

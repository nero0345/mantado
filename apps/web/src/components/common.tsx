import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { colorForId, initials, shownColor } from '../lib/format.ts';
import { dismissToast, useToasts } from '../lib/ui-state.ts';
import { useToastBottom } from '../lib/toast-lift.ts';
import { t } from '@family-tasks/shared';
import { useAvatarUrl } from '../lib/avatars.ts';

/** Profile photo (D-167) if the user has one, else initials on a colour of their own. */
export function Avatar({ id, name, size = 24, photo }: { id: string; name: string; size?: number; photo?: string | null }) {
  const url = useAvatarUrl(id, photo);
  if (url) return <img className="avatar avatar--photo" src={url} width={size} height={size} alt={name} title={name} />;
  return (
    <span
      className="avatar"
      style={{ background: colorForId(id), width: size, height: size, fontSize: size * 0.42 }}
      title={name}
      aria-label={name}
    >
      {initials(name)}
    </span>
  );
}

export function ColorDot({ color, size = 10 }: { color: string | null; size?: number }) {
  return <span className="dot" style={{ background: shownColor(color), width: size, height: size }} aria-hidden />;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Dialog({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  sheet = false,
}: {
  title: string;
  /** Smaller second line, e.g. the task a dialog is about. */
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** On phones: comes up from the bottom like the menus (Popover). */
  sheet?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog${wide ? ' dialog--wide' : ''}${sheet ? ' dialog--sheet' : ''}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
    >
      <div className="dialog__inner">
        <header className="dialog__header">
          <div className="dialog__heading">
            <h2>{title}</h2>
            {subtitle && <p className="dialog__subtitle">{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('Schließen')}>
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Toasts() {
  const toasts = useToasts();
  const bottom = useToastBottom(toasts.length > 0);
  return (
    <div className="toasts" role="status" aria-live="polite" style={bottom === null ? undefined : { bottom }}>
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.tone}${toast.action ? ' toast--action' : ''}`}>
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                toast.action!.run();
                dismissToast(toast.id);
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'is-active' : ''}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

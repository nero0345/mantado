// Text field for comments that offers people while typing "@" (D-204).
import { useLayoutEffect, useRef, useState, type TextareaHTMLAttributes } from 'react';
import { mentionName, mentionSuggestions, t, type SyncUser } from '@family-tasks/shared';
import { Avatar } from './common.tsx';

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string;
  onText: (text: string) => void;
  /** Who can be mentioned here. */
  people: SyncUser[];
  /** All users: a name two people share is written as the username. */
  everyone: SyncUser[];
};

const MAX_SHOWN = 6;

export function MentionArea({ value, onText, people, everyone, onKeyDown, onBlur, ...rest }: Props) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  // Where the caret belongs after a name was inserted.
  const moveTo = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (moveTo.current === null) return;
    area.current?.setSelectionRange(moveTo.current, moveTo.current);
    moveTo.current = null;
  }, [value]);

  const found = caret === null ? null : mentionSuggestions(value, caret, people);
  const shown = found?.users.slice(0, MAX_SHOWN) ?? [];
  const index = Math.min(active, shown.length - 1);

  const pick = (user: SyncUser) => {
    const before = `${value.slice(0, found!.start)}@${mentionName(user, everyone)} `;
    const next = (before + value.slice(caret!).replace(/^ /, '')).slice(0, rest.maxLength);
    moveTo.current = Math.min(before.length, next.length);
    setCaret(null);
    onText(next);
  };

  return (
    <div className="mention-area">
      <textarea
        {...rest}
        ref={area}
        value={value}
        data-unsaved={value ? true : undefined}
        role={people.length > 0 ? 'combobox' : undefined}
        aria-expanded={people.length > 0 ? shown.length > 0 : undefined}
        aria-autocomplete={people.length > 0 ? 'list' : undefined}
        aria-controls={shown.length > 0 ? 'mention-list' : undefined}
        aria-activedescendant={shown.length > 0 ? `mention-${shown[index]!.id}` : undefined}
        onChange={(e) => {
          onText(e.target.value);
          setCaret(e.target.selectionStart);
          setActive(0);
        }}
        onSelect={(e) => {
          // Moving the caret away ends the choice; only typing starts it.
          if (caret !== null && e.currentTarget.selectionStart !== caret) setCaret(null);
        }}
        onKeyDown={(e) => {
          if (shown.length > 0 && !e.ctrlKey && !e.metaKey) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              return setActive((index + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length);
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              return pick(shown[index]!);
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              return setCaret(null);
            }
          }
          onKeyDown?.(e);
        }}
        onBlur={(e) => {
          setCaret(null);
          onBlur?.(e);
        }}
      />
      {shown.length > 0 && (
        <ul className="mention-list" id="mention-list" role="listbox" aria-label={t('Person erwähnen')}>
          {shown.map((u, i) => (
            <li
              key={u.id}
              id={`mention-${u.id}`}
              role="option"
              aria-selected={i === index}
              className={i === index ? 'is-active' : ''}
              // Before the field loses the focus.
              onPointerDown={(e) => {
                e.preventDefault();
                pick(u);
              }}
            >
              <Avatar id={u.id} name={u.display_name} size={24} photo={u.avatar} />
              <span>{u.display_name}</span>
              <span className="hint">{u.username}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

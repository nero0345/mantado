// Several tasks at once (D-163): Ctrl/Cmd/Shift-click or a long press picks rows, a bar at the
// bottom acts on all of them. The selection is only in memory and ends on another page.
import { useSyncExternalStore } from 'react';

let selection: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function set(next: ReadonlySet<string>) {
  selection = next;
  for (const l of listeners) l();
}

export function toggled(current: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(current);
  if (!next.delete(id)) next.add(id);
  return next;
}

export const toggleSelected = (id: string) => set(toggled(selection, id));
export const clearSelection = () => selection.size > 0 && set(new Set());
export const selectedIds = () => selection;
export const useSelection = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => selection,
  );

import { addDays, darkVariant, intlLocale, N_, parseLocalDate, t, type SyncUser } from '@family-tasks/shared';

const weekdayDate = new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
const dateTime = new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium', timeStyle: 'short' });

export function formatLongDate(date: string): string {
  return weekdayDate.format(parseLocalDate(date));
}

/** "Heute", "Morgen", "Gestern" or "Mo., 24. Nov." */
export function formatRelativeDate(date: string, today: string): string {
  if (date === today) return t('Heute');
  if (date === addDays(today, 1)) return t('Morgen');
  if (date === addDays(today, -1)) return t('Gestern');
  return shortDate.format(parseLocalDate(date));
}

/** "Mo., 7. Dez." */
export function formatShortDate(date: string): string {
  return shortDate.format(parseLocalDate(date));
}

export function formatTimestamp(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function userName(users: Map<string, SyncUser>, id: string | null | undefined): string {
  if (!id) return '';
  return users.get(id)?.display_name ?? t('Unbekannt');
}

export const TOPIC_COLORS = ['#22706A', '#3B7DBF', '#7A5BC7', '#C2417A', '#C2412D', '#D08A1E', '#6B8E23', '#6B7280'];

/**
 * A project or label colour for display: as chosen on light schemes, lightened on dark ones (D-171).
 * The switch is the CSS variable --dark-mix (0 % light, 100 % dark), so a theme change needs no re-render.
 */
export function shownColor(hex: string | null | undefined, fallback = 'var(--text-subtle)'): string {
  if (!hex) return fallback;
  const dark = darkVariant(hex);
  return dark === hex ? hex : `color-mix(in srgb, ${hex}, ${dark} var(--dark-mix, 0%))`;
}

export function colorForId(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TOPIC_COLORS[h % TOPIC_COLORS.length]!;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase() || '?';
}

const PRIORITY_LABELS = [N_('Keine'), N_('Niedrig'), N_('Mittel'), N_('Hoch')];
const STATUS_LABELS = { open: N_('Offen'), in_progress: N_('In Arbeit'), done: N_('Erledigt') } as const;

export const priorityLabels = (): string[] => PRIORITY_LABELS.map((l) => t(l));
export const statusLabel = (status: keyof typeof STATUS_LABELS): string => t(STATUS_LABELS[status]);

export function problemMessage(reason: string | undefined, fields?: string[]): string {
  switch (reason) {
    case 'forbidden':
      return fields?.length
        ? t('Änderung nicht erlaubt ({fields}). Nur der Ersteller kann das ändern.', { fields: fields.join(', ') })
        : t('Dafür fehlt dir die Berechtigung.');
    case 'deleted':
    case 'gone':
      return t('Die Aufgabe wurde inzwischen gelöscht.');
    case 'not_found':
      return t('Die Aufgabe ist nicht mehr für dich sichtbar.');
    case 'invalid':
      return t('Eine Änderung war ungültig und wurde verworfen.');
    default:
      return t('Eine Änderung wurde vom Server nicht übernommen.');
  }
}

import { t } from '@family-tasks/shared';
import { ApiRequestError } from './api.ts';

/** What to tell the user when a setting could not be changed on the server. */
export function errorText(err: unknown): string {
  if (err instanceof ApiRequestError) {
    if (err.status === 409) return t('Konflikt: {message}', { message: err.message });
    if (err.status === 403) return t('Nicht erlaubt.');
    if (err.status === 429) return t('Zu viele Versuche. Bitte warte eine Minute.');
    if (err.code === 'validation') return t('Ungültige Eingabe.');
    return err.message;
  }
  return t('Server nicht erreichbar (diese Einstellung braucht eine Verbindung).');
}

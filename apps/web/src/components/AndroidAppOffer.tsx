// One-time offer of the Android app after an account was created on an Android phone (D-148).
import { useEffect, useState } from 'react';
import { t, type AppRelease } from '@family-tasks/shared';
import { api, ApiRequestError } from '../lib/api.ts';
import { androidOfferPending, appLoginLink, clearAndroidOffer } from '../lib/android-offer.ts';
import { formatBytes } from '../lib/attachments.ts';
import { useSession } from '../lib/hooks.ts';
import { apiUrl, webOrigin } from '../lib/platform.ts';
import { Dialog } from './common.tsx';
import { ExternalLink } from './RichText.tsx';

export function AndroidAppOffer() {
  const session = useSession();
  const [release, setRelease] = useState<AppRelease | null>(null);
  useEffect(() => {
    if (!androidOfferPending()) return;
    api<AppRelease>('GET', '/apps/android').then(setRelease, (err) => {
      // No app on this server: nothing to offer. Offline: try again at the next start.
      if (err instanceof ApiRequestError && err.status === 404) clearAndroidOffer();
    });
  }, []);
  if (!release || !session) return null;
  const close = () => {
    clearAndroidOffer();
    setRelease(null);
  };
  // The dialog stays open after the download: once the app is installed, the second button
  // opens it with the server address filled in (D-153).
  return (
    <Dialog title={t('Mantado als Android-App')} onClose={close}>
      <p>{t('Auf dem Handy ist die App bequemer: Erinnerungen kommen als Benachrichtigung, es gibt Widgets, und eine Wear-OS-Uhr lässt sich verbinden.')}</p>
      <ol className="offer-steps">
        <li>
          {t('App herunterladen und öffnen. Android fragt dabei einmal, ob du Apps aus dieser Quelle zulassen willst.')}
          <ExternalLink className="btn btn--primary offer-steps__action" href={apiUrl(release.url)} download>
            {t('App herunterladen ({size})', { size: formatBytes(release.size_bytes) })}
          </ExternalLink>
        </li>
        <li>
          {t('Ist die App installiert, öffnet dieser Knopf sie mit Server-Adresse und Benutzernamen. Nur das Passwort gibst du noch ein.')}
          <a className="btn btn--secondary offer-steps__action" href={appLoginLink(webOrigin(), session.user.username)}>
            {t('In der App anmelden')}
          </a>
        </li>
      </ol>
      <p className="hint">{t('Die Server-Adresse ist {url}. Den Download findest du auch später unter Einstellungen.', { url: webOrigin() })}</p>
      <div className="dialog__actions">
        <button className="btn btn--secondary" onClick={close}>
          {t('Fertig')}
        </button>
      </div>
    </Dialog>
  );
}

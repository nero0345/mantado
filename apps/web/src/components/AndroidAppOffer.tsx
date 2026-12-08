// One-time offer of the Android app after an account was created on an Android phone (D-148).
import { useEffect, useState } from 'react';
import { t, type AppRelease } from '@family-tasks/shared';
import { api, ApiRequestError } from '../lib/api.ts';
import { androidOfferPending, clearAndroidOffer } from '../lib/android-offer.ts';
import { formatBytes } from '../lib/attachments.ts';
import { apiUrl, webOrigin } from '../lib/platform.ts';
import { Dialog } from './common.tsx';

export function AndroidAppOffer() {
  const [release, setRelease] = useState<AppRelease | null>(null);
  useEffect(() => {
    if (!androidOfferPending()) return;
    api<AppRelease>('GET', '/apps/android').then(setRelease, (err) => {
      // No app on this server: nothing to offer. Offline: try again at the next start.
      if (err instanceof ApiRequestError && err.status === 404) clearAndroidOffer();
    });
  }, []);
  if (!release) return null;
  const close = () => {
    clearAndroidOffer();
    setRelease(null);
  };
  return (
    <Dialog title={t('Mantado als Android-App')} onClose={close}>
      <p>{t('Auf dem Handy ist die App bequemer: Erinnerungen kommen als Benachrichtigung, es gibt Widgets, und eine Wear-OS-Uhr lässt sich verbinden.')}</p>
      <ol className="offer-steps">
        <li>{t('App herunterladen und öffnen. Android fragt dabei einmal, ob du Apps aus dieser Quelle zulassen willst.')}</li>
        <li>{t('In der App mit deinem Benutzernamen und Passwort anmelden. Die Server-Adresse ist {url}.', { url: webOrigin() })}</li>
      </ol>
      <p className="hint">{t('Den Download findest du auch später unter Einstellungen.')}</p>
      <div className="dialog__actions">
        <button className="btn btn--secondary" onClick={close}>
          {t('Später')}
        </button>
        <a className="btn btn--primary" href={apiUrl(release.url)} download onClick={close}>
          {t('App herunterladen ({size})', { size: formatBytes(release.size_bytes) })}
        </a>
      </div>
    </Dialog>
  );
}

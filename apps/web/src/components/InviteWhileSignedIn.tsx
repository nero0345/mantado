// An invitation link opened while already signed in (D-152): before, the app just showed the
// start page and the invitation was gone without a word.
import { useEffect, useState } from 'react';
import { t } from '@family-tasks/shared';
import { useSession } from '../lib/hooks.ts';
import { inviteCode } from '../lib/invite.ts';
import { logout } from '../pages/SettingsPage.tsx';
import { Dialog } from './common.tsx';

export function InviteWhileSignedIn() {
  const session = useSession();
  const [code, setCode] = useState(() => inviteCode(location.hash));
  useEffect(() => {
    // A link pasted into the address bar of an open tab only changes the hash.
    const onHash = () => setCode(inviteCode(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  if (!code || !session) return null;
  const stay = () => {
    history.replaceState(null, '', location.pathname + location.search);
    setCode(null);
  };
  return (
    <Dialog title={t('Einladung')} onClose={stay}>
      <p>{t('Du bist schon als {name} angemeldet. Für ein neues Konto mit dieser Einladung meldest du dich hier zuerst ab.', { name: session.user.display_name })}</p>
      <p className="hint">{t('Die Einladung bleibt gültig, bis sie benutzt wird oder abläuft. Du kannst den Link auch an einem anderen Gerät öffnen.')}</p>
      <div className="dialog__actions">
        <button className="btn btn--secondary" onClick={stay}>
          {t('Angemeldet bleiben')}
        </button>
        {/* The hash stays: the login page opens in invitation mode with the code filled in. */}
        <button className="btn btn--primary" onClick={() => void logout()}>
          {t('Abmelden und Konto anlegen')}
        </button>
      </div>
    </Dialog>
  );
}

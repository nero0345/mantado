import { useState } from 'react';
import type { LoginResponse } from '@family-tasks/shared';
import { api, ApiRequestError } from '../lib/api.ts';
import { isDesktop, normalizeServerUrl, serverUrl, setServerUrl } from '../lib/platform.ts';
import { defaultDeviceName, setSession } from '../lib/session.ts';
import { sync } from '../lib/sync.ts';
import { noteNewAccount } from '../lib/android-offer.ts';
import { inviteCode } from '../lib/invite.ts';
import { Logo } from '../components/Logo.tsx';
import { t } from '@family-tasks/shared';
import { HELP_LINKS } from '@family-tasks/shared';
import { HelpHint } from '../components/Help.tsx';

export function LoginPage() {
  const desktop = isDesktop();
  const [server, setServer] = useState(serverUrl);
  const [mode, setMode] = useState<'login' | 'invite'>(() => (inviteCode(location.hash) ? 'invite' : 'login'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState(() => inviteCode(location.hash) ?? '');
  const [deviceName, setDeviceName] = useState(() => (desktop ? 'Linux-App' : defaultDeviceName()));
  // Second factor (D-193): asked for once the server says the account has one.
  const [askFactor, setAskFactor] = useState(false);
  const [factor, setFactor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (desktop) {
      // The desktop app ships the web client; it needs to know where the server is (D-086).
      const url = normalizeServerUrl(server);
      if (!url) {
        setError(t('Bitte gib die Adresse deines Mantado-Servers ein, zum Beispiel https://mantado.example.org.'));
        return;
      }
      setServer(url);
      setServerUrl(url);
    }
    setBusy(true);
    const platform = desktop ? 'linux' : 'web';
    try {
      const res =
        mode === 'login'
          ? await api<LoginResponse>('POST', '/auth/login', { username, password, device_name: deviceName, platform, ...(askFactor ? { code: factor.trim() } : {}) }, null)
          : await api<LoginResponse>(
              'POST',
              '/auth/invite/accept',
              { code, username, display_name: displayName, password, device_name: deviceName, platform },
              null,
            );
      await sync.claimFor(res.user.id);
      // A new account on an Android phone: offer the app after the start (D-148).
      if (mode === 'invite' && !desktop) noteNewAccount();
      history.replaceState(null, '', '/');
      setSession({ token: res.token, deviceId: res.device.id, user: res.user });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'code_required') {
        setAskFactor(true);
      } else if (err instanceof ApiRequestError && err.code === 'code_invalid') {
        setFactor('');
        setError(t('Der Code stimmt nicht oder ist abgelaufen. Nimm den nächsten, den die App anzeigt.'));
      } else if (err instanceof ApiRequestError) {
        setError(
          err.status === 401
            ? t('Benutzername oder Passwort stimmt nicht.')
            : err.status === 429
              ? t('Zu viele Versuche. Bitte warte eine Minute.')
              : err.status === 404
                ? t('Die Einladung ist ungültig oder abgelaufen.')
                : err.status === 409
                  ? t('Dieser Benutzername ist schon vergeben.')
                  : err.code === 'validation'
                    ? mode === 'invite'
                      ? t('Bitte prüfe die Eingaben: Benutzername 2–32 Zeichen (Buchstaben, Ziffern, . _ -), Passwort mindestens 10 Zeichen.')
                      : t('Bitte fülle alle Felder aus.')
                    : err.message,
        );
      } else {
        setError(desktop ? t('Der Server ist nicht erreichbar. Stimmt die Adresse, und bist du online?') : t('Der Server ist nicht erreichbar.'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form
        className="login__card"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="login__brand">
          <Logo size={56} />
          <h1>Mantado</h1>
        </div>
        <p className="login__lead">{mode === 'login' ? t('Melde dich an, um deine Aufgaben zu sehen.') : t('Lege dein Konto mit dem Einladungscode an.')}</p>

        {desktop && (
          <label className="field">
            <span className="field__label">
              {t('Server')} <HelpHint id={HELP_LINKS.serverAddress} />
            </span>
            <input
              className="input"
              value={server}
              onChange={(e) => setServer(e.target.value)}
              placeholder="https://mantado.example.org"
              required
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus={!server}
            />
          </label>
        )}
        {mode === 'invite' && (
          <label className="field">
            <span className="field__label">{t('Einladungscode')}</span>
            <input className="input" value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" />
          </label>
        )}
        <label className="field">
          <span className="field__label">{t('Benutzername')}</span>
          <input
            className="input"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setAskFactor(false);
              setFactor('');
            }}
            required
            autoComplete="username"
            autoCapitalize="none"
            autoFocus={!desktop || !!server}
          />
        </label>
        {mode === 'invite' && (
          <label className="field">
            <span className="field__label">{t('Anzeigename')}</span>
            <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={60} />
          </label>
        )}
        <label className="field">
          <span className="field__label">{t('Passwort')}</span>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={mode === 'invite' ? 10 : undefined}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </label>
        {mode === 'login' && askFactor && (
          <label className="field">
            <span className="field__label">{t('Code aus der Authenticator-App')}</span>
            <input
              className="input"
              value={factor}
              onChange={(e) => setFactor(e.target.value)}
              required
              minLength={6}
              maxLength={40}
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
            />
            <span className="hint">{t('Ohne Handy geht auch einer deiner Wiederherstellungscodes.')}</span>
          </label>
        )}
        <label className="field">
          <span className="field__label">{t('Name dieses Geräts')}</span>
          <input className="input" value={deviceName} onChange={(e) => setDeviceName(e.target.value)} required maxLength={80} />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
          {mode === 'login' ? t('Anmelden') : t('Konto anlegen')}
        </button>
        <button
          type="button"
          className="link login__switch"
          onClick={() => {
            setMode(mode === 'login' ? 'invite' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? t('Ich habe einen Einladungscode') : t('Zurück zur Anmeldung')}
        </button>
      </form>
    </div>
  );
}

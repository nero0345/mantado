// After creating an account in the browser of an Android phone, the web client offers the
// Android app once (D-148). The login page notes the new account; the offer appears after the
// first start, if the server has an app to download.

const KEY = 'mantado.androidOffer';

interface UserAgentData {
  platform?: string;
}

/** True for a browser on Android, also with "desktop site" switched on where the browser says so. */
export function isAndroidBrowser(
  userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  uaData: UserAgentData | undefined = typeof navigator === 'undefined' ? undefined : (navigator as { userAgentData?: UserAgentData }).userAgentData,
): boolean {
  return uaData?.platform === 'Android' || /\bAndroid\b/i.test(userAgent);
}

/** Called after an invitation was accepted in the browser. */
export function noteNewAccount(android: boolean = isAndroidBrowser()): void {
  if (!android) return;
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // storage unavailable: no offer
  }
}

export function androidOfferPending(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Opens the Android app with server address and user name filled in (D-153). A custom scheme
 * needs no verified domain, unlike an app link; the password is never part of it.
 */
export function appLoginLink(server: string, username: string): string {
  return `mantado://login?server=${encodeURIComponent(server)}&user=${encodeURIComponent(username)}`;
}

/** The offer was shown or there is nothing to offer: never again. */
export function clearAndroidOffer(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}

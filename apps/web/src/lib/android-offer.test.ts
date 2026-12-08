// Offer of the Android app after a new account in the phone's browser (D-148).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { androidOfferPending, appLoginLink, clearAndroidOffer, isAndroidBrowser, noteNewAccount } from './android-offer.ts';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

const PIXEL = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const FIREFOX_ANDROID = 'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1';

describe('Android app offer', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('recognises Android browsers only', () => {
    expect(isAndroidBrowser(PIXEL, undefined)).toBe(true);
    expect(isAndroidBrowser(FIREFOX_ANDROID, undefined)).toBe(true);
    expect(isAndroidBrowser(LINUX, undefined)).toBe(false);
    expect(isAndroidBrowser(IPHONE, undefined)).toBe(false);
  });

  it('sees through "desktop site" when the browser names the platform', () => {
    expect(isAndroidBrowser(LINUX, { platform: 'Android' })).toBe(true);
    expect(isAndroidBrowser(LINUX, { platform: 'Linux' })).toBe(false);
  });

  it('is offered once after a new account on Android', () => {
    expect(androidOfferPending()).toBe(false);
    noteNewAccount(false);
    expect(androidOfferPending()).toBe(false);
    noteNewAccount(true);
    expect(androidOfferPending()).toBe(true);
    clearAndroidOffer();
    expect(androidOfferPending()).toBe(false);
  });

  it('stays quiet without storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => noteNewAccount(true)).not.toThrow();
    expect(androidOfferPending()).toBe(false);
    expect(() => clearAndroidOffer()).not.toThrow();
  });
});

describe('sign-in link for the app', () => {
  it('carries server and user name, encoded', () => {
    expect(appLoginLink('https://mantado.example.org', 'anna')).toBe('mantado://login?server=https%3A%2F%2Fmantado.example.org&user=anna');
    expect(appLoginLink('http://192.168.1.5:3000', 'a&b')).toBe('mantado://login?server=http%3A%2F%2F192.168.1.5%3A3000&user=a%26b');
  });
});

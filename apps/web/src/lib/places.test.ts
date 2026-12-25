import { describe, expect, it } from 'vitest';
import { placeHref } from './places.ts';

describe('place links (D-202)', () => {
  it('open the maps app of the device and encode the place', () => {
    const place = 'Café „Süd“ & Co,\nHauptstr. 5';
    const q = 'Caf%C3%A9%20%E2%80%9ES%C3%BCd%E2%80%9C%20%26%20Co%2C%20Hauptstr.%205';
    expect(placeHref(place, 'Mozilla/5.0 (Linux; Android 16; Pixel 7)')).toEqual({ href: `geo:0,0?q=${q}`, map: true });
    expect(placeHref(place, 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)').href).toBe(`https://maps.apple.com/?q=${q}`);
    expect(placeHref(place, 'Mozilla/5.0 (Macintosh)', true).href).toBe(`https://maps.apple.com/?q=${q}`);
    expect(placeHref(place, 'Mozilla/5.0 (X11; Linux x86_64)').href).toBe(`https://www.openstreetmap.org/search?query=${q}`);
  });

  it('open a meeting link as it is, and never another scheme', () => {
    expect(placeHref('Online: https://meet.example.org/abc.', 'Android')).toEqual({ href: 'https://meet.example.org/abc', map: false });
    expect(placeHref('javascript:alert(1)', 'X11').href).toBe('https://www.openstreetmap.org/search?query=javascript%3Aalert(1)');
  });
});

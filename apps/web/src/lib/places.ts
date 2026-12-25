// "Ort" opens in the maps app (D-202): the phone's own one, or OpenStreetMap on a computer. An
// address of an online meeting in that field simply opens as a link.
import { linksIn } from '@family-tasks/shared';

export function placeHref(place: string, userAgent: string, touchMac = false): { href: string; map: boolean } {
  const link = linksIn(place)[0];
  if (link) return { href: link.href, map: false };
  const q = encodeURIComponent(place.replace(/\s+/g, ' ').trim());
  if (/Android/.test(userAgent)) return { href: `geo:0,0?q=${q}`, map: true };
  // iPads pretend to be a Mac, but have a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || touchMac) return { href: `https://maps.apple.com/?q=${q}`, map: true };
  return { href: `https://www.openstreetmap.org/search?query=${q}`, map: true };
}

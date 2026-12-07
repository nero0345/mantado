// The manta easter egg (D-117): every kind draws, the dark header gets the darker colours.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MANTA_VARIANTS, mantaVariant } from '@family-tasks/shared';
import { MantaDrawing, MantaPicker } from './Manta.tsx';

describe('manta drawing', () => {
  it('draws every kind without broken numbers', () => {
    for (const v of MANTA_VARIANTS) {
      const html = renderToStaticMarkup(<MantaDrawing variant={v} spread={0.8} phase={1} look={{ ink: '#35628a' }} />);
      expect(html, v.id).toContain('<svg');
      expect(html, v.id).not.toContain('NaN');
      expect(html, v.id).not.toContain('undefined');
    }
  });

  it('uses the darker colours only on the dark header', () => {
    const nacht = mantaVariant('nacht');
    expect(renderToStaticMarkup(<MantaDrawing variant={nacht} look={{ ink: '#fff' }} />)).toContain('#141c24');
    const dark = renderToStaticMarkup(<MantaDrawing variant={nacht} look={{ ink: '#fff', darkHeader: true }} />);
    expect(dark).toContain('#070b0f');
    expect(dark).not.toContain('#141c24');
  });

  it('cuts the Bauhaus shapes to the body', () => {
    const html = renderToStaticMarkup(<MantaDrawing variant={mantaVariant('bauhaus')} look={{ ink: '#fff' }} />);
    const id = /<clipPath id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`clip-path="url(#${id})"`);
  });

  it('draws the shadow and line kinds in the colour of the surroundings', () => {
    expect(renderToStaticMarkup(<MantaDrawing variant={mantaVariant('linie')} look={{ ink: '#a9cde3' }} />)).toContain('stroke="#a9cde3"');
  });

  it('offers all kinds in the settings with the default chosen', () => {
    const html = renderToStaticMarkup(<MantaPicker />);
    expect(html.match(/role="radio"/g)).toHaveLength(MANTA_VARIANTS.length);
    expect(html).toMatch(/aria-checked="true"[^>]*>.*?Nachtschwarz/);
  });
});

// Wave header and band of the web client (D-116), drawn like the Android app (D-106, D-107).
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FlatWaveBand, WaveHeader } from './PageHeader.tsx';

describe('page header', () => {
  it('shows title, subtitle and actions above a wave with the light line', () => {
    const html = renderToStaticMarkup(<WaveHeader title="Start" subtitle="Samstag, 5. Dezember" actions={<button>Neu</button>} />);
    expect(html).toContain('<h1>Start</h1>');
    expect(html).toContain('Samstag, 5. Dezember');
    expect(html).toContain('<button>Neu</button>');
    // The line uses the gradient defined next to it.
    const id = /<linearGradient id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`stroke="url(#${id})"`);
    // Uneven edge: the trough sits at two thirds, the swell on the left.
    expect(html).toContain('M0 0H1000V12C900 55 800 95 660 84');
  });

  it('leaves out what is not given', () => {
    const html = renderToStaticMarkup(<WaveHeader title="Aufgaben" />);
    expect(html).not.toContain('wave-header__subtitle');
    expect(html).not.toContain('wave-header__actions');
  });

  it('gives sub pages only the flat band without the line', () => {
    const html = renderToStaticMarkup(<FlatWaveBand />);
    expect(html).toContain('wave-band');
    expect(html).toContain('wave__fill');
    expect(html).not.toContain('wave__line');
  });
});

import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quick-parse.ts';

// Wednesday, 9 December 2026.
const TODAY = '2026-12-09';
const TOPICS = [
  { id: 'h', name: 'Haushalt' },
  { id: 's', name: 'Sommer Urlaub' },
  { id: 'g', name: 'Garten' },
];
const p = (text: string, ignore: string[] = []) => parseQuickAdd(text, TODAY, TOPICS, new Set(ignore as never[]));

describe('quick add understands the text (D-162)', () => {
  it('reads the example from the help', () => {
    expect(p('Zahnarzt morgen 10 Uhr #Haushalt !hoch')).toMatchObject({
      title: 'Zahnarzt',
      due_date: '2026-12-10',
      due_time: '10:00',
      topic_id: 'h',
      priority: 3,
    });
  });

  it('knows relative days in German and English', () => {
    expect(p('Müll heute').due_date).toBe(TODAY);
    expect(p('Müll übermorgen').due_date).toBe('2026-12-11');
    expect(p('call mum tomorrow').due_date).toBe('2026-12-10');
    expect(p('Reifen in 3 Tagen').due_date).toBe('2026-12-12');
    expect(p('Reifen in zwei Wochen').due_date).toBe('2026-12-23');
    expect(p('dentist in a month').due_date).toBe('2027-01-09');
    expect(p('Plan nächste Woche').due_date).toBe('2026-12-14');
  });

  it('takes the next weekday, never today', () => {
    expect(p('Sport am Freitag').due_date).toBe('2026-12-11');
    expect(p('Sport Mittwoch').due_date).toBe('2026-12-16');
    expect(p('gym next monday')).toMatchObject({ title: 'gym', due_date: '2026-12-14' });
  });

  it('reads dates, with the coming year when the day has passed', () => {
    expect(p('Geschenke 24.12.').due_date).toBe('2026-12-24');
    expect(p('Steuer am 31.5.').due_date).toBe('2027-05-31');
    expect(p('Steuer 31.5.2028').due_date).toBe('2028-05-31');
    expect(p('Party 3. Januar').due_date).toBe('2027-01-03');
    expect(p('party jan 3rd').due_date).toBe('2027-01-03');
    expect(p('Termin 2027-02-01').due_date).toBe('2027-02-01');
    expect(p('Termin 31.2.').parts).toEqual([]);
  });

  it('reads times; a time alone means today', () => {
    expect(p('Anruf um 14:30')).toMatchObject({ title: 'Anruf', due_date: TODAY, due_time: '14:30' });
    expect(p('Anruf 9.15 Uhr').due_time).toBe('09:15');
    expect(p('call at 3pm').due_time).toBe('15:00');
    expect(p('call 12am').due_time).toBe('00:00');
    expect(p('Anruf um 25').parts).toEqual([]);
  });

  it('reads priorities', () => {
    expect(p('Rechnung !1').priority).toBe(1);
    expect(p('Rechnung !mittel').priority).toBe(2);
    expect(p('Rechnung !!!').priority).toBe(3);
    expect(p('Rechnung !!').priority).toBe(2);
    expect(p('Hallo!hoch').priority).toBeNull();
  });

  it('matches the longest project name, also with spaces', () => {
    expect(p('Koffer #sommer urlaub packen')).toMatchObject({ title: 'Koffer packen', topic_id: 's' });
    expect(p('Rasen #Gartenhaus').topic_id).toBeNull();
    expect(p('Rasen #Unbekannt').parts).toEqual([]);
  });

  it('leaves words inside other words alone', () => {
    expect(p('Heute-Show schauen').parts).toEqual([]);
    expect(p('Morgenroutine planen').parts).toEqual([]);
    expect(p('Version 1.2.3 testen').parts).toEqual([]);
  });

  it('keeps the text when nothing would be left', () => {
    expect(p('Morgen')).toMatchObject({ title: 'Morgen', due_date: null, parts: [] });
  });

  it('keeps ignored parts in the title', () => {
    expect(p('Brot morgen #Haushalt', ['date'])).toMatchObject({ title: 'Brot morgen', due_date: null, topic_id: 'h' });
  });

  it('reports the parts in order', () => {
    expect(p('Zahnarzt morgen um 10 Uhr').parts.map((x) => [x.kind, x.text])).toEqual([
      ['date', 'morgen'],
      ['time', 'um 10 Uhr'],
    ]);
  });

  it('knows coming months and years (D-186)', () => {
    expect(p('Steuer nächsten Monat')).toMatchObject({ title: 'Steuer', due_date: '2027-01-01' });
    expect(p('Steuer im kommenden Monat').due_date).toBe('2027-01-01');
    expect(p('taxes next month').due_date).toBe('2027-01-01');
    expect(p('Urlaub nächstes Jahr')).toMatchObject({ title: 'Urlaub', due_date: '2027-01-01' });
    expect(p('Urlaub im nächsten Jahr').due_date).toBe('2027-01-01');
    expect(p('holiday next year').due_date).toBe('2027-01-01');
    expect(p('Pass in einem Jahr').due_date).toBe('2027-12-09');
    expect(p('Pass in 2 Jahren').due_date).toBe('2028-12-09');
    expect(p('Plan übernächste Woche').due_date).toBe('2026-12-21');
    expect(p('Miete Ende des Monats').due_date).toBe('2026-12-31');
    expect(p('Miete bis zum Monatsende')).toMatchObject({ title: 'Miete', due_date: '2026-12-31' });
    expect(p('pay rent at the end of the month')).toMatchObject({ title: 'pay rent', due_date: '2026-12-31' });
    expect(p('Bilanz Jahresende').due_date).toBe('2026-12-31');
  });

  it('knows times of day (D-186)', () => {
    expect(p('Müll heute Abend')).toMatchObject({ title: 'Müll', due_date: TODAY, due_time: '18:00' });
    expect(p('Bäcker morgen früh')).toMatchObject({ title: 'Bäcker', due_date: '2026-12-10', due_time: '08:00' });
    expect(p('Bäcker morgen Morgen').due_time).toBe('08:00');
    expect(p('Joggen am Morgen')).toMatchObject({ title: 'Joggen', due_date: TODAY, due_time: '08:00' });
    expect(p('Joggen morgens')).toMatchObject({ due_date: TODAY, due_time: '08:00' });
    expect(p('Anruf vormittags').due_time).toBe('10:00');
    expect(p('Essen heute Mittag').due_time).toBe('12:00');
    expect(p('Post nachmittags').due_time).toBe('15:00');
    expect(p('Kino Freitagabend')).toMatchObject({ title: 'Kino', due_date: '2026-12-11', due_time: '18:00' });
    expect(p('Kino am Sonntagnachmittag')).toMatchObject({ title: 'Kino', due_date: '2026-12-13', due_time: '15:00' });
    expect(p('Kino Freitag Abend').due_time).toBe('18:00');
    expect(p('Teleskop nachts').due_time).toBe('22:00');
    expect(p('Teleskop in der Nacht').due_time).toBe('22:00');
    expect(p('call mum tomorrow morning')).toMatchObject({ title: 'call mum', due_date: '2026-12-10', due_time: '08:00' });
    expect(p('call mum tonight')).toMatchObject({ title: 'call mum', due_date: TODAY, due_time: '18:00' });
    expect(p('lunch at noon').due_time).toBe('12:00');
  });

  it('puts a clock time into the half of the day that is named (D-186)', () => {
    expect(p('Kino morgen Abend um 8')).toMatchObject({ title: 'Kino', due_date: '2026-12-10', due_time: '20:00' });
    expect(p('Kino um 8 Uhr abends').due_time).toBe('20:00');
    expect(p('Kino abends 20 Uhr').due_time).toBe('20:00');
    expect(p('Zug um 2 nachts').due_time).toBe('02:00');
    expect(p('Zug um 11 nachts').due_time).toBe('23:00');
    expect(p('Essen um 1 mittags').due_time).toBe('13:00');
    expect(p('Bäcker morgen früh um 7').due_time).toBe('07:00');
    expect(p('Kino um 8 Uhr abends').parts.map((x) => [x.kind, x.text])).toEqual([
      ['time', 'um 8 Uhr'],
      ['time', 'abends'],
    ]);
  });

  it('leaves times of day inside the title alone (D-186)', () => {
    expect(p('Feierabend planen').parts).toEqual([]);
    expect(p('Abendessen kochen').parts).toEqual([]);
    expect(p('Nacht der Museen').parts).toEqual([]);
    expect(p('Frühstück machen').parts).toEqual([]);
    expect(p('Morgenroutine morgen').due_time).toBeNull();
    expect(p('gemeinsam morgen kochen')).toMatchObject({ title: 'gemeinsam kochen', due_date: '2026-12-10' });
    expect(p('Freitags Sport').parts).toEqual([]);
    expect(p('Kino heute Abend', ['time'])).toMatchObject({ title: 'Kino Abend', due_date: TODAY, due_time: null });
  });

  it('takes only the first of each kind', () => {
    expect(p('morgen oder übermorgen anrufen')).toMatchObject({ title: 'oder übermorgen anrufen', due_date: '2026-12-10' });
  });
});

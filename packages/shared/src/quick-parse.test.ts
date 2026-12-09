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

  it('takes only the first of each kind', () => {
    expect(p('morgen oder übermorgen anrufen')).toMatchObject({ title: 'oder übermorgen anrufen', due_date: '2026-12-10' });
  });
});

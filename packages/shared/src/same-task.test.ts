import { describe, expect, it } from 'vitest';
import { sameWords, titleWords } from './same-task.ts';

const same = (a: string, b: string) => sameWords(titleWords(a), titleWords(b));

describe('same task (D-220)', () => {
  it.each([
    ['Auto Waschen', 'Autowäsche'], ['Auto Waschen', 'Waschen Auto'], ['Autowäsche', 'Waschen Auto'], ['Rasen mähen', 'Rasenmähen'],
    ['Müll rausbringen', 'Den Müll raus bringen!'], ['Reifenwechsel', 'Reifen wechseln'], ['Termin beim Zahnarzt', 'Zahnarzttermin'],
    ['Geburtstagsfeier planen', 'Geburtstag Feier planen'], ['Ölwechsel', 'Öl wechseln'], ['Auto in der Garage waschen', 'Autowäsche Garage'], ['Wash the car', 'car washing'],
    ['Auto waschen', 'Auto wachsen'], ['Müll rausbringen', 'Müll rausbrigen'], ['Wagenwäsche', 'Auto waschen'], ['Bad putzen', 'Badreinigung'],
    ['Oma anrufen', 'mit Oma telefonieren'], ['Reifen tauschen', 'Reifenwechsel'], ['Küchenschrank', 'Schrank Küche'], ['Küche putzen', 'Küchen putzen'], ['Taschenrechner', 'Taschen Rechner'],
  ])('%s = %s', (a, b) => {
    expect(same(a, b)).toBe(true);
    expect(same(b, a)).toBe(true);
  });

  it.each([
    ['Auto waschen', 'Auto'], ['Auto waschen', 'Wäsche waschen'], ['Waschen', 'Wäsche waschen'], ['Auto waschen', 'Fahrrad waschen'],
    ['Rate 1 zahlen', 'Rate 2 zahlen'], ['Oma anrufen', 'Opa anrufen'], ['Auto waschen', 'Auto waschen und saugen'], ['An', 'Auf'], ['', ''],
    ['Kind anmelden', 'Kind abmelden'], ['Keller aufräumen', 'Keller ausräumen'], ['Rechnung 1234567', 'Rechnung 1234568'], ['Kissen waschen', 'Kisten waschen'],
    ['Küche putzen', 'Kuchen putzen'], ['Schule anrufen', 'Schüler anrufen'], ['Rechner bezahlen', 'Rechnung bezahlen'], ['Christian schreiben', 'Christina schreiben'],
  ])('%s ≠ %s', (a, b) => {
    expect(same(a, b)).toBe(false);
    expect(same(b, a)).toBe(false);
  });

  it('stays quick with long titles', () => {
    const start = performance.now();
    same('ab '.repeat(160), 'ab'.repeat(240));
    same('ab ab ab ab ab ac', 'ab'.repeat(200));
    expect(performance.now() - start).toBeLessThan(100);
  });
});

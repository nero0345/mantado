// "Gibt es schon" (D-220): finds open tasks that mean the same as a new title. Case, accents,
// punctuation, small words, word order and endings do not matter, and neither does writing two
// words as one: "Auto waschen", "Waschen Auto" and "Autowäsche" are the same. A few everyday words
// with the same meaning count as one ("Wagen", "Auto"), and so does a typo in a longer word.
// Only a hint; the user decides.
//
// The rules are shared with the Android app through packages/shared/fixtures/rules.json.
import { normalizeSearchText } from './search.ts';
import type { Task, Topic } from './types.ts';
import { compareByDate, isListable, withoutArchived } from './views.ts';

const SMALL_WORDS = new Set(
  ('der die das den dem des ein eine einen einem einer eines am an auf bei beim fur im in ins mit und vom von zu zum zur bitte noch mal ' +
    'the a and at for of on to with please').split(' '),
);

/** Longest first; a word keeps at least three letters. */
const ENDINGS = ['ungen', 'ung', 'ing', 'ern', 'en', 'er', 'em', 'es', 'e', 'n', 's'];
/** What may stand between the parts of a compound: "Rasen" + "mähen", "Geburtstag" + s + "Feier". */
const LINKS = ['', 's', 'es', 'n', 'en', 'e', 'er'];
/** A compound of more parts than this is not looked at. */
const MAX_PARTS = 6;

/** Everyday words that mean the same in a task. Written as `normalizeSearchText` leaves them. */
export const SAME_MEANING: readonly (readonly string[])[] = [
  ['auto', 'wagen', 'pkw'],
  ['putzen', 'reinigen', 'saubern'],
  ['kaufen', 'besorgen'],
  ['mull', 'abfall'],
  ['anrufen', 'telefonieren'],
  ['zahlen', 'bezahlen', 'uberweisen'],
  ['wechseln', 'tauschen', 'austauschen'],
  ['reparieren', 'reparatur'],
  ['giessen', 'wassern'],
  ['kehren', 'fegen'],
  ['arzt', 'doktor'],
  ['handy', 'smartphone'],
  ['fernseher', 'tv'],
  ['trash', 'garbage', 'rubbish'],
  ['repair', 'fix'],
];

/** Words that would lose what tells them apart from another word, in lower case with their umlauts. */
export const OWN_WORDS: Readonly<Record<string, string>> = {
  küche: 'kueche', küchen: 'kueche', schüler: 'schueler', schülern: 'schueler', kohle: 'kohle', kohlen: 'kohle', poster: 'poster',
  rechner: 'rechner', zeitung: 'zeitung', zeitungen: 'zeitung', leiter: 'leiter', leitern: 'leiter', messer: 'messer', mauer: 'mauer',
  christian: 'christian', christina: 'christina',
};

export interface TitleWord {
  /** As written, without accents. */
  word: string;
  /** What words are compared by: without ending, and one word for all of the same meaning. */
  stem: string;
}

function withoutEnding(word: string): string {
  const ending = ENDINGS.find((e) => word.endsWith(e) && word.length - e.length >= 3);
  return ending ? word.slice(0, -ending.length) : word;
}

const MEANING = new Map(SAME_MEANING.flatMap((group) => group.map((w) => [withoutEnding(w), group.map(withoutEnding)] as const)));
const OWN_STEMS = new Set(Object.values(OWN_WORDS));

/** The words of a title that count for the comparison. */
export function titleWords(title: string): TitleWord[] {
  const all = title.normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((raw) => {
    const word = normalizeSearchText(raw);
    const lower = raw.toLocaleLowerCase('de-DE');
    const stem = withoutEnding(word);
    return { word, stem: Object.hasOwn(OWN_WORDS, lower) ? OWN_WORDS[lower]! : (MEANING.get(stem)?.[0] ?? stem) };
  });
  const words = all.filter((w) => !SMALL_WORDS.has(w.word));
  return words.length > 0 ? words : all;
}

const TYPO_LENGTH = 7;
const LETTERS = /^\p{L}+$/u;

/**
 * One letter wrong, missing, too many or up to two places off ("wachsen" for "waschen"), in a longer
 * word without digits. The first two letters have to be right: "anmelden" is not "abmelden", and
 * "aufräumen" is not "ausräumen" either.
 */
function isTypo(a: TitleWord, b: TitleWord): boolean {
  const [short, long] = a.word.length <= b.word.length ? [a.word, b.word] : [b.word, a.word];
  if (short.length < TYPO_LENGTH || long.length - short.length > 1 || short.slice(0, 2) !== long.slice(0, 2)) return false;
  if (OWN_STEMS.has(a.stem) || OWN_STEMS.has(b.stem) || !LETTERS.test(short) || !LETTERS.test(long)) return false;
  const [x, y] = [short.slice(0, 3), long.slice(0, 3)];
  if ((x === 'auf' && y === 'aus') || (x === 'aus' && y === 'auf')) return false;
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  if (long.length > short.length) return short.slice(i) === long.slice(i + 1);
  let end = short.length;
  while (end > i && short[end - 1] === long[end - 1]) end--;
  const [p, q] = [short.slice(i, end), long.slice(i, end)];
  return p.length <= 1 || (p.length <= 3 && (p.slice(1) + p[0]! === q || q.slice(1) + q[0]! === p));
}

/** Everything a word may look like inside a compound. */
function formsOf(part: TitleWord): string[] {
  return MEANING.get(part.stem) ?? [withoutEnding(part.word)];
}

/** Whether `parts`, each used once and in any order, make up the compounds. */
function composes(compounds: readonly TitleWord[], parts: readonly TitleWord[]): boolean {
  if (compounds.length === 0 || parts.length > MAX_PARTS || parts.length <= compounds.length) return false;
  const wholes = compounds.map((c) => withoutEnding(c.word));
  const pieces = parts.map((p) => ({ word: p.word, forms: formsOf(p) }));
  // Most pairs end here: no part starts the first compound.
  if (!pieces.some((p) => p.forms.some((f) => wholes[0]!.startsWith(f)))) return false;
  const fits = (index: number, rest: string, left: typeof pieces): boolean => {
    if (rest === '') return index + 1 === wholes.length ? left.length === 0 : fits(index + 1, wholes[index + 1]!, left);
    return left.some((part, i) => {
      const others = left.filter((_, k) => k !== i);
      return part.forms.some((form) => form.length >= 2 && rest.startsWith(form) && LINKS.some((link) => rest.startsWith(form + link) && fits(index, rest.slice(form.length + link.length), others))) ||
        (part.word.length >= 2 && rest.startsWith(part.word) && fits(index, rest.slice(part.word.length), others));
    });
  };
  return fits(0, wholes[0]!, pieces);
}

/** Takes the words that have a partner out of both lists. */
function cancel(a: readonly TitleWord[], b: readonly TitleWord[], equal: (x: TitleWord, y: TitleWord) => boolean): [TitleWord[], TitleWord[]] {
  const restB = [...b];
  const restA = a.filter((w) => {
    const i = restB.findIndex((x) => equal(w, x));
    if (i !== -1) restB.splice(i, 1);
    return i === -1;
  });
  return [restA, restB];
}

export function sameWords(a: readonly TitleWord[], b: readonly TitleWord[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  // What is left without equal words may differ by a typo, or be one word here and two there.
  let [restA, restB] = cancel(a, b, (x, y) => x.stem === y.stem);
  if (restA.length > 0 && restB.length > 0) [restA, restB] = cancel(restA, restB, isTypo);
  if (restA.length === 0 && restB.length === 0) return true;
  return composes(restA, restB) || composes(restB, restA);
}

/** An open task with its words, so that typing does not take every title apart again. */
export interface OpenTitle {
  task: Task;
  words: TitleWord[];
}

/** What a new task is compared with: open tasks, without subtasks, shopping items and the archive. */
export function openTitles(tasks: readonly Task[], topics: readonly Topic[]): OpenTitle[] {
  const shopping = new Set(topics.filter((t) => t.shopping).map((t) => t.id));
  return withoutArchived(tasks, topics)
    .filter((t) => isListable(t) && t.status !== 'done' && !(t.topic_id && shopping.has(t.topic_id)))
    .map((task) => ({ task, words: titleWords(task.title) }));
}

/** The open tasks that mean the same as `title`, the next due first. */
export function sameOpenTasks(title: string, open: readonly OpenTitle[]): Task[] {
  const words = titleWords(title);
  return open.filter((o) => sameWords(words, o.words)).map((o) => o.task).sort(compareByDate);
}

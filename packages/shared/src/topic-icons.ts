// Symbols for projects (D-166). The key is stored in topics.icon; web (lucide) and Android
// (Material) each map it to their own drawing. A key a client does not know shows the colour dot.
//
// New projects get a guess from their name ("Sommerurlaub" → travel), which the dialog shows
// preselected. The rules are shared with the Android app through fixtures/rules.json.

export const TOPIC_ICONS = [
  'home', 'cart', 'work', 'travel', 'garden', 'school', 'book', 'heart',
  'health', 'car', 'tools', 'gift', 'pet', 'baby', 'sport', 'money',
  'food', 'party', 'music', 'camera', 'computer', 'cleaning', 'sun', 'star',
] as const;

export type TopicIcon = (typeof TOPIC_ICONS)[number];

export function isTopicIcon(key: string | null | undefined): key is TopicIcon {
  return key != null && (TOPIC_ICONS as readonly string[]).includes(key);
}

/** Words that suggest a symbol, German and English, lower case. Order matters: first match wins. */
const GUESS: readonly [TopicIcon, readonly string[]][] = [
  ['cart', ['einkauf', 'einkaufen', 'supermarkt', 'lebensmittel', 'drogerie', 'shopping', 'groceries', 'grocery']],
  ['tools', ['baumarkt', 'renovierung', 'reparatur', 'reparaturen', 'heimwerken', 'handwerk', 'umbau', 'diy', 'repair', 'repairs', 'renovation']],
  ['cleaning', ['putzen', 'putzplan', 'sauber', 'cleaning', 'chores']],
  ['home', ['haushalt', 'wohnung', 'haus', 'zuhause', 'household', 'home', 'house', 'flat']],
  ['work', ['arbeit', 'büro', 'job', 'firma', 'work', 'office']],
  ['travel', ['urlaub', 'reise', 'reisen', 'ferien', 'flug', 'holiday', 'holidays', 'vacation', 'trip', 'travel']],
  ['garden', ['garten', 'balkon', 'pflanzen', 'garden', 'plants']],
  ['school', ['schule', 'uni', 'studium', 'hausaufgaben', 'school', 'homework', 'university']],
  ['book', ['lesen', 'buch', 'bücher', 'books', 'reading']],
  ['health', ['arzt', 'ärzte', 'gesundheit', 'medizin', 'health', 'doctor', 'medical']],
  ['car', ['auto', 'kfz', 'fahrzeug', 'car', 'vehicle']],
  ['gift', ['geschenk', 'geschenke', 'geburtstag', 'weihnachten', 'gift', 'gifts', 'birthday', 'christmas']],
  ['pet', ['hund', 'katze', 'haustier', 'tierarzt', 'dog', 'cat', 'pet', 'pets', 'vet']],
  ['baby', ['baby', 'kinder', 'kind', 'kita', 'kids', 'children']],
  ['sport', ['sport', 'training', 'fitness', 'verein', 'gym', 'workout']],
  ['money', ['finanzen', 'geld', 'steuer', 'steuern', 'rechnungen', 'versicherung', 'finance', 'finances', 'money', 'tax', 'taxes', 'bills']],
  ['food', ['kochen', 'rezepte', 'essen', 'cooking', 'recipes', 'meals']],
  ['party', ['party', 'feier', 'fest', 'hochzeit', 'wedding']],
  ['music', ['musik', 'music', 'band']],
  ['camera', ['foto', 'fotos', 'photo', 'photos']],
  ['computer', ['computer', 'it', 'pc', 'technik', 'tech']],
];

/** Whether a word of the name means the keyword: equal, or (from 4 letters) as start or end of a compound. */
function wordMatches(word: string, key: string): boolean {
  if (word === key) return true;
  return key.length >= 4 && (word.startsWith(key) || word.endsWith(key));
}

/** A symbol that fits the name of a new project, or null. Shopping lists without a match get the cart. */
export function guessTopicIcon(name: string, shopping = false): TopicIcon | null {
  const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (const word of words) {
    for (const [icon, keys] of GUESS) {
      if (keys.some((k) => wordMatches(word, k))) return icon;
    }
  }
  return shopping ? 'cart' : null;
}

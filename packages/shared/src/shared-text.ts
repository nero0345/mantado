// What another app shares with the installed web app (D-206) becomes a task. The same rule as in the
// Android app (core/SharedText.kt, D-120), with common test cases in fixtures/rules.json.

export const MAX_SHARED_TITLE = 120;
/** The server's limit for a description; a longer one would be refused and the text lost. */
export const MAX_DESCRIPTION = 4000;

const shorten = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

/**
 * A subject becomes the title and the text the description. Without one, a short single line is the
 * title; longer text gives its first line as title and keeps everything as description.
 */
export function sharedTask(subject: string | null, text: string | null): { title: string; description: string | null } {
  const s = (subject ?? '').trim();
  const t = (text ?? '').trim();
  if (s) return { title: shorten(s, MAX_SHARED_TITLE), description: t && t !== s ? shorten(t, MAX_DESCRIPTION) : null };
  const first = t.split(/\r\n|\n|\r/).map((l) => l.trim()).find((l) => l) ?? '';
  const single = first === t && t.length <= MAX_SHARED_TITLE;
  return { title: shorten(first, MAX_SHARED_TITLE), description: single || !t ? null : shorten(t, MAX_DESCRIPTION) };
}

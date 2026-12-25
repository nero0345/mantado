// Text that is typed but not saved yet carries data-unsaved, and an open dialog counts as well. The
// reload after an app update (D-013) waits for both, so it does not throw a draft away (D-207).

const DRAFT = '[data-unsaved], dialog[open]';
const LOOK_AGAIN_MS = 2_000;

export function reloadWhenSaved(reload: () => void, page: Pick<Document, 'querySelector'> = document): void {
  if (!page.querySelector(DRAFT)) return reload();
  setTimeout(() => reloadWhenSaved(reload, page), LOOK_AGAIN_MS);
}

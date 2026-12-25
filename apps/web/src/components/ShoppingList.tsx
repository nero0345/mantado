// A project in shopping-list mode (D-124): one tap ticks an item off, ticked items move down
// (struck through, a tap brings them back), and one button clears all of them.
// Open items are grouped by department in store order, and a count can be raised and lowered
// with + and − (D-157).
import { useMemo } from 'react';
import { Check, ChevronRight, Minus, Plus } from 'lucide-react';
import { buildTopicList, groupBySection, language, OTHER_SECTION, parseShoppingItem, sectionName, stepShoppingItem, t, type Task, type Topic } from '@family-tasks/shared';
import { addShoppingItem, rememberShoppingItems, updateTask } from '../lib/actions.ts';
import { tick } from '../lib/tick.ts';
import { deleteWithUndo, hiddenTaskIds } from '../lib/undo-delete.ts';
import { useTasks } from '../lib/hooks.ts';
import { openTask, showToast } from '../lib/ui-state.ts';

/** The quick-add of a shopping list: the same item again raises its count. */
export async function addToShoppingList(topicId: string, title: string): Promise<void> {
  const raised = await addShoppingItem(topicId, title, hiddenTaskIds());
  if (raised) showToast(t('Schon auf der Liste, jetzt „{title}“', { title: raised }));
}

export function ShoppingList({ topic }: { topic: Topic }) {
  const tasks = useTasks();
  const { open, done } = useMemo(() => buildTopicList(tasks, topic.id, 'manual'), [tasks, topic.id]);
  // A list can do without departments, e.g. for a DIY store (D-159).
  const sorted = topic.shopping_sorted !== false;
  const groups = useMemo(
    () => (sorted ? groupBySection(open, topic.shopping_sections) : [{ section: OTHER_SECTION, items: open }]),
    [open, sorted, topic.shopping_sections],
  );
  // Headings only help when the word list recognised something.
  const headings = groups.some((g) => g.section !== OTHER_SECTION);

  const clearDone = () => {
    void rememberShoppingItems(topic.id, done.map((item) => item.title));
    deleteWithUndo(done, done.length === 1 ? t('Ein Eintrag entfernt') : t('{n} Einträge entfernt', { n: done.length }));
  };

  return (
    <div className="shopping">
      {open.length === 0 && done.length === 0 && <p className="empty">{t('Die Liste ist leer. Unten kommt der erste Eintrag dazu.')}</p>}
      {open.length === 0 && done.length > 0 && <p className="empty">{t('Alles erledigt.')}</p>}
      {groups.map((group) => (
        <section key={group.section} className="shopping__group" aria-label={headings ? sectionName(group.section, language()) : undefined}>
          {headings && <h3 className="shopping__section">{sectionName(group.section, language())}</h3>}
          <ul className="shopping__list">
            {group.items.map((item) => (
              <ShoppingItem key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ))}
      {done.length > 0 && (
        <>
          <div className="shopping__done-head">
            <span>
              {t('Erledigt')} {done.length}
            </span>
            <button type="button" className="btn btn--secondary btn--sm" onClick={clearDone}>
              {t('Erledigte entfernen')}
            </button>
          </div>
          <ul className="shopping__list shopping__list--done">
            {done.map((item) => (
              <ShoppingItem key={item.id} item={item} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function ShoppingItem({ item }: { item: Task }) {
  const done = item.status === 'done';
  const parsed = parseShoppingItem(item.title);
  // The count sits in the + and − control; an amount ("500 g") stays next to the name.
  const stepper = !done && parsed.count !== null && item.access === 'full';
  const name = stepper ? parsed.name : item.title;
  const step = (delta: number) => {
    const next = stepShoppingItem(item.title, delta);
    if (next) void updateTask(item.id, { title: next });
  };
  return (
    <li className={`shopping-item${done ? ' is-done' : ''}`}>
      <button
        type="button"
        className="shopping-item__main"
        aria-pressed={done}
        aria-label={done ? t('„{title}“ wieder öffnen', { title: item.title }) : t('„{title}“ erledigen', { title: item.title })}
        onClick={(e) => void tick(item, e.currentTarget.querySelector('.check'))}
      >
        <span className={`check check--lg${done ? ' is-checked' : ''}`} aria-hidden>
          <span className="check__circle">
            <Check size={18} strokeWidth={3} />
          </span>
        </span>
        <span className="shopping-item__title">
          {!done && parsed.amount ? (
            <>
              <span className="shopping-item__amount">{parsed.amount}</span> {parsed.name}
            </>
          ) : (
            name
          )}
        </span>
      </button>
      {stepper && (
        <span className="stepper" role="group" aria-label={t('Anzahl von „{name}“', { name: parsed.name })}>
          {parsed.count! > 1 && (
            <button type="button" className="stepper__btn" aria-label={t('Eins weniger')} onClick={() => step(-1)}>
              <Minus size={16} />
            </button>
          )}
          {parsed.count! > 1 && (
            <span className="stepper__count" aria-live="polite">
              {parsed.count}×
            </span>
          )}
          <button type="button" className="stepper__btn" aria-label={t('Eins mehr')} onClick={() => step(1)}>
            <Plus size={16} />
          </button>
        </span>
      )}
      <button type="button" className="icon-btn" aria-label={t('Details zu „{title}“', { title: item.title })} onClick={() => openTask(item.id)}>
        <ChevronRight size={18} />
      </button>
    </li>
  );
}

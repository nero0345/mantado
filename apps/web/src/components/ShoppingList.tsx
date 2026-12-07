// A project in shopping-list mode (D-124): one tap ticks an item off, ticked items move down
// (struck through, a tap brings them back), and one button clears all of them.
import { useMemo } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { buildTopicList, t, type Task } from '@family-tasks/shared';
import { deleteTask, toggleDone } from '../lib/actions.ts';
import { useTasks } from '../lib/hooks.ts';
import { openTask } from '../lib/ui-state.ts';

export function ShoppingList({ topicId }: { topicId: string }) {
  const tasks = useTasks();
  const { open, done } = useMemo(() => buildTopicList(tasks, topicId, 'manual'), [tasks, topicId]);

  const clearDone = () => {
    const question = done.length === 1 ? t('Einen erledigten Eintrag entfernen?') : t('{n} erledigte Einträge entfernen?', { n: done.length });
    if (confirm(question)) for (const item of done) void deleteTask(item.id);
  };

  return (
    <div className="shopping">
      {open.length === 0 && done.length === 0 && <p className="empty">{t('Die Liste ist leer. Unten kommt der erste Eintrag dazu.')}</p>}
      {open.length === 0 && done.length > 0 && <p className="empty">{t('Alles erledigt.')}</p>}
      <ul className="shopping__list">
        {open.map((item) => (
          <ShoppingItem key={item.id} item={item} />
        ))}
      </ul>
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
  return (
    <li className={`shopping-item${done ? ' is-done' : ''}`}>
      <button
        type="button"
        className="shopping-item__main"
        aria-pressed={done}
        aria-label={done ? t('„{title}“ wieder öffnen', { title: item.title }) : t('„{title}“ erledigen', { title: item.title })}
        onClick={() => void toggleDone(item)}
      >
        <span className={`check check--lg${done ? ' is-checked' : ''}`} aria-hidden>
          <span className="check__circle">{done && <Check size={18} strokeWidth={3} />}</span>
        </span>
        <span className="shopping-item__title">{item.title}</span>
      </button>
      <button type="button" className="icon-btn" aria-label={t('Details zu „{title}“', { title: item.title })} onClick={() => openTask(item.id)}>
        <ChevronRight size={18} />
      </button>
    </li>
  );
}

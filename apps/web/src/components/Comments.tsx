// "Kommentare" section of the task detail (D-123): a short conversation about the task.
// Everyone who sees the task can write; only the author changes or deletes a comment.
import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, SendHorizontal, Trash2 } from 'lucide-react';
import { t, taskAudience, type Comment, type SyncUser, type Task, type Topic } from '@family-tasks/shared';
import { addComment, deleteComment, editComment } from '../lib/actions.ts';
import { db } from '../lib/db.ts';
import { formatTimestamp, userName } from '../lib/format.ts';
import { Avatar } from './common.tsx';
import { MentionArea } from './MentionArea.tsx';
import { RichText } from './RichText.tsx';

export const MAX_COMMENT = 2000;

export function Comments({
  task,
  root,
  topic,
  me,
  users,
}: {
  task: Task;
  /** The parent of a subtask: whoever sees that can be mentioned. */
  root?: Task;
  topic: Topic | undefined;
  me: string;
  users: Map<string, SyncUser>;
}) {
  const taskId = task.id;
  const rows = useLiveQuery(() => db.comments.where('task_id').equals(taskId).toArray(), [taskId]);
  const comments = useMemo(
    () => (rows ?? []).filter((c) => !c.deleted_at).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [rows],
  );
  const [draft, setDraft] = useState('');
  const everyone = useMemo(() => [...users.values()].filter((u) => !u.disabled), [users]);
  const people = useMemo(() => {
    const audience = taskAudience(root ?? task, topic);
    return everyone.filter((u) => u.id !== me && audience.has(u.id)).sort((a, b) => a.display_name.localeCompare(b.display_name));
  }, [everyone, task, root, topic, me]);

  const send = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    void addComment(taskId, body);
  };

  return (
    <div className="field comments">
      <span className="field__label">
        {t('Kommentare')} {comments.length > 0 && comments.length}
      </span>
      {comments.length > 0 && (
        <ul className="comments__list">
          {comments.map((c) => (
            <CommentRow key={c.id} comment={c} everyone={everyone} people={people} me={me} author={userName(users, c.author_id)} photo={users.get(c.author_id)?.avatar} own={c.author_id === me} />
          ))}
        </ul>
      )}
      <form
        className="comments__add"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <MentionArea
          className="input input--area comments__input"
          people={people}
          everyone={everyone}
          value={draft}
          rows={draft.includes('\n') ? 3 : 1}
          maxLength={MAX_COMMENT}
          placeholder={people.length > 0 ? t('Kommentar schreiben, @ erwähnt jemanden') : t('Kommentar schreiben')}
          aria-label={t('Kommentar schreiben')}
          onText={setDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button type="submit" className="icon-btn" disabled={!draft.trim()} aria-label={t('Senden')}>
          <SendHorizontal size={20} />
        </button>
      </form>
    </div>
  );
}

function CommentRow({
  comment,
  author,
  photo,
  own,
  everyone,
  people,
  me,
}: {
  comment: Comment;
  author: string;
  photo?: string | null;
  own: boolean;
  everyone: SyncUser[];
  people: SyncUser[];
  me: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const cancelled = useRef(false);

  const save = () => {
    const body = editing?.trim() ?? '';
    setEditing(null);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (body && body !== comment.body) void editComment(comment.id, body);
  };

  return (
    <li className="comment">
      <Avatar id={comment.author_id} name={author} size={28} photo={photo} />
      <div className="comment__main">
        <div className="comment__head">
          <span className="comment__author">{author}</span>
          <span className="comment__time">
            {formatTimestamp(comment.created_at)}
            {comment.edited_at && ` · ${t('bearbeitet')}`}
          </span>
          {own && editing === null && (
            <span className="comment__actions">
              <button className="icon-btn icon-btn--sm" aria-label={t('Kommentar bearbeiten')} onClick={() => setEditing(comment.body)}>
                <Pencil size={14} />
              </button>
              <button
                className="icon-btn icon-btn--sm icon-btn--danger"
                aria-label={t('Kommentar löschen')}
                onClick={() => {
                  if (confirm(t('Kommentar löschen?'))) void deleteComment(comment.id);
                }}
              >
                <Trash2 size={14} />
              </button>
            </span>
          )}
        </div>
        {editing === null ? (
          <p className="comment__body">
            <RichText text={comment.body} users={everyone} me={me} />
          </p>
        ) : (
          <MentionArea
            className="input input--area"
            people={people}
            everyone={everyone}
            value={editing}
            rows={3}
            maxLength={MAX_COMMENT}
            autoFocus
            aria-label={t('Kommentar bearbeiten')}
            onText={setEditing}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.target as HTMLTextAreaElement).blur();
              if (e.key === 'Escape') {
                cancelled.current = true;
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
          />
        )}
      </div>
    </li>
  );
}

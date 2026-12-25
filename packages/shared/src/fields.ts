import type { WritableEntity } from './types.ts';

/** Fields a client may send in a change, per entity. */
export const WRITABLE_FIELDS: Record<WritableEntity, readonly string[]> = {
  task: [
    'title',
    'description',
    'topic_id',
    'parent_id',
    'label_ids',
    'due_date',
    'due_time',
    'duration_min',
    'location',
    'priority',
    'status',
    'done_at',
    'assignee_id',
    'recurrence',
    'rotation_ids',
    'skip_count',
    'sort_key',
    'deleted_at',
  ],
  topic: ['name', 'color', 'icon', 'shared', 'member_ids', 'shopping', 'shopping_sections', 'shopping_sorted', 'shopping_known', 'archived', 'sort_key', 'deleted_at'],
  label: ['name', 'color', 'deleted_at'],
  reminder: ['items', 'repeat_min'],
  comment: ['task_id', 'body', 'deleted_at'],
};

/** Fields the assignee of a task may change without having full access (concept: Rechte, Regel 3). */
export const TASK_ASSIGNEE_FIELDS: readonly string[] = ['status', 'done_at', 'due_date', 'due_time', 'skip_count'];

/** Topic fields only the owner may change. */
export const TOPIC_OWNER_FIELDS: readonly string[] = ['shared', 'member_ids', 'archived', 'deleted_at'];

/** Fields that are set once on creation and never change afterwards. */
export const IMMUTABLE_FIELDS: Record<WritableEntity, readonly string[]> = {
  task: ['parent_id'],
  topic: [],
  label: [],
  reminder: [],
  comment: ['task_id'],
};

/** Required fields when a change creates a new record. */
export const REQUIRED_ON_CREATE: Record<WritableEntity, readonly string[]> = {
  task: ['title'],
  topic: ['name'],
  label: ['name'],
  reminder: [],
  comment: ['task_id', 'body'],
};

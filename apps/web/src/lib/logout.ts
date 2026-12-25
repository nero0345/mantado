import { t } from '@family-tasks/shared';
import { api } from './api.ts';
import { clearAvatars } from './avatars.ts';
import { db } from './db.ts';
import { forgetPushSubscription } from './notifications.ts';
import { setSession } from './session.ts';
import { sync } from './sync.ts';

export async function logout(): Promise<void> {
  // Files waiting for their upload would be lost as well.
  const pending = (await sync.client.pendingCount()) + (await db.files.count());
  if (pending > 0 && !confirm(t('{n} Änderungen sind noch nicht übertragen und gehen beim Abmelden verloren. Trotzdem abmelden?', { n: pending }))) {
    return;
  }
  try {
    await api('POST', '/auth/logout');
  } catch {
    // offline: the token stays valid on the server; it can be blocked from another device
  }
  await forgetPushSubscription();
  await sync.reset();
  await clearAvatars();
  setSession(null);
}

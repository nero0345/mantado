import { t } from '@family-tasks/shared';
import { api } from './api.ts';
import { forgetPushSubscription } from './notifications.ts';
import { setSession } from './session.ts';
import { sync } from './sync.ts';

export async function logout(): Promise<void> {
  const pending = await sync.client.pendingCount();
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
  setSession(null);
}

// In-process notifier for the SSE stream: tells open clients of affected users to sync.
export type Listener = (event: { type: 'sync' }) => void;

interface Subscription {
  userId: string;
  deviceId: string;
  listener: Listener;
}

export class EventBus {
  private readonly subs = new Set<Subscription>();

  subscribe(userId: string, deviceId: string, listener: Listener): () => void {
    const sub = { userId, deviceId, listener };
    this.subs.add(sub);
    return () => this.subs.delete(sub);
  }

  /** Notify all devices of the given users except the device that caused the change. */
  notify(userIds: Iterable<string>, exceptDeviceId?: string): void {
    const users = new Set(userIds);
    for (const sub of this.subs) {
      if (users.has(sub.userId) && sub.deviceId !== exceptDeviceId) sub.listener({ type: 'sync' });
    }
  }

  /** Tell one device to check in (new messages in its inbox). */
  notifyDevice(deviceId: string): void {
    for (const sub of this.subs) if (sub.deviceId === deviceId) sub.listener({ type: 'sync' });
  }

  get size(): number {
    return this.subs.size;
  }
}

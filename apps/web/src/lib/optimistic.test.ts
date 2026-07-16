import { describe, it, expect, beforeEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { optimisticMutation } from './optimistic';

/**
 * P9A.1 verification: the optimistic-mutation helper's snapshot → write →
 * rollback → invalidate lifecycle, exercised against a real QueryClient in
 * node (no rendering needed — the helper is framework-light by design).
 */

interface NotificationsCache {
  items: Array<{ _id: string; readAt?: string }>;
  unread: number;
}

const bellKey = ['notifications', 'list', 15, 0];
const pageKey = ['notifications', 'list', 20, 0];

const bellData: NotificationsCache = {
  items: [{ _id: 'a' }, { _id: 'b', readAt: '2026-07-01T00:00:00Z' }],
  unread: 1,
};
const pageData: NotificationsCache = {
  items: [{ _id: 'a' }, { _id: 'b', readAt: '2026-07-01T00:00:00Z' }, { _id: 'c' }],
  unread: 2,
};

function markRead(current: NotificationsCache | undefined, id: string): NotificationsCache | undefined {
  if (!current) return current;
  return {
    items: current.items.map((n) => (n._id === id ? { ...n, readAt: 'now' } : n)),
    unread: Math.max(0, current.unread - 1),
  };
}

describe('optimisticMutation', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient();
    queryClient.setQueryData(bellKey, bellData);
    queryClient.setQueryData(pageKey, pageData);
  });

  it('optimistically rewrites every cache entry under the key prefix', async () => {
    const handlers = optimisticMutation<string, NotificationsCache>({
      queryClient,
      queryKey: ['notifications'],
      update: markRead,
    });

    const context = await handlers.onMutate('a');

    // Both paginated caches got the optimistic write.
    expect(queryClient.getQueryData<NotificationsCache>(bellKey)?.items[0].readAt).toBe('now');
    expect(queryClient.getQueryData<NotificationsCache>(bellKey)?.unread).toBe(0);
    expect(queryClient.getQueryData<NotificationsCache>(pageKey)?.items[0].readAt).toBe('now');
    expect(queryClient.getQueryData<NotificationsCache>(pageKey)?.unread).toBe(1);

    // The snapshot captured the pre-write values for rollback.
    expect(context.snapshots).toHaveLength(2);
    const snapshotValues = context.snapshots.map(([, value]) => value);
    expect(snapshotValues).toContainEqual(bellData);
    expect(snapshotValues).toContainEqual(pageData);
  });

  it('rolls back every entry to its snapshot on error', async () => {
    const handlers = optimisticMutation<string, NotificationsCache>({
      queryClient,
      queryKey: ['notifications'],
      update: markRead,
    });

    const context = await handlers.onMutate('a');
    handlers.onError(new Error('server said no'), 'a', context);

    expect(queryClient.getQueryData(bellKey)).toEqual(bellData);
    expect(queryClient.getQueryData(pageKey)).toEqual(pageData);
  });

  it('survives onError with an undefined context (mutation failed before onMutate ran)', () => {
    const handlers = optimisticMutation<string, NotificationsCache>({
      queryClient,
      queryKey: ['notifications'],
      update: markRead,
    });

    expect(() => handlers.onError(new Error('boom'), 'a', undefined)).not.toThrow();
    expect(queryClient.getQueryData(bellKey)).toEqual(bellData);
  });

  it('invalidates the prefix on settle so server truth wins', async () => {
    const handlers = optimisticMutation<string, NotificationsCache>({
      queryClient,
      queryKey: ['notifications'],
      update: markRead,
    });

    await handlers.onMutate('a');
    await handlers.onSettled();

    expect(queryClient.getQueryState(bellKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(pageKey)?.isInvalidated).toBe(true);
  });

  it('does not invalidate when invalidateOnSettle is false', async () => {
    const handlers = optimisticMutation<string, NotificationsCache>({
      queryClient,
      queryKey: ['notifications'],
      update: markRead,
      invalidateOnSettle: false,
    });

    await handlers.onMutate('a');
    await handlers.onSettled();

    expect(queryClient.getQueryState(bellKey)?.isInvalidated).toBe(false);
  });

  it('leaves entries untouched when the updater returns undefined', async () => {
    const handlers = optimisticMutation<string, NotificationsCache>({
      queryClient,
      queryKey: ['notifications'],
      // Only rewrite the bell-sized cache; leave others as-is.
      update: (current, id) =>
        current && current.items.length === 2 ? markRead(current, id) : undefined,
    });

    await handlers.onMutate('a');

    expect(queryClient.getQueryData<NotificationsCache>(bellKey)?.unread).toBe(0);
    expect(queryClient.getQueryData(pageKey)).toEqual(pageData);
  });
});

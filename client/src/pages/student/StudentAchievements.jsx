import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Bell, CheckCheck } from 'lucide-react';
import { api } from '../../services/api';
import { Card, EmptyState, ErrorState, LoadingState } from '../../components/ui/Primitives';

export function StudentAchievements() {
  const qc = useQueryClient();
  const notifQ = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data,
  });
  const badgesQ = useQuery({
    queryKey: ['achievements'],
    queryFn: async () => (await api.get('/achievements')).data,
  });

  const readMut = useMutation({
    mutationFn: async (id) => (await api.patch(`/notifications/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (notifQ.isLoading || badgesQ.isLoading) return <LoadingState label="Loading alerts and badges..." />;
  if (notifQ.isError) return <ErrorState message="Could not load notifications." onRetry={() => notifQ.refetch()} />;

  const notifications = notifQ.data?.items || [];
  const badges = badgesQ.data?.items || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Notifications & Achievements</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Proactive learning alerts (deduplicated per active condition) and milestone badges.
          </p>
        </div>
        {notifications.some((n) => !n.readAt) && (
          <button
            type="button"
            onClick={() => readMut.mutate('all')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
          >
            <CheckCheck className="h-4 w-4" /> Mark all as read
          </button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-7">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-lg font-bold">Alerts</h2>
          </div>
          <div className="mt-4 space-y-2.5">
            {notifications.length === 0 ? (
              <EmptyState icon={Bell} title="Nothing new" description="You have no active alerts right now. Keep up the great work!" />
            ) : (
              notifications.map((n) => (
                <div
                  key={n._id}
                  className={`rounded-2xl border p-4 ${
                    n.readAt
                      ? 'border-[var(--border-subtle)] bg-transparent opacity-75'
                      : 'border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-display text-sm font-bold">{n.title}</div>
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">{n.message}</p>
                      <div className="mt-1.5 text-[11px] text-[var(--ink-muted)]">
                        {new Date(n.createdAt).toLocaleString()}
                      </div>
                    </div>
                    {!n.readAt && (
                      <button
                        type="button"
                        onClick={() => readMut.mutate(n._id)}
                        className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card opaque className="lg:col-span-5">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-violet-600 dark:text-violet-400" />
            <h2 className="font-display text-lg font-bold">Earned Badges ({badges.length})</h2>
          </div>
          <div className="mt-4 space-y-3">
            {badges.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                Log study sessions and complete plan tasks to unlock streak and achievement badges.
              </p>
            ) : (
              badges.map((b) => (
                <div key={b._id} className="flex items-center gap-3 rounded-2xl bg-[var(--surface-subtle)] p-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white">
                    <Award className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-display text-sm font-bold">{b.title}</div>
                    <p className="text-xs text-[var(--ink-muted)]">{b.description}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

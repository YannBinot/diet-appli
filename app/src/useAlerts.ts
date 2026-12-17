import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { addDays } from './logic/dates';
import { computeCurrentAlerts } from './logic/currentAlerts';
import { recoveryOf, type Alert } from './logic/types';
import type { Plan } from './hooks';
import { processAlerts } from './services/notifications';

/**
 * Calcule les alertes actives (recalcul à chaque changement de données et chaque minute via `now`)
 * et déclenche les notifications système pour les nouvelles.
 */
export function useCurrentAlerts(plan: Plan | null | undefined, today: string, now: Date): Alert[] {
  const data = useLiveQuery(async () => {
    const from = addDays(today, -7);
    const [todayEntries, last7Entries, weights, activities, adjustments, dismissed, smoothedCount] = await Promise.all([
      db.entries.where('date').equals(today).toArray(),
      db.entries.where('date').between(from, today, true, false).toArray(),
      db.weights.toArray(),
      db.activities.where('date').between(from, today, true, true).toArray(),
      db.adjustments.where('date').between(from, today, true, true).toArray(),
      db.alertsLog.where('date').equals(today).filter((l) => l.code.startsWith('dismiss:')).toArray(),
      db.adjustments.where('sourceDate').equals(today).count(),
    ]);
    return { todayEntries, last7Entries, weights, activities, adjustments, dismissed, smoothed: smoothedCount > 0 };
  }, [today]);

  // `now` arrondi à la minute (le hook useToday le met à jour chaque minute)
  const minute = Math.floor(now.getTime() / 60_000);
  const alerts = useMemo(() => {
    if (!plan || !data) return [];
    const { dismissed, smoothed, ...inputs } = data;
    const all = computeCurrentAlerts({
      now: new Date(minute * 60_000),
      today,
      ...inputs,
      budget: plan.budget,
      targets: plan.targets,
      targetKg: plan.profile.targetKg,
      notif: plan.profile.notif,
      recoveryPct: recoveryOf(plan.profile),
      sessionsPerWeek: plan.profile.sessionsPerWeek ?? 0,
    });
    const gone = new Set(dismissed.map((d) => d.code.slice('dismiss:'.length)));
    // Lissage déjà programmé pour un dépassement du jour → on retire les actions.
    return all.map((a) =>
      gone.has(a.code) || (a.code === 'over_budget' && smoothed)
        ? {
            ...a,
            actions: undefined,
            message:
              a.code === 'over_budget' && smoothed
                ? `${a.message.split('.')[0]}. Lissage programmé sur les prochains jours : c'est réglé.`
                : a.code === 'over_budget'
                  ? `${a.message.split('.')[0]}. Noté — une journée isolée a très peu d'impact.`
                  : a.message,
          }
        : a,
    );
  }, [plan, data, today, minute]);

  const notify = plan?.profile.notif.enabled ?? false;
  const key = alerts.map((a) => a.code).join('|');
  useEffect(() => {
    if (!plan || !alerts.length) return;
    processAlerts(alerts, { notify }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, notify, today]);

  return alerts;
}

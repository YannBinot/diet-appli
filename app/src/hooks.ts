import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { computeBudget, macroTargets, sumNutrients, type BudgetResult, type MacroTargets } from './logic/nutrition';
import { toISODate } from './logic/dates';
import { recoveryOf, type Adjustment, type Entry, type Nutrients, type Profile, type SportEntry, type WeightEntry } from './logic/types';
import { budgetFor } from './logic/currentAlerts';

export interface Plan {
  profile: Profile;
  currentKg: number;
  budget: BudgetResult;
  targets: MacroTargets;
}

export function makePlan(profile: Profile, weights: WeightEntry[]): Plan {
  const latest = [...weights].sort((a, b) => a.date.localeCompare(b.date)).pop();
  const currentKg = latest?.kg ?? profile.weightKg;
  const budget = computeBudget({ ...profile, weightKg: currentKg });
  return { profile, currentKg, budget, targets: macroTargets(budget.budget, profile.targetKg) };
}

/** undefined = chargement, null = pas de profil (onboarding). */
export function usePlan(): Plan | null | undefined {
  const profile = useLiveQuery(async () => (await db.profile.get('me')) ?? null, []);
  const weights = useLiveQuery(() => db.weights.toArray(), []);
  return useMemo(() => {
    if (profile === undefined || weights === undefined) return undefined;
    if (profile === null) return null;
    return makePlan(profile, weights);
  }, [profile, weights]);
}

export function useWeights(): WeightEntry[] | undefined {
  return useLiveQuery(() => db.weights.orderBy('date').toArray(), []);
}

export function useDayEntries(date: string): Entry[] | undefined {
  return useLiveQuery(() => db.entries.where('date').equals(date).sortBy('time'), [date]);
}

export function useDayTotals(entries: Entry[] | undefined): Nutrients {
  return useMemo(() => sumNutrients(entries ?? []), [entries]);
}

/** Date du jour, mise à jour au passage de minuit et à chaque retour sur l'app. */
export function useToday(): { today: string; now: Date } {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return { today: toISODate(now), now };
}

export function useOnline(): boolean {
  const [on, setOn] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return on;
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

export interface DayBudgetInfo {
  total: number;
  base: number;
  sportKcal: number;
  sportCredited: number;
  adjustment: number;
  activities: SportEntry[];
  adjustments: Adjustment[];
}

/** Budget total d'une journée (base + ajustements de lissage + part créditée du sport). */
export function useDayBudget(plan: Plan, date: string): DayBudgetInfo | undefined {
  const data = useLiveQuery(async () => {
    const [activities, adjustments] = await Promise.all([
      db.activities.where('date').equals(date).sortBy('time'),
      db.adjustments.where('date').equals(date).toArray(),
    ]);
    return { activities, adjustments };
  }, [date]);
  return useMemo(() => {
    if (!data) return undefined;
    const b = budgetFor(date, { ...data, budget: plan.budget, recoveryPct: recoveryOf(plan.profile) });
    return { ...b, base: plan.budget.budget, ...data };
  }, [data, date, plan]);
}

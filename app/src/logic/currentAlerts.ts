import { addDays, lastNDays } from './dates';
import { dayAlerts, mealsOf, noSportAlert, reminderAlerts, sortAlerts, trendAlert, weightAlert, type DayTotal } from './alerts';
import { sumNutrients, type BudgetResult, type MacroTargets } from './nutrition';
import { dayBudget } from './recovery';
import { creditedKcal } from './sport';
import type { Adjustment, Alert, Entry, NotifSettings, SportEntry, WeightEntry } from './types';

export interface AlertInputs {
  now: Date;
  today: string;
  todayEntries: Entry[];
  last7Entries: Entry[];       // 7 jours précédant aujourd'hui (exclu)
  weights: WeightEntry[];
  activities: SportEntry[];    // 8 derniers jours (aujourd'hui inclus)
  adjustments: Adjustment[];   // 8 derniers jours (aujourd'hui inclus)
  budget: BudgetResult;
  targets: MacroTargets;
  targetKg: number;
  notif: NotifSettings;
  recoveryPct: number;
  sessionsPerWeek: number;
}

/** Budget total d'une date à partir des activités / ajustements fournis. */
export function budgetFor(date: string, i: Pick<AlertInputs, 'activities' | 'adjustments' | 'budget' | 'recoveryPct'>): {
  total: number;
  sportKcal: number;
  sportCredited: number;
  adjustment: number;
} {
  const sportKcal = i.activities.filter((a) => a.date === date).reduce((s, a) => s + a.kcal, 0);
  const adjustment = i.adjustments.filter((a) => a.date === date).reduce((s, a) => s + a.deltaKcal, 0);
  const sportCredited = creditedKcal(sportKcal, i.recoveryPct);
  return {
    total: dayBudget(i.budget.budget, i.budget.floor, adjustment, sportCredited),
    sportKcal,
    sportCredited,
    adjustment,
  };
}

/** Agrège toutes les règles d'alerte actives à l'instant `now`. */
export function computeCurrentAlerts(i: AlertInputs): Alert[] {
  const totals = sumNutrients(i.todayEntries);
  const meals = mealsOf(i.todayEntries);
  const b = budgetFor(i.today, i);
  const out: Alert[] = [
    ...dayAlerts({
      consumedKcal: totals.kcal,
      budget: b.total,
      sugars: totals.sugars,
      sugarsTarget: i.targets.sugars,
      meals,
      now: i.now,
      sportCredited: b.sportCredited,
    }),
    ...reminderAlerts(i.now, meals, i.notif),
  ];
  const days = lastNDays(addDays(i.today, -1), 7);
  const per: DayTotal[] = days.map((d) => {
    const es = i.last7Entries.filter((e) => e.date === d);
    return { date: d, kcal: sumNutrients(es).kcal, logged: es.length > 0, budget: budgetFor(d, i).total };
  });
  const t = trendAlert(per, i.budget.budget);
  if (t) out.push(t);
  const w = weightAlert(i.weights, i.today, i.targetKg);
  if (w) out.push(w);
  const from = addDays(i.today, -6);
  const s = noSportAlert(i.sessionsPerWeek, i.activities.filter((a) => a.date >= from).length);
  if (s) out.push(s);
  return sortAlerts(out);
}

import type { Food } from '../data/types';
import { daysBetween } from './dates';
import { linearTrend, windowWeights } from './projection';
import type { Alert, Entry, Meal, NotifSettings, WeightEntry } from './types';

/*
 * Ton (SPEC §4ter) : jamais culpabilisant. Constat neutre + piste d'action.
 * Le niveau 'danger' sert à la priorité (tri, notification), il est affiché en ambre doux.
 */

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');

export const HIGH_DENSITY_KCAL = 400; // kcal / 100 g
export const BIG_PORTION_RATIO = 0.35; // part du budget journalier en une prise
export const NEAR_BUDGET_RATIO = 0.8;

export interface DayContext {
  consumedKcal: number;
  budget: number;        // budget total du jour (base + ajustements + sport crédité)
  sugars: number;
  sugarsTarget: number;
  meals: Meal[];         // repas ayant au moins une entrée aujourd'hui
  now: Date;
  sportCredited?: number; // part du sport ajoutée au budget
}

/** Alertes du jour : budget dépassé, 80 % avant le dîner, sucres, bonus sport. */
export function dayAlerts(c: DayContext): Alert[] {
  const out: Alert[] = [];
  if (c.budget <= 0) return out;
  const ratio = c.consumedKcal / c.budget;
  const sport = c.sportCredited ?? 0;
  if (c.consumedKcal > c.budget) {
    const excess = c.consumedKcal - c.budget;
    out.push({
      level: 'danger',
      code: 'over_budget',
      message:
        sport > 0
          ? `Petit écart : vous avez mangé ${fmt(excess)} kcal de plus que ce que le sport a compensé. Une journée ne fait pas une tendance — voici comment ajuster en douceur.`
          : `Petit écart aujourd'hui : +${fmt(excess)} kcal par rapport au budget. Une journée ne fait pas une tendance — voici comment ajuster en douceur.`,
      notification: "Petit écart aujourd'hui — 3 options pour ajuster en douceur.",
      actions: [{ kind: 'smooth', excess }, { kind: 'sport', excess }, { kind: 'light-meals', remaining: 0 }, { kind: 'nothing' }],
    });
  } else if (ratio >= NEAR_BUDGET_RATIO && !c.meals.includes('diner') && c.now.getHours() < 21) {
    const remaining = c.budget - c.consumedKcal;
    out.push({
      level: 'warn',
      code: 'near_budget_before_dinner',
      message: `${Math.round(ratio * 100)} % du budget avant le dîner : il reste ${fmt(remaining)} kcal. Un dîner léger et rassasiant fera très bien l'affaire.`,
      notification: `Il reste ${fmt(remaining)} kcal pour le dîner — quelques idées légères dans l'app.`,
      actions: [{ kind: 'light-meals', remaining }, { kind: 'add-sport' }],
    });
  }
  if (sport > 0 && c.consumedKcal <= c.budget) {
    out.push({
      level: 'info',
      code: 'sport_bonus',
      message: `Bravo pour la séance : +${fmt(sport)} kcal ajoutées au budget du jour.`,
    });
  }
  if (c.sugarsTarget > 0 && c.sugars > c.sugarsTarget) {
    out.push({
      level: 'warn',
      code: 'sugars_over',
      message: `Sucres : ${Math.round(c.sugars)} g aujourd'hui pour un repère de ${c.sugarsTarget} g. Pour la suite de la journée, misez plutôt sur des fruits entiers ou des laitages nature.`,
    });
  }
  return out;
}

export interface AddContext {
  consumedKcal: number;   // avant ajout
  budget: number;
  sugars: number;         // avant ajout
  sugarsTarget: number;
}

/** Avertissements contextuels affichés avant de valider l'ajout d'un aliment. */
export function addFoodWarnings(food: Food, grams: number, entryKcal: number, entrySugars: number, c: AddContext): Alert[] {
  const out: Alert[] = [];
  const after = c.consumedKcal + entryKcal;
  if (c.budget > 0 && after > c.budget) {
    const already = c.consumedKcal > c.budget;
    out.push({
      level: 'danger',
      code: 'will_exceed',
      message: already
        ? `Le budget du jour est déjà dépassé (+${fmt(after - c.budget)} kcal avec cet ajout). Pas de souci : vous pourrez lisser sur les jours suivants.`
        : `Avec cet ajout, la journée dépasse le budget de ${fmt(after - c.budget)} kcal. C'est possible d'ajuster ensuite en douceur.`,
    });
  } else if (c.budget > 0 && after >= c.budget * NEAR_BUDGET_RATIO && c.consumedKcal < c.budget * NEAR_BUDGET_RATIO) {
    out.push({
      level: 'info',
      code: 'will_reach_80',
      message: `Après cet ajout : ${Math.round((after / c.budget) * 100)} % du budget (reste ${fmt(c.budget - after)} kcal).`,
    });
  }
  if (c.budget > 0 && entryKcal >= c.budget * BIG_PORTION_RATIO) {
    out.push({
      level: 'warn',
      code: 'big_portion',
      message: `Portion copieuse : ${fmt(entryKcal)} kcal, soit ${Math.round((entryKcal / c.budget) * 100)} % du budget en une fois. Vérifiez la quantité.`,
    });
  }
  if (food.kcal >= HIGH_DENSITY_KCAL && grams > 0) {
    out.push({
      level: 'warn',
      code: 'high_density',
      message: `Aliment dense en énergie (${fmt(food.kcal)} kcal / 100 g) : une petite portion suffit souvent.`,
    });
  }
  const ns = food.nutriscore?.toLowerCase();
  if (ns === 'd' || ns === 'e') {
    out.push({
      level: 'warn',
      code: 'nutriscore_low',
      message: `Nutri-Score ${ns.toUpperCase()} : plutôt un produit plaisir, à garder en quantité modérée.`,
    });
  }
  if (c.sugarsTarget > 0 && entrySugars > 0 && c.sugars + entrySugars > c.sugarsTarget) {
    out.push({
      level: 'warn',
      code: 'sugars_will_exceed',
      message: `Sucres : ${Math.round(c.sugars + entrySugars)} g après ajout, pour un repère de ${c.sugarsTarget} g/jour.`,
    });
  }
  return out;
}

export interface DayTotal {
  date: string;
  kcal: number;
  logged: boolean; // au moins une entrée ce jour-là
  budget?: number; // budget du jour (sinon budget commun)
}

/**
 * Tendance 7 jours : moyenne des jours renseignés (hors aujourd'hui, au moins 3 jours)
 * au-dessus du budget.
 */
export function trendAlert(last7: DayTotal[], budget: number, minDays = 3): Alert | null {
  const logged = last7.filter((d) => d.logged);
  if (logged.length < minDays || budget <= 0) return null;
  const avg = logged.reduce((a, d) => a + d.kcal, 0) / logged.length;
  const avgBudget = logged.reduce((a, d) => a + (d.budget ?? budget), 0) / logged.length;
  if (avg <= avgBudget) return null;
  return {
    level: 'warn',
    code: 'trend_7d',
    message: `Sur 7 jours, la moyenne est de ${fmt(avg)} kcal/jour pour un budget de ${fmt(avgBudget)}. On ajuste un peu : portions, collations, ou une séance de plus cette semaine.`,
    actions: [{ kind: 'add-sport' }],
  };
}

/**
 * Poids qui stagne ou remonte sur 2 semaines.
 * Nécessite ≥ 3 pesées couvrant au moins 10 jours dans les 14 derniers jours.
 */
export function weightAlert(weights: WeightEntry[], today: string, targetKg: number): Alert | null {
  const recent = windowWeights(weights, today, 14).sort((a, b) => a.date.localeCompare(b.date));
  if (recent.length < 3) return null;
  if (daysBetween(recent[0].date, recent[recent.length - 1].date) < 10) return null;
  const last = recent[recent.length - 1].kg;
  if (last <= targetKg) return null;
  const t = linearTrend(recent);
  if (!t) return null;
  if (t.perWeek > 0.1) {
    return {
      level: 'warn',
      code: 'weight_up',
      message: `Le poids remonte légèrement depuis 2 semaines (+${t.perWeek.toFixed(1).replace('.', ',')} kg/semaine). Ça arrive (eau, sel, cycle) : vérifiez les portions et la régularité des saisies.`,
    };
  }
  if (t.perWeek > -0.1) {
    return {
      level: 'warn',
      code: 'weight_stall',
      message: 'Le poids est stable depuis 2 semaines : c\'est fréquent (eau, muscle). Pistes : peser les portions, noter les grignotages, ajouter une séance.',
    };
  }
  return null;
}

/** Rappels d'oubli de saisie : aucun repas saisi à 14 h, pas de dîner saisi à 21 h. */
export function reminderAlerts(now: Date, meals: Meal[], s: Pick<NotifSettings, 'reminders' | 'lunchHour' | 'dinnerHour'>): Alert[] {
  if (!s.reminders) return [];
  const out: Alert[] = [];
  const h = now.getHours();
  if (h >= s.dinnerHour && !meals.includes('diner')) {
    out.push({ level: 'info', code: 'reminder_dinner', message: 'Pensez à noter votre dîner.' });
  } else if (h >= s.lunchHour && h < s.dinnerHour && meals.length === 0) {
    out.push({ level: 'info', code: 'reminder_lunch', message: "Aucun repas noté aujourd'hui : pensez à saisir votre petit-déjeuner et votre déjeuner." });
  }
  return out;
}

/** Pas de séance depuis 7 jours alors qu'un objectif de séances est défini. */
export function noSportAlert(sessionsPerWeek: number, sessionsLast7: number): Alert | null {
  if (sessionsPerWeek <= 0 || sessionsLast7 > 0) return null;
  return {
    level: 'info',
    code: 'no_sport_week',
    message: `Pas de séance ces 7 derniers jours (objectif : ${sessionsPerWeek}/semaine). Une marche de 30 min compte aussi !`,
    actions: [{ kind: 'add-sport' }],
  };
}

export const levelRank: Record<Alert['level'], number> = { danger: 0, warn: 1, info: 2 };

export function sortAlerts(a: Alert[]): Alert[] {
  return [...a].sort((x, y) => levelRank[x.level] - levelRank[y.level]);
}

/** Repas distincts présents dans une liste d'entrées. */
export function mealsOf(entries: Pick<Entry, 'meal'>[]): Meal[] {
  return [...new Set(entries.map((e) => e.meal))];
}

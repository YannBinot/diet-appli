import { addDays, daysBetween } from './dates';
import type { WeightEntry } from './types';

export interface Trend {
  slopePerDay: number;   // kg/jour (négatif = perte)
  perWeek: number;       // kg/semaine
  intercept: number;     // poids estimé au jour 0 (premier point)
  startDate: string;
  points: number;
}

/** Régression linéaire (moindres carrés) poids ~ jours. Null si < 2 pesées ou une seule date. */
export function linearTrend(weights: WeightEntry[]): Trend | null {
  if (weights.length < 2) return null;
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const start = sorted[0].date;
  const xs = sorted.map((w) => daysBetween(start, w.date));
  const ys = sorted.map((w) => w.kg);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  return {
    slopePerDay: slope,
    perWeek: slope * 7,
    intercept: my - slope * mx,
    startDate: start,
    points: n,
  };
}

/** Pesées dans la fenêtre [today - days, today]. */
export function windowWeights(weights: WeightEntry[], today: string, days: number): WeightEntry[] {
  const from = addDays(today, -days);
  return weights.filter((w) => w.date >= from && w.date <= today);
}

export interface Projection {
  current: number | null;
  remainingKg: number;               // > 0 s'il reste à perdre
  trend: Trend | null;               // tendance observée (28 derniers jours)
  estimatedDate: string | null;      // selon la tendance observée
  theoreticalDate: string | null;    // selon le rythme choisi
  reached: boolean;
}

/**
 * Projection de la date d'atteinte de l'objectif.
 * - observée : tendance des 28 derniers jours (si elle va dans le bon sens)
 * - théorique : rythme choisi (kg/semaine)
 */
export function projectGoal(
  weights: WeightEntry[],
  targetKg: number,
  rateKgPerWeek: number,
  today: string,
): Projection {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const current = sorted.length ? sorted[sorted.length - 1].kg : null;
  if (current === null) {
    return { current, remainingKg: 0, trend: null, estimatedDate: null, theoreticalDate: null, reached: false };
  }
  const remainingKg = Math.max(0, Math.round((current - targetKg) * 10) / 10);
  const reached = current <= targetKg;
  const recent = windowWeights(sorted, today, 28);
  const trend = linearTrend(recent.length >= 2 ? recent : sorted.slice(-2));
  let estimatedDate: string | null = null;
  if (!reached && trend && trend.slopePerDay < -0.005) {
    const days = Math.ceil(remainingKg / -trend.slopePerDay);
    if (days < 365 * 5) estimatedDate = addDays(today, days);
  }
  const theoreticalDate =
    !reached && rateKgPerWeek > 0 ? addDays(today, Math.ceil((remainingKg / rateKgPerWeek) * 7)) : null;
  return { current, remainingKg, trend, estimatedDate, theoreticalDate, reached };
}

/** Moyenne mobile exponentielle (poids lissé), utile pour la courbe. */
export function smoothWeights(weights: WeightEntry[], alpha = 0.3): WeightEntry[] {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  let prev: number | null = null;
  return sorted.map((w) => {
    prev = prev === null ? w.kg : prev + alpha * (w.kg - prev);
    return { date: w.date, kg: Math.round(prev * 100) / 100 };
  });
}

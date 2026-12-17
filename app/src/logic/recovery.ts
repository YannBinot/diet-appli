import { addDays } from './dates';
import { minutesToCredit, sportById, type Intensity } from './sport';

export const MAX_DAILY_SMOOTHING = 300;

export interface SmoothingOption {
  days: number;
  perDay: number;     // kcal retirées par jour
  covered: number;    // total couvert
  dates: string[];    // jours concernés (à partir du lendemain)
}

/**
 * Options de lissage d'un dépassement sur 2 à 4 jours, sans réduire de plus de 300 kcal/jour
 * ni descendre sous le plancher.
 */
export function smoothingOptions(excess: number, baseBudget: number, floor: number, fromDate: string): SmoothingOption[] {
  const room = Math.min(MAX_DAILY_SMOOTHING, baseBudget - floor);
  if (excess <= 0 || room <= 0) return [];
  const out: SmoothingOption[] = [];
  for (const days of [2, 3, 4]) {
    const perDay = Math.min(room, Math.ceil(excess / days / 10) * 10);
    if (perDay < 20) continue;
    out.push({
      days,
      perDay,
      covered: Math.min(excess, perDay * days),
      dates: Array.from({ length: days }, (_, i) => addDays(fromDate, i + 1)),
    });
  }
  // Ne garder que les options utiles (pas deux options identiques en couverture si l'une est plus courte)
  return out.filter((o, i) => i === 0 || o.perDay < out[i - 1].perDay || o.covered > out[i - 1].covered);
}

export interface SportSuggestion {
  sportId: string;
  intensity: Intensity;
  label: string;
  minutes: number;
}

const SUGGESTED: { sportId: string; intensity: Intensity; label: string }[] = [
  { sportId: 'marche', intensity: 'intense', label: 'marche rapide' },
  { sportId: 'velo', intensity: 'modere', label: 'vélo modéré' },
  { sportId: 'course', intensity: 'modere', label: 'course (~10 km/h)' },
];

/** Séances qui compenseraient environ la moitié du dépassement (part créditée). */
export function sportSuggestions(excess: number, weightKg: number, recoveryPct: number): SportSuggestion[] {
  const half = excess / 2;
  const out: SportSuggestion[] = [];
  for (const s of SUGGESTED) {
    const met = sportById(s.sportId)!.met[s.intensity];
    const minutes = minutesToCredit(half, met, weightKg, recoveryPct);
    if (minutes !== null && minutes <= 120) out.push({ ...s, minutes });
  }
  return out;
}

/** Idées de repas légers et rassasiants (requêtes CIQUAL + portion indicative). */
export const LIGHT_IDEAS: { query: string; grams: number; why: string }[] = [
  { query: 'soupe de legumes', grams: 300, why: 'volume, fibres' },
  { query: 'fromage blanc nature 0%', grams: 150, why: 'protéines' },
  { query: 'yaourt nature', grams: 125, why: 'protéines' },
  { query: 'oeuf dur', grams: 100, why: 'protéines' },
  { query: 'blanc de poulet cuit', grams: 120, why: 'protéines' },
  { query: 'cabillaud cuit', grams: 150, why: 'protéines, très léger' },
  { query: 'haricots verts cuits', grams: 200, why: 'fibres' },
  { query: 'salade verte', grams: 100, why: 'volume' },
  { query: 'courgette cuite', grams: 200, why: 'volume, fibres' },
  { query: 'pomme crue', grams: 150, why: 'fibres' },
];

export interface WeekDay {
  date: string;
  consumed: number;
  budget: number;
  logged: boolean;
}

/** Bilan hebdomadaire (jours renseignés) : négatif = sous le budget. */
export function weeklyBalance(days: WeekDay[]): { balance: number; logged: number; inBudget: number } {
  const l = days.filter((d) => d.logged);
  return {
    balance: Math.round(l.reduce((a, d) => a + d.consumed - d.budget, 0)),
    logged: l.length,
    inBudget: l.filter((d) => d.consumed <= d.budget).length,
  };
}

/** Série de jours consécutifs dans le budget, en remontant depuis `days` (du plus récent au plus ancien). */
export function inBudgetStreak(daysRecentFirst: WeekDay[]): number {
  let n = 0;
  for (const d of daysRecentFirst) {
    if (!d.logged || d.consumed > d.budget) break;
    n++;
  }
  return n;
}

/** Budget d'une journée : base + ajustements (jamais sous le plancher) + part créditée du sport. */
export function dayBudget(base: number, floor: number, adjustmentDelta: number, sportCredited: number): number {
  const adjusted = adjustmentDelta < 0 ? Math.max(Math.min(base, floor), base + adjustmentDelta) : base + adjustmentDelta;
  return Math.round(adjusted + sportCredited);
}

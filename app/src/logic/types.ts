import type { Food } from '../data/types';

export type Sex = 'F' | 'H';
export type Activity = 'sedentaire' | 'leger' | 'modere' | 'actif' | 'tres_actif';
export type Meal = 'petit-dej' | 'dejeuner' | 'diner' | 'collation';
export type Rate = 0.25 | 0.5 | 0.75;

export const MEALS: { id: Meal; label: string }[] = [
  { id: 'petit-dej', label: 'Petit-déjeuner' },
  { id: 'dejeuner', label: 'Déjeuner' },
  { id: 'diner', label: 'Dîner' },
  { id: 'collation', label: 'Collation' },
];

export const mealLabel = (m: Meal) => MEALS.find((x) => x.id === m)?.label ?? m;

export const ACTIVITIES: { id: Activity; label: string; factor: number; hint: string }[] = [
  { id: 'sedentaire', label: 'Sédentaire', factor: 1.2, hint: 'Travail assis, peu de marche' },
  { id: 'leger', label: 'Légèrement actif', factor: 1.375, hint: 'Debout une partie du temps, marche quotidienne' },
  { id: 'modere', label: 'Modérément actif', factor: 1.55, hint: 'Travail debout / en mouvement' },
  { id: 'actif', label: 'Très actif', factor: 1.725, hint: 'Travail physique (bâtiment, manutention)' },
  { id: 'tres_actif', label: 'Extrêmement actif', factor: 1.9, hint: 'Travail très physique toute la journée' },
];

export interface NotifSettings {
  enabled: boolean;      // notifications système
  reminders: boolean;    // rappels d'oubli 14 h / 21 h
  lunchHour: number;     // 14
  dinnerHour: number;    // 21
}

export interface Profile {
  id: 'me';
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;      // poids de départ (le poids courant vient de la table weights)
  targetKg: number;
  activity: Activity;
  rate: Rate;            // kg / semaine
  createdAt: string;     // YYYY-MM-DD
  notif: NotifSettings;
  recoveryPct?: number;     // % des calories sportives ajouté au budget (défaut 50)
  sessionsPerWeek?: number; // objectif de séances / semaine (0 = aucun)
}

export const DEFAULT_RECOVERY_PCT = 50;
export const recoveryOf = (p: Pick<Profile, 'recoveryPct'>) => p.recoveryPct ?? DEFAULT_RECOVERY_PCT;

export interface SportEntry {
  id?: number;
  date: string;
  time: string;
  type: string;          // id du catalogue (sport.ts)
  durationMin: number;
  intensity: 'leger' | 'modere' | 'intense';
  kcal: number;          // kcal nettes (calcul MET) ou saisies (montre)
  distanceKm?: number;
  note?: string;
  source: 'met' | 'manual';
}

export interface Adjustment {
  id?: number;
  date: string;          // jour dont le budget est modifié
  deltaKcal: number;     // négatif = budget réduit
  reason: string;
  sourceDate: string;    // jour du dépassement à l'origine du lissage
}

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  sugars: number;
  fat: number;
  satFat: number;
  fiber: number;
  salt: number;
}

export interface Entry extends Nutrients {
  id?: number;
  date: string;          // YYYY-MM-DD
  time: string;          // HH:MM
  meal: Meal;
  foodId: string;
  foodSnapshot: Food;
  grams: number;
}

export interface WeightEntry {
  date: string;          // YYYY-MM-DD (clé)
  kg: number;
}

export interface Favorite {
  foodId: string;
  food: Food;
  addedAt: number;
}

export type AlertLevel = 'info' | 'warn' | 'danger';

export type RecoveryAction =
  | { kind: 'smooth'; excess: number }
  | { kind: 'sport'; excess: number }
  | { kind: 'light-meals'; remaining: number }
  | { kind: 'nothing' }
  | { kind: 'add-sport' };

export interface Alert {
  level: AlertLevel;
  code: string;
  message: string;
  actions?: RecoveryAction[];
  /** Texte de la notification système (sinon message). */
  notification?: string;
}

export interface AlertLogEntry {
  id?: number;
  date: string;
  code: string;
  level: AlertLevel;
  message: string;
  at: number;
  notified: boolean;
}

/** Repas par défaut selon l'heure. */
export function mealForHour(h: number): Meal {
  if (h < 10) return 'petit-dej';
  if (h < 15) return 'dejeuner';
  if (h < 18) return 'collation';
  return 'diner';
}

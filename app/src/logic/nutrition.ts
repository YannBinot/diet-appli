import type { Food } from '../data/types';
import { ACTIVITIES, type Activity, type Nutrients, type Rate, type Sex } from './types';

export const KCAL_PER_KG = 7700;
export const FLOOR_KCAL: Record<Sex, number> = { F: 1200, H: 1500 };

/** Métabolisme de base — Mifflin-St Jeor (kcal/jour). */
export function bmr(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return base + (sex === 'H' ? 5 : -161);
}

export function activityFactor(a: Activity): number {
  return ACTIVITIES.find((x) => x.id === a)?.factor ?? 1.2;
}

/** Dépense énergétique totale (kcal/jour). */
export function tdee(sex: Sex, weightKg: number, heightCm: number, age: number, activity: Activity): number {
  return bmr(sex, weightKg, heightCm, age) * activityFactor(activity);
}

/** Déficit quotidien correspondant à un rythme hebdo (kg/semaine). */
export function dailyDeficit(rate: Rate | number): number {
  return (rate * KCAL_PER_KG) / 7;
}

export interface BudgetInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;   // poids actuel
  targetKg: number;
  activity: Activity;
  rate: Rate | number;
}

export interface BudgetResult {
  bmr: number;
  tdee: number;
  deficit: number;       // déficit réellement appliqué
  budget: number;        // kcal/jour (arrondi)
  floored: boolean;      // budget relevé au plancher de sécurité
  floor: number;
  maintenance: boolean;  // objectif atteint → maintien
}

export function computeBudget(p: BudgetInput): BudgetResult {
  const b = bmr(p.sex, p.weightKg, p.heightCm, p.age);
  const t = b * activityFactor(p.activity);
  const floor = FLOOR_KCAL[p.sex];
  const maintenance = p.weightKg <= p.targetKg;
  const wanted = maintenance ? 0 : dailyDeficit(p.rate);
  const raw = t - wanted;
  // Plancher de sécurité, sans jamais dépasser le maintien.
  const budget = Math.min(t, Math.max(raw, floor));
  const floored = raw < floor;
  return {
    bmr: Math.round(b),
    tdee: Math.round(t),
    deficit: Math.round(t - budget),
    budget: Math.round(budget),
    floored,
    floor,
    maintenance,
  };
}

export interface MacroTargets {
  protein: number;  // g (minimum)
  fat: number;      // g
  carbs: number;    // g
  sugars: number;   // g (maximum — 10 % de l'énergie, OMS)
  fiber: number;    // g (minimum)
  salt: number;     // g (maximum)
  satFat: number;   // g (maximum — 10 % de l'énergie)
}

/**
 * Cibles macros : protéines ≥ 1,6 g/kg de poids cible, lipides 30 % de l'énergie
 * (min 0,6 g/kg), glucides = reste, sucres ≤ 10 % de l'énergie, fibres 30 g, sel 5 g.
 */
export function macroTargets(budget: number, targetKg: number): MacroTargets {
  const protein = Math.round(1.6 * targetKg);
  const fat = Math.round(Math.max((budget * 0.3) / 9, 0.6 * targetKg));
  const carbs = Math.max(0, Math.round((budget - protein * 4 - fat * 9) / 4));
  return {
    protein,
    fat,
    carbs,
    sugars: Math.round((budget * 0.1) / 4),
    fiber: 30,
    salt: 5,
    satFat: Math.round((budget * 0.1) / 9),
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Apports d'une quantité (g) d'un aliment dont les valeurs sont pour 100 g. */
export function computeEntry(food: Food, grams: number): Nutrients {
  const f = Math.max(0, grams) / 100;
  return {
    kcal: Math.round(food.kcal * f),
    protein: r1((food.protein ?? 0) * f),
    carbs: r1((food.carbs ?? 0) * f),
    sugars: r1((food.sugars ?? 0) * f),
    fat: r1((food.fat ?? 0) * f),
    satFat: r1((food.satFat ?? 0) * f),
    fiber: r1((food.fiber ?? 0) * f),
    salt: r1((food.salt ?? 0) * f),
  };
}

export const EMPTY_NUTRIENTS: Nutrients = {
  kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, satFat: 0, fiber: 0, salt: 0,
};

export function sumNutrients(items: Nutrients[]): Nutrients {
  const s = { ...EMPTY_NUTRIENTS };
  for (const it of items) {
    (Object.keys(s) as (keyof Nutrients)[]).forEach((k) => {
      s[k] += it[k] ?? 0;
    });
  }
  (Object.keys(s) as (keyof Nutrients)[]).forEach((k) => {
    s[k] = k === 'kcal' ? Math.round(s[k]) : r1(s[k]);
  });
  return s;
}

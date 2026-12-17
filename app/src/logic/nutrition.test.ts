import { describe, expect, it } from 'vitest';
import type { Food } from '../data/types';
import { bmr, computeBudget, computeEntry, dailyDeficit, macroTargets, sumNutrients, tdee } from './nutrition';

describe('bmr / tdee', () => {
  it('Mifflin-St Jeor homme', () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5
    expect(bmr('H', 80, 180, 30)).toBe(1780);
  });
  it('Mifflin-St Jeor femme', () => {
    // 10*65 + 6.25*165 - 5*40 - 161 = 650 + 1031.25 - 200 - 161
    expect(bmr('F', 65, 165, 40)).toBeCloseTo(1320.25);
  });
  it('TDEE = BMR × facteur', () => {
    expect(tdee('H', 80, 180, 30, 'modere')).toBeCloseTo(1780 * 1.55);
    expect(tdee('H', 80, 180, 30, 'sedentaire')).toBeCloseTo(1780 * 1.2);
  });
});

describe('budget', () => {
  it('déficit 0,5 kg/semaine = 550 kcal/jour', () => {
    expect(dailyDeficit(0.5)).toBe(550);
  });
  it('budget = TDEE − déficit', () => {
    const r = computeBudget({ sex: 'H', age: 30, heightCm: 180, weightKg: 80, targetKg: 72, activity: 'modere', rate: 0.5 });
    expect(r.tdee).toBe(Math.round(1780 * 1.55));
    expect(r.budget).toBe(Math.round(1780 * 1.55 - 550));
    expect(r.floored).toBe(false);
    expect(r.maintenance).toBe(false);
  });
  it('plancher 1 200 kcal pour une femme', () => {
    const r = computeBudget({ sex: 'F', age: 60, heightCm: 155, weightKg: 55, targetKg: 50, activity: 'sedentaire', rate: 0.75 });
    expect(r.budget).toBe(1200);
    expect(r.floored).toBe(true);
  });
  it('plancher 1 500 kcal pour un homme', () => {
    const r = computeBudget({ sex: 'H', age: 70, heightCm: 165, weightKg: 62, targetKg: 58, activity: 'sedentaire', rate: 0.75 });
    expect(r.budget).toBe(1500);
    expect(r.floored).toBe(true);
  });
  it('le plancher ne dépasse jamais le maintien', () => {
    const r = computeBudget({ sex: 'H', age: 90, heightCm: 150, weightKg: 45, targetKg: 40, activity: 'sedentaire', rate: 0.5 });
    expect(r.budget).toBe(r.tdee);
  });
  it('objectif atteint → maintien', () => {
    const r = computeBudget({ sex: 'F', age: 30, heightCm: 170, weightKg: 60, targetKg: 62, activity: 'leger', rate: 0.5 });
    expect(r.maintenance).toBe(true);
    expect(r.budget).toBe(r.tdee);
    expect(r.deficit).toBe(0);
  });
});

describe('macros', () => {
  it('protéines ≥ 1,6 g/kg poids cible et somme cohérente', () => {
    const m = macroTargets(2000, 70);
    expect(m.protein).toBe(112);
    expect(m.fat).toBe(67);
    expect(m.protein * 4 + m.fat * 9 + m.carbs * 4).toBeGreaterThan(1990);
    expect(m.protein * 4 + m.fat * 9 + m.carbs * 4).toBeLessThan(2010);
    expect(m.sugars).toBe(50);
  });
});

describe('entrée', () => {
  const food: Food = { id: 'ciqual:1', source: 'ciqual', name: 'Pain', kcal: 250, protein: 9, carbs: 50, sugars: 3, fat: 1.5, salt: 1.2 };
  it('calcule selon les grammes', () => {
    const e = computeEntry(food, 60);
    expect(e.kcal).toBe(150);
    expect(e.protein).toBe(5.4);
    expect(e.carbs).toBe(30);
    expect(e.fiber).toBe(0);
  });
  it('somme', () => {
    const s = sumNutrients([computeEntry(food, 100), computeEntry(food, 50)]);
    expect(s.kcal).toBe(375);
    expect(s.protein).toBe(13.5);
  });
});

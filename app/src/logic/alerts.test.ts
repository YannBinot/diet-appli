import { describe, expect, it } from 'vitest';
import type { Food } from '../data/types';
import { addFoodWarnings, dayAlerts, reminderAlerts, trendAlert, weightAlert } from './alerts';
import { projectGoal } from './projection';

const at = (h: number) => new Date(2026, 11, 17, h, 0, 0);
const codes = (a: { code: string }[]) => a.map((x) => x.code);

describe('dayAlerts', () => {
  const base = { budget: 2000, sugars: 0, sugarsTarget: 50, meals: [] as never[], now: at(16) };
  it('rien sous 80 %', () => {
    expect(dayAlerts({ ...base, consumedKcal: 1000 })).toEqual([]);
  });
  it('80 % avant le dîner → warn', () => {
    const a = dayAlerts({ ...base, consumedKcal: 1700, meals: ['dejeuner'] as never[] });
    expect(codes(a)).toEqual(['near_budget_before_dinner']);
    expect(a[0].level).toBe('warn');
  });
  it('80 % mais dîner déjà saisi → pas d’alerte', () => {
    expect(dayAlerts({ ...base, consumedKcal: 1700, meals: ['diner'] as never[] })).toEqual([]);
  });
  it('dépassement → danger', () => {
    const a = dayAlerts({ ...base, consumedKcal: 2300 });
    expect(a[0]).toMatchObject({ level: 'danger', code: 'over_budget' });
    expect(a[0].message).toContain('300');
  });
  it('sucres au-delà de la cible', () => {
    expect(codes(dayAlerts({ ...base, consumedKcal: 500, sugars: 60 }))).toContain('sugars_over');
  });
});

describe('addFoodWarnings', () => {
  const choco: Food = { id: 'off:1', source: 'off', name: 'Pâte à tartiner', kcal: 540, sugars: 56, nutriscore: 'e' };
  const pomme: Food = { id: 'ciqual:2', source: 'ciqual', name: 'Pomme', kcal: 52, sugars: 10, nutriscore: 'a' };
  const ctx = { consumedKcal: 1000, budget: 2000, sugars: 20, sugarsTarget: 50 };
  it('aliment sain, petite portion → aucun avertissement', () => {
    expect(addFoodWarnings(pomme, 150, 78, 15, ctx)).toEqual([]);
  });
  it('très calorique + Nutri-Score E + sucres', () => {
    const c = codes(addFoodWarnings(choco, 60, 324, 33.6, ctx));
    expect(c).toContain('high_density');
    expect(c).toContain('nutriscore_low');
    expect(c).toContain('sugars_will_exceed');
  });
  it('fait dépasser le budget → danger', () => {
    const a = addFoodWarnings(pomme, 150, 78, 0, { ...ctx, consumedKcal: 1950 });
    expect(a[0]).toMatchObject({ level: 'danger', code: 'will_exceed' });
  });
  it('franchit 80 % → info', () => {
    expect(codes(addFoodWarnings(pomme, 400, 208, 0, { ...ctx, consumedKcal: 1500 }))).toContain('will_reach_80');
  });
  it('grosse portion', () => {
    expect(codes(addFoodWarnings(pomme, 1400, 728, 0, { ...ctx, consumedKcal: 0 }))).toContain('big_portion');
  });
});

describe('trendAlert', () => {
  const days = (kcals: number[]) => kcals.map((k, i) => ({ date: `2026-12-1${i}`, kcal: k, logged: k > 0 }));
  it('moyenne au-dessus du budget', () => {
    expect(trendAlert(days([2200, 2300, 2100, 0, 2400]), 2000)?.code).toBe('trend_7d');
  });
  it('moyenne sous le budget', () => {
    expect(trendAlert(days([1800, 1900, 2100]), 2000)).toBeNull();
  });
  it('pas assez de jours renseignés', () => {
    expect(trendAlert(days([2500, 2500, 0, 0]), 2000)).toBeNull();
  });
});

describe('weightAlert', () => {
  const today = '2026-12-17';
  it('stagnation', () => {
    const w = [
      { date: '2026-12-03', kg: 80 },
      { date: '2026-12-10', kg: 80.1 },
      { date: '2026-12-17', kg: 80 },
    ];
    expect(weightAlert(w, today, 70)?.code).toBe('weight_stall');
  });
  it('remontée', () => {
    const w = [
      { date: '2026-12-03', kg: 80 },
      { date: '2026-12-10', kg: 80.6 },
      { date: '2026-12-17', kg: 81 },
    ];
    expect(weightAlert(w, today, 70)?.code).toBe('weight_up');
  });
  it('perte régulière → pas d’alerte', () => {
    const w = [
      { date: '2026-12-03', kg: 80 },
      { date: '2026-12-10', kg: 79.5 },
      { date: '2026-12-17', kg: 79 },
    ];
    expect(weightAlert(w, today, 70)).toBeNull();
  });
  it('période trop courte → pas d’alerte', () => {
    const w = [
      { date: '2026-12-14', kg: 80 },
      { date: '2026-12-15', kg: 80 },
      { date: '2026-12-17', kg: 80 },
    ];
    expect(weightAlert(w, today, 70)).toBeNull();
  });
});

describe('reminderAlerts', () => {
  const s = { reminders: true, lunchHour: 14, dinnerHour: 21 };
  it('rien à 14 h → rappel', () => {
    expect(codes(reminderAlerts(at(14), [], s))).toEqual(['reminder_lunch']);
  });
  it('déjeuner saisi → pas de rappel à 15 h', () => {
    expect(reminderAlerts(at(15), ['dejeuner'], s)).toEqual([]);
  });
  it('pas de dîner à 21 h → rappel', () => {
    expect(codes(reminderAlerts(at(21), ['dejeuner'], s))).toEqual(['reminder_dinner']);
  });
  it('avant 14 h → rien', () => {
    expect(reminderAlerts(at(11), [], s)).toEqual([]);
  });
  it('désactivé', () => {
    expect(reminderAlerts(at(22), [], { ...s, reminders: false })).toEqual([]);
  });
});

describe('projection', () => {
  it('date estimée selon la tendance', () => {
    const w = [
      { date: '2026-11-19', kg: 82 },
      { date: '2026-12-17', kg: 80 },
    ];
    const p = projectGoal(w, 78, 0.5, '2026-12-17');
    expect(p.current).toBe(80);
    expect(p.remainingKg).toBe(2);
    expect(p.trend?.perWeek).toBeCloseTo(-0.5);
    expect(p.estimatedDate).toBe('2027-01-14');
    expect(p.theoreticalDate).toBe('2027-01-14');
  });
  it('tendance à la hausse → pas de date estimée', () => {
    const p = projectGoal([{ date: '2026-12-01', kg: 80 }, { date: '2026-12-17', kg: 81 }], 75, 0.5, '2026-12-17');
    expect(p.estimatedDate).toBeNull();
    expect(p.theoreticalDate).not.toBeNull();
  });
});

describe('reminderAlerts — dîner déjà saisi avant 21 h', () => {
  it('pas de rappel déjeuner si un repas est saisi', () => {
    expect(reminderAlerts(new Date(2026, 11, 17, 20, 0), ['diner'], { reminders: true, lunchHour: 14, dinnerHour: 21 })).toEqual([]);
  });
});

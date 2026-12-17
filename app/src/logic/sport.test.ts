import { describe, expect, it } from 'vitest';
import { creditedKcal, minutesToCredit, netKcal, sportById } from './sport';
import { dayBudget, inBudgetStreak, smoothingOptions, sportSuggestions, weeklyBalance } from './recovery';
import { dayAlerts, noSportAlert } from './alerts';
import { budgetFor, computeCurrentAlerts } from './currentAlerts';
import { computeBudget, macroTargets } from './nutrition';

describe('sport (MET)', () => {
  it('kcal nettes = (MET − 1) × kg × h', () => {
    // course modérée 9,8 MET, 70 kg, 30 min → 8,8 × 70 × 0,5 = 308
    expect(netKcal(sportById('course')!.met.modere, 70, 30)).toBe(308);
  });
  it('part créditée selon le %', () => {
    expect(creditedKcal(400, 50)).toBe(200);
    expect(creditedKcal(400, 0)).toBe(0);
    expect(creditedKcal(400, 150)).toBe(400);
  });
  it('minutes pour créditer X kcal', () => {
    // vélo modéré 6,8 MET, 80 kg, 50 % → 5,8×80/60×0,5 = 3,87 kcal/min → 200 kcal ≈ 52 min → arrondi 50
    expect(minutesToCredit(200, 6.8, 80, 50)).toBe(50);
    expect(minutesToCredit(200, 6.8, 80, 0)).toBeNull();
  });
});

describe('plan de rattrapage', () => {
  it('lissage ≤ 300 kcal/j et jamais sous le plancher', () => {
    const o = smoothingOptions(900, 1800, 1200, '2026-12-17');
    expect(o.map((x) => x.days)).toEqual([2, 3, 4]);
    expect(o[0].perDay).toBe(300);
    expect(o[1].perDay).toBe(300);
    expect(o[1].covered).toBe(900);
    expect(o[2].perDay).toBe(230);
    expect(o[0].dates).toEqual(['2026-12-18', '2026-12-19']);
    for (const x of o) expect(1800 - x.perDay).toBeGreaterThanOrEqual(1200);
  });
  it('budget déjà au plancher → pas de lissage', () => {
    expect(smoothingOptions(500, 1200, 1200, '2026-12-17')).toEqual([]);
  });
  it('marge limitée par le plancher', () => {
    const o = smoothingOptions(600, 1300, 1200, '2026-12-17');
    expect(o.every((x) => x.perDay <= 100)).toBe(true);
  });
  it('suggestions de séance (moitié du dépassement)', () => {
    const s = sportSuggestions(600, 80, 50);
    expect(s.length).toBeGreaterThan(0);
    expect(s.find((x) => x.sportId === 'velo')?.minutes).toBe(80);
    expect(sportSuggestions(600, 80, 0)).toEqual([]);
  });
  it('budget du jour avec ajustement + sport, plancher respecté', () => {
    expect(dayBudget(1800, 1200, -300, 0)).toBe(1500);
    expect(dayBudget(1300, 1200, -300, 0)).toBe(1200);
    expect(dayBudget(1800, 1200, -300, 200)).toBe(1700);
  });
  it('bilan hebdo et série', () => {
    const days = [
      { date: 'a', consumed: 1500, budget: 1800, logged: true },
      { date: 'b', consumed: 2000, budget: 1800, logged: true },
      { date: 'c', consumed: 0, budget: 1800, logged: false },
    ];
    expect(weeklyBalance(days)).toEqual({ balance: -100, logged: 2, inBudget: 1 });
    expect(inBudgetStreak(days)).toBe(1);
  });
});

describe('alertes sport et ton', () => {
  const now = new Date(2026, 11, 17, 15);
  it('bonus sport (info) quand le budget est respecté', () => {
    const a = dayAlerts({ consumedKcal: 1000, budget: 2000, sugars: 0, sugarsTarget: 50, meals: [], now, sportCredited: 200 });
    expect(a.map((x) => x.code)).toContain('sport_bonus');
  });
  it('dépassement malgré le sport → message dédié + 4 actions', () => {
    const a = dayAlerts({ consumedKcal: 2300, budget: 2000, sugars: 0, sugarsTarget: 50, meals: [], now, sportCredited: 200 })[0];
    expect(a.code).toBe('over_budget');
    expect(a.message).toContain('sport');
    expect(a.actions?.map((x) => x.kind)).toEqual(['smooth', 'sport', 'light-meals', 'nothing']);
  });
  it('vocabulaire non culpabilisant', () => {
    const a = dayAlerts({ consumedKcal: 2300, budget: 2000, sugars: 80, sugarsTarget: 50, meals: [], now });
    for (const x of a) expect(x.message).not.toMatch(/échec|mauvais|interdit|trop|!/i);
  });
  it('semaine sans sport', () => {
    expect(noSportAlert(3, 0)?.code).toBe('no_sport_week');
    expect(noSportAlert(3, 1)).toBeNull();
    expect(noSportAlert(0, 0)).toBeNull();
  });
  it('computeCurrentAlerts intègre sport et ajustements', () => {
    const budget = computeBudget({ sex: 'H', age: 30, heightCm: 180, weightKg: 80, targetKg: 72, activity: 'modere', rate: 0.5 });
    const inputs = {
      now,
      today: '2026-12-17',
      todayEntries: [],
      last7Entries: [],
      weights: [],
      activities: [{ date: '2026-12-17', time: '08:00', type: 'course', durationMin: 30, intensity: 'modere' as const, kcal: 400, source: 'met' as const }],
      adjustments: [{ date: '2026-12-17', deltaKcal: -200, reason: 'lissage', sourceDate: '2026-12-16' }],
      budget,
      targets: macroTargets(budget.budget, 72),
      targetKg: 72,
      notif: { enabled: false, reminders: false, lunchHour: 14, dinnerHour: 21 },
      recoveryPct: 50,
      sessionsPerWeek: 3,
    };
    expect(budgetFor('2026-12-17', inputs).total).toBe(budget.budget - 200 + 200);
    expect(computeCurrentAlerts(inputs).map((a) => a.code)).toContain('sport_bonus');
  });
});

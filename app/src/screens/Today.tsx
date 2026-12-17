import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Plan } from '../hooks';
import { useDayBudget, useDayEntries, useDayTotals } from '../hooks';
import { AlertList } from '../components/AlertList';
import { Ring } from '../components/Ring';
import { QuantitySheet } from '../components/QuantitySheet';
import { Sheet } from '../components/Sheet';
import { SportForm } from '../components/SportForm';
import { LightMealsSheet, SmoothSheet, SportSuggestSheet } from '../components/RecoverySheets';
import { toast } from '../components/toastBus';
import { addDays, formatLong, lastNDays, toHHMM } from '../logic/dates';
import { dayAlerts, mealsOf, sortAlerts } from '../logic/alerts';
import { budgetFor } from '../logic/currentAlerts';
import { sumNutrients } from '../logic/nutrition';
import { inBudgetStreak, weeklyBalance, type WeekDay } from '../logic/recovery';
import { INTENSITIES, sportLabel } from '../logic/sport';
import { MEALS, mealForHour, recoveryOf, type Alert, type Entry, type Meal, type RecoveryAction, type SportEntry } from '../logic/types';
import type { Food } from '../data/types';
import { notifPermission, requestNotifPermission } from '../services/notifications';
import { db } from '../db';

interface Props {
  plan: Plan;
  today: string;
  alerts: Alert[];
  onAdd: (meal: Meal, date: string) => void;
}

const fr = (n: number) => Math.round(n).toLocaleString('fr-FR');

function MacroBar({ label, value, target, color, max }: { label: string; value: number; target: number; color: string; max?: boolean }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  const over = max && value > target;
  return (
    <div className="macro">
      <div className="top">
        <span>{label}</span>
        <span className="num">
          {fr(value)} / {target} g{max ? ' max' : ''}
        </span>
      </div>
      <div className="bar"><i style={{ width: `${pct}%`, background: over ? 'var(--warn)' : color }} /></div>
    </div>
  );
}

type Modal =
  | { kind: 'entry'; entry: Entry }
  | { kind: 'sport'; initial?: Partial<SportEntry> }
  | { kind: 'smooth'; excess: number }
  | { kind: 'sport-suggest'; excess: number }
  | { kind: 'light'; remaining: number }
  | { kind: 'food'; food: Food; grams: number };

/** Bilan des 7 derniers jours (aujourd'hui inclus). */
function useWeek(plan: Plan, today: string) {
  const from = addDays(today, -6);
  const data = useLiveQuery(async () => {
    const [entries, activities, adjustments, weights] = await Promise.all([
      db.entries.where('date').between(from, today, true, true).toArray(),
      db.activities.where('date').between(addDays(today, -60), today, true, true).toArray(),
      db.adjustments.where('date').between(from, today, true, true).toArray(),
      db.weights.orderBy('date').toArray(),
    ]);
    return { entries, activities, adjustments, weights };
  }, [from, today]);
  return useMemo(() => {
    if (!data) return null;
    const ctx = { activities: data.activities, adjustments: data.adjustments, budget: plan.budget, recoveryPct: recoveryOf(plan.profile) };
    const days: WeekDay[] = lastNDays(today, 7).map((d) => {
      const es = data.entries.filter((e) => e.date === d);
      return { date: d, consumed: sumNutrients(es).kcal, budget: budgetFor(d, ctx).total, logged: es.length > 0 };
    });
    // Aujourd'hui n'est pas terminé : la série compte à partir d'hier (+ aujourd'hui s'il est dans le budget).
    const recent = [...days].reverse();
    const streakFromYesterday = inBudgetStreak(recent.slice(1));
    const todayOk = recent[0].logged && recent[0].consumed <= recent[0].budget;
    const sessions7 = data.activities.filter((a) => a.date >= from).length;
    const first = data.weights[0]?.kg;
    const last = data.weights[data.weights.length - 1]?.kg;
    return {
      ...weeklyBalance(days),
      streak: streakFromYesterday + (todayOk ? 1 : 0),
      sessions7,
      lost: first !== undefined && last !== undefined ? Math.round((first - last) * 10) / 10 : 0,
    };
  }, [data, plan, today, from]);
}

export function Today({ plan, today, alerts, onAdd }: Props) {
  const [date, setDate] = useState(today);
  const [modal, setModal] = useState<Modal | null>(null);
  const [perm, setPerm] = useState(notifPermission());
  const entries = useDayEntries(date);
  const t = useDayTotals(entries);
  const dayB = useDayBudget(plan, date);
  const week = useWeek(plan, today);
  const budget = dayB?.total ?? plan.budget.budget;
  const left = budget - t.kcal;
  const isToday = date === today;
  const smoothing = useLiveQuery(() => db.adjustments.where('sourceDate').equals(today).toArray(), [today]);

  const shown: Alert[] = isToday
    ? alerts
    : sortAlerts(
        dayAlerts({
          consumedKcal: t.kcal,
          budget,
          sugars: t.sugars,
          sugarsTarget: plan.targets.sugars,
          meals: mealsOf(entries ?? []),
          now: new Date(2000, 0, 1, 23, 0), // journée close
          sportCredited: dayB?.sportCredited,
        })
          .filter((a) => a.code !== 'near_budget_before_dinner')
          .map((a) => ({ ...a, actions: undefined })),
      );

  const onAction = async (a: RecoveryAction, alert: Alert) => {
    switch (a.kind) {
      case 'smooth':
        setModal({ kind: 'smooth', excess: a.excess });
        break;
      case 'sport':
        setModal({ kind: 'sport-suggest', excess: a.excess });
        break;
      case 'light-meals':
        setModal({ kind: 'light', remaining: a.remaining });
        break;
      case 'add-sport':
        setModal({ kind: 'sport' });
        break;
      case 'nothing':
        await db.alertsLog.add({ date: today, code: `dismiss:${alert.code}`, level: 'info', message: 'Ne rien faire', at: Date.now(), notified: false });
        toast("D'accord ! Une journée isolée a très peu d'impact.");
        break;
    }
  };

  const enableNotifs = async () => {
    const p = await requestNotifPermission();
    setPerm(p);
    if (p === 'granted') {
      await db.profile.update('me', { notif: { ...plan.profile.notif, enabled: true } });
    }
  };

  const cancelSmoothing = async () => {
    await db.adjustments.where('sourceDate').equals(today).delete();
    toast('Lissage annulé');
  };

  const pct = recoveryOf(plan.profile);

  return (
    <div>
      <div className="screen-head">
        <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Jour précédent">‹</button>
        <div className="center">
          <h1>{isToday ? "Aujourd'hui" : formatLong(date)}</h1>
          {isToday ? <div className="sub">{formatLong(date)}</div> : (
            <button className="btn ghost small" onClick={() => setDate(today)}>Revenir à aujourd'hui</button>
          )}
        </div>
        <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Jour suivant" style={{ opacity: date >= today ? 0.3 : 1 }}>›</button>
      </div>

      <AlertList alerts={shown} onAction={isToday ? onAction : undefined} />

      {perm === 'default' && !plan.profile.notif.enabled ? (
        <div className="card">
          <div className="row">
            <div className="grow small">
              <b>Être prévenu·e quand je m'écarte de l'objectif</b>
              <div className="muted">Autorisez les notifications pour recevoir les alertes et rappels.</div>
            </div>
            <button className="btn primary small" onClick={enableNotifs}>Activer</button>
          </div>
        </div>
      ) : null}

      <div className="card">
        <div className="ring-wrap">
          <Ring value={t.kcal} max={budget}>
            <span className="big">{fr(Math.abs(left))}</span>
            <span className="small muted">{left < 0 ? 'kcal au-delà' : 'kcal restantes'}</span>
          </Ring>
          <div className="grow">
            <div className="kv"><span className="muted">Consommé</span><b>{fr(t.kcal)}</b></div>
            <div className="kv"><span className="muted">Budget de base</span><b>{fr(plan.budget.budget)}</b></div>
            {dayB && dayB.sportCredited > 0 ? (
              <div className="kv"><span className="muted">Sport ({pct} %)</span><b style={{ color: 'var(--sport)' }}>+{fr(dayB.sportCredited)}</b></div>
            ) : null}
            {dayB && dayB.adjustment !== 0 ? (
              <div className="kv"><span className="muted">Lissage</span><b>{dayB.adjustment > 0 ? '+' : '−'}{fr(Math.abs(dayB.adjustment))}</b></div>
            ) : null}
            <div className="kv">
              <span className="muted">Reste</span>
              <b className={left < 0 ? '' : 'ok-text'}>{left < 0 ? '−' : ''}{fr(Math.abs(left))}</b>
            </div>
            <div className="tiny muted" style={{ marginTop: 4 }}>
              {plan.budget.maintenance ? 'Objectif atteint : budget de maintien' : `Déficit visé ${fr(plan.budget.deficit)} kcal/j`}
            </div>
          </div>
        </div>
        {isToday && smoothing?.length ? (
          <div className="row small" style={{ marginTop: 10 }}>
            <span className="grow muted">Lissage programmé : −{smoothing[0].deltaKcal * -1} kcal/j pendant {smoothing.length} jours.</span>
            <button className="btn small ghost" onClick={cancelSmoothing}>Annuler</button>
          </div>
        ) : null}
      </div>

      {isToday && week && week.logged > 0 ? (
        <div className="card">
          <h2>Ma semaine</h2>
          <p className="small" style={{ marginBottom: 10 }}>
            {week.balance <= 0
              ? <>Sur 7 jours, vous êtes à <b className="ok-text">−{fr(-week.balance)} kcal</b> par rapport au budget : vous êtes dans les clous.</>
              : <>Sur 7 jours, <b>+{fr(week.balance)} kcal</b> par rapport au budget. Rien de grave : quelques jours un peu plus légers suffisent à rééquilibrer.</>}
          </p>
          <div className="wins">
            <div className="win"><b>{week.inBudget}/{week.logged}</b><span>jours dans le budget</span></div>
            {week.streak > 1 ? <div className="win"><b>{week.streak} j</b><span>série en cours</span></div> : null}
            <div className="win"><b>{week.sessions7}{plan.profile.sessionsPerWeek ? `/${plan.profile.sessionsPerWeek}` : ''}</b><span>séances (7 j)</span></div>
            {week.lost > 0 ? <div className="win"><b>−{week.lost.toLocaleString('fr-FR')} kg</b><span>depuis le début</span></div> : null}
          </div>
        </div>
      ) : null}

      <div className="card">
        <h2>Macronutriments</h2>
        <MacroBar label="Protéines (min.)" value={t.protein} target={plan.targets.protein} color="var(--protein)" />
        <MacroBar label="Glucides" value={t.carbs} target={plan.targets.carbs} color="var(--carbs)" />
        <MacroBar label="Lipides" value={t.fat} target={plan.targets.fat} color="var(--fat)" />
        <MacroBar label="dont sucres" value={t.sugars} target={plan.targets.sugars} color="var(--carbs)" max />
        <div className="row small muted" style={{ marginTop: 6, gap: 16 }}>
          <span>Fibres {fr(t.fiber)} / {plan.targets.fiber} g</span>
          <span>Sel {t.salt.toLocaleString('fr-FR')} / {plan.targets.salt} g</span>
        </div>
      </div>

      {MEALS.map((m) => {
        const es = (entries ?? []).filter((e) => e.meal === m.id);
        const kc = es.reduce((a, e) => a + e.kcal, 0);
        return (
          <div className="card" key={m.id}>
            <div className="meal-head">
              <h2>{m.label} <span className="small muted num">{es.length ? `${fr(kc)} kcal` : ''}</span></h2>
              <button className="btn small add" onClick={() => onAdd(m.id, date)} aria-label={`Ajouter au ${m.label}`}>+ Ajouter</button>
            </div>
            {es.length ? (
              <ul className="list">
                {es.map((e) => (
                  <li key={e.id}>
                    <button className="item" onClick={() => setModal({ kind: 'entry', entry: e })}>
                      <div className="grow">
                        <div className="title ellipsis">{e.foodSnapshot.name}</div>
                        <div className="meta">{e.time} · {fr(e.grams)} g{e.foodSnapshot.brand ? ` · ${e.foodSnapshot.brand}` : ''}</div>
                      </div>
                      <span className="kcal">{fr(e.kcal)} kcal</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}

      <div className="card">
        <div className="meal-head">
          <h2>Activités <span className="small muted num">{dayB?.sportKcal ? `${fr(dayB.sportKcal)} kcal` : ''}</span></h2>
          <button className="btn small add" onClick={() => setModal({ kind: 'sport', initial: { date } })}>+ Séance</button>
        </div>
        {dayB?.activities.length ? (
          <ul className="list">
            {dayB.activities.map((a) => (
              <li key={a.id}>
                <button className="item" onClick={() => setModal({ kind: 'sport', initial: a })}>
                  <div className="grow">
                    <div className="title ellipsis">{sportLabel(a.type)}</div>
                    <div className="meta">
                      {a.time} · {a.durationMin} min · {INTENSITIES.find((i) => i.id === a.intensity)?.label.toLowerCase()}
                      {a.distanceKm ? ` · ${a.distanceKm.toLocaleString('fr-FR')} km` : ''}{a.source === 'manual' ? ' · montre' : ''}
                    </div>
                  </div>
                  <span className="kcal" style={{ color: 'var(--sport)' }}>{fr(a.kcal)} kcal</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">Aucune séance. Marche, vélo, muscu… tout compte.</p>
        )}
      </div>

      {modal?.kind === 'entry' ? (
        <QuantitySheet
          food={modal.entry.foodSnapshot}
          entry={modal.entry}
          plan={plan}
          defaultMeal={modal.entry.meal}
          date={modal.entry.date}
          time={modal.entry.time}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal?.kind === 'sport' ? (
        <Sheet onClose={() => setModal(null)} label="Séance">
          <h2 style={{ marginBottom: 12 }}>{modal.initial?.id != null ? 'Modifier la séance' : 'Nouvelle séance'}</h2>
          <SportForm plan={plan} date={date} initial={modal.initial} onDone={() => setModal(null)} onCancel={() => setModal(null)} />
        </Sheet>
      ) : null}
      {modal?.kind === 'smooth' ? <SmoothSheet plan={plan} excess={modal.excess} today={today} onClose={() => setModal(null)} /> : null}
      {modal?.kind === 'sport-suggest' ? (
        <SportSuggestSheet
          plan={plan}
          excess={modal.excess}
          onClose={() => setModal(null)}
          onPick={(s) => setModal({ kind: 'sport', initial: { type: s.sportId, intensity: s.intensity, durationMin: s.minutes, date: today } })}
        />
      ) : null}
      {modal?.kind === 'light' ? (
        <LightMealsSheet remaining={modal.remaining} onClose={() => setModal(null)} onPick={(food, grams) => setModal({ kind: 'food', food, grams })} />
      ) : null}
      {modal?.kind === 'food' ? (
        <QuantitySheet
          food={modal.food}
          plan={plan}
          initialGrams={modal.grams}
          defaultMeal={mealForHour(new Date().getHours())}
          date={today}
          time={toHHMM(new Date())}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}

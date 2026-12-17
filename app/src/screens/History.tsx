import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { Plan } from '../hooks';
import { KcalBars, type DayBar } from '../components/Charts';
import { addDays, formatLong, lastNDays } from '../logic/dates';
import { sumNutrients } from '../logic/nutrition';
import { budgetFor } from '../logic/currentAlerts';
import { recoveryOf } from '../logic/types';

const fr = (n: number) => Math.round(n).toLocaleString('fr-FR');

export function History({ plan, today }: { plan: Plan; today: string }) {
  const [n, setN] = useState<7 | 30>(7);
  const from = addDays(today, -(n - 1));
  const entries = useLiveQuery(() => db.entries.where('date').between(from, today, true, true).toArray(), [from, today]);
  const extra = useLiveQuery(async () => ({
    activities: await db.activities.where('date').between(from, today, true, true).toArray(),
    adjustments: await db.adjustments.where('date').between(from, today, true, true).toArray(),
  }), [from, today]);
  const budget = plan.budget.budget;

  const days: DayBar[] = useMemo(() => {
    return lastNDays(today, n).map((d) => {
      const es = (entries ?? []).filter((e) => e.date === d);
      const b = budgetFor(d, { activities: extra?.activities ?? [], adjustments: extra?.adjustments ?? [], budget: plan.budget, recoveryPct: recoveryOf(plan.profile) });
      return { date: d, kcal: sumNutrients(es).kcal, logged: es.length > 0, budget: b.total, sport: b.sportKcal };
    });
  }, [entries, extra, today, n, plan]);

  const logged = days.filter((d) => d.logged);
  const avg = logged.length ? logged.reduce((a, d) => a + d.kcal, 0) / logged.length : 0;
  const overDays = logged.filter((d) => d.kcal > (d.budget ?? budget)).length;
  const balance = logged.reduce((a, d) => a + (d.kcal - (d.budget ?? budget)), 0);
  const sportTotal = days.reduce((a, d) => a + (d.sport ?? 0), 0);
  const sessions = extra?.activities.length ?? 0;
  const macros = useMemo(() => sumNutrients(entries ?? []), [entries]);

  return (
    <div>
      <div className="screen-head"><h1>Historique</h1></div>
      <div className="seg" style={{ marginBottom: 14 }}>
        <button className={n === 7 ? 'on' : ''} onClick={() => setN(7)}>7 jours</button>
        <button className={n === 30 ? 'on' : ''} onClick={() => setN(30)}>30 jours</button>
      </div>

      <div className="card">
        <div className="card-title"><h2>Calories par jour</h2><span className="small muted">budget {fr(budget)}</span></div>
        <KcalBars days={days} budget={budget} />
        <div className="legend">
          <span><i style={{ background: 'var(--primary)' }} />dans le budget</span>
          <span><i style={{ background: 'var(--warn)' }} />au-dessus</span>
          <span><i style={{ background: 'var(--muted)', height: 2 }} />budget de base</span>
          <span><i style={{ background: 'var(--text)', height: 2 }} />budget du jour (sport, lissage)</span>
          <span><i style={{ background: 'var(--sport)' }} />sport</span>
        </div>
      </div>

      <div className="card">
        <div className="stat-grid">
          <div className="stat"><b>{logged.length ? fr(avg) : '—'}</b><span>moyenne kcal/j</span></div>
          <div className="stat"><b>{logged.length - overDays} / {logged.length}</b><span>jours dans le budget</span></div>
          <div className="stat">
            <b className={balance > 0 ? '' : 'ok-text'}>{logged.length ? `${balance > 0 ? '+' : ''}${fr(balance)}` : '—'}</b>
            <span>bilan vs budget</span>
          </div>
        </div>
        {logged.length ? (
          <p className="small muted" style={{ marginTop: 10 }}>
            Moyennes calculées sur les {logged.length} jour{logged.length > 1 ? 's' : ''} renseigné{logged.length > 1 ? 's' : ''}.
            {balance < 0 ? ` Déficit cumulé ≈ ${(Math.abs(balance) / 7700).toFixed(2).replace('.', ',')} kg de masse grasse.` : ''}
            {sessions ? ` Sport : ${sessions} séance${sessions > 1 ? 's' : ''}, ${fr(sportTotal)} kcal dépensées.` : ''}
            {' '}Protéines moyennes : {fr(macros.protein / logged.length)} g/j (cible {plan.targets.protein} g).
          </p>
        ) : (
          <p className="empty">Aucune saisie sur la période.</p>
        )}
      </div>

      <div className="card">
        <h2>Détail</h2>
        <ul className="list">
          {[...days].reverse().map((d) => (
            <li key={d.date} className="kv" style={{ padding: '10px 0' }}>
              <span>{formatLong(d.date)}</span>
              <b className={d.logged ? '' : 'muted'}>{d.logged ? `${fr(d.kcal)} / ${fr(d.budget ?? budget)} kcal` : '—'}{d.sport ? <span className="small" style={{ color: 'var(--sport)' }}> · sport {fr(d.sport)}</span> : null}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

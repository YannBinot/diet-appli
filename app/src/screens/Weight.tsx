import { useState } from 'react';
import { db } from '../db';
import type { Plan } from '../hooks';
import { useWeights } from '../hooks';
import { WeightChart } from '../components/Charts';
import { AlertList } from '../components/AlertList';
import { toast } from '../components/toastBus';
import { formatLong, formatShort } from '../logic/dates';
import { projectGoal } from '../logic/projection';
import { weightAlert } from '../logic/alerts';

const kg = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString('fr-FR')} kg`;

export function Weight({ plan, today }: { plan: Plan; today: string }) {
  const weights = useWeights() ?? [];
  const [date, setDate] = useState(today);
  const [val, setVal] = useState('');
  const [all, setAll] = useState(false);
  const target = plan.profile.targetKg;
  const p = projectGoal(weights, target, plan.profile.rate, today);
  const wAlert = weightAlert(weights, today, target);
  const start = weights[0]?.kg ?? plan.profile.weightKg;

  const save = async () => {
    const v = parseFloat(val.replace(',', '.'));
    if (!Number.isFinite(v) || v < 25 || v > 350) {
      toast('Poids invalide');
      return;
    }
    await db.weights.put({ date, kg: Math.round(v * 10) / 10 });
    setVal('');
    toast('Pesée enregistrée');
  };

  const projection =
    p.current !== null && p.estimatedDate && weights.length
      ? { from: weights[weights.length - 1], to: { date: p.estimatedDate, kg: target } }
      : null;
  const list = [...weights].reverse();

  return (
    <div>
      <div className="screen-head"><h1>Poids</h1></div>
      {wAlert ? <AlertList alerts={[wAlert]} /> : null}

      <div className="card">
        <h2>Nouvelle pesée</h2>
        <div className="grid2" style={{ marginTop: 10 }}>
          <label className="field"><span>Poids (kg)</span>
            <input className="input num" inputMode="decimal" placeholder={p.current ? String(p.current) : '70,0'} value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </label>
          <label className="field"><span>Date</span><input className="input" type="date" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        </div>
        <button className="btn primary block" onClick={save} disabled={!val}>Enregistrer</button>
        <p className="tiny muted" style={{ marginTop: 8 }}>Conseil : pesez-vous le matin à jeun, 2 à 3 fois par semaine.</p>
      </div>

      <div className="card">
        <div className="stat-grid">
          <div className="stat"><b>{p.current !== null ? kg(p.current) : '—'}</b><span>actuel</span></div>
          <div className="stat"><b>{kg(target)}</b><span>objectif</span></div>
          <div className="stat">
            <b className={p.current !== null && p.current < start ? 'ok-text' : ''}>
              {p.current !== null ? `${p.current - start > 0 ? '+' : ''}${kg(p.current - start)}` : '—'}
            </b>
            <span>depuis le début</span>
          </div>
        </div>
      </div>

      {weights.length ? (
        <div className="card">
          <h2>Courbe</h2>
          <WeightChart weights={weights} target={target} projection={projection} />
          <div className="legend">
            <span><i style={{ background: 'var(--info)' }} />pesées</span>
            <span><i style={{ background: 'var(--primary)' }} />objectif</span>
            {projection ? <span><i style={{ background: 'var(--muted)' }} />projection</span> : null}
          </div>
        </div>
      ) : null}

      <div className="card">
        <h2>Projection</h2>
        {p.reached ? (
          <p className="ok-text"><b>Objectif atteint, bravo !</b> Le budget passe en mode maintien.</p>
        ) : p.current === null ? (
          <p className="muted">Enregistrez une pesée pour voir la projection.</p>
        ) : (
          <div className="stack small">
            <p>Reste à perdre : <b>{kg(p.remainingKg)}</b></p>
            {p.trend ? (
              <p>
                Tendance récente : <b>{p.trend.perWeek > 0 ? '+' : ''}{p.trend.perWeek.toFixed(2).replace('.', ',')} kg/semaine</b>
                {p.estimatedDate ? <> → objectif estimé le <b>{formatLong(p.estimatedDate)}</b></> : ' → pas de baisse : impossible d’estimer une date'}
              </p>
            ) : (
              <p className="muted">Au moins 2 pesées à des dates différentes sont nécessaires pour calculer la tendance.</p>
            )}
            {p.theoreticalDate ? (
              <p className="muted">
                Au rythme choisi ({plan.profile.rate.toLocaleString('fr-FR')} kg/semaine) : {formatLong(p.theoreticalDate)}
                {plan.budget.floored ? ' (rythme limité par le plancher calorique : sans doute plus tard)' : ''}
              </p>
            ) : null}
          </div>
        )}
      </div>

      {list.length ? (
        <div className="card">
          <h2>Pesées</h2>
          <ul className="list">
            {(all ? list : list.slice(0, 10)).map((w) => (
              <li key={w.date} className="row spread" style={{ padding: '6px 0' }}>
                <span>{formatShort(w.date)}</span>
                <span className="row"><b className="num">{kg(w.kg)}</b>
                  <button className="icon-btn" aria-label="Supprimer" onClick={async () => { if (confirm('Supprimer cette pesée ?')) await db.weights.delete(w.date); }}>×</button>
                </span>
              </li>
            ))}
          </ul>
          {list.length > 10 && !all ? <button className="btn ghost block" onClick={() => setAll(true)}>Tout afficher ({list.length})</button> : null}
        </div>
      ) : null}
    </div>
  );
}

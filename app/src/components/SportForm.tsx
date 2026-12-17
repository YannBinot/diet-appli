import { useState } from 'react';
import { db } from '../db';
import type { Plan } from '../hooks';
import { toHHMM } from '../logic/dates';
import { INTENSITIES, SPORTS, creditedKcal, netKcal, sportById, type Intensity } from '../logic/sport';
import { recoveryOf, type SportEntry } from '../logic/types';
import { toast } from './toastBus';

interface Props {
  plan: Plan;
  date: string;
  initial?: Partial<SportEntry>;
  onDone: () => void;
  onCancel?: () => void;
}

const num = (s: string) => {
  const v = parseFloat(s.replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : 0;
};

export function SportForm({ plan, date: date0, initial, onDone, onCancel }: Props) {
  const [type, setType] = useState(initial?.type ?? 'marche');
  const [intensity, setIntensity] = useState<Intensity>(initial?.intensity ?? 'modere');
  const [duration, setDuration] = useState(initial?.durationMin ? String(initial.durationMin) : '30');
  const [manual, setManual] = useState(initial?.source === 'manual');
  const [manualKcal, setManualKcal] = useState(initial?.source === 'manual' && initial.kcal ? String(initial.kcal) : '');
  const [distance, setDistance] = useState(initial?.distanceKm ? String(initial.distanceKm) : '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [date, setDate] = useState(initial?.date ?? date0);
  const [time, setTime] = useState(initial?.time ?? toHHMM(new Date()));

  const sport = sportById(type) ?? SPORTS[0];
  const met = sport.met[intensity];
  const min = num(duration);
  const computed = netKcal(met, plan.currentKg, min);
  const kcal = manual ? Math.round(num(manualKcal)) : computed;
  const pct = recoveryOf(plan.profile);
  const credited = creditedKcal(kcal, pct);
  const valid = min > 0 && kcal >= 0 && (!manual || num(manualKcal) > 0);

  const save = async () => {
    if (!valid) return;
    const e: SportEntry = {
      date,
      time,
      type,
      durationMin: Math.round(min),
      intensity,
      kcal,
      source: manual ? 'manual' : 'met',
    };
    if (num(distance)) e.distanceKm = num(distance);
    if (note.trim()) e.note = note.trim();
    if (initial?.id != null) {
      await db.activities.put({ ...e, id: initial.id });
      toast('Séance modifiée');
    } else {
      await db.activities.add(e);
      toast(`Séance ajoutée : +${credited} kcal au budget`);
    }
    onDone();
  };

  const remove = async () => {
    if (initial?.id == null || !confirm('Supprimer cette séance ?')) return;
    await db.activities.delete(initial.id);
    toast('Séance supprimée');
    onDone();
  };

  return (
    <div>
      <label className="field"><span>Activité</span>
        <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
          {SPORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label className="field"><span>Intensité</span>
        <div className="seg">
          {INTENSITIES.map((i) => (
            <button type="button" key={i.id} className={intensity === i.id ? 'on' : ''} onClick={() => setIntensity(i.id)}>
              {i.label}{sport.hint?.[i.id] ? <span className="tiny" style={{ display: 'block', fontWeight: 400 }}>{sport.hint[i.id]}</span> : null}
            </button>
          ))}
        </div>
      </label>
      <div className="grid2">
        <label className="field"><span>Durée (min)</span><input className="input num" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
        <label className="field"><span>Distance (km, facultatif)</span><input className="input num" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} /></label>
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {[15, 30, 45, 60, 90].map((m) => (
          <button key={m} type="button" className={`chip ${min === m ? 'on' : ''}`} onClick={() => setDuration(String(m))}>{m} min</button>
        ))}
      </div>
      <label className="row small" style={{ minHeight: 44 }}>
        <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} style={{ width: 22, height: 22 }} />
        <span>Saisir les kcal de ma montre / Strava / Garmin</span>
      </label>
      {manual ? (
        <label className="field"><span>Calories dépensées (kcal)</span>
          <input className="input num" inputMode="numeric" value={manualKcal} onChange={(e) => setManualKcal(e.target.value)} placeholder={String(computed)} />
        </label>
      ) : null}
      <div className="preview" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div><b>{kcal}</b><span>kcal {manual ? 'saisies' : `nettes estimées (MET ${met.toLocaleString('fr-FR')})`}</span></div>
        <div><b>+{credited}</b><span>kcal ajoutées au budget ({pct} %)</span></div>
      </div>
      <p className="tiny muted">
        Estimation MET (Compendium 2024) hors métabolisme de repos, déjà compté dans votre dépense de base. Seule une partie ({pct} %) est
        ajoutée au budget car ces estimations sont souvent généreuses — réglable dans le Profil.
      </p>
      <div className="grid2">
        <label className="field"><span>Date</span><input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <label className="field"><span>Heure</span><input className="input" type="time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} /></label>
      </div>
      <label className="field"><span>Note</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Facultatif" /></label>
      <button className="btn primary block" disabled={!valid} onClick={save}>{initial?.id != null ? 'Enregistrer' : `Ajouter la séance (+${credited} kcal)`}</button>
      <div className="row" style={{ marginTop: 8 }}>
        {initial?.id != null ? <button className="btn danger grow" onClick={remove}>Supprimer</button> : null}
        {onCancel ? <button className="btn ghost grow" onClick={onCancel}>Annuler</button> : null}
      </div>
    </div>
  );
}

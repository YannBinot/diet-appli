import { useState } from 'react';
import { computeBudget, macroTargets } from '../logic/nutrition';
import { ACTIVITIES, type Activity, type Rate, type Sex } from '../logic/types';

export interface ProfileFormValues {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  targetKg: number;
  activity: Activity;
  rate: Rate;
}

const num = (s: string) => parseFloat(s.replace(',', '.'));
const fr = (n: number) => Math.round(n).toLocaleString('fr-FR');

export function ProfileForm({
  initial,
  submitLabel,
  onSubmit,
  weightLabel = 'Poids actuel (kg)',
}: {
  initial?: Partial<ProfileFormValues>;
  submitLabel: string;
  onSubmit: (v: ProfileFormValues) => void | Promise<void>;
  weightLabel?: string;
}) {
  const [sex, setSex] = useState<Sex>(initial?.sex ?? 'F');
  const [age, setAge] = useState(initial?.age ? String(initial.age) : '');
  const [height, setHeight] = useState(initial?.heightCm ? String(initial.heightCm) : '');
  const [weight, setWeight] = useState(initial?.weightKg ? String(initial.weightKg) : '');
  const [target, setTarget] = useState(initial?.targetKg ? String(initial.targetKg) : '');
  const [activity, setActivity] = useState<Activity>(initial?.activity ?? 'leger');
  const [rate, setRate] = useState<Rate>(initial?.rate ?? 0.5);

  const v = { a: num(age), h: num(height), w: num(weight), t: num(target) };
  const errors: string[] = [];
  if (!(v.a >= 16 && v.a <= 100)) errors.push('âge entre 16 et 100 ans');
  if (!(v.h >= 120 && v.h <= 230)) errors.push('taille entre 120 et 230 cm');
  if (!(v.w >= 30 && v.w <= 300)) errors.push('poids entre 30 et 300 kg');
  if (!(v.t >= 30 && v.t <= 300)) errors.push('poids cible entre 30 et 300 kg');
  const valid = errors.length === 0;
  const bmiTarget = valid ? v.t / (v.h / 100) ** 2 : 0;

  const preview = valid
    ? computeBudget({ sex, age: v.a, heightCm: v.h, weightKg: v.w, targetKg: v.t, activity, rate })
    : null;
  const macros = preview ? macroTargets(preview.budget, v.t) : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ sex, age: Math.round(v.a), heightCm: v.h, weightKg: v.w, targetKg: v.t, activity, rate });
      }}
    >
      <label className="field"><span>Sexe (pour le calcul du métabolisme)</span>
        <div className="seg">
          <button type="button" className={sex === 'F' ? 'on' : ''} onClick={() => setSex('F')}>Femme</button>
          <button type="button" className={sex === 'H' ? 'on' : ''} onClick={() => setSex('H')}>Homme</button>
        </div>
      </label>
      <div className="grid2">
        <label className="field"><span>Âge</span><input className="input" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} placeholder="35" /></label>
        <label className="field"><span>Taille (cm)</span><input className="input" inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="170" /></label>
        <label className="field"><span>{weightLabel}</span><input className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="75" /></label>
        <label className="field"><span>Poids cible (kg)</span><input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="68" /></label>
      </div>
      <label className="field"><span>Niveau d'activité au quotidien (hors sport)</span>
        <select className="input" value={activity} onChange={(e) => setActivity(e.target.value as Activity)}>
          {ACTIVITIES.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.hint}</option>)}
        </select>
        <span className="tiny muted" style={{ fontWeight: 400 }}>Le sport se note à part (Ajouter → Sport) pour ne pas être compté deux fois.</span>
      </label>
      <label className="field"><span>Rythme de perte</span>
        <div className="seg">
          {([0.25, 0.5, 0.75] as Rate[]).map((r) => (
            <button type="button" key={r} className={rate === r ? 'on' : ''} onClick={() => setRate(r)}>{r.toLocaleString('fr-FR')} kg/sem.</button>
          ))}
        </div>
      </label>

      {preview && macros ? (
        <div className="alert info" style={{ display: 'block' }}>
          <div className="msg small">
            Métabolisme de base <b>{fr(preview.bmr)}</b> kcal · dépense totale <b>{fr(preview.tdee)}</b> kcal<br />
            Budget quotidien : <b>{fr(preview.budget)} kcal</b>
            {preview.maintenance ? ' (maintien : objectif déjà atteint)' : ` (déficit ${fr(preview.deficit)} kcal)`}<br />
            Protéines ≥ {macros.protein} g · lipides ≈ {macros.fat} g · glucides ≈ {macros.carbs} g · sucres ≤ {macros.sugars} g
            {preview.floored ? (
              <><br /><b>Plancher de sécurité appliqué ({preview.floor} kcal)</b> : le rythme réel sera plus lent que prévu.</>
            ) : null}
          </div>
        </div>
      ) : null}
      {valid && bmiTarget < 18.5 ? (
        <div className="alert warn"><span className="msg small">Le poids cible correspond à un IMC de {bmiTarget.toFixed(1).replace('.', ',')} (&lt; 18,5, insuffisance pondérale). Parlez-en à un professionnel de santé.</span></div>
      ) : null}
      {!valid && (age || height || weight || target) ? <p className="small muted">À compléter : {errors.join(', ')}.</p> : null}
      <button className="btn primary block" type="submit" disabled={!valid}>{submitLabel}</button>
    </form>
  );
}

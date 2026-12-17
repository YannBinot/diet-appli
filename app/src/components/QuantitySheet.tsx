import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Food } from '../data/types';
import { db } from '../db';
import { addFoodWarnings } from '../logic/alerts';
import { computeEntry, sumNutrients } from '../logic/nutrition';
import { MEALS, type Entry, type Meal } from '../logic/types';
import type { Plan } from '../hooks';
import { useDayBudget, useDayEntries } from '../hooks';
import { AlertList } from './AlertList';
import { NutriBadge } from './FoodRow';
import { foodSubtitle } from '../logic/format';
import { Sheet } from './Sheet';
import { toast } from './toastBus';

interface Props {
  food: Food;
  plan: Plan;
  /** Entrée existante (mode édition) */
  entry?: Entry;
  defaultMeal: Meal;
  date: string;
  time: string;
  onClose: () => void;
  onSaved?: () => void;
  /** Quantité proposée (g) */
  initialGrams?: number;
}

const fmt1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-FR');

export function QuantitySheet({ food, plan, entry, defaultMeal, date: date0, time: time0, onClose, onSaved, initialGrams }: Props) {
  const serving = food.servingG && food.servingG > 0 ? food.servingG : undefined;
  const [unit, setUnit] = useState<'g' | 'portion'>(() =>
    entry || initialGrams ? 'g' : serving ? 'portion' : 'g',
  );
  const [qty, setQty] = useState<string>(() => (entry ? String(entry.grams) : initialGrams ? String(initialGrams) : serving ? '1' : '100'));
  const [meal, setMeal] = useState<Meal>(entry?.meal ?? defaultMeal);
  const [date, setDate] = useState(entry?.date ?? date0);
  const [time, setTime] = useState(entry?.time ?? time0);
  const fav = useLiveQuery(() => db.favorites.get(food.id), [food.id]);

  const q = parseFloat(qty.replace(',', '.'));
  const grams = Number.isFinite(q) && q > 0 ? (unit === 'portion' && serving ? q * serving : q) : 0;
  const n = useMemo(() => computeEntry(food, grams), [food, grams]);

  const dayEntries = useDayEntries(date);
  const dayB = useDayBudget(plan, date);
  const budget = dayB?.total ?? plan.budget.budget;
  const before = useMemo(
    () => sumNutrients((dayEntries ?? []).filter((e) => e.id !== entry?.id)),
    [dayEntries, entry?.id],
  );
  const warnings = useMemo(
    () =>
      grams > 0
        ? addFoodWarnings(food, grams, n.kcal, n.sugars, {
            consumedKcal: before.kcal,
            budget,
            sugars: before.sugars,
            sugarsTarget: plan.targets.sugars,
          })
        : [],
    [food, grams, n, before, plan, budget],
  );
  const after = before.kcal + n.kcal;
  const left = budget - after;

  const step = (dir: 1 | -1) => {
    const inc = unit === 'portion' ? 0.5 : grams >= 100 ? 25 : 10;
    const v = Math.max(0, (Number.isFinite(q) ? q : 0) + dir * inc);
    setQty(String(Math.round(v * 10) / 10));
  };

  const save = async () => {
    if (grams <= 0) return;
    const data: Entry = {
      date,
      time,
      meal,
      foodId: food.id,
      foodSnapshot: food,
      grams: Math.round(grams * 10) / 10,
      ...n,
    };
    if (entry?.id != null) {
      await db.entries.put({ ...data, id: entry.id });
      toast('Entrée modifiée');
    } else {
      await db.entries.add(data);
      toast(`${food.name.slice(0, 40)} ajouté (${n.kcal} kcal)`);
    }
    onSaved?.();
    onClose();
  };

  const remove = async () => {
    if (entry?.id == null) return;
    if (!confirm('Supprimer cette entrée ?')) return;
    await db.entries.delete(entry.id);
    toast('Entrée supprimée');
    onClose();
  };

  const toggleFav = async () => {
    if (fav) await db.favorites.delete(food.id);
    else await db.favorites.put({ foodId: food.id, food, addedAt: Date.now() });
  };

  return (
    <Sheet onClose={onClose} label={food.name}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        {food.imageUrl ? <img className="thumb" src={food.imageUrl} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover' }} /> : null}
        <div className="grow">
          <h2>{food.name}</h2>
          <div className="small muted">
            <NutriBadge grade={food.nutriscore} /> {foodSubtitle(food)}
          </div>
          <div className="small muted">{Math.round(food.kcal)} kcal / 100 g{serving ? ` · portion ${serving} g` : ''}</div>
        </div>
        <button className={`icon-btn star ${fav ? 'on' : ''}`} onClick={toggleFav} aria-label={fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}>
          {fav ? '★' : '☆'}
        </button>
      </div>

      <div style={{ marginTop: 14 }}>
        {serving ? (
          <div className="seg" style={{ marginBottom: 10 }}>
            <button className={unit === 'portion' ? 'on' : ''} onClick={() => { setUnit('portion'); setQty(String(Math.round((grams / serving) * 10) / 10 || 1)); }}>
              Portions ({serving} g)
            </button>
            <button className={unit === 'g' ? 'on' : ''} onClick={() => { setUnit('g'); setQty(String(Math.round(grams) || 100)); }}>
              Grammes
            </button>
          </div>
        ) : null}
        <div className="qty-row">
          <button className="step" onClick={() => step(-1)} aria-label="Moins">−</button>
          <input
            className="input num"
            inputMode="decimal"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            aria-label={unit === 'g' ? 'Quantité en grammes' : 'Nombre de portions'}
          />
          <span className="muted" style={{ minWidth: 70 }}>{unit === 'g' ? 'g / ml' : `portion${q > 1 ? 's' : ''}`}</span>
          <button className="step" onClick={() => step(1)} aria-label="Plus">+</button>
        </div>
        {unit === 'g' ? (
          <div className="chips" style={{ marginTop: 10 }}>
            {[30, 50, 100, 150, 200, 250].map((g) => (
              <button key={g} className={`chip ${grams === g ? 'on' : ''}`} onClick={() => setQty(String(g))}>{g} g</button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="preview">
        <div><b>{n.kcal}</b><span>kcal</span></div>
        <div><b>{fmt1(n.protein)}</b><span>protéines g</span></div>
        <div><b>{fmt1(n.carbs)}</b><span>glucides g</span></div>
        <div><b>{fmt1(n.fat)}</b><span>lipides g</span></div>
      </div>
      <p className="small center">
        Total du jour après ajout : <b className="num">{after.toLocaleString('fr-FR')}</b> / {budget.toLocaleString('fr-FR')} kcal —{' '}
        <b className={left < 0 ? 'danger-text' : 'ok-text'}>{left < 0 ? `+${(-left).toLocaleString('fr-FR')} kcal au-delà` : `reste ${left.toLocaleString('fr-FR')} kcal`}</b>
      </p>

      <AlertList alerts={warnings} />

      <div className="chips" style={{ margin: '10px 0' }} role="radiogroup" aria-label="Repas">
        {MEALS.map((m) => (
          <button key={m.id} role="radio" aria-checked={meal === m.id} className={`chip ${meal === m.id ? 'on' : ''}`} onClick={() => setMeal(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="grid2">
        <label className="field"><span>Date</span><input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <label className="field"><span>Heure</span><input className="input" type="time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} /></label>
      </div>

      <button className="btn block primary" disabled={grams <= 0} onClick={save}>
        {entry ? 'Enregistrer' : `Ajouter (${n.kcal} kcal)`}
      </button>
      <div className="row" style={{ marginTop: 8 }}>
        {entry ? <button className="btn danger grow" onClick={remove}>Supprimer</button> : null}
        <button className="btn ghost grow" onClick={onClose}>Annuler</button>
      </div>
    </Sheet>
  );
}

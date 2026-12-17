import { useState } from 'react';
import type { Food } from '../data/types';
import { db } from '../db';
import { Sheet } from './Sheet';
import { toast } from './toastBus';

const FIELDS: { k: keyof Food; label: string }[] = [
  { k: 'protein', label: 'Protéines (g)' },
  { k: 'carbs', label: 'Glucides (g)' },
  { k: 'sugars', label: 'dont sucres (g)' },
  { k: 'fat', label: 'Lipides (g)' },
  { k: 'satFat', label: 'dont saturés (g)' },
  { k: 'fiber', label: 'Fibres (g)' },
  { k: 'salt', label: 'Sel (g)' },
  { k: 'servingG', label: 'Portion (g)' },
];

const num = (s: string) => {
  const v = parseFloat(s.replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? v : undefined;
};

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

export function CustomFoodSheet({ initial, onClose, onSaved }: { initial?: Partial<Food>; onClose: () => void; onSaved: (f: Food) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [brand, setBrand] = useState(initial?.brand ?? '');
  const [kcal, setKcal] = useState(initial?.kcal != null ? String(initial.kcal) : '');
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map((f) => [f.k, initial?.[f.k] != null ? String(initial[f.k]) : ''])),
  );
  const k = num(kcal);
  const valid = name.trim().length > 1 && k !== undefined;

  const save = async () => {
    if (!valid) return;
    const food: Food = {
      id: initial?.id ?? `custom:${uid()}`,
      source: 'custom',
      name: name.trim(),
      kcal: k!,
    };
    if (brand.trim()) food.brand = brand.trim();
    for (const f of FIELDS) {
      const v = num(vals[f.k as string] ?? '');
      if (v !== undefined) (food as unknown as Record<string, unknown>)[f.k] = v;
    }
    await db.customFoods.put(food);
    toast('Aliment enregistré');
    onSaved(food);
  };

  return (
    <Sheet onClose={onClose} label="Aliment personnalisé">
      <h2 style={{ marginBottom: 12 }}>{initial?.id ? 'Modifier un aliment perso' : 'Nouvel aliment perso'}</h2>
      <label className="field"><span>Nom *</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Gratin de grand-mère" /></label>
      <div className="grid2">
        <label className="field"><span>Marque</span><input className="input" value={brand} onChange={(e) => setBrand(e.target.value)} /></label>
        <label className="field"><span>Calories / 100 g *</span><input className="input" inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} /></label>
      </div>
      <p className="small muted">Valeurs pour 100 g (ou 100 ml), comme sur l'étiquette.</p>
      <div className="grid2">
        {FIELDS.map((f) => (
          <label className="field" key={f.k}>
            <span>{f.label}</span>
            <input className="input" inputMode="decimal" value={vals[f.k as string]} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })} />
          </label>
        ))}
      </div>
      <button className="btn primary block" disabled={!valid} onClick={save}>Enregistrer</button>
      <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onClose}>Annuler</button>
    </Sheet>
  );
}

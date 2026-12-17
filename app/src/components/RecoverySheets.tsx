import { useEffect, useState } from 'react';
import type { Food } from '../data/types';
import { db } from '../db';
import type { Plan } from '../hooks';
import { formatShort } from '../logic/dates';
import { computeEntry } from '../logic/nutrition';
import { LIGHT_IDEAS, smoothingOptions, sportSuggestions, type SportSuggestion } from '../logic/recovery';
import { recoveryOf } from '../logic/types';
import { getCiqual, searchLocal } from '../services/foodsStore';
import { Sheet } from './Sheet';
import { toast } from './toastBus';

const fr = (n: number) => Math.round(n).toLocaleString('fr-FR');

export function SmoothSheet({ plan, excess, today, onClose }: { plan: Plan; excess: number; today: string; onClose: () => void }) {
  const opts = smoothingOptions(excess, plan.budget.budget, plan.budget.floor, today);
  const apply = async (i: number) => {
    const o = opts[i];
    await db.transaction('rw', db.adjustments, async () => {
      await db.adjustments.where('sourceDate').equals(today).delete();
      await db.adjustments.bulkAdd(
        o.dates.map((date) => ({ date, deltaKcal: -o.perDay, reason: `Lissage du ${formatShort(today)}`, sourceDate: today })),
      );
    });
    toast(`C'est noté : −${o.perDay} kcal/jour pendant ${o.days} jours`);
    onClose();
  };
  return (
    <Sheet onClose={onClose} label="Lisser sur quelques jours">
      <h2>Lisser sur les jours suivants</h2>
      <p className="small muted">
        On répartit les {fr(excess)} kcal sur quelques jours, sans dépasser 300 kcal de moins par jour ni descendre sous {plan.budget.floor} kcal.
        Vous pourrez annuler à tout moment depuis l'écran Aujourd'hui.
      </p>
      {opts.length ? (
        opts.map((o, i) => (
          <button key={o.days} className="option" onClick={() => apply(i)}>
            <b>{o.days} jours · −{o.perDay} kcal/jour</b>
            <span className="small muted">
              Budget ≈ {fr(plan.budget.budget - o.perDay)} kcal du {formatShort(o.dates[0])} au {formatShort(o.dates[o.dates.length - 1])}
              {o.covered < excess ? ` · couvre ${fr(o.covered)} kcal sur ${fr(excess)}` : ''}
            </span>
          </button>
        ))
      ) : (
        <p className="alert info"><span className="msg small">Votre budget est déjà au plancher de sécurité : pas de lissage possible. Bouger un peu ou ne rien faire sont de très bonnes options.</span></p>
      )}
      <button className="btn ghost block" onClick={onClose}>Fermer</button>
    </Sheet>
  );
}

export function SportSuggestSheet({ plan, excess, onPick, onClose }: { plan: Plan; excess: number; onPick: (s: SportSuggestion) => void; onClose: () => void }) {
  const pct = recoveryOf(plan.profile);
  const s = sportSuggestions(excess, plan.currentKg, pct);
  return (
    <Sheet onClose={onClose} label="Bouger un peu">
      <h2>Bouger un peu</h2>
      <p className="small muted">
        Chacune de ces séances compenserait environ la moitié de l'écart ({fr(excess / 2)} kcal), en tenant compte des {pct} % de calories sportives ajoutées au budget.
      </p>
      {s.length ? (
        s.map((x) => (
          <button key={x.sportId} className="option" onClick={() => onPick(x)}>
            <b>~{x.minutes} min de {x.label}</b>
            <span className="small muted">Toucher pour l'ajouter au journal sport</span>
          </button>
        ))
      ) : (
        <p className="small">Avec 0 % de récupération des calories sportives (réglage du Profil), le sport n'est pas ajouté au budget. Une séance reste excellente pour la forme !</p>
      )}
      <button className="btn ghost block" onClick={onClose}>Fermer</button>
    </Sheet>
  );
}

export function LightMealsSheet({ remaining, onPick, onClose }: { remaining: number; onPick: (f: Food, grams: number) => void; onClose: () => void }) {
  const [ideas, setIdeas] = useState<{ food: Food; grams: number; why: string }[] | null>(null);
  useEffect(() => {
    getCiqual()
      .then((foods) => {
        const out: { food: Food; grams: number; why: string }[] = [];
        const seen = new Set<string>();
        for (const i of LIGHT_IDEAS) {
          const f = searchLocal(foods, i.query, 5).find((x) => x.kcal > 0 && x.kcal <= 200 && !seen.has(x.id));
          if (f) {
            seen.add(f.id);
            out.push({ food: f, grams: i.grams, why: i.why });
          }
        }
        setIdeas(out);
      })
      .catch(() => setIdeas([]));
  }, []);
  return (
    <Sheet onClose={onClose} label="Idées légères">
      <h2>Idées légères et rassasiantes</h2>
      <p className="small muted">
        {remaining > 0 ? `Il reste ${fr(remaining)} kcal. ` : ''}Riches en protéines ou en fibres, peu caloriques : ils calent sans alourdir la journée.
      </p>
      {ideas === null ? <p className="empty">Chargement…</p> : null}
      <ul className="list">
        {ideas?.map(({ food, grams, why }) => (
          <li key={food.id}>
            <button className="item" onClick={() => onPick(food, grams)}>
              <div className="grow">
                <div className="title ellipsis">{food.name}</div>
                <div className="meta">{grams} g · {why}</div>
              </div>
              <span className="kcal">{computeEntry(food, grams).kcal} kcal</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn ghost block" onClick={onClose}>Fermer</button>
    </Sheet>
  );
}

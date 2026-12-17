import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Food } from '../data/types';
import { db } from '../db';
import type { Plan } from '../hooks';
import { useDebounced, useOnline } from '../hooks';
import { FoodRow } from '../components/FoodRow';
import { QuantitySheet } from '../components/QuantitySheet';
import { CustomFoodSheet } from '../components/CustomFoodSheet';
import { Scanner } from '../components/Scanner';
import { SportForm } from '../components/SportForm';
import { IconScan } from '../components/Icons';
import { toast } from '../components/toastBus';
import { getByBarcode, getCiqual, searchLocal, searchOFF, type StoreFilter } from '../services/foodsStore';
import { normalizeText } from '../data';
import { formatLong, toHHMM } from '../logic/dates';
import { MEALS, type Meal } from '../logic/types';

interface Props {
  plan: Plan;
  meal: Meal;
  date: string;
  today: string;
  onMealChange: (m: Meal) => void;
  onAdded: () => void;
  mode: 'food' | 'sport';
  onModeChange: (m: 'food' | 'sport') => void;
}

const STORES: { id: StoreFilter; label: string }[] = [
  { id: '', label: 'Tous magasins' },
  { id: 'carrefour', label: 'Carrefour' },
  { id: 'intermarche', label: 'Intermarché' },
];

export function Add({ plan, meal, date, today, onMealChange, onAdded, mode, onModeChange }: Props) {
  const [query, setQuery] = useState('');
  const [ciqual, setCiqual] = useState<Food[] | null>(null);
  const [ciqualErr, setCiqualErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<Food | null>(null);
  const [scanning, setScanning] = useState(false);
  const [lookup, setLookup] = useState<string | null>(null);
  const [custom, setCustom] = useState<Partial<Food> | null>(null);
  const [store, setStore] = useState<StoreFilter>('');
  const [off, setOff] = useState<{ key: string; foods: Food[]; page: number; more: boolean } | null>(null);
  const [offLoading, setOffLoading] = useState(false);
  const [offErr, setOffErr] = useState<string | null>(null);
  const online = useOnline();

  useEffect(() => {
    getCiqual().then(setCiqual, (e: Error) => setCiqualErr(e.message));
  }, []);

  const q = query.trim();
  const local = useMemo(() => (ciqual && q.length >= 2 ? searchLocal(ciqual, q, 30) : []), [ciqual, q]);

  const customFoods = useLiveQuery(() => db.customFoods.orderBy('name').toArray(), []);
  const favorites = useLiveQuery(() => db.favorites.orderBy('addedAt').reverse().toArray(), []);
  const recents = useLiveQuery(async () => {
    const out: Food[] = [];
    const seen = new Set<string>();
    await db.entries.orderBy(':id').reverse().until(() => out.length >= 15).each((e) => {
      if (!seen.has(e.foodId)) {
        seen.add(e.foodId);
        out.push(e.foodSnapshot);
      }
    });
    return out;
  }, []);

  const customMatches = useMemo(() => {
    if (!customFoods || q.length < 2) return [];
    const toks = normalizeText(q).split(' ').filter(Boolean);
    return customFoods.filter((f) => {
      const n = normalizeText(`${f.name} ${f.brand ?? ''}`);
      return toks.every((t) => n.includes(t));
    });
  }, [customFoods, q]);

  // Recherche Open Food Facts (debounce)
  const dq = useDebounced(q, 500);
  const offKey = `${dq}|${store}`;
  useEffect(() => {
    if (dq.length < 3 || !online) {
      setOff(null);
      setOffErr(null);
      return;
    }
    let cancelled = false;
    setOffLoading(true);
    setOffErr(null);
    searchOFF(dq, { store: store || undefined, page: 1 })
      .then((foods) => !cancelled && setOff({ key: offKey, foods, page: 1, more: foods.length >= 20 }))
      .catch((e: Error) => !cancelled && setOffErr(e.message || 'Recherche en ligne indisponible.'))
      .finally(() => !cancelled && setOffLoading(false));
    return () => {
      cancelled = true;
    };
  }, [dq, store, online, offKey]);

  const loadMore = async () => {
    if (!off) return;
    setOffLoading(true);
    try {
      const next = await searchOFF(dq, { store: store || undefined, page: off.page + 1 });
      const ids = new Set(off.foods.map((f) => f.id));
      setOff({ ...off, foods: [...off.foods, ...next.filter((f) => !ids.has(f.id))], page: off.page + 1, more: next.length >= 20 });
    } catch (e) {
      setOffErr((e as Error).message);
    } finally {
      setOffLoading(false);
    }
  };

  const onBarcode = async (code: string) => {
    setScanning(false);
    setLookup(code);
    try {
      const f = await getByBarcode(code);
      if (f) setSelected(f);
      else {
        toast('Produit inconnu : créez-le en aliment perso');
        setCustom({ name: '', brand: '' });
      }
    } catch (e) {
      toast((e as Error).message || 'Recherche du code-barres impossible');
    } finally {
      setLookup(null);
    }
  };

  const time = date === today ? toHHMM(new Date()) : defaultTime(meal);
  const list = (foods: Food[]) => (
    <ul className="list">
      {foods.map((f) => (
        <li key={f.id}><FoodRow food={f} onClick={() => setSelected(f)} /></li>
      ))}
    </ul>
  );

  return (
    <div>
      <div className="search-bar">
        <div className="screen-head" style={{ marginBottom: 8 }}>
          <h1>Ajouter</h1>
          <span className="sub">{date === today ? "aujourd'hui" : formatLong(date)}</span>
        </div>
        <div className="seg" style={{ marginBottom: 8 }}>
          <button className={mode === 'food' ? 'on' : ''} onClick={() => onModeChange('food')}>Repas</button>
          <button className={mode === 'sport' ? 'on' : ''} onClick={() => onModeChange('sport')}>Sport</button>
        </div>
        {mode === 'food' ? (<>
        <div className="chips" style={{ marginBottom: 8 }}>
          {MEALS.map((m) => (
            <button key={m.id} className={`chip ${meal === m.id ? 'on' : ''}`} onClick={() => onMealChange(m.id)}>{m.label}</button>
          ))}
        </div>
        <div className="search-row">
          <input
            className="input"
            type="search"
            placeholder="Rechercher un aliment, une marque…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            enterKeyHint="search"
            autoComplete="off"
          />
          <button className="btn" onClick={() => setScanning(true)} aria-label="Scanner un code-barres"><IconScan /></button>
        </div>
        </>) : null}
      </div>

      {mode === 'sport' ? (
        <div className="card">
          <SportForm key={date} plan={plan} date={date} onDone={onAdded} />
        </div>
      ) : null}
      {mode === 'food' ? (<>

      {lookup ? <div className="alert info"><span className="msg">Recherche du code {lookup}…</span></div> : null}
      {ciqualErr ? <div className="alert warn"><span className="msg">{ciqualErr}</span></div> : null}

      {q.length < 2 ? (
        <>
          <button className="btn block" style={{ marginTop: 10 }} onClick={() => setCustom({})}>+ Créer un aliment perso</button>
          {favorites?.length ? (<><div className="section-title">Favoris</div><div className="card">{list(favorites.map((f) => f.food))}</div></>) : null}
          {recents?.length ? (<><div className="section-title">Récents</div><div className="card">{list(recents)}</div></>) : null}
          {customFoods?.length ? (
            <>
              <div className="section-title">Mes aliments perso</div>
              <div className="card">
                <ul className="list">
                  {customFoods.map((f) => (
                    <li key={f.id}>
                      <FoodRow
                        food={f}
                        onClick={() => setSelected(f)}
                        right={
                          <span className="row" style={{ gap: 0 }}>
                            <span className="kcal">{Math.round(f.kcal)}</span>
                            <span className="icon-btn" role="button" aria-label="Modifier" onClick={(e) => { e.stopPropagation(); setCustom(f); }}>✎</span>
                          </span>
                        }
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : null}
          {!favorites?.length && !recents?.length ? (
            <p className="empty">Tapez au moins 2 lettres (ex. « yaourt nature », « Pâturages ») ou scannez un code-barres.</p>
          ) : null}
        </>
      ) : (
        <>
          {customMatches.length ? (<><div className="section-title">Mes aliments perso</div><div className="card">{list(customMatches)}</div></>) : null}
          <div className="section-title">Aliments génériques (CIQUAL)</div>
          <div className="card">
            {!ciqual && !ciqualErr ? <p className="empty">Chargement de la base…</p> : local.length ? list(local) : <p className="empty">Aucun aliment générique trouvé.</p>}
          </div>

          <div className="section-title">Produits de marque (Carrefour / Intermarché…)</div>
          <div className="chips" style={{ marginBottom: 8 }}>
            {STORES.map((s) => (
              <button key={s.id} className={`chip ${store === s.id ? 'on' : ''}`} onClick={() => setStore(s.id)}>{s.label}</button>
            ))}
          </div>
          <div className="card">
            {!online ? (
              <p className="empty">Hors ligne : la recherche de produits de marque nécessite Internet.</p>
            ) : q.length < 3 ? (
              <p className="empty">Tapez au moins 3 lettres.</p>
            ) : offErr ? (
              <p className="empty">{offErr}</p>
            ) : off && off.key === offKey && off.foods.length ? (
              <>
                {list(off.foods)}
                {off.more ? <button className="btn block" disabled={offLoading} onClick={loadMore}>{offLoading ? 'Chargement…' : 'Plus de résultats'}</button> : null}
              </>
            ) : offLoading || dq !== q ? (
              <p className="empty">Recherche sur Open Food Facts…</p>
            ) : (
              <p className="empty">Aucun produit trouvé{store ? ' pour ce magasin' : ''}.</p>
            )}
          </div>
          <button className="btn block" onClick={() => setCustom({ name: q })}>+ Créer « {q} » en aliment perso</button>
        </>
      )}

      </>) : null}

      {scanning ? (
        <div className="sheet-backdrop" onClick={() => setScanning(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Scanner" onClick={(e) => e.stopPropagation()}>
            <div className="grip" />
            <Scanner onDetected={onBarcode} onCancel={() => setScanning(false)} />
          </div>
        </div>
      ) : null}

      {custom ? (
        <CustomFoodSheet
          initial={custom}
          onClose={() => setCustom(null)}
          onSaved={(f) => {
            setCustom(null);
            setSelected(f);
          }}
        />
      ) : null}

      {selected ? (
        <QuantitySheet
          food={selected}
          plan={plan}
          defaultMeal={meal}
          date={date}
          time={time}
          onClose={() => setSelected(null)}
          onSaved={onAdded}
        />
      ) : null}
    </div>
  );
}

function defaultTime(m: Meal): string {
  return { 'petit-dej': '08:00', dejeuner: '12:30', diner: '19:30', collation: '16:00' }[m];
}

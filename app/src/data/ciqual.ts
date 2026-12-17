import type { Food } from './types';

/**
 * Base CIQUAL (ANSES) embarquée : chargement + recherche locale.
 *
 * Format compact de public/data/foods.json (généré par data-pipeline/build_ciqual.py) :
 *   { version, source, license, groups: string[], fields: string[],
 *     foods: [code, name, groupIndex, kcal, protein, carbs, sugars, fat, satFat, fiber, salt][] }
 * null = donnée absente. Valeurs pour 100 g.
 */

type CompactRow = [
  number | string, // code
  string, // name
  number, // group index
  number, // kcal
  number | null, // protein
  number | null, // carbs
  number | null, // sugars
  number | null, // fat
  number | null, // satFat
  number | null, // fiber
  number | null, // salt
];

export interface CiqualFile {
  version: string;
  source: string;
  license?: string;
  groups: string[];
  fields?: string[];
  foods: CompactRow[];
}

export interface CiqualMeta {
  version: string;
  source: string;
  license?: string;
}

let cache: Food[] | null = null;
let meta: CiqualMeta | null = null;
let pending: Promise<Food[]> | null = null;

const opt = (v: number | null | undefined): number | undefined =>
  v === null || v === undefined ? undefined : v;

/** Décode le format compact en Food[] (exporté pour les tests). */
export function decodeCiqual(file: CiqualFile): Food[] {
  return file.foods.map((r) => {
    const f: Food = {
      id: `ciqual:${r[0]}`,
      source: 'ciqual',
      name: r[1],
      kcal: r[3],
    };
    const group = file.groups[r[2]];
    if (group) f.group = group;
    const set = (k: keyof Food, v: number | null) => {
      const x = opt(v);
      if (x !== undefined) (f as unknown as Record<string, unknown>)[k] = x;
    };
    set('protein', r[4]);
    set('carbs', r[5]);
    set('sugars', r[6]);
    set('fat', r[7]);
    set('satFat', r[8]);
    set('fiber', r[9]);
    set('salt', r[10]);
    return f;
  });
}

/** Charge la base CIQUAL (une seule requête réseau, puis cache mémoire). */
export async function loadCiqual(): Promise<Food[]> {
  if (cache) return cache;
  if (pending) return pending;
  const url = `${import.meta.env.BASE_URL}data/foods.json`;
  pending = (async () => {
    let res: Response;
    try {
      res = await fetch(url);
    } catch {
      throw new Error('Impossible de charger la base d’aliments (CIQUAL).');
    }
    if (!res.ok) throw new Error(`Base d’aliments indisponible (HTTP ${res.status}).`);
    const file = (await res.json()) as CiqualFile;
    meta = { version: file.version, source: file.source, license: file.license };
    cache = decodeCiqual(file);
    return cache;
  })();
  try {
    return await pending;
  } finally {
    pending = null;
  }
}

/** Version / source / licence de la base chargée (null avant loadCiqual). */
export function getCiqualMeta(): CiqualMeta | null {
  return meta;
}

// ---------------------------------------------------------------------------
// Recherche locale
// ---------------------------------------------------------------------------

/** Minuscules, sans accents, œ→oe, ponctuation → espace. */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Synonymes / termes familiers → termes CIQUAL. Un token de la requête
 * matche si l'une de ses variantes est présente dans le nom.
 */
const SYNONYMS: Record<string, string[]> = {
  coca: ['cola'],
  soda: ['boisson rafraichissante', 'cola', 'limonade'],
  yogourt: ['yaourt'],
  yoghourt: ['yaourt'],
  yaourt: ['yoghourt', 'yogourt', 'lait fermente'],
  patate: ['pomme de terre'],
  patates: ['pomme de terre'],
  pdt: ['pomme de terre'],
  frite: ['frites'],
  steak: ['bifteck', 'steak'],
  hamburger: ['burger'],
  ketchup: ['sauce tomate'],
  jus: ['nectar'],
  coquillettes: ['pates'],
  light: ['allege', 'edulcore'],
  zero: ['edulcore', 'sans sucres'],
  clementine: ['mandarine'],
  emmental: ['emmenthal'],
  emmenthal: ['emmental'],
};

interface Indexed {
  norm: string;
  words: string[];
  firstSeg: string; // partie du nom avant la 1re virgule, normalisée
}
const indexCache = new WeakMap<Food, Indexed>();

function indexed(f: Food): Indexed {
  let ix = indexCache.get(f);
  if (!ix) {
    const norm = normalizeText(f.name);
    ix = { norm, words: norm.split(' '), firstSeg: normalizeText(f.name.split(',')[0]) };
    indexCache.set(f, ix);
  }
  return ix;
}

/** Variantes d'un token : lui-même, son singulier approximatif, ses synonymes. */
function variants(token: string): string[] {
  const out = new Set<string>([token]);
  if (token.length > 3 && /[sx]$/.test(token)) out.add(token.slice(0, -1));
  for (const t of [...out]) for (const s of SYNONYMS[t] ?? []) out.add(s);
  return [...out];
}

const isWholeWord = (ix: Indexed, v: string): boolean =>
  v.includes(' ') ? ` ${ix.norm} `.includes(` ${v} `) : ix.words.includes(v);

/**
 * Recherche dans une liste d'aliments : insensible à la casse et aux accents,
 * tous les mots de la requête doivent matcher (sous-chaîne, synonymes acceptés).
 * Classement : nom commençant par la requête > mots entiers > sous-chaîne,
 * puis noms les plus courts.
 */
export function searchLocal(foods: Food[], query: string, limit = 30): Food[] {
  const q = normalizeText(query);
  if (!q) return [];
  const tokens = q.split(' ');
  const tokenVariants = tokens.map(variants);
  const firstVariants = tokenVariants[0];

  const scored: { f: Food; score: number; len: number }[] = [];
  for (const f of foods) {
    const ix = indexed(f);
    let whole = 0;
    let penalty = 0; // 0 = token d'origine en mot entier ; plus = correspondance plus floue
    let ok = true;
    for (const vs of tokenVariants) {
      let best = Infinity;
      vs.forEach((v, i) => {
        if (!ix.norm.includes(v)) return;
        const p = (i === 0 ? 0 : 2) + (isWholeWord(ix, v) ? 0 : 1);
        if (p < best) best = p;
      });
      if (best === Infinity) {
        ok = false;
        break;
      }
      if (best % 2 === 0) whole++;
      penalty += best;
    }
    if (!ok) continue;

    let tier: number;
    if (ix.norm === q || ix.norm.startsWith(q + ' ')) tier = 0;
    else if (ix.norm.startsWith(q)) tier = 1;
    else if (firstVariants.some((v) => ix.norm.startsWith(v))) tier = 2;
    else if (whole === tokens.length) tier = 3;
    else tier = 4;
    // "Banane, chair…" (requête = 1er segment avant la virgule) avant "Banane plantain…"
    const segBonus = ix.firstSeg === q ? 0 : 1;
    const score = tier * 100 + penalty * 10 + segBonus;
    scored.push({ f, score, len: ix.norm.length });
  }

  scored.sort((a, b) => a.score - b.score || a.len - b.len);
  return scored.slice(0, limit).map((s) => s.f);
}

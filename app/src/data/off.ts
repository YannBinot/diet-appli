import type { Food } from './types';

/**
 * Client Open Food Facts (API publique, données ODbL).
 *
 * Endpoints (testés le 2026-12-17) :
 *  - Recherche texte : Search-a-licious  https://search.openfoodfacts.org/search?q=...
 *    (l'ancien /cgi/search.pl exige désormais un compte OFF ; /api/v2/search ignore search_terms).
 *    Filtres Lucene dans `q` : countries:"en:france", stores:carrefour*, brands:xx\:paturages*...
 *  - Code-barres : https://world.openfoodfacts.org/api/v2/product/{code}.json
 * Les deux renvoient Access-Control-Allow-Origin → utilisables depuis le navigateur.
 * Aucune donnée personnelle n'est envoyée (seulement la requête et app_name générique).
 */

const SEARCH_URL = 'https://search.openfoodfacts.org/search';
const PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product/';
const APP_NAME = 'DietAppli';
const APP_VERSION = '1.0';
const TIMEOUT_MS = 8000;
const PAGE_SIZE = 30;
const CACHE_MAX = 100;

const FIELDS = [
  'code',
  'product_name',
  'product_name_fr',
  'generic_name_fr',
  'brands',
  'stores',
  'nutriments',
  'nutriscore_grade',
  'serving_quantity',
  'image_front_small_url',
].join(',');

export type OffStore = 'carrefour' | 'intermarche';

export interface OffSearchOptions {
  store?: OffStore;
  page?: number;
}

/** Filtres magasin : tags « stores » (casse variable) + marques distributeur. */
const STORE_FILTERS: Record<OffStore, string> = {
  carrefour:
    '(stores:carrefour* OR stores:Carrefour* OR stores:CARREFOUR* OR brands:xx\\:carrefour* OR brands:xx\\:Carrefour*)',
  intermarche:
    '(stores:intermarche* OR stores:Intermarche* OR stores:Intermarché* OR stores:INTERMARCHE* ' +
    'OR brands:xx\\:intermarche* OR brands:xx\\:Intermarché* OR brands:xx\\:paturages* OR brands:xx\\:Pâturages* ' +
    'OR brands:xx\\:chabrior* OR brands:xx\\:Chabrior*)',
};

// --------------------------------------------------------------------------
// Petit cache mémoire (LRU simplifié)
// --------------------------------------------------------------------------
const cache = new Map<string, unknown>();
function cacheGet<T>(key: string): T | undefined {
  if (!cache.has(key)) return undefined;
  const v = cache.get(key) as T;
  cache.delete(key);
  cache.set(key, v);
  return v;
}
function cacheSet(key: string, v: unknown): void {
  cache.set(key, v);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

// --------------------------------------------------------------------------
// HTTP
// --------------------------------------------------------------------------
async function fetchJson(url: string): Promise<{ status: number; body: unknown }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Pas de connexion Internet : la recherche Open Food Facts est indisponible.');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    // Pas d'en-tête personnalisé (User-Agent interdit côté navigateur, et un
    // en-tête custom déclencherait un preflight CORS) : app_name est passé en paramètre.
    res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') {
      throw new Error('Open Food Facts ne répond pas (délai dépassé). Réessayez plus tard.');
    }
    throw new Error('Impossible de joindre Open Food Facts. Vérifiez votre connexion.');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429) {
    throw new Error('Trop de requêtes vers Open Food Facts. Patientez quelques secondes.');
  }
  if (res.status >= 500) {
    throw new Error(`Open Food Facts est momentanément indisponible (erreur ${res.status}).`);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    if (res.ok) throw new Error('Réponse Open Food Facts illisible.');
  }
  return { status: res.status, body };
}

// --------------------------------------------------------------------------
// Mapping → Food
// --------------------------------------------------------------------------
type Nutriments = Record<string, number | string | undefined>;
interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  generic_name_fr?: string;
  brands?: string | string[];
  stores?: string | string[];
  nutriments?: Nutriments;
  nutriscore_grade?: string;
  serving_quantity?: number | string;
  image_front_small_url?: string;
}

function num(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
const r1 = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * 10) / 10);

function toList(v: string | string[] | undefined): string[] {
  if (!v) return [];
  const arr = Array.isArray(v) ? v : v.split(',');
  return arr.map((s) => s.trim()).filter(Boolean);
}

function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const KNOWN_BRANDS: Record<string, string> = {
  paturages: 'Pâturages',
  intermarche: 'Intermarché',
  chabrior: 'Chabrior',
  carrefour: 'Carrefour',
  'carrefour-bio': 'Carrefour Bio',
  'c-est-qui-le-patron': "C'est qui le patron ?!",
};

/** "xx:paturages" → "Pâturages" ; "Ferrero" → "Ferrero". */
function prettyBrand(raw: string): string {
  const b = raw.replace(/^[a-z]{2}:/, '').trim();
  const k = fold(b).replace(/\s+/g, '-');
  if (KNOWN_BRANDS[k]) return KNOWN_BRANDS[k];
  if (b === b.toLowerCase() && /-/.test(b)) {
    return b.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  }
  return b.charAt(0).toUpperCase() + b.slice(1);
}

/** Normalise les magasins : Carrefour (toutes enseignes), Intermarché, autres capitalisés. */
function normalizeStores(raw: string | string[] | undefined): string[] {
  const out: string[] = [];
  for (const s of toList(raw)) {
    const f = fold(s.replace(/^[a-z]{2}:/, ''));
    let name: string;
    if (f.includes('carrefour')) name = 'Carrefour';
    else if (f.includes('intermarche')) name = 'Intermarché';
    else name = prettyBrand(s);
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** Convertit un produit OFF en Food (null si pas de nom ou pas de kcal). */
export function mapOffProduct(p: OffProduct): Food | null {
  const code = String(p.code ?? '').trim();
  const name = (p.product_name_fr || p.product_name || p.generic_name_fr || '').trim();
  if (!code || !name) return null;
  const n = p.nutriments ?? {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === undefined) {
    const kj = num(n['energy_100g']) ?? num(n['energy-kj_100g']);
    if (kj !== undefined) kcal = kj / 4.184;
  }
  if (kcal === undefined) return null;

  const food: Food = { id: `off:${code}`, source: 'off', name, kcal: Math.round(kcal) };
  const brands = toList(p.brands);
  if (brands.length) food.brand = prettyBrand(brands[0]);
  const stores = normalizeStores(p.stores);
  if (stores.length) food.stores = stores;

  const nutr: [keyof Food, string][] = [
    ['protein', 'proteins_100g'],
    ['carbs', 'carbohydrates_100g'],
    ['sugars', 'sugars_100g'],
    ['fat', 'fat_100g'],
    ['satFat', 'saturated-fat_100g'],
    ['fiber', 'fiber_100g'],
    ['salt', 'salt_100g'],
  ];
  for (const [k, src] of nutr) {
    const v = r1(num(n[src]));
    if (v !== undefined) (food as unknown as Record<string, unknown>)[k] = v;
  }
  const ns = (p.nutriscore_grade ?? '').toLowerCase();
  if (/^[a-e]$/.test(ns)) food.nutriscore = ns;
  const serving = num(p.serving_quantity);
  if (serving !== undefined && serving > 0) food.servingG = r1(serving);
  if (p.image_front_small_url) food.imageUrl = p.image_front_small_url;
  return food;
}

// --------------------------------------------------------------------------
// API publique
// --------------------------------------------------------------------------

/** Nettoie la saisie utilisateur : sans accents ni syntaxe Lucene. */
function sanitizeQuery(q: string): string {
  return fold(q)
    .replace(/[+\-!(){}[\]^"~*?:\\/&|]/g, ' ')
    .replace(/\b(and|or|not)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Recherche texte de produits vendus en France (optionnellement Carrefour / Intermarché). */
export async function searchOFF(query: string, opts: OffSearchOptions = {}): Promise<Food[]> {
  const terms = sanitizeQuery(query);
  if (terms.length < 2) return [];
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  let q = `${terms} countries:"en:france"`;
  if (opts.store) q += ` ${STORE_FILTERS[opts.store]}`;

  const key = `s|${q}|${page}`;
  const cached = cacheGet<Food[]>(key);
  if (cached) return cached;

  const params = new URLSearchParams({
    q,
    page: String(page),
    page_size: String(PAGE_SIZE),
    langs: 'fr',
    fields: FIELDS,
    // Search-a-licious refuse les paramètres inconnus (422) : pas d'app_name ici.
  });
  const { status, body } = await fetchJson(`${SEARCH_URL}?${params}`);
  if (status !== 200 || !body || typeof body !== 'object') {
    throw new Error(`Recherche Open Food Facts impossible (erreur ${status}).`);
  }
  const hits = ((body as { hits?: OffProduct[] }).hits ?? []) as OffProduct[];
  const seen = new Set<string>();
  const foods: Food[] = [];
  for (const h of hits) {
    const f = mapOffProduct(h);
    if (f && !seen.has(f.id)) {
      seen.add(f.id);
      foods.push(f);
    }
  }
  cacheSet(key, foods);
  return foods;
}

/** Produit par code-barres (EAN-8/EAN-13/UPC). null si inconnu ou sans calories. */
export async function getByBarcode(barcode: string): Promise<Food | null> {
  const code = barcode.replace(/\D/g, '');
  if (code.length < 6 || code.length > 14) {
    throw new Error('Code-barres invalide.');
  }
  const key = `b|${code}`;
  const cached = cacheGet<Food | null>(key);
  if (cached !== undefined) return cached;

  const params = new URLSearchParams({
    fields: FIELDS,
    lc: 'fr',
    app_name: APP_NAME,
    app_version: APP_VERSION,
  });
  const { status, body } = await fetchJson(`${PRODUCT_URL}${code}.json?${params}`);
  const b = body as { status?: number; product?: OffProduct } | null;
  if (status === 404 || !b || b.status === 0 || !b.product) {
    cacheSet(key, null);
    return null;
  }
  if (status !== 200) throw new Error(`Recherche du code-barres impossible (erreur ${status}).`);
  const food = mapOffProduct({ ...b.product, code: b.product.code ?? code });
  cacheSet(key, food);
  return food;
}

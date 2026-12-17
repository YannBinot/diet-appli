// Test de la recherche locale CIQUAL (+ test réseau OFF optionnel).
// Usage : node data-pipeline/test_search.mjs [--off]
// Transpile app/src/data/{ciqual,off}.ts avec le TypeScript de l'app (pas de duplication de code).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..', 'app');
const require = createRequire(join(appDir, 'package.json'));
const ts = require('typescript');

async function importTs(file) {
  const src = readFileSync(join(appDir, 'src', 'data', file), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
}

const { decodeCiqual, searchLocal } = await importTs('ciqual.ts');
const file = JSON.parse(readFileSync(join(appDir, 'public', 'data', 'foods.json'), 'utf8'));
const foods = decodeCiqual(file);
console.log(`${file.version} : ${foods.length} aliments\n`);

// [requête, sous-chaîne attendue (normalisée) dans au moins un des 5 premiers résultats]
const cases = [
  ['pomme', 'pomme'],
  ['pain de mie', 'pain de mie'],
  ['yaourt nature', 'yaourt'],
  ['poulet', 'poulet'],
  ['riz cuit', 'riz'],
  ['coca', 'cola'],
  ['Œuf dur', 'oeuf'],
  ['EMMENTAL', 'emmental'],
  ['pâtes cuites', 'pates'],
  ['banane', 'banane'],
];
const fold = (s) => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[̀-ͯ]/g, '');
let fail = 0;
for (const [q, expect] of cases) {
  const res = searchLocal(foods, q, 30);
  const top = res.slice(0, 5);
  const ok = top.length > 0 && top.some((f) => fold(f.name).includes(expect));
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} "${q}" → ${res.length} résultats`);
  for (const f of top) console.log(`       ${f.name} — ${f.kcal} kcal [${f.group ?? ''}]`);
}
// sanity : aucune valeur aberrante
const bad = foods.filter((f) => !(f.kcal >= 0 && f.kcal <= 900) || !f.name);
console.log(`\nValeurs aberrantes : ${bad.length}`);
if (bad.length) fail++;

if (process.argv.includes('--off')) {
  const { searchOFF, getByBarcode } = await importTs('off.ts');
  console.log('\n--- Open Food Facts (réseau) ---');
  try {
    const nut = await getByBarcode('3017620422003');
    console.log('Code-barres 3017620422003 →', nut);
    if (!nut || nut.kcal < 500) fail++;
    const unknown = await getByBarcode('0000000000017');
    console.log('Code-barres inconnu →', unknown);
    for (const [q, opts] of [
      ['pâturages yaourt', {}],
      ['yaourt nature', { store: 'carrefour' }],
      ['pain de mie', { store: 'intermarche' }],
    ]) {
      const r = await searchOFF(q, opts);
      console.log(`searchOFF("${q}", ${JSON.stringify(opts)}) → ${r.length}`);
      for (const f of r.slice(0, 4)) {
        console.log(`   ${f.name} | ${f.brand ?? '-'} | ${(f.stores ?? []).join(', ')} | ${f.kcal} kcal | NS ${f.nutriscore ?? '-'}`);
      }
      if (!r.length) fail++;
    }
  } catch (e) {
    console.log('Erreur OFF :', e.message);
    fail++;
  }
}

console.log(fail ? `\n${fail} échec(s)` : '\nTous les tests passent');
process.exit(fail ? 1 : 0);

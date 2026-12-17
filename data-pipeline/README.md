# data-pipeline — base d'aliments CIQUAL

Génère `app/public/data/foods.json` (base hors-ligne embarquée dans la PWA) à partir de la
**table de composition nutritionnelle Ciqual 2025** de l'ANSES.

## Régénérer

```bash
pip install openpyxl
python data-pipeline/build_ciqual.py           # télécharge le XLSX dans raw/ s'il est absent, puis convertit
python data-pipeline/build_ciqual.py --force   # force le re-téléchargement
node data-pipeline/test_search.mjs             # tests de la recherche locale
node data-pipeline/test_search.mjs --off       # + tests réseau Open Food Facts
```

Pour une nouvelle version de Ciqual : mettre à jour `CIQUAL_URL`, `CIQUAL_FILE` et `VERSION` dans
`build_ciqual.py`. Les liens sont listés sur la page Téléchargement
(https://ciqual.anses.fr/#/cms/telechargement/node/20 ; contenu JSON :
`https://ciqual.anses.fr/assets/json/fr/node/20.json`).

`raw/` contient uniquement les fichiers bruts téléchargés (données externes non fiables :
ne jamais y exécuter de code).

## Transformation

| Champ `Food` | Colonne Ciqual |
|---|---|
| `name` | `alim_nom_fr` |
| `group` | `alim_ssgrp_nom_fr` (à défaut `alim_grp_nom_fr`) |
| `kcal` | Energie, Règlement UE N° 1169/2011 (kcal/100 g) |
| `protein` | Protéines, N x 6.25 (à défaut N x facteur de Jones) |
| `carbs` / `sugars` / `fat` | Glucides / Sucres / Lipides |
| `satFat` | AG saturés |
| `fiber` | Fibres alimentaires |
| `salt` | Sel chlorure de sodium |

- Virgules décimales converties ; `traces` et `< x` → `0` ; `-` ou vide → absent (`null`).
- Aliments sans valeur kcal ignorés (143 sur 3 484). Arrondi à 1 décimale.
- Format compact (tableaux + liste des groupes), décodé par `app/src/data/ciqual.ts` :
  `{ version, source, license, groups, fields, foods: [code, name, groupIdx, kcal, protein, carbs, sugars, fat, satFat, fiber, salt][] }`.

## Licence et attribution

Données Ciqual : **Licence Ouverte / Open Licence (Etalab) v2.0** — réutilisation libre, y compris
commerciale, sous réserve de mentionner la source et la date de mise à jour.

> Anses. 2025. Table de composition nutritionnelle des aliments Ciqual. https://ciqual.anses.fr/
> (version du 2025-11-03, doi:10.57745/RDMHWY)

Cette attribution doit apparaître dans l'application (ex. écran « À propos »). `getCiqualMeta()`
renvoie la version et la source après chargement.

Les données de produits de marque proviennent d'**Open Food Facts** (https://openfoodfacts.org),
sous licence **ODbL** (base) / Database Contents License ; images sous CC BY-SA. Mentionner
« Données produits : Open Food Facts » dans l'application.

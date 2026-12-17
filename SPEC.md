# Diet Appli — Spécification (contrat d'équipe)

## Objectif
Application installable sur téléphone (PWA, Android + iPhone) pour :
1. Rechercher n'importe quel aliment vendu chez Carrefour / Intermarché (produits génériques + produits de marque) avec calories et nutriments.
2. Enregistrer chaque prise alimentaire (journal).
3. Définir un objectif de perte de poids et être **prévenu** quand on s'en écarte.

## Choix techniques
- **PWA** : Vite + React + TypeScript, `vite-plugin-pwa` (manifest + service worker, fonctionne hors-ligne).
- **Stockage** : IndexedDB via `dexie` — toutes les données restent sur le téléphone (aucun serveur, aucun compte).
- **Base aliments, 2 sources** :
  - **CIQUAL (ANSES)** : ~3 000 aliments génériques français, embarqués hors-ligne dans `public/data/foods.json`.
  - **Open Food Facts** (API publique, en ligne) : produits de marque, dont marques distributeur Carrefour / Intermarché (Pâturages, Chabrior, etc.), recherche texte + **scan code-barres**.
- **Scan code-barres** : `BarcodeDetector` natif si dispo, sinon `@zxing/browser`.

## Arborescence
```
app/                      projet Vite (racine de l'app)
  public/data/foods.json  base CIQUAL compacte (produite par l'agent Data)
  src/data/off.ts         client Open Food Facts (agent Data)
  src/data/ciqual.ts      chargement + recherche locale (agent Data)
  src/...                 UI, logique (agent App)
data-pipeline/            scripts de génération de foods.json (agent Data)
```

## Contrat de données — type `Food` (valeurs pour 100 g / 100 ml)
```ts
export interface Food {
  id: string;            // "ciqual:<code>" ou "off:<barcode>"
  source: 'ciqual' | 'off' | 'custom';
  name: string;          // nom FR
  brand?: string;        // marque (OFF)
  stores?: string[];     // ex. ["Carrefour", "Intermarché"] (OFF)
  group?: string;        // catégorie FR
  kcal: number;
  protein?: number;      // g
  carbs?: number;        // g
  sugars?: number;       // g
  fat?: number;          // g
  satFat?: number;       // g
  fiber?: number;        // g
  salt?: number;         // g
  nutriscore?: string;   // a..e (OFF)
  servingG?: number;     // portion usuelle en g si connue
  imageUrl?: string;     // (OFF)
}
```
`public/data/foods.json` = `{ "version": "...", "source": "...", "foods": Food[] }` (clés courtes autorisées si un décodeur est fourni dans `ciqual.ts`).

### API exposée par l'agent Data (`src/data/`)
```ts
// ciqual.ts
export async function loadCiqual(): Promise<Food[]>;
export function searchLocal(foods: Food[], query: string, limit?: number): Food[]; // insensible accents/casse, tokens
// off.ts
export async function searchOFF(query: string, opts?: { store?: 'carrefour' | 'intermarche'; page?: number }): Promise<Food[]>;
export async function getByBarcode(barcode: string): Promise<Food | null>;
```
`src/data/types.ts` contient l'interface `Food` ci-dessus (source unique de vérité).

## Fonctionnalités (agent App)
1. **Profil & objectif** : sexe, âge, taille, poids actuel, poids cible, niveau d'activité, rythme (0,25 / 0,5 / 0,75 kg/semaine). Calcul BMR Mifflin-St Jeor × activité = TDEE ; budget = TDEE − déficit (7 700 kcal/kg), plancher 1 200 kcal (F) / 1 500 kcal (H). Cibles macros (protéines ≥ 1,6 g/kg poids cible, etc.).
2. **Journal** : ajouter un aliment (recherche locale + OFF + scan + favoris + récents + aliment perso), quantité en g ou en portions, repas (petit-déj / déjeuner / dîner / collation), date/heure. Modifier / supprimer.
3. **Tableau de bord du jour** : kcal consommées / budget, anneau de progression, macros, liste par repas.
4. **Alertes** (cœur du besoin) :
   - 80 % du budget atteint avant le dîner → avertissement.
   - Budget dépassé → alerte rouge + reste négatif affiché.
   - Aliment ajouté très calorique / Nutri-Score D-E / sucres > cible journalière → avertissement contextuel au moment de l'ajout.
   - Moyenne 7 jours au-dessus du budget → alerte tendance.
   - Poids qui stagne / remonte sur 2 semaines → alerte.
   - Oubli de saisie (aucun repas enregistré à 14 h / 21 h) → rappel.
   - Bandeau in-app + notifications système (Notification API, quand l'app est ouverte/en arrière-plan récent).
4bis. **Sport / dépenses énergétiques** (ajout demandé par l'utilisateur, qui fait du sport) :
   - Table Dexie `activities` (id, date, time, type, durationMin, intensity, kcal, distanceKm?, note?, source:'met'|'manual').
   - Catalogue d'activités FR avec valeurs **MET** (Compendium of Physical Activities 2024) : marche, course (par allure), vélo, natation, muscu, fitness/HIIT, yoga, football, tennis, badminton, randonnée, danse, rameur, elliptique, etc. kcal = MET × poids(kg) × durée(h) ; afficher et décompter seulement la part **nette** (MET − 1) pour ne pas compter deux fois le métabolisme de base déjà dans le TDEE.
   - Saisie manuelle des kcal possible (valeur de montre / Strava / Garmin) qui remplace le calcul.
   - **Bilan du jour** : Budget de base + dépenses sport = budget total ; Restant = budget total − consommé. Option profil « récupérer X % des calories sportives » (défaut 50 %, car les estimations sont souvent surévaluées) ; plage 0–100 %.
   - Profil : niveau d'activité de base = hors sport (sédentaire / légèrement actif au travail…) pour éviter le double comptage ; l'expliquer dans l'UI.
   - Alertes liées : jour de sport → budget augmenté (info) ; « tu as mangé plus que ce que le sport a compensé » ; semaine sans sport si objectif de séances/semaine défini (profil : objectif N séances/semaine).
   - Historique : barres kcal consommées vs budget total + dépenses sport visibles ; Aujourd'hui : section « Activités » avec ajout rapide.
   - Écran **Ajouter** : bascule « Repas | Sport ».
4ter. **Ton bienveillant + plan de rattrapage** (exigence utilisateur, prioritaire sur le libellé des alertes ci-dessus) :
   - **Jamais culpabilisant** : pas de rouge agressif, pas de « échec », « mauvais », « trop », « interdit », pas de points d'exclamation accusateurs. Couleurs : vert / ambre doux / bleu ; pas de rouge vif pour un dépassement. Vocabulaire : « petit écart », « on ajuste », « c'est normal, une journée ne fait pas une tendance ».
   - Chaque alerte de dépassement est **orientée action** : constat neutre + ce qu'on peut faire maintenant. Structure `{level, code, message, actions: RecoveryAction[]}`.
   - **Plan de rattrapage** quand le budget est dépassé de X kcal :
     1. **Lisser sur les jours suivants** : proposer de répartir X sur 2 à 4 jours (−X/n par jour), sans jamais descendre sous le plancher (1 200 F / 1 500 H) ni réduire de plus de ~300 kcal/jour. Si accepté → ajustement stocké (table `adjustments` : date, deltaKcal, reason) et appliqué au budget des jours concernés, visible et annulable.
     2. **Bouger** : séance équivalente proposée depuis le catalogue MET (ex. « ~45 min de vélo modéré ou 35 min de course compenseraient environ la moitié »), en tenant compte du % de récupération ; ajout en un tap au journal sport.
     3. **Pour le reste de la journée** (si dépassement / budget presque atteint avant le dîner) : suggestions de repas légers et rassasiants (riches en protéines/fibres, peu caloriques) issus de CIQUAL avec kcal estimées.
     4. **Ne rien faire** est aussi une option valide (« une journée isolée a très peu d'impact ») — bouton explicite.
   - Vision **hebdomadaire** mise en avant : un dépassement ponctuel est remis en perspective avec le bilan de la semaine (« sur 7 jours tu restes à −1 800 kcal, tu es dans les clous »).
   - Les notifications système suivent le même ton (ex. « Petit écart aujourd'hui — 3 options pour ajuster en douceur »).
   - Mettre en avant les réussites : série de jours dans l'objectif, perte de poids cumulée, séances faites.
5. **Suivi du poids** : saisie pesée, courbe, projection date d'atteinte de l'objectif.
6. **Historique** : vue semaine (barres kcal vs budget).
7. **Export/Import** JSON des données (sauvegarde).

## Langue
Vouvoiement dans toute l'app (décision PO du 2026-12-17) ; les exemples tutoyés ci-dessus ne sont qu'indicatifs.

## UX
Mobile-first, français, gros boutons, thème clair/sombre auto, navigation par barre en bas (Aujourd'hui · Ajouter · Historique · Poids · Profil).

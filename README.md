# Diet Appli

PWA (Android + iPhone) de suivi alimentaire et sportif pour la perte de poids, au ton bienveillant.

- 3 341 aliments génériques CIQUAL 2025 (ANSES, licence Etalab 2.0), disponibles hors ligne
- Produits de marque Carrefour / Intermarché via Open Food Facts (ODbL), recherche + scan code-barres
- Journal repas + sport (MET), budget calorique, alertes et plan de rattrapage sans culpabilisation
- Données stockées uniquement sur le téléphone (IndexedDB)

Spécification : [SPEC.md](SPEC.md) · Données : [data-pipeline/README.md](data-pipeline/README.md)

## Développement
```bash
cd app && npm install
npm run dev      # serveur local
npx vitest run   # tests
npm run build    # build PWA dans app/dist
```
Déploiement automatique sur GitHub Pages à chaque push sur `main`.

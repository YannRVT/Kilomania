---
name: verify
description: Recette pour vérifier Kilomania à l'exécution (simulateur CLI de la phase 1).
---

# Vérifier Kilomania

Surface actuelle : la commande du simulateur (terminal). Node 23.6+ exécute le TypeScript directement, aucune compilation.

## Lancer

```sh
npm install            # une fois
npm run simule         # ≈ 5 s : 4 tableaux de 30 jours, synthèse, moyennes, résumé météo
```

## Parcours à jouer (critères P1 du PLAN)

- P1-C1/C2 : `npm run simule` → sections `■ <profil> — 30 jours` (30 lignes chacune) puis `■ Synthèse…` avec OK / HORS CIBLE.
- P1-C3 : deux fois `node simulateur/cli.ts --graine 1 > a.txt` puis `diff` → identiques.
- P1-C4 : `--graine 2` → ligne `Météo générée` et `Total` du « Joueur météo » différents.
- P1-C5 : `--param pignons.parKm=10` → pignons gagnés changent (jour 1 du passif : 784 → 1 402 avec la graine 1).
- P1-C6 : `node simulateur/cli.ts vitesse` → pente 0 % ≤ 52 km/h, descentes ≤ 55.
- P1-C7 : `node simulateur/cli.ts --journal passif --jour 1` → `roule → fringale (énergie 0,0 %)` puis `fringale → roule (énergie 30,0 %)`.

## Pièges

- Le profil actif est prolongé jusqu'au plafond d'équipement (jusqu'à 224 jours) : la synthèse prend ~5 s même avec `--jours 2`.
- Lancer plusieurs commandes longues en série peut dépasser le délai d'un appel : écrire dans des fichiers puis comparer.
- zsh : `PIPESTATUS` n'existe pas, relever le code de sortie sans tube.
- Export pour le tableau de bord : `node simulateur/export.ts --sortie fichier.json`.

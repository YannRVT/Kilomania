# Vérification : Kilomania

> Type : CLI (simulateur de la phase 1 ; passera à app mobile à partir de la phase 2) · Source des parcours : docs/PLAN.md

## Lancer l'app

- Prérequis : Node 23.6 ou plus, puis `npm install`
- Commande : `npm run simule` (options : `--graine N`, `--jours N`, `--param chemin=valeur`, `--params fichier.json`, `--journal profil --jour N`, sous-commande `vitesse`)
- URL / port : sans objet
- Données : `config/parametres.json` (aucun compte, aucun service externe)

## Contrôles rapides

- `node scripts/verifie-contenu.mjs` : Markdown non vides, liens relatifs valides, identifiants P<n>-C<n> du PLAN uniques et numérotés sans trou
- `npx tsc --noEmit` : types du moteur, du simulateur et des tests
- `npm test` : tests du moteur, invariants sur 30 jours et parcours de la commande (environ 10 s)
- Les trois d'un coup : `npm run controles`

## Couverture des parcours

| Critère | Scénario (résumé) | Test |
|---|---|---|
| P1-C1 | Tableau de 30 jours par profil (km, D+, pignons gagnés et dépensés, niveau) | tests/cli.test.ts |
| P1-C2 | Synthèse des 4 critères d'équilibre avec valeur et OK / HORS CIBLE | tests/cli.test.ts |
| P1-C3 | Même graine, sorties identiques | tests/cli.test.ts, tests/moteur.test.ts (déterminisme) |
| P1-C4 | Autre graine, autre météo et autres km du joueur météo | tests/cli.test.ts |
| P1-C5 | `--param pignons.parKm=10` change les résultats sans toucher au moteur | tests/cli.test.ts |
| P1-C6 | Niveau 50, équipement max, forme, vent de dos, plat : ≤ 52 km/h | tests/regles.test.ts, tests/cli.test.ts |
| P1-C7 | Passif : fringale à 0 %, reprise seule à 30 % | tests/simulation.test.ts, tests/moteur.test.ts, tests/cli.test.ts |
| Invariants P1 | Énergie 0–100, estomac 0–50, ravito par 24 h, plafonds 52/55 km/h, déterminisme, découpage t0→t1→t2, solde = somme des transactions, ni km ni repas la nuit | tests/simulation.test.ts, tests/moteur.test.ts, tests/regles.test.ts |
| P2-C1 … P2-C9 | Phase 2 : Premier trajet de bout en bout (9 critères) | pas encore de test |
| P3-C1 … P3-C10 | Phase 3 : Énergie, fringale, estomac, gel et barre (10 critères) | pas encore de test |
| P4-C1 … P4-C10 | Phase 4 : Nuit calquée, pause et réveil anticipé (10 critères) | pas encore de test |
| P5-C1 … P5-C7 | Phase 5 : File d'étapes et changements d'itinéraire (7 critères) | pas encore de test |
| P6-C1 … P6-C7 | Phase 6 : Cols, villes, XP, niveaux et pignons (7 critères) | pas encore de test |
| P7-C1 … P7-C6 | Phase 7 : Météo de base (6 critères) | pas encore de test |
| P8-C1 … P8-C9 | Phase 8 : Notifications push (9 critères) | pas encore de test |
| P9-C1 … P9-C7 | Phase 9 : Inscription complète et comptes « jeune » (7 critères) | pas encore de test |
| P10-C1 … P10-C6 | Phase 10 : Peloton anonyme et suivi sans réseau (6 critères) | pas encore de test |
| P11-C1 … P11-C7 | Phase 11 : Badges et carte palmarès (7 critères) | pas encore de test |
| P12-C1 … P12-C6 | Phase 12 : Première semaine et défis quotidiens (6 critères) | pas encore de test |
| P13-C1 … P13-C6 | Phase 13 : Amis, fil d'activité (6 critères) | pas encore de test |
| P14-C1 … P14-C6 | Phase 14 : Ligues (6 critères) | pas encore de test |
| P15-C1 … P15-C6 | Phase 15 : Classements amis, pays et monde (6 critères) | pas encore de test |
| P16-C1 … P16-C4 | Phase 16 : Amis et rivaux sur la carte (4 critères) | pas encore de test |
| P17-C1 … P17-C6 | Phase 17 : Calque météo à 48 h et événements rares (6 critères) | pas encore de test |
| P18-C1 … P18-C6 | Phase 18 : Profils Grimpeur, Baroudeur et Aventurier (6 critères) | pas encore de test |
| P19-C1 … P19-C3 | Phase 19 : Corse par ferry (3 critères) | pas encore de test |
| P20-C1 … P20-C8 | Phase 20 : Boutique de packs de pignons (8 critères) | pas encore de test |
| P21-C1 … P21-C6 | Phase 21 : Garage et équipement (6 critères) | pas encore de test |
| P22-C1 … P22-C4 | Phase 22 : Cosmétiques (4 critères) | pas encore de test |
| P23-C1 … P23-C6 | Phase 23 : Options en pignons et partage d'étape (6 critères) | pas encore de test |
| P24-C1 … P24-C4 | Phase 24 : Réglages et compte (4 critères) | pas encore de test |

Couverture : 7/156 parcours (phase 1).

## Parcours

Voir docs/PLAN.md.

## Checklist déclenchée par le diff

- Diff dans `moteur/` ou `config/parametres.json` : relancer `npm run simule` et comparer la synthèse avec la précédente ; tout changement de verdict doit être voulu.

## Tests retirés

Aucun.

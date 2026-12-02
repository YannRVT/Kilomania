# Kilomania

Jeu mobile idle de cyclisme sur les vraies routes de France. Voir le [PRD](docs/PRD.md) et le [plan](docs/PLAN.md).

## Simulateur d'équilibrage (phase 1)

Prérequis : Node 23.6 ou plus (TypeScript exécuté directement, sans compilation).

```sh
npm install
npm run simule                                  # 30 jours, 4 profils, synthèse des critères
npm run simule -- --graine 7                    # autre météo, autre monde
npm run simule -- --param pignons.parKm=10      # surcharge ponctuelle d'un paramètre
npm run simule -- --params mon-reglage.json     # surcharges depuis un fichier JSON partiel
npm run simule -- --journal passif --jour 1     # événements d'une journée (fringale, reprise…)
npm run simule -- vitesse                       # vitesse maximale possible (niveau 50, tout au max)
npm run controles                               # contenu, types et tests
```

- `moteur/` : le moteur de jeu unique (vitesse, énergie, estomac, fringale, nuit, XP, pignons, cols, villes, météo). Il sera réutilisé tel quel par les fonctions serveur.
- `simulateur/` : monde synthétique, profils de joueurs, rapport.
- `config/parametres.json` : tous les réglages d'équilibrage. Le moteur n'a aucune valeur en dur.

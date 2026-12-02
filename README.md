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

## Tester sur iPhone (à partir de la phase 2)

L'app est prévue en React Native avec Expo. Deux façons de l'ouvrir sur ton iPhone pendant le développement :

1. **Expo Go**, pour les écrans sans module natif. Installe l'app Expo Go depuis l'App Store, lance `npx expo start` sur le Mac, puis scanne le QR code avec l'appareil photo de l'iPhone (Mac et iPhone sur le même Wi-Fi). Les modifications du code apparaissent aussitôt sur le téléphone.
2. **Development build**, dès que la carte MapLibre, les achats (RevenueCat) ou le push sont là, car Expo Go ne contient pas ces modules natifs. C'est ta propre version d'Expo Go, avec nos modules :
   - avec Xcode sur le Mac et l'iPhone branché en USB : `npx expo run:ios --device`. Un identifiant Apple gratuit suffit, mais l'app installée expire au bout de 7 jours ;
   - ou avec EAS Build (`eas build --profile development --platform ios`), qui construit dans le cloud et s'installe par lien. Il faut alors un compte Apple Developer (99 € par an), le même que pour TestFlight et l'App Store.

Une fois le development build installé, le fonctionnement redevient celui d'Expo Go : `npx expo start`, et le code se recharge en direct sur le téléphone.

Pour le test fermé avec 20 à 50 amis, on passera par TestFlight, avec le compte Apple Developer.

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

## Lancer la phase 2 (serveur, routeur, app)

Prérequis : Docker Desktop démarré, un projet Supabase et le fichier `.env.local` à la racine (jamais commité) :

```sh
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_…   # clé publique, la seule que voit l'app
SUPABASE_SECRET_KEY=sb_secret_…             # clé secrète, serveur seulement
GRAPHHOPPER_URL=http://localhost:8989
PORT=8787
```

Une fois pour toutes :

1. `supabase link --project-ref <ref>` puis `supabase db push` : tables, PostGIS et fonctions.
2. Dans le tableau de bord Supabase, *Authentication > Sign In / Providers* : activer **Allow anonymous sign-ins** (compte minimal de la phase 2 : un pseudo, sans e-mail).
3. `npm run import-villes` : les 34 000 communes de métropole (geo.api.gouv.fr) dans la table `villes`.
4. `npm run import-altitudes` : la BD ALTI 25 m de l'IGN pour les 27 départements couverts par le routeur (≈ 1 Go à télécharger, dalles dans `donnees/bdalti/dalles`, ignoré par git ; `bsdtar` requis, fourni avec macOS). Relançable : un département déjà importé est sauté.

À chaque session :

1. `npm run routeur` : GraphHopper dans Docker sur les 6 régions autour de Paris (≈ 1,1 Go d'OSM dans `donnees/`, ignoré par git). Le premier lancement télécharge et importe (≈ 5 min), les suivants démarrent en 1 à 2 min ; prêt quand `curl localhost:8989/health` répond `OK`.
2. `npm run serveur` : le serveur de jeu sur le port 8787 (il réutilise `moteur/` tel quel).
3. `cd app && npx expo start` : l'app trouve le serveur sur le Mac qui sert Metro (même Wi-Fi), ou via `EXPO_PUBLIC_SERVEUR_URL`.

E-mails (accord parental des moins de 15 ans) : envoyés par Resend avec `RESEND_API_KEY` dans `.env.local` (et `KILOMANIA_EMAIL_EXPEDITEUR`, une adresse d'un domaine vérifié chez Resend ; sans elle, l'adresse de test de Resend n'écrit qu'au titulaire du compte). Sans clé, le serveur écrit l'e-mail, lien compris, dans son journal. Le lien pointe vers `KILOMANIA_URL_PUBLIQUE` (par défaut, l'adresse par laquelle l'app joint le serveur).

Notifications push : le serveur les programme et les envoie chaque minute par le service push d'Expo. Pour les recevoir sur un téléphone, il faut un development build (pas Expo Go), une autorisation donnée au premier lancement et l'identifiant du projet EAS dans `app/.env` : `EXPO_PUBLIC_EAS_PROJECT_ID=<uuid>` (`eas init` le crée). Sans cet identifiant, l'app joue normalement sans push ; l'onglet Réglages montre quand même les notifications reçues et à venir.

Achats de pignons : l'app achète par RevenueCat (development build, pas Expo Go) avec les clés publiques `EXPO_PUBLIC_REVENUECAT_IOS` et `EXPO_PUBLIC_REVENUECAT_ANDROID` dans `app/.env` ; les 5 produits consommables (`pignons_bidon`, `pignons_musette`, `pignons_sacoche`, `pignons_coffre`, `pignons_camion`) sont déclarés dans App Store Connect, la Play Console et RevenueCat. Le serveur ne crédite qu'après avoir vérifié l'achat auprès de RevenueCat, avec la clé secrète `REVENUECAT_SECRET_KEY` dans `.env.local` ; sans clé, la boutique affiche les packs mais aucun achat n'est crédité.

L'altitude vient de la BD ALTI 25 m de l'IGN, lue sur le disque du serveur (aucun service en ligne pendant le jeu) : pentes, D+ et côtes sont calculés par le serveur et figés avec l'étape.

Tests de bout en bout : ils tournent sur une base Supabase **locale** (Docker), jamais sur le projet en ligne. `npm run e2e:base` la démarre, applique les migrations, importe les communes et écrit `.env.e2e` (jamais commité) ; puis `npm run e2e`, routeur lancé (environ 1 min 20). `npm run e2e:base -- --reset` repart d'une base vide. Une nouvelle migration s'essaie là avant `supabase db push`. Le script retire `supabase/.temp/rest-version` : `supabase link` y recopie la version de PostgREST du projet en ligne, qui n'existe pas en image Docker.

## Tester sur iPhone (à partir de la phase 2)

L'app est prévue en React Native avec Expo. Deux façons de l'ouvrir sur ton iPhone pendant le développement :

1. **Expo Go**, pour les écrans sans module natif (inutilisable dès la phase 2, à cause de la carte). Installe l'app Expo Go depuis l'App Store, lance `npx expo start` sur le Mac, puis scanne le QR code avec l'appareil photo de l'iPhone (Mac et iPhone sur le même Wi-Fi). Les modifications du code apparaissent aussitôt sur le téléphone.
2. **Development build**, dès que la carte MapLibre, les achats (RevenueCat) ou le push sont là, car Expo Go ne contient pas ces modules natifs. C'est ta propre version d'Expo Go, avec nos modules :
   - avec Xcode sur le Mac et l'iPhone branché en USB : `cd app && npx expo run:ios --device`. Un identifiant Apple gratuit suffit, mais l'app installée expire au bout de 7 jours ;
   - ou avec EAS Build (`eas build --profile development --platform ios`), qui construit dans le cloud et s'installe par lien. Il faut alors un compte Apple Developer (99 € par an), le même que pour TestFlight et l'App Store.

Une fois le development build installé, le fonctionnement redevient celui d'Expo Go : `npx expo start`, et le code se recharge en direct sur le téléphone.

Pour le test fermé avec 20 à 50 amis, on passera par TestFlight, avec le compte Apple Developer.

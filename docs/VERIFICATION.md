# Vérification : Kilomania

> Type : CLI (simulateur) + API (serveur de jeu, vrais appels HTTP) + app mobile (Expo) · Source des parcours : docs/PLAN.md

## Lancer l'app

- Prérequis : Node 23.6 ou plus, puis `npm install`
- Commande : `npm run simule` (options : `--graine N`, `--jours N`, `--param chemin=valeur`, `--params fichier.json`, `--journal profil --jour N`, sous-commande `vitesse`)
- URL / port : sans objet
- Données : `config/parametres.json` (aucun compte, aucun service externe)

### Serveur de jeu et app (à partir de la phase 2)

- Prérequis : Docker Desktop démarré, `.env.local` rempli (voir README, « Lancer la phase 2 »), connexion Internet (Supabase en ligne)
- Altitudes : `npm run import-altitudes` une fois (BD ALTI 25 m, ≈ 1 Go, `donnees/bdalti/dalles`)
- Routeur : `npm run routeur`, prêt quand `curl localhost:8989/health` répond `OK`
- Serveur : `npm run serveur` → http://localhost:8787 (`GET /sante`)
- App : `cd app && npx expo start` (development build sur iPhone, voir README)
- Comptes de test : créés et supprimés par chaque test E2E dans la base locale (adresses `e2e-…@kilomania.test`)

## Contrôles rapides

- `node scripts/verifie-contenu.mjs` : Markdown non vides, liens relatifs valides, identifiants P<n>-C<n> du PLAN uniques et numérotés sans trou
- `npx tsc --noEmit` : types du moteur, du simulateur et des tests
- `npm test` : tests du moteur, invariants sur 30 jours et parcours de la commande (environ 10 s)
- Les trois d'un coup : `npm run controles`
- Types de l'app : `cd app && npx tsc --noEmit`

## Tests de bout en bout (API)

- Base : **Supabase local**, jamais le projet en ligne (phase 25). `npm run e2e:base` démarre Supabase dans Docker, applique les migrations en attente, importe les communes si la table est vide et écrit `.env.e2e` ; `npm run e2e:base -- --reset` repart d'une base vide. Les tests refusent de tourner si `SUPABASE_URL` n'est pas `127.0.0.1` ou `localhost`, ou si Supabase local ne répond pas.
- Commande : `npm run e2e` (Docker et Supabase local démarrés, routeur lancé ; le serveur de jeu est démarré par les tests, avec l'horloge de test `x-kilomania-maintenant` pour avancer le temps sans attendre). Durée : environ 1 min 20.
- Une nouvelle migration s'essaie d'abord ici (`npm run e2e:base` l'applique) avant `supabase db push` vers le projet en ligne.
- Un fichier par critère : `e2e/p2-c<n>-….test.ts`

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
| P2-C1 | Pseudo saisi → coureur au point zéro devant Notre-Dame | e2e/p2-c1-pseudo-point-zero.test.ts |
| P2-C2 | Pseudo déjà pris (toute casse) → message « choisis-en un autre » | e2e/p2-c2-pseudo-pris.test.ts |
| P2-C3 | Choix d'étape : uniquement des villes entre 5 et 150 km | e2e/p2-c3-villes-5-150.test.ts |
| P2-C4 | Aperçu : distance, D+, profil, cols, durée, rien d'engagé | e2e/p2-c4-apercu-etape.test.ts |
| P2-C5 | Validation : le coureur avance sur le tracé routier, vitesse, arrivée prévue | e2e/p2-c5-coureur-avance.test.ts |
| P2-C6 | Réouverture 1 h plus tard : position prévue par la chronologie | e2e/p2-c6-reouverture-1h.test.ts |
| P2-C7 | Arrivée : coureur arrêté au bout du tracé, sur la ville | e2e/p2-c7-arrivee.test.ts |
| P2-C8 | Destination inaccessible ou hors rayon : message, aucune étape | e2e/p2-c8-destination-inaccessible.test.ts (le cas « aucun chemin » passe par un faux routeur : le réseau réel relie tout point du rayon) |
| P2-C9 | Toutes les actions de la session sur l'écran Carte, sans onglet | pas de test automatisé : contrôle sur iPhone (app/App.tsx n'a pas d'onglet) |
| Invariants P2 | Position toujours sur le tracé ; distance annoncée = distance parcourue | tests/routage.test.ts, e2e/p2-c5, e2e/p2-c6, e2e/p2-c7 |
| P3-C1 | Jauges d'énergie et d'estomac sur la Carte | e2e/p3-c1-jauges.test.ts (+ capture simulateur) |
| P3-C2 | Gel : +25 % d'énergie et +25 d'estomac à l'instant | e2e/p3-c2-gel.test.ts |
| P3-C3 | Barre : +15 % diffusés sur 2 h, +15 d'estomac | e2e/p3-c3-barre.test.ts |
| P3-C4 | Estomac trop plein : refus avec l'attente, aliment gardé | e2e/p3-c4-estomac-plein.test.ts |
| P3-C5 | 0 % : fringale, coureur arrêté | e2e/p3-c5-c6-fringale.test.ts |
| P3-C6 | Fringale : repart seul à 30 % | e2e/p3-c5-c6-fringale.test.ts |
| P3-C7 | Gel en fringale : repart immédiatement | e2e/p3-c7-gel-en-fringale.test.ts |
| P3-C8 | Achat d'un gel : stock +1, pignons −200 | e2e/p3-c8-c9-achat-ravito.test.ts |
| P3-C9 | Pignons insuffisants : montant manquant affiché | e2e/p3-c8-c9-achat-ravito.test.ts |
| P3-C10 | Sous 50 % d'énergie : la vitesse baisse | e2e/p3-c10-vitesse-sous-50.test.ts |
| Invariants P3 | Énergie 0–100, estomac 0–50 ; aliment retiré du stock seulement s'il est mangé | tests/moteur.test.ts, e2e/p3-c1, e2e/p3-c4 |
| P4-C1 | Écran Nuit : coucher 23 h, réveil 7 h par défaut | e2e/p4-c1-c4-reglage-coucher.test.ts |
| P4-C2 | Coucher 21 h → réveil 5 h, « appliqué à partir de la nuit suivante » | e2e/p4-c1-c4-reglage-coucher.test.ts |
| P4-C3 | Coucher hors 20 h – 2 h impossible (l'app ne propose que la plage ; le serveur refuse le reste) | e2e/p4-c1-c4-reglage-coucher.test.ts |
| P4-C4 | Deuxième changement du jour : refus avec l'heure de retour (minuit) | e2e/p4-c1-c4-reglage-coucher.test.ts |
| P4-C5 | Heure du coucher : statut « nuit », coureur arrêté | e2e/p4-c5-c8-nuit.test.ts |
| P4-C6 | Nuit de 8 h commencée presque à vide : 100 % et bonus de forme | e2e/p4-c5-c8-nuit.test.ts |
| P4-C7 | Réveil après 5 h : repart sans bonus | e2e/p4-c5-c8-nuit.test.ts |
| P4-C8 | Gel pendant la nuit : refus | e2e/p4-c5-c8-nuit.test.ts |
| P4-C9 | Pause : arrêté, +5 %/h ; reprendre : il repart | e2e/p4-c9-pause.test.ts |
| P4-C10 | Changement de fuseau : le coucher suit l'heure locale (un par jour) | e2e/p4-c10-fuseau.test.ts |
| Invariants P4 | Nuit ≤ 8 h ; aucun km en nuit ou en pause | tests/moteur.test.ts, e2e/p4-c5-c8, e2e/p4-c9 |
| P5-C1 | Étape à deux variantes : « le plus court » et « le plus montagneux » avec distance et D+ ; une seule sans variante nettement plus montagneuse | e2e/p5-c1-variantes.test.ts |
| P5-C2 | 3 étapes en file, dans l'ordre, chacune partant de l'arrivée de la précédente ; la suivante démarre à l'arrivée | e2e/p5-c2-c3-file.test.ts |
| P5-C3 | 4e étape en file : refus avec la limite de 3 | e2e/p5-c2-c3-file.test.ts |
| P5-C4 | Changer l'étape en roulant : même position, mêmes pignons, tracé depuis le coureur ; aperçu périmé refusé | e2e/p5-c4-c5-changement.test.ts |
| P5-C5 | Deuxième changement à moins de 10 min : refus avec le temps restant | e2e/p5-c4-c5-changement.test.ts |
| P5-C6 | Arrivée sans étape suivante : statut « repos », énergie qui remonte | e2e/p5-c6-c7-repos-retrait.test.ts |
| P5-C7 | Retirer une étape de la file : file mise à jour (les suivantes, qui en partaient, aussi) | e2e/p5-c6-c7-repos-retrait.test.ts |
| Invariants P5 | File ≤ 3 ; chaque étape part de l'arrivée de la précédente | e2e/p5-c2-c3-file.test.ts, e2e/p5-c6-c7-repos-retrait.test.ts |
| P6-C1 | Première visite d'une ville : +20 pignons ; deuxième visite : rien | e2e/p6-c1-c3-villes-cols.test.ts |
| P6-C2 | Col : plein tarif de sa catégorie au premier passage, 25 % ensuite | e2e/p6-c1-c3-villes-cols.test.ts |
| P6-C3 | 4e montée du jour d'un même col : pas de pignons de D+, km et XP comptés | e2e/p6-c1-c3-villes-cols.test.ts |
| P6-C4 | Seuil d'XP franchi : nouveau niveau et vitesse sur le plat plus élevée | e2e/p6-c4-niveau.test.ts |
| P6-C5 | Profil : niveau, XP, km et D+ totaux, étapes passées | e2e/p6-c5-c6-profil.test.ts |
| P6-C6 | Nouveau joueur : historique vide (l'app invite à choisir une étape) | e2e/p6-c5-c6-profil.test.ts |
| P6-C7 | Niveau 50 : l'XP monte, le niveau reste à 50 | e2e/p6-c7-niveau-max.test.ts |
| Invariants P6 | Niveau croissant, dans 1..50 ; solde = somme des transactions | tests/simulation.test.ts, tests/moteur.test.ts |
| P7-C1 | Carte : météo actuelle à la position du coureur (vent, direction, pluie, température) | e2e/p7-c1-c5-meteo-carte.test.ts |
| P7-C2 | Écran d'étape : prévision heure par heure sur 6 h le long de l'itinéraire | e2e/p7-c2-c6-prevision.test.ts |
| P7-C3 | Vent de face : vitesse plus faible qu'au même endroit sans vent | e2e/p7-c3-vent-de-face.test.ts |
| P7-C4 | Col fermé par la neige : avertissement avant validation ; validé, arrêt au pied | e2e/p7-c4-col-ferme.test.ts |
| P7-C5 | Deux joueurs, même zone, même heure : même météo | e2e/p7-c1-c5-meteo-carte.test.ts |
| P7-C6 | Prévision à 6 h = météo constatée 6 h plus tard | e2e/p7-c2-c6-prevision.test.ts |
| P8-C1 | Passage sous 30 % d'énergie : notification « énergie basse » | e2e/p8-c1-c2-c9-energie.test.ts (faux service push Expo, distribution déclenchée par `POST /test/distribuer`) |
| P8-C2 | Fringale : notification, même après 6 de fierté dans la journée | e2e/p8-c1-c2-c9-energie.test.ts |
| P8-C3 | Arrivée sans étape suivante : notification | e2e/p8-c3-arrivee.test.ts |
| P8-C4 | Col HC : notification de fierté ; plus rien au-delà de 6 dans la journée | e2e/p8-c4-c7-c8-cols.test.ts (col de Château-Chinon classé HC par surcharge du seuil) |
| P8-C5 | 3 cols mineurs et 2 villes : un seul résumé | e2e/p8-c5-c6-resume.test.ts |
| P8-C6 | Événement pendant la nuit : rien la nuit, résumé au réveil | e2e/p8-c5-c6-resume.test.ts |
| P8-C7 | Deux événements du même type à 20 min : une seule notification | e2e/p8-c4-c7-c8-cols.test.ts |
| P8-C8 | Type désactivé : plus aucune notification de ce type | e2e/p8-c4-c7-c8-cols.test.ts |
| P8-C9 | Gel avalé avant le seuil : « énergie basse » prévue annulée | e2e/p8-c1-c2-c9-energie.test.ts |
| P9-C1 | Homme ou femme, prénom, maillot, vélo : le coureur les porte sur la carte | e2e/p9-c1-c4-cycliste.test.ts (API) ; point couleur du maillot et prénom sur la carte : contrôle sur iPhone |
| P9-C2 | Fin d'inscription : tutoriel de 3 écrans, puis choix de la première étape | pas de test automatisé (écran de l'app, aucun outil de pilotage d'UI) : contrôle sur iPhone |
| P9-C3 | « Passer » le tutoriel : directement au choix de la première étape | pas de test automatisé : contrôle sur iPhone |
| P9-C4 | 15 ans ou plus : compte normal | e2e/p9-c1-c4-cycliste.test.ts |
| P9-C5 | Moins de 15 ans + e-mail d'un parent : le parent reçoit la demande | e2e/p9-c5-c6-consentement.test.ts (faux service Resend) |
| P9-C6 | Le parent valide : compte « jeune » actif | e2e/p9-c5-c6-consentement.test.ts |
| P9-C7 | Homme et femme de même niveau, même itinéraire : même vitesse | e2e/p9-c7-meme-vitesse.test.ts |
| P10-C1 | Zone avec d'autres joueurs : au plus 30 points anonymes qui avancent | e2e/p10-c1-c3-peloton.test.ts (API) ; points gris animés : contrôle sur iPhone |
| P10-C2 | Toucher un cycliste : niveau, étape, badges récents, sans pseudo | e2e/p10-c1-c3-peloton.test.ts (API) ; fiche : contrôle sur iPhone. Badges : liste vide jusqu'à la phase 11 |
| P10-C3 | Zone sans autre joueur : aucun cycliste, aucune erreur | e2e/p10-c1-c3-peloton.test.ts |
| P10-C4 | Sans réseau, le coureur continue d'avancer | tests/hors-ligne.test.ts ; contrôle sur iPhone (serveur de jeu coupé) |
| P10-C5 | Action sans réseau : message « réseau nécessaire » | contrôle sur iPhone (serveur de jeu coupé) |
| P10-C6 | Au-delà de la chronologie reçue : invitation à se reconnecter | tests/hors-ligne.test.ts |
| P11-C1 | Premier passage d'un col catégorisé : badge du col et ses pignons | e2e/p11-c1-c7-badges.test.ts ; tests/badges.test.ts |
| P11-C2 | 100 km cumulés : badge du palier 100 km | e2e/p11-c1-c7-badges.test.ts ; tests/badges.test.ts |
| P11-C3 | Palmarès : carte de France, régions traversées colorées | e2e/p11-c1-c7-badges.test.ts (API) ; tests/badges.test.ts ; carte : contrôle sur iPhone |
| P11-C4 | Palmarès : prochain badge et sa progression | e2e/p11-c1-c7-badges.test.ts (API) ; affichage : contrôle sur iPhone |
| P11-C5 | Nouveau joueur : carte vierge et premiers badges à viser | e2e/p11-c1-c7-badges.test.ts ; tests/badges.test.ts |
| P11-C6 | 8 849 m de D+ sur un même col en 48 h : badge Everesting | e2e/p11-c1-c7-badges.test.ts ; tests/badges.test.ts |
| P11-C7 | Col déjà badgé : pas de deuxième badge | e2e/p11-c1-c7-badges.test.ts ; tests/badges.test.ts |
| P12-C1 | Nouveau joueur : Champs-Élysées et vallée de Chevreuse mis en avant | e2e/p12-c1-c6-premiere-semaine.test.ts (API) ; affichage : contrôle sur iPhone |
| P12-C2 | Jours 2 à 4 : Roubaix, Normandie, Morvan avec leurs distances | e2e/p12-c1-c6-premiere-semaine.test.ts |
| P12-C3 | Ignorer la proposition : autre étape libre | e2e/p12-c1-c6-premiere-semaine.test.ts |
| P12-C4 | Nouveau jour : 3 défis quotidiens | e2e/p12-c1-c6-premiere-semaine.test.ts ; tests/defis.test.ts |
| P12-C5 | Défi réussi : marqué réussi, pignons ajoutés | e2e/p12-c1-c6-premiere-semaine.test.ts ; tests/defis.test.ts |
| P12-C6 | Défi non réussi à minuit : remplacé le lendemain | e2e/p12-c1-c6-premiere-semaine.test.ts ; tests/defis.test.ts |
| P13-C1 | Saisir le code ami : l'ami apparaît dans la liste (des deux côtés) | e2e/p13-c1-c6-amis.test.ts |
| P13-C2 | Lien de partage : invitation, puis ajout | e2e/p13-c1-c6-amis.test.ts (page web et API) ; ouverture de l'app : contrôle sur iPhone |
| P13-C3 | Code ami invalide : message d'erreur | e2e/p13-c1-c6-amis.test.ts |
| P13-C4 | Sans ami : invitation à partager son lien | e2e/p13-c1-c6-amis.test.ts (API) ; écran : contrôle sur iPhone |
| P13-C5 | Un ami franchit un col : « <pseudo> a passé le col … » dans le fil | e2e/p13-c1-c6-amis.test.ts |
| P13-C6 | Ami retiré : plus son activité | e2e/p13-c1-c6-amis.test.ts |
| P14-C1 | Nouveau joueur : groupe Bronze, 30 joueurs au plus | e2e/p14-c1-c6-ligues.test.ts |
| P14-C2 | En roulant, le score de ligue monte (km + D+/50 m) | e2e/p14-c1-c6-ligues.test.ts ; tests/ligues.test.ts |
| P14-C3 | Rang, zone de montée, zone de descente | e2e/p14-c1-c6-ligues.test.ts ; tests/ligues.test.ts ; affichage : contrôle sur iPhone |
| P14-C4 | Fin de semaine, dans les premiers : palier supérieur et pignons | e2e/p14-c1-c6-ligues.test.ts |
| P14-C5 | Fin de semaine, dans les derniers : palier inférieur | e2e/p14-c1-c6-ligues.test.ts |
| P14-C6 | Bronze dernier reste Bronze ; Diamant premier reste Diamant | e2e/p14-c1-c6-ligues.test.ts (Bronze) ; tests/ligues.test.ts (les deux) |
| P15-C1 | Classement des amis par km de la semaine | e2e/p15-c1-c6-classements.test.ts |
| P15-C2 | Passer de km à D+ réordonne le classement | e2e/p15-c1-c6-classements.test.ts |
| P15-C3 | Semaine précédente : classement final | e2e/p15-c1-c6-classements.test.ts |
| P15-C4 | Monde : le top et sa propre position | e2e/p15-c1-c6-classements.test.ts |
| P15-C5 | Pays : aucun compte « jeune » | e2e/p15-c1-c6-classements.test.ts |
| P15-C6 | Top 100 mondial en fin de semaine : badge « Top 100 » | e2e/p15-c1-c6-classements.test.ts ; tests/ligues.test.ts (badge unique) |
| P16-C1 | Carte : les amis avec pseudo et maillot | e2e/p16-c1-c4-carte-amis.test.ts ; affichage : contrôle sur iPhone |
| P16-C2 | Carte : les membres du groupe de ligue avec pseudo | e2e/p16-c1-c4-carte-amis.test.ts |
| P16-C3 | Choisir un ami : carte centrée sur lui, même à 500 km | e2e/p16-c1-c4-carte-amis.test.ts (position de l'ami lointain) ; centrage : contrôle sur iPhone |
| P16-C4 | Un compte « jeune » non ami reste un point anonyme | e2e/p16-c1-c4-carte-amis.test.ts |
| P17-C1 | Calque météo : vent et pluie, jusqu'à 48 h | e2e/p17-c1-c6-meteo.test.ts ; affichage et défilement : contrôle sur iPhone |
| P17-C2 | À +12 h : une fourchette | e2e/p17-c1-c6-meteo.test.ts ; tests/prevision.test.ts |
| P17-C3 | À +36 h : une tendance | e2e/p17-c1-c6-meteo.test.ts ; tests/prevision.test.ts |
| P17-C4 | En faisant défiler le temps, les fronts se déplacent | e2e/p17-c1-c6-meteo.test.ts (champ qui change) ; animation : contrôle sur iPhone |
| P17-C5 | Tempête sur l'itinéraire : alerte sur la carte et notification « il faut agir » | e2e/p17-c1-c6-meteo.test.ts |
| P17-C6 | Météo constatée dans la fourchette annoncée | e2e/p17-c1-c6-meteo.test.ts ; tests/prevision.test.ts (invariant, 4 000 tirages) |
| P18-C1 | 10e col : profil Grimpeur palier 1, badge et maillot | e2e/p18-c1-c6-profils.test.ts |
| P18-C2 | Grimpeur palier 1 : plus rapide en montée | e2e/p18-c1-c6-profils.test.ts (durée estimée de la même montée) |
| P18-C3 | 1 000 km : profil Baroudeur palier 1 | e2e/p18-c1-c6-profils.test.ts |
| P18-C4 | 25e ville : profil Aventurier palier 1, 4 étapes en file | e2e/p18-c1-c6-profils.test.ts |
| P18-C5 | Aucun profil à vendre | e2e/p18-c1-c6-profils.test.ts |
| P18-C6 | Profil : progression vers le palier suivant de chaque profil | e2e/p18-c1-c6-profils.test.ts ; affichage : contrôle sur iPhone |
| P19-C1 | Dans un port relié : destinations en Corse, ferry compris | e2e/p19-c1-c3-corse.test.ts |
| P19-C2 | Étape avec ferry : traversée affichée, coureur aussitôt en Corse | e2e/p19-c1-c3-corse.test.ts |
| P19-C3 | En Corse, aucun km ajouté pour la traversée | e2e/p19-c1-c3-corse.test.ts ; tests/ferry.test.ts (invariant) |
| P20-C1 | Boutique : 5 packs, pignons et prix en euros | e2e/p20-c1-c8-boutique.test.ts ; affichage : contrôle sur iPhone |
| P20-C2 | Premier Bidon : 2 000 pignons crédités | e2e/p20-c1-c8-boutique.test.ts (faux RevenueCat) |
| P20-C3 | Deuxième Bidon : 1 000 pignons crédités | e2e/p20-c1-c8-boutique.test.ts (faux RevenueCat) |
| P20-C4 | Achat annulé : message clair, solde inchangé | e2e/p20-c1-c8-boutique.test.ts (rien crédité) ; message et fenêtre du store : contrôle sur iPhone (development build, sandbox) |
| P20-C5 | Échec côté store : erreur, rien crédité ni débité | e2e/p20-c1-c8-boutique.test.ts (RevenueCat en panne) |
| P20-C6 | Pignons insuffisants : combien il manque, comment en gagner, lien vers les packs | e2e/p20-c1-c8-boutique.test.ts (montant manquant) ; texte et lien : contrôle sur iPhone |
| P20-C7 | Mineur sous contrôle parental : demande d'autorisation du store | e2e/p20-c1-c8-boutique.test.ts (achat en attente, rien crédité) ; demande du store : contrôle sur iPhone (Ask to Buy en sandbox) |
| P20-C8 | Réinstallation et restauration : solde intact | e2e/p20-c1-c8-boutique.test.ts |
| Invariants P20 | Un reçu crédité une fois ; bonus du premier achat une fois par compte | e2e/p20-c1-c8-boutique.test.ts ; clé primaire de `achats` et `crediter_achat` (migration 20261211090000) |
| Invariants P7 | Même zone et même heure, même météo ; constatée = prévue | tests/meteo.test.ts, e2e/p7-c2-c6-prevision.test.ts |
| P21-C1 | Niveau 1 : vélo disponible, autres emplacements verrouillés avec leur niveau | e2e/p21-c1-c6-garage.test.ts ; écran : contrôle sur iPhone |
| P21-C2 | Vélo niveau 1 pour 1 500 pignons : équipé, vitesse augmentée | e2e/p21-c1-c6-garage.test.ts (même instant, même endroit) |
| P21-C3 | Objet ouvert : bonus apporté et bonus restant avant le plafond | e2e/p21-c1-c6-garage.test.ts (vue /garage) ; écran : contrôle sur iPhone |
| P21-C4 | Au plafond, un objet de plus ne dépasse pas +5 % / −5 % | e2e/p21-c1-c6-garage.test.ts |
| P21-C5 | Avant le lever du jour : vitesse réduite sans éclairage, normale avec | e2e/p21-c1-c6-garage.test.ts |
| P21-C6 | Niveau 5 : éclairage déverrouillé ; niveau 10 : roues et casque | e2e/p21-c1-c6-garage.test.ts |
| Invariant P21 | Bonus d'équipement jamais au-delà de +5 % de vitesse et −5 % de consommation | e2e/p21-c1-c6-garage.test.ts ; moteur : `bonusVitesseEquipement`, `baisseConsoEquipement` |
| P22-C1 | Maillot touché : aperçu du cycliste avec ce maillot avant l'achat | e2e/p22-c1-c4-cosmetiques.test.ts (aperçu calculé par le serveur, rien débité) ; écran : contrôle sur iPhone |
| P22-C2 | Maillot acheté et équipé : le cycliste le porte sur la carte | e2e/p22-c1-c4-cosmetiques.test.ts (apparence de GET /etat) ; carte : contrôle sur iPhone |
| P22-C3 | Un ami voit le nouveau maillot sur la carte | e2e/p22-c1-c4-cosmetiques.test.ts (GET /connus) |
| P22-C4 | Cosmétique équipé : vitesse et consommation inchangées | e2e/p22-c1-c4-cosmetiques.test.ts (vitesse, énergie, arrivée prévue, bonus) |
| Invariant P22 | Aucun cosmétique ne modifie une stat de jeu | tests/moteur.test.ts (même course sur 30 h avec et sans cosmétiques) ; e2e/p22-c1-c4-cosmetiques.test.ts |
| P23-C1 | Ravito auto 24 h : 300 pignons débités et date de fin | e2e/p23-c1-c6-options.test.ts ; écran Ravito : contrôle sur iPhone |
| P23-C2 | Ravito auto avec des gels : le coureur mange seul avant la fringale | e2e/p23-c1-c6-options.test.ts ; tests/moteur.test.ts (gels seulement) |
| P23-C3 | Ravito auto sans aliment : fringale et notification « musette vide » | e2e/p23-c1-c6-options.test.ts (faux push) ; tests/moteur.test.ts |
| P23-C4 | Stats avancées : graphiques et historique ; pas débité une seconde fois | e2e/p23-c1-c6-options.test.ts (GET /stats) ; graphiques : contrôle sur iPhone |
| P23-C5 | Export d'une étape : fichier de trace téléchargeable | e2e/p23-c1-c6-options.test.ts (GPX, en-têtes de téléchargement) ; enregistrement sur le téléphone : contrôle sur iPhone |
| P23-C6 | Partage d'une étape : feuille de partage avec un visuel | e2e/p23-c1-c6-options.test.ts (données du visuel) ; feuille de partage : contrôle sur iPhone (development build) |
| Invariant P23 | Le ravito auto ne dépasse jamais la capacité de l'estomac | tests/moteur.test.ts (48 h, trois musettes) |
| P24-C1 | Unités en miles : distances et vitesses en miles | e2e/p24-c1-c4-compte.test.ts (réglage enregistré sur le compte) ; affichage : contrôle sur iPhone |
| P24-C2 | Nouveau téléphone : même coureur, même position, même solde | e2e/p24-c1-c4-compte.test.ts (vraie session anonyme puis code vérifié par Supabase Auth) |
| P24-C3 | Suppression demandée : confirmation, plus de connexion, absent des classements et de la carte | e2e/p24-c1-c4-compte.test.ts (classement monde, connus, amis, autre téléphone déconnecté, effacement à 7 jours) |
| P24-C4 | Suppression annulée : compte intact | e2e/p24-c1-c4-compte.test.ts (position, solde, classement) |
| P25-C1 | Supabase local prêt : migrations appliquées, communes importées | `npm run e2e:base` (sortie « ✓ Base locale prête », 34 836 communes) |
| P25-C2 | Suite E2E verte contre la base locale | `npm run e2e` (127/127, 9 décembre 2026) |
| P25-C3 | Aucun transfert sortant sur le projet en ligne pendant un lancement | garde-fou de `e2e/aides.ts` (URL locale obligatoire) ; page Usage du projet en ligne : contrôle à la main |
| P25-C4 | Sans Supabase local : message clair, rien ne touche le projet en ligne | contrôlé : URL en ligne refusée, base locale arrêtée signalée (9 décembre 2026) |
| P26-C1 | Démarrage au logo puis carte et panneau, thème sombre | contrôle sur iPhone (development build) |
| P26-C2 | 4 onglets ; Réglages depuis le Profil | contrôle sur iPhone |
| P26-C3 | Panneau : statut, vitesse, énergie, estomac, profil avec position | contrôle sur iPhone |
| P26-C4 | Manger, Ravito, Nuit sans quitter la carte | contrôle sur iPhone ; actions serveur déjà couvertes (P3, P8) |
| P26-C5 | Jauge turquoise / ambre sous 30 % / corail en fringale | tests/theme.test.ts (règle, invariant et contrastes 4,5:1) |
| P26-C6 | Sans étape : appel à choisir sa prochaine étape | contrôle sur iPhone |
| P27-C1 | France entière : carte sombre aux couleurs de l'app | tests/carte.test.ts (style valide pour MapLibre, fond nuit, pas de photo en vue large) ; rendu sur iPhone |
| P27-C2 | Zoom sur le coureur : photo aérienne IGN, noms lisibles | tests/carte.test.ts (fondu 11,5 → 13, source IGN, noms au-dessus du voile) ; rendu sur iPhone |
| P27-C3 | Parcouru en trait plein, à venir en pointillés | tests/carte.test.ts (les deux traces se rejoignent au coureur et couvrent toute l'étape) |
| P27-C4 | Couleur de trace achetée sur la partie parcourue | e2e/p22-c1-c4-cosmetiques.test.ts (apparence.trace servie) ; rendu sur iPhone |
| P27-C5 | Sans réseau : carte déjà chargée et bandeau hors ligne | tests/hors-ligne.test.ts (bandeau) ; cache des tuiles : contrôle sur iPhone |
| P28-C1 | Cycliste orienté selon la route, qui pédale | tests/coureur-carte.test.ts (cap du segment, rotation selon la carte, pédalage) ; rendu sur iPhone |
| P28-C2 | Pause ou repos : pied à terre | tests/coureur-carte.test.ts (aspect par statut) |
| P28-C3 | Nuit : sous une tente | tests/coureur-carte.test.ts (aspect par statut) |
| P28-C4 | Fringale : halo corail | tests/coureur-carte.test.ts (aspect par statut) |
| P28-C5 | Nouveau maillot ou casque : nouvelles couleurs | e2e/p22-c1-c4-cosmetiques.test.ts (apparence servie) ; rendu sur iPhone |
| P28-C6 | « Réduire les animations » : immobile, toujours orienté | tests/coureur-carte.test.ts (pas de pédalage, cap inchangé) ; réglage système à essayer sur iPhone |
| P29-C1 | Bascule « Coureur » : coureur de dos, même panneau | contrôle sur iPhone (rendu statique vérifié hors app) |
| P29-C2 | Montée : lacets et montagne ; plat : champs | tests/scene.test.ts (terrain selon la pente devant le coureur) |
| P29-C3 | Panneau du col avec nom et altitude à l'approche du sommet | tests/scene.test.ts (1 500 m avant, 200 m après) |
| P29-C4 | Ciel selon l'heure locale du coureur | tests/scene.test.ts (aube, jour, crépuscule, nuit ; décalage horaire) |
| P29-C5 | Pluie, neige et vent de face visibles | tests/scene.test.ts (vent de face, de dos, de travers, seuil 20 km/h) |
| P29-C6 | Coureur qui dort : tente sous un ciel de nuit | tests/scene.test.ts |
| P29-C7 | « Réduire les animations » : scène fixe, mise à jour chaque minute | tests/scene.test.ts (rien ne défile à l'arrêt) ; scène figée sur la minute dans l'app : contrôle sur iPhone |
| P30-C1 | Col franchi pendant qu'on regarde : le panneau du col passe | tests/celebrations.test.ts (col nouveau célébré avec son nom) ; animation : contrôle sur iPhone |
| P30-C2 | Nouvelle ville ou badge : courte célébration avec son nom | tests/celebrations.test.ts (ville, badge, montée en ligue ; pas pour un défi ni une ligue où l'on reste) |
| P30-C3 | Retour après plusieurs cols : une seule célébration récapitulative | tests/celebrations.test.ts (récap avec compte et pignons ; premier lancement sans fête) |
| P30-C4 | « Réduire les animations » : simple fondu | contrôle sur iPhone (réglage système) |

Couverture : 188/193 parcours (phases 1 à 30 ; phase 31 pas encore commencée) : 171 par tests automatiques ; P26-C1 à C4 et C6, P27-C4 et C5, P28-C1 et C5, P29-C1, P30-C1 et C4 à contrôler sur iPhone ; P25-C1 et P25-C4 par la commande de préparation ; P2-C9, P9-C2, P9-C3 et P10-C5 contrôlés à la main sur simulateur iPhone (6 décembre 2026).

## Parcours

Voir docs/PLAN.md.

## Checklist déclenchée par le diff

- Diff dans `moteur/` ou `config/parametres.json` : relancer `npm run simule` et comparer la synthèse avec la précédente ; tout changement de verdict doit être voulu.

### C-1 : un élément d'écran plein ne doit pas passer sous le panneau du bas ou la bande du haut
- **Déclencheur** : diff dans une vue en plein écran derrière le panneau de la carte (`app/src/VueCoureur.tsx`, `app/src/scene.ts`, `app/src/Celebration.tsx`, la carte de `app/App.tsx`), ou dans la hauteur du panneau ou du bandeau.
- **Vérification** : composer l'écran d'un iPhone (390 × 844 pt) avec le panneau replié (≈ 340 pt) et déplié (≈ 530 pt) et la bande du haut (≈ 110 pt) par-dessus ; le coureur (ou l'élément) doit rester entier et visible. Les tests de `tests/scene.test.ts` (cadrage) couvrent la vue coureur.
- **Origine** : phase 29, coureur de la vue coureur caché par le panneau du bas, vu sur iPhone par le porteur (17 décembre 2026) ; un aperçu sans le panneau l'avait laissé passer.

## Tests retirés

Aucun.

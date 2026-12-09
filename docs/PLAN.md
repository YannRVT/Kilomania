# Plan : Kilomania — lancement v1.0 France

> PRD source : `docs/PRD.md` (référence détaillée : `Kilomania — Game Design Document.md`)

## Décisions architecturales

Décisions durables qui s'appliquent à toutes les phases :

- **Autorité serveur** : l'app n'envoie que des intentions (choisir une étape, mettre en file, changer d'itinéraire, manger, mettre en pause, reprendre, régler le coucher, réveiller). Le serveur vérifie, calcule et renvoie l'état du coureur et une **chronologie** d'environ 6 h (heure, position, énergie, vitesse, statut) que l'app anime. L'app ne contient aucune formule de jeu. L'horloge de référence est celle du serveur.
- **Simulation paresseuse** : l'état est avancé jusqu'à « maintenant » seulement à la demande (ouverture, action, classement, notification). Aucune boucle par joueur.
- **Moteur unique** : un seul moteur de jeu en TypeScript, utilisé par le simulateur d'équilibrage et par les fonctions serveur. Déterministe : même état de départ + même graine météo = même chronologie.
- **Stack** : app React Native avec Expo (Android, iOS), en TypeScript, avec carte MapLibre ; Supabase (auth, Postgres + PostGIS) et un serveur de jeu Node en TypeScript ; routeur vélo auto-hébergé (GraphHopper par défaut) ; RevenueCat pour les achats ; service push d'Expo pour les notifications.
  - *Pourquoi Expo plutôt que Flutter (2 décembre 2026)* : une seule langue, TypeScript, pour l'app, le moteur et les fonctions serveur (types de l'état et de la chronologie partagés) ; test sur iPhone sans passer par l'App Store pendant le développement. L'app ne contient toujours aucune formule de jeu : elle n'importe que les types du moteur.
  - *Push Expo plutôt que Firebase Cloud Messaging en direct (5 décembre 2026)* : le serveur poste à l'API push d'Expo, qui passe par FCM sur Android et par APNs sur iPhone. Un seul format de jeton pour les deux plateformes, sans compte de service Firebase sur le serveur ; il faut un projet EAS (identifiant dans `EXPO_PUBLIC_EAS_PROJECT_ID`).
  - MapLibre et RevenueCat sont des modules natifs, absents d'Expo Go : à partir de la phase 2, on teste avec un *development build* (voir le README, « Tester sur iPhone »).
  - *Serveur de jeu en Node plutôt qu'en fonctions Supabase (3 décembre 2026)* : un serveur HTTP TypeScript (`serveur/`) qui importe `moteur/` tel quel ; Supabase garde l'auth et la base (Postgres + PostGIS). Raison : le routeur GraphHopper est auto-hébergé, et des fonctions hébergées chez Supabase ne joignent pas un routeur local. En production, serveur et routeur se déploient ensemble sur la même machine.
  - *Altitude par la BD ALTI 25 m stockée sur le serveur (4 décembre 2026, remplace l'API altimétrie de l'IGN retenue le 3 décembre)* : dalles importées une fois (`npm run import-altitudes`, départements couverts par le routeur) et lues localement à la création de l'aperçu, un point tous les 100 m ; pentes, D+ et côtes calculés par nous et figés avec l'étape. Raison : l'API refuse au-delà de 5 requêtes par seconde et par adresse IP, et ses pannes passagères bloquaient la consultation d'étapes dès que plusieurs joueurs jouent en même temps. Le serveur ne dépend plus d'aucun service en ligne pour l'altitude.
- **Frontières des services tiers** :
  - le routeur fournit uniquement la forme du tracé ;
  - l'altitude, les pentes, le D+ et les catégories de cols viennent de notre traitement (BD ALTI 25 m, segments de 100 m), figés en base ;
  - les achats ne sont crédités qu'après vérification du reçu ;
  - le push est programmé par le serveur à partir de la chronologie.
- **Modèles clés** : `Joueur`, `Coureur`, `EtatCoureur` (position sur l'itinéraire, énergie, estomac, statut : roule / fringale / pause / repos / nuit, horodatage), `Etape`, `Itineraire` (segments de 100 m avec altitude et pente), `Chronologie`, `Ville`, `Col` (catégorie figée), `ZoneMeteo`, `Front`, `Badge`, `TransactionPignons` (journal de toutes les entrées et sorties), `Amitie`, `GroupeLigue`, `Achat`, `Equipement`, `Cosmetique`.
- **Statuts du coureur** : `roule`, `fringale`, `pause`, `repos` (arrivé sans étape), `nuit`, `ferry`.
- **Données géographiques** : villes et cols de France métropolitaine importés une fois, mise à jour mensuelle ; liste des lieux mythiques saisie à la main.
- **Comptes** : authentification Supabase ; pseudo obligatoire ; tranche d'âge stockée (moins de 15 ans = compte « jeune »).
- **Environnements Supabase (9 décembre 2026)** : les tests de bout en bout tournent sur une base Supabase locale (Docker, `supabase start`), migrations comprises ; le projet en ligne ne sert qu'à l'app. Raison : une suite complète relit des itinéraires de 200 Ko des milliers de fois, et 6 lancements ont épuisé les 5 Go de transfert du plan gratuit. Une migration s'essaie en local avant d'être poussée en ligne.
- **Design (9 décembre 2026)** : `docs/DESIGN.md` est la référence visuelle des phases 26 à 31 (thème sombre unique, turquoise réservé au coureur, Barlow Condensed et DM Sans, carte sombre puis photo aérienne IGN, vue coureur en aplats). Les règles qui décident d'un rendu (aspect du coureur, décor, ciel, seuil de zoom) sont des fonctions pures testées automatiquement ; le rendu lui-même est contrôlé sur iPhone.

---

## Phase 1 : Moteur de simulation et rapport d'équilibrage

**User stories** : aucune directement (critères de succès « Équilibre du jeu » du PRD)

### Ce qu'on livre

Le moteur de jeu (vitesse, énergie, estomac, fringale, nuit calquée, XP, niveaux, pignons, cols, villes) et le générateur de fronts météo, pilotés par une commande qui rejoue 30 jours de jeu pour quatre profils : passif, actif, acheteur, joueur météo. La commande sort un tableau jour par jour (km, D+, pignons gagnés et dépensés, niveau) et une synthèse des critères d'équilibre. Les paramètres (pignons par km, seuils de fringale, récupérations) sont réglables sans toucher au code du moteur.

### Critères d'acceptation

- [x] **P1-C1** : Le développeur lance la commande de simulation, il voit un tableau de 30 jours par profil avec km, D+, pignons gagnés, pignons dépensés et niveau.
- [x] **P1-C2** : Le développeur lance la commande, il voit une synthèse qui indique pour chaque critère d'équilibre du PRD (premier équipement, plafond d'équipement, écart acheteur, écart joueur météo) la valeur obtenue et « OK » ou « HORS CIBLE ».
- [x] **P1-C3** : Le développeur lance deux fois la commande avec la même graine, il voit deux sorties identiques.
- [x] **P1-C4** : Le développeur change la graine, il voit une météo différente et des km différents pour le joueur météo.
- [x] **P1-C5** : Le développeur modifie un paramètre (par exemple 10 pignons par km), il voit les résultats changer sans modification du moteur.
- [x] **P1-C6** : Le développeur simule un coureur niveau 50 équipé au maximum, en forme et vent de dos sur le plat, il voit une vitesse qui ne dépasse jamais 52 km/h.
- [x] **P1-C7** : Le développeur simule le profil passif, il voit le coureur passer en fringale à 0 % et repartir seul à 30 %.

### Invariants

- L'énergie reste toujours entre 0 et 100 %.
- L'estomac reste toujours entre 0 et 50 points.
- L'énergie apportée par le ravito ne dépasse jamais environ 120 % par 24 h.
- La vitesse sur le plat ne dépasse jamais 52 km/h, et 55 km/h en descente.
- Déterminisme : même état de départ et même graine donnent la même chronologie.
- Découpage : avancer de t0 à t2 donne le même état qu'avancer de t0 à t1 puis de t1 à t2.
- Le solde de pignons est toujours égal à la somme des transactions.
- Pendant la nuit, le coureur ne roule pas et ne mange pas.

## Bloquée par

Aucune — démarrable immédiatement.

---

## Phase 2 : Premier trajet de bout en bout

**User stories** : US-3, US-6, US-7, US-8, US-16, US-17, US-19

### Ce qu'on livre

Le chemin le plus étroit qui traverse tout : un joueur crée un compte minimal avec un pseudo, son coureur apparaît à Paris (point zéro devant Notre-Dame), il voit les villes entre 5 et 150 km, consulte une étape (distance, D+, profil d'altitude, cols, durée estimée), la valide, et voit son coureur avancer en direct sur la carte avec sa trace. Le serveur calcule l'itinéraire sur les vraies routes, l'altitude via notre traitement, et renvoie une chronologie que l'app anime. Pas encore d'énergie (énergie fixe), de météo ni de file.

### Critères d'acceptation

- [x] **P2-C1** : Un nouveau joueur saisit un pseudo, il voit son coureur sur la carte au point zéro devant Notre-Dame.
- [x] **P2-C2** : Un joueur saisit un pseudo déjà pris, il voit un message qui lui demande d'en choisir un autre.
- [x] **P2-C3** : Un joueur ouvre le choix d'étape, il voit uniquement des villes situées entre 5 et 150 km.
- [x] **P2-C4** : Un joueur touche une ville, il voit la distance, le D+, le profil d'altitude, la liste des cols et la durée estimée avant de valider.
- [x] **P2-C5** : Un joueur valide une étape, il voit son coureur avancer sur la carte le long de vraies routes, avec sa vitesse et l'heure d'arrivée prévue.
- [x] **P2-C6** : Un joueur ferme l'app 1 h puis la rouvre, il voit son coureur plus loin, à la position prévue par la chronologie, et la trace parcourue.
- [x] **P2-C7** : Le coureur atteint la ville d'arrivée, le joueur voit le coureur arrêté sur la ville.
- [x] **P2-C8** : Un joueur choisit une destination inaccessible à vélo, il voit un message d'erreur et aucune étape n'est créée.
- [x] **P2-C9** : Un joueur valide l'étape et ouvre l'écran Carte, il voit toutes les actions de la session accessibles sans changer d'onglet.

### Invariants

- La position du coureur est toujours sur le tracé de son étape.
- La distance affichée avant validation est égale à la distance parcourue à l'arrivée.

## Bloquée par

- Phase 1

---

## Phase 3 : Énergie, fringale, estomac, gel et barre

**User stories** : US-20, US-21, US-22, US-23, US-25, US-26, US-64

### Ce qu'on livre

L'énergie se vide avec la distance et le dénivelé, la vitesse baisse sous 50 % et sous 20 %, la fringale arrête le coureur à 0 % et il repart seul à 30 %. Le joueur achète des gels et des barres en pignons dans l'écran Ravito, les donne à son coureur depuis la Carte, et voit l'estomac se remplir puis se digérer. Un solde de pignons de départ permet de tester.

### Critères d'acceptation

- [x] **P3-C1** : Un joueur regarde la Carte, il voit les jauges d'énergie et d'estomac de son coureur.
- [x] **P3-C2** : Un joueur donne un gel, il voit l'énergie monter de 25 % immédiatement et l'estomac de 25 points.
- [x] **P3-C3** : Un joueur donne une barre, il voit l'énergie monter progressivement jusqu'à +15 % en 2 h et l'estomac de 15 points.
- [x] **P3-C4** : Un joueur tente de manger avec l'estomac trop plein, il voit un refus avec le temps d'attente avant de pouvoir manger.
- [x] **P3-C5** : Un coureur atteint 0 % d'énergie, le joueur voit le statut « fringale » et le coureur arrêté sur la carte.
- [x] **P3-C6** : Un coureur en fringale atteint 30 % sans intervention, le joueur voit le coureur repartir seul.
- [x] **P3-C7** : Un joueur donne un gel pendant une fringale, il voit le coureur repartir immédiatement.
- [x] **P3-C8** : Un joueur achète un gel dans l'écran Ravito, il voit son stock augmenter de 1 et ses pignons baisser de 200.
- [x] **P3-C9** : Un joueur sans pignons suffisants tente un achat de ravito, il voit combien il lui en manque.
- [x] **P3-C10** : Un joueur passe sous 50 % d'énergie, il voit la vitesse de son coureur baisser.

### Invariants

- L'énergie reste entre 0 et 100 % ; l'estomac entre 0 et 50.
- Un aliment n'est jamais consommé sans être retiré du stock.
- Un aliment refusé (estomac plein) n'est pas retiré du stock.

## Bloquée par

- Phase 2

---

## Phase 4 : Nuit calquée, pause et réveil anticipé

**User stories** : US-27, US-28, US-29, US-30

### Ce qu'on livre

Le joueur règle son heure de coucher (20 h à 2 h, 8 h fixes, défaut 23 h). Le coureur s'endort et se réveille automatiquement, récupère pendant la nuit et obtient le bonus de forme après au moins 7 h. Le joueur peut réveiller son coureur plus tôt et le mettre en pause en journée.

### Critères d'acceptation

- [x] **P4-C1** : Un nouveau joueur ouvre l'écran Nuit, il voit le coucher réglé à 23 h et le réveil à 7 h.
- [x] **P4-C2** : Un joueur choisit un coucher à 21 h, il voit le réveil prévu à 5 h et la mention « appliqué à partir de la nuit suivante ».
- [x] **P4-C3** : Un joueur tente de régler un coucher hors de la plage 20 h – 2 h, il ne peut pas le sélectionner.
- [x] **P4-C4** : Un joueur tente un deuxième changement d'heure le même jour, il voit un message indiquant quand il pourra le refaire.
- [x] **P4-C5** : L'heure de coucher arrive, le joueur voit son coureur au statut « nuit », arrêté.
- [x] **P4-C6** : Le coureur se réveille après 8 h de nuit commencée à 0 %, le joueur voit l'énergie à 100 % et le bonus de forme affiché.
- [x] **P4-C7** : Un joueur réveille son coureur après 5 h de nuit, il voit le coureur repartir sans bonus de forme.
- [x] **P4-C8** : Un joueur tente de donner un gel pendant la nuit, il voit un refus.
- [x] **P4-C9** : Un joueur met son coureur en pause, il voit le coureur arrêté et l'énergie remonter lentement ; il appuie sur « reprendre », le coureur repart.
- [x] **P4-C10** : Le joueur change le fuseau horaire de son téléphone, il voit l'heure de coucher suivre l'heure locale.

### Invariants

- Une nuit dure toujours au plus 8 h.
- Aucun gain de km pendant la nuit ou la pause.

## Bloquée par

- Phase 3

---

## Phase 5 : File d'étapes et changements d'itinéraire

**User stories** : US-9, US-10, US-11, US-12, US-13

### Ce qu'on livre

Le joueur choisit entre « le plus court » et « le plus montagneux » quand les deux existent, met jusqu'à 3 étapes en file, modifie gratuitement l'étape en cours ou la file (un changement toutes les 10 minutes). À l'arrivée sans étape suivante, le coureur passe au repos.

### Critères d'acceptation

- [x] **P5-C1** : Un joueur consulte une étape qui a deux variantes, il voit « le plus court » et « le plus montagneux » avec leurs distances et D+ respectifs.
- [x] **P5-C2** : Un joueur ajoute 3 étapes en file, il voit les 3 étapes listées dans l'ordre et enchaînées sur la carte.
- [x] **P5-C3** : Un joueur tente d'ajouter une 4e étape, il voit un message indiquant la limite de 3.
- [x] **P5-C4** : Un joueur change l'étape en cours, il voit le coureur suivre le nouvel itinéraire depuis sa position actuelle, sans perte de pignons.
- [x] **P5-C5** : Un joueur tente un nouveau changement moins de 10 minutes après le précédent, il voit le temps restant avant le prochain changement possible.
- [x] **P5-C6** : Un coureur arrive sans étape suivante, le joueur voit le statut « repos » et l'énergie remonter lentement.
- [x] **P5-C7** : Un joueur supprime une étape de la file, il voit la file mise à jour et la carte redessinée.

### Invariants

- La file contient au plus 3 étapes (hors profil Aventurier).
- Chaque étape de la file commence là où finit la précédente.

## Bloquée par

- Phase 2

---

## Phase 6 : Cols, villes, XP, niveaux et pignons

**User stories** : US-35, US-36, US-41, US-46

### Ce qu'on livre

En roulant, le coureur gagne des pignons (km, D+, cols, nouvelles villes) et de l'XP (km, D+, sommeil), monte de niveau jusqu'à 50 et roule plus vite. Les gains réduits sont appliqués (col déjà passé à 25 %, ville déjà visitée à 0, D+ plafonné à 3 montées d'un même col par jour). L'écran Profil montre niveau, XP, km et D+ totaux et l'historique des étapes.

### Critères d'acceptation

- [x] **P6-C1** : Un coureur atteint une ville pour la première fois, le joueur voit +20 pignons ; à la deuxième visite, aucun gain de ville.
- [x] **P6-C2** : Un coureur franchit un col pour la première fois, le joueur voit le gain plein tarif de sa catégorie ; à un passage suivant, 25 % de ce gain.
- [x] **P6-C3** : Un coureur monte un même col une 4e fois dans la journée, le joueur voit qu'aucun pignon de D+ n'est ajouté pour cette montée, alors que les km et l'XP le sont.
- [x] **P6-C4** : Un coureur dépasse le seuil d'XP d'un niveau, le joueur voit le nouveau niveau et la vitesse sur le plat augmentée.
- [x] **P6-C5** : Un joueur ouvre son Profil, il voit niveau, XP, km et D+ totaux et la liste de ses étapes passées.
- [x] **P6-C6** : Un nouveau joueur ouvre son Profil, il voit un historique vide avec une invitation à choisir sa première étape.
- [x] **P6-C7** : Un coureur niveau 50 gagne de l'XP, le joueur voit le niveau rester à 50.

### Invariants

- Le niveau ne diminue jamais et ne dépasse jamais 50.
- L'XP totale ne diminue jamais.
- Chaque gain de pignons correspond à une transaction enregistrée.

## Bloquée par

- Phase 3

---

## Phase 7 : Météo de base

**User stories** : US-15, US-31

### Ce qu'on livre

La météo générée (fronts, vent, pluie, chaleur, neige en altitude) agit sur la vitesse et la consommation. Le joueur voit une icône météo sur la Carte et la prévision exacte à 6 h sur l'écran d'étape. Un col fermé par la neige est signalé avant la validation de l'étape.

### Critères d'acceptation

- [x] **P7-C1** : Un joueur regarde la Carte, il voit une icône indiquant la météo actuelle à la position du coureur (vent et direction, pluie, température).
- [x] **P7-C2** : Un joueur consulte une étape, il voit la prévision heure par heure sur les 6 prochaines heures le long de l'itinéraire.
- [x] **P7-C3** : Un coureur roule vent de face, le joueur voit une vitesse plus faible qu'au même endroit sans vent.
- [x] **P7-C4** : Un joueur consulte une étape qui passe par un col fermé par la neige, il voit un avertissement avant de valider.
- [x] **P7-C5** : Deux joueurs sont dans la même zone à la même heure, ils voient la même météo.
- [x] **P7-C6** : Le joueur compare la prévision à 6 h et la météo constatée 6 h plus tard, il voit les mêmes conditions.

### Invariants

- Même zone et même heure donnent la même météo pour tous les joueurs.
- La météo constatée est toujours égale à la prévision exacte à 6 h.

## Bloquée par

- Phase 1
- Phase 2

---

## Phase 8 : Notifications push

**User stories** : US-24, US-59, US-60, US-61, US-62, US-63

### Ce qu'on livre

Le serveur programme les notifications à partir de la chronologie, avec trois niveaux de priorité (agir, fierté, information), un plafond de 6 notifications de fierté par jour, un résumé des petits événements, le silence pendant la nuit du joueur et un anti-spam d'1 h par type. Chaque type est désactivable.

### Critères d'acceptation

- [x] **P8-C1** : Le coureur passe sous 30 % d'énergie, le joueur reçoit une notification « énergie basse ».
- [x] **P8-C2** : Le coureur tombe en fringale, le joueur reçoit une notification, même s'il en a déjà reçu 6 de fierté dans la journée.
- [x] **P8-C3** : Le coureur arrive sans étape suivante, le joueur reçoit une notification.
- [x] **P8-C4** : Le coureur franchit un col HC, le joueur reçoit une notification de fierté ; au-delà de 6 dans la journée, il n'en reçoit plus.
- [x] **P8-C5** : Le coureur passe 3 cols mineurs et 2 villes, le joueur reçoit un seul résumé (« 3 cols et 2 villes depuis… »).
- [x] **P8-C6** : Un événement survient pendant la nuit du joueur, il ne reçoit rien la nuit et voit un résumé au réveil.
- [x] **P8-C7** : Deux événements du même type surviennent à 20 minutes d'écart, le joueur ne reçoit qu'une notification.
- [x] **P8-C8** : Un joueur désactive les notifications de col, il n'en reçoit plus.
- [x] **P8-C9** : Le joueur mange un gel avant le passage sous 30 %, il ne reçoit pas la notification « énergie basse » prévue.

### Invariants

- Aucune notification n'est envoyée pendant la nuit du joueur.
- Au plus 6 notifications de fierté par jour.

## Bloquée par

- Phase 3
- Phase 4
- Phase 7

---

## Phase 9 : Inscription complète et comptes « jeune »

**User stories** : US-1, US-2, US-4, US-5

### Ce qu'on livre

Le parcours d'inscription complet : choix homme ou femme, prénom, maillot et vélo de départ, tranche d'âge, tutoriel de 3 écrans. Les moins de 15 ans ont un compte « jeune » et leurs parents reçoivent une demande de consentement par e-mail.

### Critères d'acceptation

- [x] **P9-C1** : Un nouveau joueur choisit homme ou femme, prénom, maillot et vélo, il voit son coureur avec ces choix sur la carte.
- [x] **P9-C2** : Un nouveau joueur termine l'inscription, il voit un tutoriel de 3 écrans, puis le choix de sa première étape.
- [x] **P9-C3** : Un joueur passe le tutoriel, il arrive directement sur le choix de sa première étape.
- [x] **P9-C4** : Un joueur de 15 ans ou plus s'inscrit, il obtient un compte normal.
- [x] **P9-C5** : Un joueur de moins de 15 ans s'inscrit et saisit l'e-mail d'un parent, le parent reçoit un e-mail de demande de consentement.
- [x] **P9-C6** : Le parent valide le consentement, le joueur voit son compte « jeune » actif.
- [x] **P9-C7** : Un coureur homme et une coureuse femme de même niveau roulent sur le même itinéraire, les joueurs voient la même vitesse.

### Invariants

- Les stats ne dépendent jamais du choix homme ou femme.

## Bloquée par

- Phase 2

---

## Phase 10 : Peloton anonyme et suivi sans réseau

**User stories** : US-18, US-55 (cyclistes anonymes), US-56

### Ce qu'on livre

La carte montre jusqu'à 30 autres cyclistes anonymes dans la zone visible, qui avancent selon leur propre chronologie. Toucher un cycliste affiche son niveau, son étape en cours et ses badges récents. Sans réseau, l'app continue d'animer le coureur du joueur à partir de la dernière chronologie reçue.

### Critères d'acceptation

- [x] **P10-C1** : Un joueur regarde la carte dans une zone où roulent d'autres joueurs, il voit au plus 30 points anonymes qui avancent.
- [x] **P10-C2** : Un joueur touche un cycliste anonyme, il voit son niveau, son étape en cours et ses badges récents, sans pseudo.
- [x] **P10-C3** : Un joueur regarde une zone sans autre joueur, il ne voit aucun autre cycliste et aucun message d'erreur.
- [x] **P10-C4** : Un joueur coupe le réseau, il voit son coureur continuer d'avancer pendant plusieurs heures.
- [x] **P10-C5** : Un joueur sans réseau tente une action (manger, changer d'étape), il voit un message indiquant que le réseau est nécessaire.
- [x] **P10-C6** : Un joueur sans réseau dépasse la fin de la chronologie reçue, il voit un message invitant à se reconnecter.

## Bloquée par

- Phase 2

---

## Phase 11 : Badges et carte palmarès

**User stories** : US-38, US-39, US-40, US-42

### Ce qu'on livre

Les familles de badges (cols, régions, massifs, lieux mythiques, paliers de km et de D+, spéciaux dont Everesting) se débloquent en roulant et rapportent des pignons. L'écran Palmarès montre la carte de France qui se colore au fil des visites, les collections et le prochain badge.

### Critères d'acceptation

- [x] **P11-C1** : Un coureur franchit un col catégorisé pour la première fois, le joueur voit le badge de ce col débloqué et les pignons associés.
- [x] **P11-C2** : Un coureur atteint 100 km cumulés, le joueur voit le badge de palier 100 km.
- [x] **P11-C3** : Un joueur ouvre le Palmarès, il voit la carte de France avec les régions traversées colorées.
- [x] **P11-C4** : Un joueur ouvre le Palmarès, il voit son prochain badge et sa progression.
- [x] **P11-C5** : Un nouveau joueur ouvre le Palmarès, il voit une carte vierge et la liste des premiers badges à viser.
- [x] **P11-C6** : Un coureur cumule 8 849 m de D+ sur un même col en 48 h, le joueur voit le badge Everesting.
- [x] **P11-C7** : Un coureur repasse un col déjà badgé, le joueur ne reçoit pas le badge une deuxième fois.

### Invariants

- Un badge n'est débloqué qu'une fois par joueur.

## Bloquée par

- Phase 6

---

## Phase 12 : Première semaine et défis quotidiens

**User stories** : US-43, US-44, US-45

### Ce qu'on livre

Les objectifs proches de Paris (Champs-Élysées, côtes de la vallée de Chevreuse), le choix d'une première grande direction (Roubaix, Normandie, Morvan) et 3 défis quotidiens par jour, adaptés au niveau 1 pendant les 7 premiers jours.

### Critères d'acceptation

- [x] **P12-C1** : Un nouveau joueur ouvre le choix d'étape, il voit les Champs-Élysées et la vallée de Chevreuse mis en avant.
- [x] **P12-C2** : Un joueur entre le jour 2 et le jour 4, il voit la proposition de trois directions : Roubaix, Normandie et Morvan, avec leurs distances.
- [x] **P12-C3** : Un joueur ignore la proposition, il peut choisir librement une autre étape.
- [x] **P12-C4** : Un joueur ouvre l'app un nouveau jour, il voit 3 défis quotidiens.
- [x] **P12-C5** : Un joueur réussit un défi, il voit le défi marqué comme réussi et les pignons ajoutés.
- [x] **P12-C6** : Un défi n'est pas réussi à minuit, le joueur le voit remplacé par de nouveaux défis le lendemain.

## Bloquée par

- Phase 11

---

> **Jalon : test fermé v0.1** (phases 1 à 12), avec 20 à 50 amis.

---

## Phase 13 : Amis, fil d'activité

**User stories** : US-48, US-49, US-50

### Ce qu'on livre

Chaque joueur a un code ami et un lien de partage. L'ajout d'un ami passe par l'un ou l'autre, sans import des contacts. Un fil d'activité montre les exploits des amis.

### Critères d'acceptation

- [x] **P13-C1** : Un joueur saisit le code ami d'un autre joueur, il voit ce joueur dans sa liste d'amis.
- [x] **P13-C2** : Un joueur ouvre un lien de partage reçu, il voit l'invitation et peut ajouter l'ami.
- [x] **P13-C3** : Un joueur saisit un code ami invalide, il voit un message d'erreur.
- [x] **P13-C4** : Un joueur sans ami ouvre l'onglet social, il voit une invitation à partager son lien.
- [x] **P13-C5** : Un ami franchit le Tourmalet, le joueur voit « <pseudo> a passé le Tourmalet » dans son fil.
- [x] **P13-C6** : Un joueur supprime un ami, il ne voit plus son activité.

### Invariants

- L'amitié est symétrique : si A est ami de B, B est ami de A.

## Bloquée par

- Phase 9

---

## Phase 14 : Ligues

**User stories** : US-51, US-52, US-53

### Ce qu'on livre

Chaque semaine, les joueurs sont répartis dans des groupes de 30 de niveau proche, par palier (Bronze à Diamant). Le score de ligue (km + D+/50 m) est affiché en direct. En fin de semaine, les 5 premiers montent, les 5 derniers descendent, et chacun reçoit des pignons selon son rang.

### Critères d'acceptation

- [x] **P14-C1** : Un nouveau joueur ouvre les classements, il voit son groupe de ligue Bronze avec 30 joueurs au plus.
- [x] **P14-C2** : Un joueur roule, il voit son score de ligue augmenter selon ses km et son D+.
- [x] **P14-C3** : Un joueur ouvre son groupe, il voit son rang, la zone de montée (5 premiers) et la zone de descente (5 derniers).
- [x] **P14-C4** : La semaine se termine, un joueur classé dans les 5 premiers voit son passage au palier supérieur et ses pignons de récompense.
- [x] **P14-C5** : La semaine se termine, un joueur classé dans les 5 derniers voit son passage au palier inférieur.
- [x] **P14-C6** : Un joueur Bronze qui finit dernier reste en Bronze ; un joueur Diamant qui finit premier reste en Diamant.

### Invariants

- Un groupe compte au plus 30 joueurs.
- Le score de ligue d'une semaine ne diminue jamais.

## Bloquée par

- Phase 6

---

## Phase 15 : Classements amis, pays et monde

**User stories** : US-54, US-58

### Ce qu'on livre

Les classements amis, pays et monde, en km ou en D+, pour la semaine en cours et la précédente. Les comptes « jeune » n'apparaissent pas dans les classements pays et monde.

### Critères d'acceptation

- [x] **P15-C1** : Un joueur ouvre le classement des amis, il voit ses amis classés par km de la semaine.
- [x] **P15-C2** : Un joueur passe la mesure de km à D+, il voit le classement réordonné.
- [x] **P15-C3** : Un joueur choisit la semaine précédente, il voit le classement final de cette semaine.
- [x] **P15-C4** : Un joueur ouvre le classement mondial, il voit le top et sa propre position.
- [x] **P15-C5** : Un joueur ouvre le classement pays, il ne voit aucun compte « jeune ».
- [x] **P15-C6** : Un joueur classé dans le top 100 mondial en fin de semaine voit le badge « Top 100 ».

## Bloquée par

- Phase 13
- Phase 14

---

## Phase 16 : Amis et rivaux sur la carte

**User stories** : US-55 (amis et groupe de ligue), US-57

### Ce qu'on livre

Les amis (toujours, quelle que soit la distance) et les membres du groupe de ligue apparaissent sur la carte avec pseudo et maillot. Un bouton centre la carte sur un ami. Les comptes « jeune » restent anonymes pour les inconnus.

### Critères d'acceptation

- [x] **P16-C1** : Un joueur regarde la carte, il voit ses amis avec leur pseudo et leur maillot.
- [x] **P16-C2** : Un joueur regarde la carte, il voit les membres de son groupe de ligue avec leur pseudo.
- [x] **P16-C3** : Un joueur choisit un ami dans la liste, il voit la carte centrée sur cet ami, même à 500 km.
- [x] **P16-C4** : Un joueur croise un compte « jeune » qui n'est pas son ami, il le voit comme un point anonyme.

## Bloquée par

- Phase 10
- Phase 13
- Phase 14

---

## Phase 17 : Calque météo à 48 h et événements rares

**User stories** : US-32, US-33, US-34

### Ce qu'on livre

Un calque météo sur la carte avec la prévision à 48 h : exacte jusqu'à 6 h, en fourchette jusqu'à 24 h, en tendance au-delà, avec l'animation des fronts. Les événements rares (tempête, canicule, col fermé) sont annoncés sur l'itinéraire.

### Critères d'acceptation

- [x] **P17-C1** : Un joueur active le calque météo, il voit le vent et la pluie sur la carte et peut avancer dans le temps jusqu'à 48 h.
- [x] **P17-C2** : Un joueur regarde la prévision à +12 h, il voit une fourchette (par exemple « vent de 15 à 30 km/h »).
- [x] **P17-C3** : Un joueur regarde la prévision à +36 h, il voit une simple tendance.
- [x] **P17-C4** : Un joueur fait défiler le temps, il voit les fronts se déplacer.
- [x] **P17-C5** : Une tempête est prévue sur l'itinéraire, le joueur voit une alerte sur la carte et reçoit une notification « il faut agir ».
- [x] **P17-C6** : Un joueur compare une fourchette annoncée et la météo constatée, il voit la météo constatée dans la fourchette.

### Invariants

- La météo constatée est toujours dans la fourchette annoncée.

## Bloquée par

- Phase 7

---

## Phase 18 : Profils Grimpeur, Baroudeur et Aventurier

**User stories** : US-37

### Ce qu'on livre

Les trois profils se débloquent en jouant, chacun en trois paliers, avec leur effet, un badge et un maillot.

### Critères d'acceptation

- [x] **P18-C1** : Un coureur franchit son 10e col, le joueur voit le profil Grimpeur palier 1, son badge et son maillot.
- [x] **P18-C2** : Un joueur Grimpeur palier 1 monte un col, il voit une vitesse en montée plus élevée qu'avant le palier.
- [x] **P18-C3** : Un coureur atteint 1 000 km, le joueur voit le profil Baroudeur palier 1.
- [x] **P18-C4** : Un coureur découvre sa 25e nouvelle ville, le joueur voit le profil Aventurier palier 1 et peut mettre 4 étapes en file.
- [x] **P18-C5** : Un joueur ouvre la boutique, il ne voit aucun profil à vendre.
- [x] **P18-C6** : Un joueur ouvre son Profil, il voit sa progression vers le palier suivant de chaque profil.

### Invariants

- Un palier de profil ne se perd jamais.
- La vitesse sur le plat ne dépasse jamais 52 km/h, profils compris.

## Bloquée par

- Phase 6

---

## Phase 19 : Corse par ferry

**User stories** : US-14

### Ce qu'on livre

Le joueur peut choisir une étape vers la Corse depuis un port du continent : le coureur prend le ferry (traversée instantanée, sans kilomètres) puis roule en Corse.

### Critères d'acceptation

- [x] **P19-C1** : Un joueur dans un port relié à la Corse ouvre le choix d'étape, il voit des destinations en Corse, traversée en ferry comprise.
- [x] **P19-C2** : Un joueur valide une étape avec ferry, il voit la traversée sur son étape et son coureur repartir aussitôt du port corse.
- [x] **P19-C3** : La traversée se termine, le joueur voit le coureur en Corse, sans km ajoutés pour la traversée.

### Invariants

- Aucun km ni pignon de km n'est gagné pendant une traversée.

## Bloquée par

- Phase 5

---

> **Jalon : v0.2** (phases 13 à 19).

---

## Phase 20 : Boutique de packs de pignons

**User stories** : US-65, US-66, US-67, US-68, US-69

### Ce qu'on livre

La boutique vend les 5 packs de pignons avec le prix en euros. Le premier achat double les pignons une seule fois. Les achats ne sont crédités qu'après vérification du reçu. Les mineurs passent par l'autorisation parentale des stores.

### Critères d'acceptation

- [x] **P20-C1** : Un joueur ouvre la boutique, il voit les 5 packs avec leur nombre de pignons et leur prix en euros.
- [x] **P20-C2** : Un joueur achète son premier pack Bidon, il voit 2 000 pignons crédités.
- [x] **P20-C3** : Le même joueur achète un deuxième pack Bidon, il voit 1 000 pignons crédités.
- [x] **P20-C4** : Un joueur annule l'achat dans la fenêtre du store, il voit un message clair et son solde inchangé.
- [x] **P20-C5** : Un achat échoue côté store, le joueur voit un message d'erreur et aucun pignon crédité ni débité.
- [x] **P20-C6** : Un joueur sans pignons suffisants pour un article voit combien il lui en manque, comment en gagner, et un lien vers les packs.
- [x] **P20-C7** : Un joueur mineur soumis au contrôle parental lance un achat, il voit la demande d'autorisation du store.
- [x] **P20-C8** : Un joueur réinstalle l'app et restaure ses achats, il voit son solde de pignons intact.

### Invariants

- Un reçu n'est crédité qu'une seule fois.
- Le bonus de premier achat n'est accordé qu'une fois par compte.

## Bloquée par

- Phase 6
- Phase 9

---

## Phase 21 : Garage et équipement

**User stories** : US-72, US-73, US-75

### Ce qu'on livre

Le Garage montre les emplacements d'équipement (vélo, roues, casque et tenue, chaussures et pédales, éclairage, bidon) avec leur niveau de déblocage. Le joueur achète et équipe les niveaux 1 à 3 en pignons et voit le bonus restant avant le plafond.

### Critères d'acceptation

- [x] **P21-C1** : Un joueur niveau 1 ouvre le Garage, il voit l'emplacement vélo disponible et les autres verrouillés avec leur niveau de déblocage.
- [x] **P21-C2** : Un joueur achète un vélo niveau 1 pour 1 500 pignons, il voit le vélo équipé et sa vitesse augmentée.
- [x] **P21-C3** : Un joueur ouvre un objet, il voit le bonus apporté et le bonus restant avant le plafond.
- [x] **P21-C4** : Un joueur au plafond d'équipement achète un objet supplémentaire, il voit que le bonus total ne dépasse pas +5 % de vitesse et −5 % de consommation.
- [x] **P21-C5** : Un joueur sans éclairage fait rouler son coureur avant le lever du jour, il voit une vitesse réduite ; après avoir équipé l'éclairage, il voit la vitesse normale dans les mêmes conditions.
- [x] **P21-C6** : Un joueur atteint le niveau 5, il voit l'emplacement éclairage déverrouillé ; au niveau 10, les emplacements roues et casque.

### Invariants

- Le bonus total d'équipement ne dépasse jamais +5 % de vitesse et −5 % de consommation.

## Bloquée par

- Phase 6

---

## Phase 22 : Cosmétiques

**User stories** : US-74

### Ce qu'on livre

Maillots, casques, vélos et couleurs de trace achetables en pignons, avec un aperçu du cycliste avant l'achat, sans aucun effet de jeu.

### Critères d'acceptation

- [x] **P22-C1** : Un joueur touche un maillot, il voit l'aperçu de son cycliste avec ce maillot avant d'acheter.
- [x] **P22-C2** : Un joueur achète et équipe un maillot, il voit son cycliste avec ce maillot sur la carte.
- [x] **P22-C3** : Un ami regarde la carte, il voit le joueur avec son nouveau maillot.
- [x] **P22-C4** : Un joueur équipe un cosmétique, il voit sa vitesse et sa consommation inchangées.

### Invariants

- Aucun cosmétique ne modifie une stat de jeu.

## Bloquée par

- Phase 21

---

## Phase 23 : Options en pignons et partage d'étape

**User stories** : US-47, US-70, US-71

### Ce qu'on livre

Le ravito automatique (24 h ou 30 jours) fait manger le coureur au bon moment dans la limite de l'estomac. Les stats avancées et l'export de trace s'achètent une fois. Le joueur partage une étape terminée.

### Critères d'acceptation

- [x] **P23-C1** : Un joueur active le ravito automatique 24 h, il voit 300 pignons débités et la date de fin.
- [x] **P23-C2** : Un joueur avec ravito automatique et des gels en stock voit son coureur manger seul avant la fringale.
- [x] **P23-C3** : Un joueur avec ravito automatique et sans aliment en stock voit son coureur tomber en fringale et reçoit une notification de stock vide.
- [x] **P23-C4** : Un joueur achète les stats avancées, il voit les graphiques et l'historique détaillé ; il n'est plus débité ensuite.
- [x] **P23-C5** : Un joueur exporte une étape, il obtient un fichier de trace téléchargeable.
- [x] **P23-C6** : Un joueur partage une étape, il voit la feuille de partage du téléphone avec un visuel de l'étape.

### Invariants

- Le ravito automatique ne dépasse jamais la capacité de l'estomac.

## Bloquée par

- Phase 3
- Phase 6

---

## Phase 24 : Réglages et compte

**User stories** : US-76, US-77, US-78

### Ce qu'on livre

L'écran Réglages (notifications, unités, compte, confidentialité), la connexion au même compte depuis un nouveau téléphone, et la suppression du compte et des données.

*Décisions (8 décembre 2026)* : connexion sur un nouveau téléphone par un code envoyé par e-mail (6 chiffres pour le rattachement, longueur réglée dans Supabase Auth pour la connexion, 8 aujourd'hui) (adresse rattachée au compte depuis les Réglages ; le serveur envoie le code par Resend, Supabase Auth le vérifie). Suppression : le compte est caché tout de suite (classements, carte, amis, ligue), les autres téléphones sont déconnectés, et tout est effacé après 7 jours sauf annulation depuis le téléphone de la demande.

### Critères d'acceptation

- [x] **P24-C1** : Un joueur change les unités en miles, il voit distances et vitesses affichées en miles.
- [x] **P24-C2** : Un joueur se connecte sur un nouveau téléphone, il retrouve son coureur, sa position et son solde.
- [x] **P24-C3** : Un joueur demande la suppression de son compte, il voit une confirmation ; après validation, il ne peut plus se connecter et disparaît des classements et de la carte.
- [x] **P24-C4** : Un joueur annule la demande de suppression, il voit son compte intact.

## Bloquée par

- Phase 9

---

> **Jalon : v0.3, puis lancement v1.0 France** (phases 20 à 24 et publication sur les stores).

---

## Phase 25 : Tests de bout en bout sur Supabase local

**User stories** : aucune (outillage)

### Ce qu'on livre

La suite E2E tourne contre une base Supabase locale, lancée par Docker : les migrations y sont appliquées et les communes importées, et les tests lisent leurs clés dans une configuration à part. Le projet en ligne n'est plus touché par les tests. La procédure (démarrer, remettre à zéro, importer, lancer) est documentée dans `docs/VERIFICATION.md` et le README.

### Critères d'acceptation

- [x] **P25-C1** : Un développeur démarre Supabase local, applique les migrations et importe les communes, il voit la base prête (`supabase status` répond, la table des villes est remplie).
- [x] **P25-C2** : Un développeur lance la suite E2E, il voit tous les tests passer contre la base locale.
- [ ] **P25-C3** : Un développeur lance la suite E2E, il voit dans la page Usage du projet en ligne que le transfert sortant n'a pas bougé pendant le lancement.
- [x] **P25-C4** : Un développeur lance la suite E2E sans Supabase local démarré, il voit un message clair qui lui dit de le démarrer, et aucun test ne touche le projet en ligne.

## Bloquée par

Aucune — démarrable immédiatement.

---

## Phase 26 : Fondations visuelles et nouvelle organisation des écrans

**User stories** : habillage des US existantes (référence : `docs/DESIGN.md`)

### Ce qu'on livre

L'app adopte le système de design : polices, palette, thème sombre unique, icônes, logo à l'écran de démarrage. La navigation passe à 4 onglets (Carte, Classements, Garage, Profil ; Réglages derrière une icône du Profil). Sur la carte, un panneau du bas tirable montre le statut et la vitesse, les jauges d'énergie et d'estomac, l'étape en cours avec son profil d'altitude, et les actions Manger, Ravito et Nuit ; Ravito et Nuit s'ouvrent en feuille depuis ce panneau au lieu d'être des onglets.

### Critères d'acceptation

- [ ] **P26-C1** : Un joueur ouvre l'app, il voit l'écran de démarrage au logo Kilomania puis la carte avec le panneau du bas, dans le thème sombre.
- [ ] **P26-C2** : Un joueur regarde la barre d'onglets, il voit Carte, Classements, Garage et Profil, et retrouve les Réglages depuis le Profil.
- [ ] **P26-C3** : Un joueur dont le coureur roule regarde le panneau, il voit le statut, la vitesse, l'énergie, l'estomac et le profil de l'étape avec sa position.
- [ ] **P26-C4** : Un joueur touche Manger, Ravito ou Nuit dans le panneau, il voit l'action correspondante sans quitter la carte.
- [ ] **P26-C5** : Un joueur dont le coureur a moins de 30 % d'énergie voit la jauge en ambre ; en fringale, il voit une alerte corail.
- [ ] **P26-C6** : Un joueur sans étape en cours regarde le panneau, il voit un appel à choisir sa prochaine étape au lieu du profil.

### Invariants

- La couleur d'une jauge ne dépend que de sa valeur et du statut : turquoise au-dessus de 30 %, ambre en dessous, corail en fringale.

## Bloquée par

- Phase 24 (les PR #20 à #26 fusionnées)

---

## Phase 27 : La carte

**User stories** : habillage des US existantes (référence : `docs/DESIGN.md`)

### Ce qu'on livre

En vue large, une carte vectorielle redessinée dans la palette sombre ; en zoomant sur le coureur, un fondu vers la photo aérienne de l'IGN, assombrie d'un voile, avec les noms des villes et des cols par-dessus. La trace parcourue est en trait plein turquoise (ou dans la couleur de trace achetée), la trace à venir en pointillés. Les amis et le peloton sont des points à la couleur de leur maillot.

### Critères d'acceptation

- [ ] **P27-C1** : Un joueur voit la France entière, il voit la carte sombre aux couleurs de l'app.
- [ ] **P27-C2** : Un joueur zoome sur son coureur, il voit la photo aérienne de la route à partir de l'échelle de la commune, avec les noms de lieux lisibles.
- [ ] **P27-C3** : Un joueur regarde son étape, il voit la partie parcourue en trait plein et la partie à venir en pointillés.
- [ ] **P27-C4** : Un joueur qui a acheté une couleur de trace la voit sur la partie parcourue.
- [ ] **P27-C5** : Un joueur sans réseau regarde la carte, il voit la carte déjà chargée et le bandeau hors ligne, sans écran vide.

### Invariants

- Sous le seuil de zoom, la photo aérienne est invisible ; au-dessus du seuil plus la durée du fondu, la carte vectorielle n'est plus visible sous la photo.

## Bloquée par

- Phase 26

---

## Phase 28 : Le coureur sur la carte

**User stories** : habillage des US existantes (référence : `docs/DESIGN.md`)

### Ce qu'on livre

Le coureur devient un pictogramme de cycliste vu du dessus, orienté selon le cap de la route, aux couleurs de son maillot et de son casque, avec un contour turquoise. Il pédale quand il roule. Son aspect suit son statut : pied à terre en pause ou au repos, tente la nuit, halo corail en fringale. En vue large, il redevient un point. Avec « Réduire les animations », il ne pédale pas.

### Critères d'acceptation

- [ ] **P28-C1** : Un joueur dont le coureur roule zoome sur lui, il voit un cycliste orienté dans le sens de la route, qui pédale.
- [ ] **P28-C2** : Un joueur dont le coureur est en pause ou au repos le voit pied à terre.
- [ ] **P28-C3** : Un joueur dont le coureur dort la nuit le voit sous une tente.
- [ ] **P28-C4** : Un joueur dont le coureur est en fringale voit un halo corail autour de lui.
- [ ] **P28-C5** : Un joueur qui change de maillot ou de casque voit son cycliste avec les nouvelles couleurs.
- [ ] **P28-C6** : Un joueur qui a activé « Réduire les animations » voit son cycliste immobile, toujours orienté.

### Invariants

- L'orientation du cycliste est le cap du segment de trace où il se trouve.
- À chaque statut correspond un seul aspect.

## Bloquée par

- Phase 27

---

## Phase 29 : La vue coureur

**User stories** : habillage des US existantes (référence : `docs/DESIGN.md`)

### Ce qu'on livre

Une bascule « Carte / Coureur » sur l'onglet Carte ouvre une scène où l'on voit son coureur de dos, en aplats. Le décor suit la pente (plat : champs ; montée : virages et montagne ; col : panneau avec nom et altitude), le ciel suit l'heure locale et la météo (aube, jour, crépuscule, nuit, pluie, vent), et les plans défilent à la vitesse du coureur. La nuit, il dort sous une tente. Le panneau du bas est le même que sur la carte. Rien n'est animé en arrière-plan ; avec « Réduire les animations », la scène est une image fixe mise à jour chaque minute.

### Critères d'acceptation

- [ ] **P29-C1** : Un joueur touche « Coureur », il voit son coureur de dos avec son maillot et son casque, et le même panneau du bas.
- [ ] **P29-C2** : Un joueur dont le coureur monte un col voit une route en lacets vers la montagne ; sur le plat, il voit des champs.
- [ ] **P29-C3** : Un joueur dont le coureur approche d'un sommet voit le panneau du col avec son nom et son altitude.
- [ ] **P29-C4** : Un joueur regarde la scène à l'aube, en plein jour, au crépuscule puis la nuit, il voit le ciel changer selon l'heure locale du coureur.
- [ ] **P29-C5** : Un joueur dont le coureur roule sous la pluie ou face au vent le voit dans la scène.
- [ ] **P29-C6** : Un joueur dont le coureur dort voit la tente sous un ciel de nuit.
- [ ] **P29-C7** : Un joueur qui a activé « Réduire les animations » voit une scène fixe, mise à jour chaque minute.

### Invariants

- La scène ne dépend que de l'état du coureur à l'instant affiché (pente, statut, heure locale, météo, vitesse) : même état, même scène.

## Bloquée par

- Phase 26

---

## Phase 30 : Les célébrations

**User stories** : habillage des US existantes (référence : `docs/DESIGN.md`)

### Ce qu'on livre

Les grands moments ont une courte animation d'environ une seconde, sur la carte comme dans la vue coureur : col franchi (le panneau du col passe), nouvelle ville, badge, montée en ligue. Avec « Réduire les animations », ce sont de simples fondus.

### Critères d'acceptation

- [ ] **P30-C1** : Un joueur dont le coureur franchit un col pendant qu'il regarde voit le panneau du col passer.
- [ ] **P30-C2** : Un joueur dont le coureur entre dans une nouvelle ville ou gagne un badge voit une courte célébration avec son nom.
- [ ] **P30-C3** : Un joueur qui rouvre l'app après plusieurs cols franchis voit une seule célébration récapitulative, pas une file d'animations.
- [ ] **P30-C4** : Un joueur qui a activé « Réduire les animations » voit les célébrations en simple fondu.

### Invariants

- Un événement donné n'est célébré qu'une fois.

## Bloquée par

- Phase 29

---

## Phase 31 : Rhabillage des autres écrans

**User stories** : habillage des US existantes (référence : `docs/DESIGN.md`)

### Ce qu'on livre

Classements, Garage (avec la boutique et les cosmétiques), Profil, Réglages, inscription, connexion et écrans d'attente adoptent le système de design. L'image de partage d'étape porte le logo et les couleurs de Kilomania.

### Critères d'acceptation

- [ ] **P31-C1** : Un joueur ouvre Classements, il voit sa ligne en turquoise et les montées ou descentes de ligue en or ou en corail.
- [ ] **P31-C2** : Un joueur ouvre le Garage, il voit l'équipement, les cosmétiques et les packs de pignons, les prix en or.
- [ ] **P31-C3** : Un joueur ouvre son Profil puis les Réglages, il voit les mêmes polices, couleurs et surfaces que sur la carte.
- [ ] **P31-C4** : Un nouveau joueur ouvre l'app, il voit l'inscription avec le logo et le lien « J'ai déjà un compte ».
- [ ] **P31-C5** : Un joueur partage une étape, il voit une image avec le logo Kilomania, ses km, son D+ et ses cols.

## Bloquée par

- Phase 26


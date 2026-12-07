# Kilomania — PRD (lancement v1.0 France)

## Problème

Les fans de vélo de 25 à 55 ans vivent leur passion par épisodes : quelques sorties par semaine, le Tour de France en juillet, des cols qu'ils rêvent de grimper un jour. Entre deux sorties, aucun jeu ne leur fait vivre les vraies routes et les cols mythiques. Les jeux de gestion d'équipe demandent de longues sessions sur ordinateur. Les applications d'entraînement virtuel demandent de pédaler sur un home-trainer. Et les jeux mobiles « idle », pensés pour quelques minutes plusieurs fois par jour, n'ont aucun lien avec la vraie géographie.

Pourtant, les jeux de voile virtuelle en temps réel, comme celui du Vendée Globe, montrent qu'un large public adore suivre un parcours réel en asynchrone et y prendre des décisions stratégiques. Les données cartographiques et d'altitude françaises sont désormais libres et gratuites, ce qui rend possible un tel jeu sur les vraies routes de France à faible coût.

## Solution

Kilomania est un jeu mobile (Android et iOS) où le joueur possède un cycliste qui roule en temps réel sur les vraies routes de France, même quand l'application est fermée. Le joueur ne pédale pas. Il prend les décisions d'un directeur sportif :

- **Choisir les étapes :** villes, cols et lieux mythiques, avec la distance, le dénivelé et les cols annoncés avant de valider.
- **Gérer l'énergie :** nourrir son coureur au bon moment avec des gels et des barres, dans la limite de son estomac.
- **Lire la météo :** anticiper le vent, la pluie et les cols fermés jusqu'à 48 h à l'avance, comme un routeur en voile.
- **Caler la nuit :** le coureur dort pendant la nuit du joueur, qui ne rate ainsi ni les cols ni les ravitos.

En roulant, le coureur gagne de l'expérience, des pignons (la monnaie du jeu) et des badges. Sa carte de France se colore et devient son palmarès. Chaque semaine, le joueur se mesure à des rivaux de niveau proche dans des ligues, à ses amis, à son pays et au monde, et voit les autres cyclistes rouler autour de lui. Le jeu se consulte 3 à 6 fois par jour, 1 à 2 minutes à chaque fois. Payer fait gagner du temps et du style, jamais une victoire achetée.

## Utilisateur cible

Un cycliste amateur ou un fan de vélo de 25 à 55 ans, en France, qui suit le Tour de France, connaît le Galibier et le Ventoux de nom ou pour les avoir grimpés, et aime la géographie. Par exemple, un cadre de 38 ans qui roule le week-end, regarde les étapes de montagne en juillet et a déjà joué à un jeu de voile virtuelle pendant le Vendée Globe. Il sort son téléphone dans les transports, à la pause café et le soir avant de dormir. Il veut des décisions qui comptent sans y passer plus de 2 minutes, et la fierté de montrer sa carte de cols à ses amis cyclistes.

Public secondaire : des adolescents fans de vélo, accueillis avec des protections spécifiques avant 15 ans.

## User Stories

**Démarrage**

1. US-1 : En tant que nouveau joueur, je veux créer mon cycliste (homme ou femme, prénom, maillot, vélo de départ), afin d'avoir un coureur qui me ressemble.
2. US-2 : En tant que nouveau joueur, je veux un tutoriel de 3 écrans, afin de comprendre étapes, énergie et nuit sans lire de règles.
3. US-3 : En tant que nouveau joueur, je veux partir de Paris, au point zéro devant Notre-Dame, comme tout le monde, afin de me comparer facilement à mes amis.
4. US-4 : En tant que nouveau joueur, je veux indiquer mon âge à l'inscription, afin d'avoir un compte adapté.
5. US-5 : En tant que joueur de moins de 15 ans, je veux que mes parents reçoivent une demande de consentement, afin de pouvoir jouer légalement.
6. US-6 : En tant que nouveau joueur, je veux choisir un pseudo, afin de ne jamais montrer mon vrai nom.

**Étapes et itinéraire**

7. US-7 : En tant que joueur, je veux voir les villes, cols et lieux mythiques situés entre 5 et 150 km, afin de choisir ma prochaine étape.
8. US-8 : En tant que joueur, je veux voir la distance, le D+, le profil d'altitude, les cols, la durée estimée, les gels conseillés et la météo des 6 prochaines heures avant de valider, afin de décider en connaissance de cause.
9. US-9 : En tant que joueur, je veux choisir entre l'itinéraire « le plus court » et « le plus montagneux » quand les deux existent, afin d'adapter la route à mon objectif.
10. US-10 : En tant que joueur, je veux mettre jusqu'à 3 étapes en file d'attente, afin que mon coureur roule pendant que je ne suis pas disponible.
11. US-11 : En tant que joueur, je veux changer gratuitement l'étape en cours ou la file, afin de réagir à la météo.
12. US-12 : En tant que joueur qui change trop souvent d'itinéraire, je veux voir le temps restant avant le prochain changement possible, afin de comprendre pourquoi c'est bloqué.
13. US-13 : En tant que joueur, je veux voir mon coureur s'arrêter et se reposer quand il arrive sans étape suivante, et être prévenu, afin de choisir la suite.
14. US-14 : En tant que joueur, je veux rejoindre la Corse par ferry (traversée instantanée, sans kilomètres), afin d'explorer toute la France métropolitaine.
15. US-15 : En tant que joueur, je veux être prévenu avant de valider si un col de mon itinéraire est fermé par la neige, afin de choisir une autre route.

**Carte et suivi**

16. US-16 : En tant que joueur, je veux voir mon coureur avancer en direct sur la carte avec sa vitesse, son énergie, son estomac, la météo et l'heure d'arrivée prévue, afin de savoir où il en est en un coup d'œil.
17. US-17 : En tant que joueur, je veux voir ma trace parcourue, afin de visualiser mon voyage.
18. US-18 : En tant que joueur sans réseau, je veux continuer à voir mon coureur avancer pendant plusieurs heures, afin de suivre ma course dans le métro ou en montagne.
19. US-19 : En tant que joueur, je veux faire 80 % de mes actions depuis l'écran Carte, afin de jouer en moins de 30 secondes.

**Énergie, ravito, nuit**

20. US-20 : En tant que joueur, je veux donner un gel (+25 % d'énergie tout de suite), afin de sortir d'une fringale ou d'attaquer un col.
21. US-21 : En tant que joueur, je veux donner une barre (+15 % sur 2 h), afin de garder mon coureur au-dessus de 50 % avant une montée.
22. US-22 : En tant que joueur, je veux voir le remplissage de l'estomac et sa digestion, afin de savoir quand je pourrai remanger.
23. US-23 : En tant que joueur qui essaie de manger avec l'estomac plein, je veux un message clair avec le temps d'attente, afin de comprendre le refus.
24. US-24 : En tant que joueur, je veux être prévenu quand mon coureur passe sous 30 % d'énergie, afin de le nourrir avant la fringale.
25. US-25 : En tant que joueur, je veux que mon coureur en fringale reparte seul à 30 %, afin de ne pas être bloqué si je ne peux pas ouvrir l'app.
26. US-26 : En tant que joueur, je veux pouvoir nourrir mon coureur pendant une fringale, afin de le relancer tout de suite.
27. US-27 : En tant que joueur, je veux mettre mon coureur en pause, afin d'attendre la réouverture d'un col, laisser passer une tempête ou retarder une arrivée.
28. US-28 : En tant que joueur, je veux régler mon heure de coucher entre 20 h et 2 h, afin que mon coureur dorme pendant ma nuit.
29. US-29 : En tant que joueur, je veux réveiller mon coureur avant la fin de sa nuit, afin de profiter d'une accalmie, en sachant que je perds le bonus de forme.
30. US-30 : En tant que joueur, je veux voir le bonus de forme après une bonne nuit, afin d'être récompensé de ma régularité.

**Météo**

31. US-31 : En tant que joueur, je veux voir la météo sur mon itinéraire, afin de comprendre pourquoi mon coureur ralentit ou accélère.
32. US-32 : En tant que joueur, je veux une prévision à 48 h sur la carte, exacte à 6 h puis de plus en plus floue, afin de planifier ma route et mon heure de coucher.
33. US-33 : En tant que joueur, je veux voir les fronts se déplacer, afin d'anticiper le vent et la pluie.
34. US-34 : En tant que joueur, je veux être prévenu d'une tempête, d'une canicule ou d'un col fermé sur mon itinéraire, afin de m'adapter.

**Progression et récompenses**

35. US-35 : En tant que joueur, je veux gagner de l'XP en roulant, en grimpant et en dormant, et monter jusqu'au niveau 50, afin que mon coureur devienne plus rapide et endurant.
36. US-36 : En tant que joueur, je veux gagner des pignons par kilomètre, dénivelé, col, nouvelle ville, badge, défi et classement, afin de financer ravito et équipement.
37. US-37 : En tant que joueur, je veux débloquer les profils Grimpeur, Baroudeur et Aventurier en jouant, afin d'être récompensé de mon style.
38. US-38 : En tant que joueur, je veux collectionner des badges (cols, régions, massifs, lieux mythiques, paliers, spéciaux), afin d'avoir un palmarès.
39. US-39 : En tant que joueur, je veux voir ma carte de France se colorer au fil de mes visites, afin de montrer mon palmarès.
40. US-40 : En tant que joueur, je veux voir mon prochain badge et ma progression, afin d'avoir un objectif.
41. US-41 : En tant que joueur qui monte plusieurs fois le même col, je veux savoir que le dénivelé ne rapporte plus de pignons après 3 montées dans la journée, afin de ne pas me sentir trompé.
42. US-42 : En tant que joueur, je veux le badge Everesting (8 849 m de D+ sur un même col en 48 h), afin de relever un vrai défi.
43. US-43 : En tant que nouveau joueur, je veux des objectifs proches de Paris la première semaine (Champs-Élysées, vallée de Chevreuse, défis adaptés), afin de vivre des moments forts dès le premier jour.
44. US-44 : En tant que nouveau joueur, je veux choisir une première grande direction (Roubaix, Normandie ou Morvan), afin de donner une identité à mon coureur.
45. US-45 : En tant que joueur, je veux 3 défis quotidiens, afin d'avoir des raisons de revenir.
46. US-46 : En tant que joueur, je veux consulter mes stats (niveau, XP, km et D+ totaux, historique des étapes), afin de suivre ma progression.
47. US-47 : En tant que joueur, je veux partager une étape, afin de montrer un col passé à mes amis.

**Social**

48. US-48 : En tant que joueur, je veux ajouter un ami par code ou par lien de partage, afin de me comparer à mes proches sans donner mes contacts.
49. US-49 : En tant que joueur sans ami, je veux un état vide qui m'invite à partager mon lien, afin de démarrer la partie sociale.
50. US-50 : En tant que joueur, je veux un fil d'activité de mes amis (« Marie a passé le Tourmalet »), afin de suivre leurs exploits.
51. US-51 : En tant que joueur, je veux être placé dans un groupe de ligue de 30 joueurs de niveau proche, afin d'avoir une compétition équitable.
52. US-52 : En tant que joueur, je veux voir mon score de ligue (km + D+/50 m), mon rang et la zone de montée ou de descente, afin de savoir où j'en suis.
53. US-53 : En tant que joueur, je veux monter ou descendre de palier (Bronze à Diamant) selon mon résultat, et recevoir des pignons selon mon rang, afin d'avoir un objectif de semaine en semaine.
54. US-54 : En tant que joueur, je veux les classements amis, pays et monde en km ou en D+, pour la semaine en cours et la précédente, afin de me situer.
55. US-55 : En tant que joueur, je veux voir sur la carte mes amis et mes rivaux de ligue avec leur pseudo, et jusqu'à 30 cyclistes anonymes autour de moi, afin de ne pas me sentir seul.
56. US-56 : En tant que joueur, je veux toucher un cycliste pour voir son pseudo, son niveau, son étape et ses badges récents, afin de découvrir les autres.
57. US-57 : En tant que joueur, je veux centrer la carte sur un ami, afin de le retrouver vite.
58. US-58 : En tant que joueur de moins de 15 ans, je veux n'apparaître qu'anonymement aux inconnus et être absent des classements pays et monde, afin d'être protégé.

**Notifications**

59. US-59 : En tant que joueur, je veux toujours être prévenu quand je dois agir (énergie sous 30 %, fringale, arrivée sans étape, météo dangereuse), afin de ne rater aucune décision.
60. US-60 : En tant que joueur, je veux au plus 6 notifications de fierté par jour (grand col, badge rare, montée de ligue), afin qu'elles gardent leur valeur.
61. US-61 : En tant que joueur, je veux un résumé des petits événements (« 3 cols et 2 villes depuis ce matin »), afin de ne pas être dérangé à chaque ville.
62. US-62 : En tant que joueur, je veux aucune notification pendant ma nuit et un résumé au réveil, afin de dormir tranquille.
63. US-63 : En tant que joueur, je veux désactiver chaque type de notification, afin de garder le contrôle.

**Boutique et monétisation**

64. US-64 : En tant que joueur, je veux acheter des gels et des barres en pignons depuis l'écran Ravito, afin de réapprovisionner ma musette.
65. US-65 : En tant que joueur, je veux acheter des packs de pignons (0,99 € à 49,99 €) avec le prix en euros affiché, afin de savoir ce que je paie.
66. US-66 : En tant que premier acheteur, je veux des pignons doublés une seule fois, afin d'être récompensé de mon premier achat.
67. US-67 : En tant que joueur qui n'a pas assez de pignons, je veux voir combien il m'en manque et comment en gagner, afin de ne pas me sentir bloqué.
68. US-68 : En tant que joueur dont l'achat a échoué ou a été annulé, je veux un message clair et aucun débit de pignons, afin de pouvoir réessayer en confiance.
69. US-69 : En tant que joueur mineur, je veux que mes achats passent par l'autorisation de mes parents, afin de respecter les règles familiales.
70. US-70 : En tant que joueur, je veux acheter le ravito automatique (24 h ou 30 jours), afin que mon coureur mange seul au bon moment dans la limite de l'estomac.
71. US-71 : En tant que joueur, je veux acheter les stats avancées et l'export de trace, afin d'analyser et partager mon parcours.
72. US-72 : En tant que joueur, je veux équiper vélo, roues, casque et tenue, chaussures et pédales, éclairage et bidon dans le Garage, afin d'améliorer un peu mon coureur.
73. US-73 : En tant que joueur, je veux voir le bonus restant avant le plafond d'équipement, afin de savoir ce qu'un achat apporte vraiment.
74. US-74 : En tant que joueur, je veux acheter des cosmétiques (maillots, casques, vélos, couleurs de trace) et voir un aperçu, afin de personnaliser mon coureur.
75. US-75 : En tant que joueur, je veux voir quand un emplacement d'équipement se débloque (niveaux 5, 10, 20), afin d'avoir un objectif.

**Réglages et compte**

76. US-76 : En tant que joueur, je veux régler les notifications, les unités, mon compte et la confidentialité, afin d'adapter le jeu.
77. US-77 : En tant que joueur, je veux retrouver mon coureur sur un nouveau téléphone, afin de ne pas perdre ma progression.
78. US-78 : En tant que joueur, je veux supprimer mon compte et mes données, afin d'exercer mes droits.

## Critères de succès

**Équilibre du jeu (mesuré au simulateur, avant de développer l'app)**

- Un joueur gratuit actif s'offre son premier équipement en 7 jours ou moins.
- Un joueur gratuit actif atteint le plafond d'équipement en 12 à 16 semaines.
- Un acheteur de pignons fait au plus 5 % de km de plus qu'un joueur gratuit actif.
- Un joueur météo fait entre 10 et 15 % de km de plus qu'un joueur actif.

**Test fermé (v0.1, avec 20 à 50 amis)**

- Au moins 20 testeurs actifs pendant 4 semaines.
- Rétention : au moins 50 % à J1 et 30 % à J7.
- Médiane d'au moins 3 sessions par jour chez les testeurs actifs.
- 80 % des sessions faites depuis l'écran Carte, durée médiane de 30 secondes ou moins.

**Lancement v1.0, mesuré à 3 mois**

- Rétention : au moins 40 % à J1, 15 % à J7 et 7 % à J30.
- Au moins 2 % des joueurs actifs d'un mois font un achat de pignons dans ce mois.
- 5 000 joueurs actifs par mois.

## Hors périmètre

- Europe et reste du monde (la carte se limite à la France métropolitaine, Corse comprise).
- Marques partenaires, objets de marque, défis sponsorisés.
- Clubs et équipes.
- Événements calqués sur les grandes courses (« rouler l'étape du jour »).
- Fantômes d'amis et autres représentations avancées des joueurs sur la carte.
- Chat et messages entre joueurs.
- Vue 3D, y compris aux cols mythiques.
- Météo réelle.
- Import des contacts du téléphone.
- Publicité dans le jeu.
- Abonnement, Pass de saison ou toute offre payante autre que les packs de pignons.
- Loot box et tirages aléatoires payants.
- Achat des profils Grimpeur, Baroudeur et Aventurier.
- Sieste en journée.
- Différence de stats entre homme et femme.
- Niveau au-delà de 50.
- Mode hors-ligne complet : sans réseau, on regarde le coureur avancer, mais on ne peut pas agir.
- Classements séparés pour joueurs gratuits et payants.
- Version tablette optimisée, web ou ordinateur.

## Décisions d'implémentation

**Coureur et progression**

- Homme et femme ont exactement les mêmes stats.
- Niveau de 1 à 50. Sur le plat, la vitesse va de 18 km/h au niveau 1 à 42,5 km/h au niveau 50, avec un plafond absolu de 52 km/h tous bonus compris.
- Tous les 10 niveaux : un objet cosmétique et un emplacement d'équipement débloqué.

**Itinéraire**

- Étapes de 5 à 150 km.
- 3 étapes en file d'attente, 4 à 6 avec le profil Aventurier.
- Changement d'itinéraire gratuit, limité à un toutes les 10 minutes.
- Ville atteinte pour la première fois : +20 pignons. Ville déjà visitée : 0.
- Cols : plein tarif au premier passage, 25 % ensuite. Plus de pignons de D+ au-delà de 3 montées d'un même col dans la journée.

**Énergie et ravito**

- Gel : 200 pignons, +25 % d'énergie immédiate.
- Barre : 120 pignons, +15 % d'énergie sur 2 h.
- Estomac de 50 points, qui digère 5 points par heure. Manger est impossible avec l'estomac plein et pendant la nuit.
- En dessous de 50 % d'énergie, le coureur ralentit visiblement ; en dessous de 20 %, encore plus.
- Fringale à 0 % : arrêt sur place, +5 %/h, reprise automatique à 30 %.
- Pause et repos à l'arrivée : +5 %/h.

**Nuit**

- 8 h fixes, coucher entre 20 h et 2 h à l'heure locale du téléphone, par défaut 23 h.
- Un changement d'heure par jour, appliqué la nuit suivante.
- Réveil anticipé possible.
- Nuit d'au moins 7 h : bonus de forme de +3 % de vitesse pendant 3 h.

**Météo**

- Prévision exacte à 6 h, puis fourchette jusqu'à 24 h, puis tendance jusqu'à 48 h. La météo réelle reste toujours dans la fourchette annoncée.
- Tous les coureurs d'une même zone ont la même météo à la même heure.
- Le vent de face coûte de l'énergie et le vent de dos en fait gagner : la consommation par km est divisée par le facteur de vent, à la puissance 1,5 (réglé au simulateur, phase 1). Sans cette règle, l'énergie limite la distance et la météo ne rapporte presque rien.

**Écrans**

- Barre de navigation à 5 onglets : Carte, Ravito, Garage, Classements, Profil.
- Écran Carte : jauges d'énergie et d'estomac, vitesse, heure d'arrivée prévue, icône météo, peloton.

**Peloton**

- Amis et groupe de ligue affichés avec leur pseudo.
- Jusqu'à 30 joueurs anonymes dans la zone visible.
- Comptes « jeune » visibles anonymement par les inconnus.

**Ligues**

- Groupes de 30 joueurs de niveau proche, paliers de Bronze à Diamant.
- 5 montées et 5 descentes par semaine, du lundi 0 h au dimanche 23 h 59, heure de Paris.
- Récompenses de 200 à 2 000 pignons selon la ligue et le rang.

**Notifications**

- Les notifications « il faut agir » sont toujours envoyées.
- Au plus 6 notifications de fierté par jour.
- Petits événements regroupés dans un résumé.
- Silence pendant la nuit du joueur.
- Pas deux notifications du même type à moins d'1 h d'écart.

**Boutique**

- Packs de pignons : Bidon 0,99 € (1 000), Musette 4,99 € (5 500), Sacoche 9,99 € (12 000), Coffre de voiture suiveuse 19,99 € (26 000), Camion d'équipe 49,99 € (70 000).
- Premier achat : pignons doublés, une fois par compte.
- Prix en euros affichés à côté des pignons.
- Ravito automatique : 300 pignons pour 24 h ou 6 000 pignons pour 30 jours. Il relance une fringale au gel tout de suite et, sinon, passe toutes les 2 h, comme un joueur actif.
- Stats avancées et export de trace : 4 000 pignons, définitif.

**Équipement et cosmétiques**

- Équipement par niveau : 1 500, 5 000 ou 13 000 pignons (78 000 pour le plafond, réglé au simulateur, phase 1).
- Bonus total plafonné à +5 % de vitesse et −5 % de consommation.
- Cosmétiques de 500 à 20 000 pignons.

**Confidentialité**

- Pseudo obligatoire ; ni vrai nom ni photo, seulement l'avatar du cycliste.
- Compte « jeune » avant 15 ans, avec consentement parental par e-mail.
- Suppression du compte possible depuis les réglages.

## Notes complémentaires

- **Hypothèses non vérifiées :** la place libre sur le marché, l'appétit du public prouvé par les jeux de voile virtuelle, les taux de conversion (2 à 5 %) et les seuils de rétention. Ce sont des repères généraux, non sourcés.
- **Équilibrage à recalculer au simulateur :** profils de joueurs, journée type, ratio de l'économie, gain du joueur météo, choix de 5 ou 10 pignons par km.
- **Équilibrage de la phase 1 (2 décembre 2026) :** avec les trois réglages ci-dessus (vent sur la consommation, ravito automatique toutes les 2 h, équipement à 1 500 / 5 000 / 13 000), les quatre critères d'équilibre sont dans la cible : premier équipement au jour 5, plafond en 13,6 semaines, acheteur +2,0 % et joueur météo +12,0 % de km (moyenne de 8 graines). Le GDD garde les valeurs d'avant.
- **Dépendances à vérifier :** licences d'usage commercial des données publiques d'altitude et de cartographie, règles des stores sur les achats intégrés et les mineurs.
- **Juridique :** dépôt de la marque Kilomania à l'INPI (classes 9 et 41, voire 28), avec une vigilance sur l'app Cyclomania au nom proche ; relecture de la politique de confidentialité (RGPD, consentement parental).
- **Moyens :** développement seul, à temps partiel, avec Claude Code. Environ 10 semaines jusqu'au test fermé et 18 semaines jusqu'à la monétisation : ce sont des estimations.
- **Marques :** aucune vraie marque dans le jeu avant un contrat signé.
- **Après le lancement :** Europe puis monde, marques partenaires (nutrition vers 5 000 joueurs actifs par mois, vélos vers 50 000), clubs, événements des grandes courses, fantômes d'amis.

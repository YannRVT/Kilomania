# Kilomania — Game Design Document

Dec 1, 2026 · @Y

## 1. Vision

Kilomania (anciens noms de travail : Pedaled, KM 0) est un jeu mobile idle en réseau (Android et iOS) où un cycliste roule en temps réel sur les vraies routes de France, puis du monde, même quand l'application est fermée. Le joueur ne pédale pas : il choisit ses étapes, gère l'énergie de son coureur (manger, faire une pause, choisir son heure de coucher) et accumule kilomètres et dénivelé pour grimper dans les classements.

**Pitch en une phrase :** « Ton cycliste roule pendant que tu vis ta vie. Choisis ta route, nourris-le au bon moment, et vise le Tour de France des kilomètres. »

**Public visé :** cyclistes amateurs et fans de vélo (Tour de France, cyclosportives), 25 à 55 ans, qui aiment la géographie, les cols mythiques et les jeux qu'on consulte 3 à 6 fois par jour pendant 1 à 2 minutes.

**Piliers de design :**

1. **Vrai monde, vraie route.** Villes, routes et cols existent réellement. Passer le Galibier dans le jeu doit évoquer le vrai Galibier.
2. **Idle mais pas passif.** Le coureur avance seul, mais les bonnes décisions (itinéraire, ravitaillement, météo, heure de coucher) font une nette différence sur une journée (écart exact à calibrer au simulateur, voir section 5).
3. **Collection et fierté.** Badges de cols, régions, massifs et paliers de kilomètres : la carte du joueur devient son palmarès.
4. **Équitable.** Payer fait gagner du temps et du style, jamais une victoire achetée dans les classements.
5. **Social léger.** Amis, pays et monde : on se compare chaque semaine, sans obligation de jouer ensemble.

## 2. Boucle de jeu

Le coureur avance en continu sur un itinéraire choisi par le joueur ; le joueur intervient seulement pour décider où aller et quand manger. Tout le reste (vitesse, fatigue, sommeil) est simulé par le serveur, application ouverte ou fermée.

&#91;embedded content: boucle de jeu · 6 étapes\]

Les pignons gagnés en roulant achètent des gels et barres qui prolongent la journée de route ; l'XP fait monter le niveau, qui rend le coureur plus rapide et plus endurant.

**Trois boucles imbriquées :**

| Échelle | Ce que fait le joueur | Récompense |
| --- | --- | --- |
| Session (1 à 2 min, 3 à 6 fois par jour) | Vérifie la position, mange, choisit la prochaine ville, surveille la météo | Notifications de col, de ville, de badge |
| Journée | Enchaîne 3 à 8 villes, planifie son sommeil sur sa propre nuit | 150 à 260 km, 800 à 1 500 pignons |
| Semaine et saison | Vise un massif, un col mythique ou un palier de km, se bat au classement | Badges, rang hebdo, récompenses de ligue |

**Règles de base :**

- Le cycliste roule en temps réel continu, y compris app fermée.
- Le joueur choisit sa prochaine ville ; l'itinéraire suit les vraies routes (OpenStreetMap) et donne distance, D+ et cols traversés avant validation.
- Le joueur peut mettre jusqu'à 3 étapes en file d'attente (jusqu'à 6 avec le profil Aventurier, voir 3.8).
- À l'arrivée sans étape suivante, le coureur s'arrête et récupère lentement (repos, 5 %/h).
- Énergie à 0 % en journée : **fringale**. Le coureur s'arrête au bord de la route, récupère 5 %/h sans XP et repart seul à 30 % ; le joueur peut le nourrir pour repartir tout de suite.
- Le coureur dort uniquement pendant la **nuit calquée** sur celle du joueur (voir 3.4). Pas de sieste en journée ; un bouton « Pause » arrête le coureur (5 %/h, sans XP).
- Les autres cyclistes sont visibles sur la carte (peloton, voir 3.6).

## 3. Systèmes de jeu

La vitesse dépend de quatre facteurs multipliés (niveau, pente, énergie, météo), et l'énergie se vide avec la distance et le dénivelé. Toutes les valeurs ci-dessous sont des points de départ à régler avec le simulateur (voir roadmap, phase 0).

### 3.1 Le cycliste

- Choix homme ou femme à la création, avec prénom, maillot et vélo de départ.
- Recommandation : homme et femme ont **exactement les mêmes stats** (différence purement visuelle), pour un classement unique sans débat.
- Caractéristiques : niveau (1 à 50 au lancement), énergie (0 à 100 %), estomac (0 à 50), forme (bonus temporaire après une bonne nuit).

### 3.2 Vitesse

```latex
v = v_{plat}(L) \times f_{pente} \times f_{énergie} \times f_{météo} \times f_{équipement}
```

```latex
v_{plat}(L) = \min\left(52,\; (18 + 0{,}5 \times (L - 1)) \times bonus\right) \quad \text{km/h}
```

Un coureur niveau 1 roule à 18 km/h sur le plat, niveau 10 à 22,5 km/h, niveau 30 à 32,5 km/h, niveau 50 à 42,5 km/h. Plafond absolu sur le plat : 52 km/h, comme les pros, tous bonus compris (équipement, forme, vent de dos). Seul un coureur niveau 50, équipé au maximum, en forme et vent dans le dos s'en approche.

| Facteur | Règle | Exemple |
| --- | --- | --- |
| Pente en montée | f = 1 / (1 + 0,12 × pente %) | 7 % : ×0,54, soit 12 km/h au niveau 10 |
| Pente en descente | f = 1 + 0,04 × pente %, plafond 55 km/h | −6 % : ×1,24 |
| Énergie | 100 à 50 % : ×1,00 · 50 à 20 % : ×0,92 · moins de 20 % : ×0,80 | Le « coup de fringale » se voit et pousse à manger |
| Météo | Vent de face jusqu'à ×0,85 · vent de dos jusqu'à ×1,10 · pluie ×0,95 · neige au col : col fermé | Fronts générés par le serveur, vent comparé au cap de la route (voir 3.7) |
| Nuit | ×0,90 sans éclairage, ×1,00 avec | Accroche pour l'équipement « éclairage » |
| Équipement | Bonus total plafonné à +5 % de vitesse | Voir section 6 |

Sur un parcours français moyen (environ 8 m de D+ par km), la vitesse moyenne vaut à peu près 92 % de la vitesse sur le plat.

### 3.3 Énergie et nutrition

```latex
\Delta E = -\left(1\% \times km + 1\% \times \frac{D+}{100\,m}\right) \times (1 - 0{,}005 \times (L-1)) \times f_{chaleur}
```

- Plein d'énergie au niveau 1 : environ 100 km de plat. Au niveau 50, la consommation baisse de 24,5 %, soit environ 132 km.
- Chaleur au-delà de 30 °C : consommation ×1,20.
- **Gel** : 200 pignons, +25 % d'énergie **immédiate**, occupe 25 points d'estomac. Le ravito d'urgence : sortir d'une fringale, attaquer un col.
- **Barre** : 120 pignons, +15 % d'énergie **diffusée sur 2 h** (+7,5 %/h), occupe 15 points d'estomac. Le ravito planifié : manger avant d'avoir faim pour rester au-dessus de 50 %.
- Gel et barre ont le même coût par % d'énergie (8 pignons) et le même rendement par point d'estomac (1 %), pour ne pas toucher au plafond de l'estomac.
- **Estomac** (la limite de ravito) : capacité 50 points, digère 5 points par heure. On ne peut donc pas avaler plus de 2 gels d'affilée, et le maximum soutenable est d'environ +120 % d'énergie par 24 h. C'est la règle qui empêche le coureur de rouler sans fin, que le joueur paie ou non.
- Manger est impossible pendant le sommeil, mais possible pendant une fringale ou une pause.

### 3.4 Sommeil et récupération

**Nuit calquée (validé) :** le seul sommeil du jeu. Le coureur s'endort automatiquement à l'heure de coucher du joueur et se réveille 8 h plus tard, pour que le joueur ne rate ni les cols ni les ravitos.

- Durée fixe : 8 h. Le joueur choisit seulement l'heure de coucher, entre 20 h et 2 h (réveil entre 4 h et 10 h) ; par défaut 23 h à 7 h.
- Heure locale du téléphone. Une modification par jour au maximum, appliquée à partir de la nuit suivante.
- Récupération pendant la nuit : +12,5 % d'énergie par heure, soit un plein en 8 h.
- Le sommeil fait aussi progresser : +2 XP par heure dormie (adaptation à l'entraînement).
- Une nuit d'au moins 7 h donne la **forme** : +3 % de vitesse pendant les 3 heures suivantes.
- Réveil anticipé possible (par exemple pour profiter d'une accalmie météo), sans bonus de forme si la nuit a duré moins de 7 h.

**En journée (pas de sommeil) :**

- **Fringale** (énergie à 0 %) : arrêt sur place, +5 %/h sans XP, reprise automatique à 30 %. Le joueur peut manger pour repartir tout de suite.
- **Pause** volontaire : arrêt sur place, +5 %/h sans XP (attendre la réouverture d'un col, laisser passer une tempête, retarder une arrivée).
- **Repos** à l'arrivée sans étape suivante : +5 %/h, sans XP.
- Une seule vitesse de récupération en journée (5 %/h), pour qu'aucune astuce ne batte le fait de manger ou de rouler.

### 3.5 Niveau

```latex
XP = km + \frac{D+}{50\,m} + 2 \times h_{sommeil}
```

```latex
XP_{cumul}(L) = 100 \times (L-1)^{1{,}6}
```

| Niveau | XP cumulée | Atteint en (joueur actif) |
| --- | --- | --- |
| 2 | 100 | moins d'une journée |
| 5 | 919 | 4 jours |
| 10 | 3 363 | 2 semaines |
| 20 | 11 117 | 6 semaines |
| 30 | 21 869 | 11 semaines |
| 50 | 50 619 | 5 à 6 mois |

Chaque niveau donne +0,5 km/h sur le plat et −0,5 % de consommation. Tous les 10 niveaux : un objet cosmétique et un emplacement d'équipement débloqué.

### 3.6 Itinéraire et carte

- Le joueur choisit une ville (ou un col, ou un lieu mythique) dans un rayon de 5 à 150 km.
- Le serveur calcule l'itinéraire vélo sur les routes OpenStreetMap et affiche : distance, D+, profil d'altitude, cols traversés, durée estimée, nombre de gels conseillés.
- Deux variantes proposées quand elles existent : « la plus courte » et « la plus montagneuse ».
- Ville atteinte pour la première fois : +20 pignons. Ville déjà visitée : 0.
- **Changer d'itinéraire est gratuit**, pour l'étape en cours comme pour la file, avec une limite d'un changement toutes les 10 minutes. C'est le cœur de la stratégie météo.
- **Anti-farm :** au-delà de 3 montées d'un même col dans une journée, ce col ne rapporte plus de pignons de D+ (km et XP restent comptés). L'astuce devient un défi assumé avec le badge « Everesting » (voir 6.2).
- Frontières et littoral : la carte est limitée à la France métropolitaine au lancement ; la Corse arrive avec une liaison ferry (traversée instantanée, sans km), depuis Marseille, Toulon ou Nice.

**Départ commun (validé) :** tous les coureurs partent de Paris, au point zéro des routes de France devant Notre-Dame. Tout le monde commence au même endroit, ce qui rend les premières comparaisons entre amis lisibles.

**Parcours de la première semaine (facultatif) :** le premier vrai relief est loin de Paris (Morvan à environ 250 km, Alpes à 550 km et plus). Pour ne pas perdre les joueurs la première semaine, on place des objectifs proches :

- Jour 1 : badge « lieu mythique » des Champs-Élysées au départ, puis les côtes de la vallée de Chevreuse (petits cols de 4e catégorie).
- Jours 2 à 4 : choix d'une première grande direction, qui donne une identité au joueur : Roubaix et ses pavés (environ 220 km), la Normandie et la mer (environ 200 km), ou le Morvan et ses premiers vrais cols (environ 250 km).
- Défis quotidiens adaptés au niveau 1 pendant 7 jours, et badges de palier atteignables : 100 km, première région, premier col.

**Peloton (les autres cyclistes sur la carte) :** les positions sont fictives, donc rien à protéger, et un jeu idle sur une carte vide donne l'impression de rouler seul. On affiche :

- Les **amis** : toujours, avec pseudo et maillot, quelle que soit la distance ; bouton pour centrer la carte sur un ami.
- Le **groupe de ligue** (30 joueurs) : avec pseudo, ce sont les rivaux de la semaine.
- Jusqu'à **20 à 30 joueurs anonymes** dans la zone visible, en petits points, pour une route animée.
- Les comptes « jeune » (moins de 15 ans) apparaissent seulement en points anonymes, sauf pour leurs amis.
- Clic sur un cycliste : pseudo, niveau, étape en cours, badges récents. Pas de chat (pas de modération à gérer au MVP).
- Coût technique faible : chaque joueur a déjà sa chronologie stockée sur le serveur (voir 9.1) ; une requête PostGIS « joueurs dans cette zone » rafraîchie toutes les quelques minutes suffit.

### 3.7 Météo

La météo est une décision stratégique, comme le routage dans un jeu de voile : choisir de passer le Ventoux demain matin avant le mistral, ou avancer son coucher pour rouler pendant l'accalmie de l'aube.

- Météo **générée** (pas de météo réelle) par le serveur, par zone d'environ 50 × 50 km et par heure : vent (force et direction), pluie, température, neige en altitude.
- **Fronts qui se déplacent** d'une zone à l'autre, au lieu d'un tirage indépendant chaque heure, pour qu'il y ait quelque chose à anticiper. Graine fixe : la météo est déterministe et rejouable.
- Probabilités selon la saison et la région : plus de vent sur la côte, neige l'hiver au-dessus de 1 500 m, chaleur l'été dans le Sud.
- Tous les coureurs d'une même zone ont la même météo à la même heure, pour garder les classements équitables.
- **Prévision à 48 h**, de plus en plus floue : exacte jusqu'à 6 h, fourchette entre 6 h et 24 h (par exemple « vent de 15 à 30 km/h, secteur ouest »), simple tendance au-delà. La météo réelle reste toujours dans la fourchette annoncée : pas de faux bulletin.
- Événements rares : col fermé pour neige, canicule, tempête, annoncés avant validation de l'étape.
- Objectif d'équilibre : un « joueur météo » qui optimise ses départs et son heure de coucher gagne +10 à +15 % par rapport au joueur actif, pas plus, pour que la météo ne devienne pas obligatoire (à mesurer au simulateur).
- Aucun coût d'API et aucune dépendance externe.

### 3.8 Profils de coureur (gagnés en roulant)

Trois profils se débloquent uniquement en jouant, jamais en payant, chacun en trois paliers. Ils sont cumulables et récompensent le style de jeu choisi.

| Profil | Condition (palier 1 / 2 / 3) | Effet (palier 1 / 2 / 3) |
| --- | --- | --- |
| Grimpeur | 10 / 50 / 150 cols franchis | +3 / +6 / +10 % de vitesse en montée |
| Baroudeur | 1 000 / 5 000 / 20 000 km parcourus | −3 / −6 / −10 % de consommation d'énergie |
| Aventurier | 25 / 100 / 300 nouvelles villes découvertes | 4 / 5 / 6 étapes programmables en file (au lieu de 3) |

Chaque palier donne aussi un badge et un maillot distinctif. Ces bonus s'ajoutent au plafond d'équipement, car ils récompensent le temps de jeu ; le plafond de 52 km/h sur le plat reste absolu.

## 4. Économie des pignons

Un joueur actif gagne environ 1 550 pignons par jour et en dépense environ 950 en ravito : il lui reste près de 600 pignons par jour pour l'équipement. Les gels sont volontairement « à perte » (un gel coûte 200 et rapporte environ 150 en roulant), ce qui retire en continu des pignons du jeu et donne de la valeur à chaque pignon.

### 4.1 Sources

| Source | Gain | Remarque |
| --- | --- | --- |
| 1 km parcouru | 4 pignons | 5 à l'origine, baissé à l'arrivée des défis quotidiens puis des récompenses de ligue pour garder le ratio de l'économie |
| 100 m de D+ | 10 pignons | Relevé de 5 à 10 pour rendre la montagne rentable ; plus rien au-delà de 3 montées d'un même col par jour |
| Col catégorie 4 / 3 / 2 / 1 / HC | 20 / 30 / 40 / 50 / 100 pignons | Plein tarif au premier passage, 25 % ensuite (anti-farm) |
| Nouvelle ville | 20 pignons | Première visite seulement |
| Badge débloqué | 10 à 500 pignons | Selon la rareté ; badge de col selon sa catégorie (10 en cat. 4 à 100 en HC) |
| Défi quotidien (ex. « 30 km avant midi ») | 50 à 100 pignons | 3 défis par jour |
| Classement hebdo | 200 à 2 000 pignons | Selon la ligue et le rang |

### 4.2 Dépenses

| Dépense | Prix | Rôle |
| --- | --- | --- |
| Gel | 200 pignons (+25 % d'énergie) | Ravito principal |
| Barre | 120 pignons (+15 % d'énergie sur 2 h) | Ravito planifié, à manger avant d'avoir faim |
| Équipement niveau 1 / 2 / 3 | 1 500 / 4 000 / 8 000 pignons | Petits bonus plafonnés (section 6) |
| Cosmétiques (maillot, casque, vélo, couleur de trace) | 500 à 5 000 pignons | Aucun effet de jeu |

### 4.3 Garde-fous

- L'estomac (+120 % d'énergie max par 24 h) borne l'effet des achats de ravito, pour tous les joueurs.
- Pignons de cols et de villes surtout au premier passage : le jeu pousse à explorer, pas à tourner en rond.
- Pignons de D+ plafonnés à 3 montées d'un même col par jour. Changer d'itinéraire reste gratuit (l'ancien coût de 50 pignons punissait la stratégie météo sans bloquer le farm).
- Ratio à surveiller : pignons gagnés par jour ÷ coût du ravito max par jour. Cible : entre 1,3 et 1,6 pour un joueur actif (actuellement 1,6). En dessous, les joueurs gratuits stagnent ; au-dessus, les gels deviennent sans intérêt.
- Si on passe à 10 pignons par km plus tard, il faut doubler aussi le prix des gels, barres et équipements pour garder le même équilibre.

## 5. Simulation d'une journée type

> **À refaire au simulateur (décisions du 1er décembre 2026).** Les chiffres ci-dessous datent d'avant la nuit calquée de 8 h, la fringale et la nouvelle barre. Estimation rapide avec les nouvelles règles : le joueur passif tombe à environ 126 km par jour au lieu de 158, soit un écart d'environ +89 % avec le joueur actif au lieu de +50 %. Les 238 km du joueur actif sont repris sans recalcul ; il a désormais 16 h de route possible par jour. La journée heure par heure, le ratio de l'économie (4.3) et le profil « joueur météo » sont aussi à recalculer.

Avec ces formules, un joueur gratuit actif fait 50 % de km de plus qu'un joueur passif, et un gros acheteur de pignons ne fait que 5 % de plus que le gratuit actif. L'effort et les bonnes décisions comptent dix fois plus que la carte bancaire.

Hypothèses : coureur niveau 10, parcours moyen avec 8 m de D+ par km, une ville toutes les 30 km, un col de catégorie 3 par jour, météo neutre, 24 h de temps réel.

| Profil | Comportement | Heures roulées | Km | D+ | Pignons gagnés | Pignons dépensés en ravito |
| --- | --- | --- | --- | --- | --- | --- |
| A. Gratuit passif | Ouvre l'app 1 fois, ne mange jamais | 7,7 h | 158 | 1 268 m | 1 055 | 0 |
| B. Gratuit actif | Ouvre l'app 4 à 6 fois, mange jusqu'à la limite de l'estomac | 11,5 h | 238 | 1 902 m | 1 567 | 960 |
| C. Acheteur de pignons | Ravito automatique et équipement au plafond, payés avec des pignons achetés | 11,5 h | 250 | 2 000 m | 1 647 | 960 |

Au niveau 30, les mêmes profils donnent 191, 286 et 301 km par jour : l'écart acheteur contre gratuit actif reste autour de 5 %.

**Journée du profil B, heure par heure (heure de Paris) :**

1. 7 h : le coureur se réveille à 100 %. Le joueur choisit Grenoble puis Bourg-d'Oisans (2 étapes en file).
2. 10 h 30 : notification « énergie 35 % ». Le joueur avale un gel et une barre (40 points d'estomac).
3. 13 h : arrivée à Bourg-d'Oisans, +20 pignons. Le joueur valide la montée de l'Alpe d'Huez (HC, +100 pignons, badge « lieu mythique »).
4. 16 h : nouveau gel, l'estomac a digéré.
5. 19 h 30 : dernier gel et une barre.
6. 22 h : énergie à 0 %, fringale jusqu'au coucher de 23 h (à revoir au simulateur avec les nouvelles règles). Réveil le lendemain à 7 h, avec le bonus de forme.

Ce qu'il faut vérifier au prototype : que le joueur passif ne décroche pas trop (sinon il quitte le jeu), et que le gratuit actif puisse s'offrir son premier équipement en moins d'une semaine (actuellement 1 500 pignons pour environ 600 de reste par jour, soit 3 jours), puis atteindre le plafond d'équipement en 12 à 16 semaines.

## 6. Équipements, badges et classements

### 6.1 Équipements

L'équipement donne de petits bonus plafonnés (+5 % de vitesse et −5 % de consommation au total) et sert surtout de vitrine pour des marques partenaires. Prix par niveau : 1 500 / 4 000 / 8 000 pignons. Le plafond s'atteint avec vélo, roues, casque et bidon au niveau 3, soit 54 000 pignons : 12 à 16 semaines pour un joueur gratuit actif. Un acheteur peut y arriver plus vite (environ 40 € de pignons), mais pas plus haut.

| Emplacement | Effet (niveau 1 / 2 / 3) | Déblocage |
| --- | --- | --- |
| Vélo (cadre) | +1 / +2 / +3 % de vitesse | Dès le niveau 1 |
| Roues | +0,5 / +1 / +2 % de vitesse sur le plat | Niveau 10 |
| Casque et tenue | −1 / −2 / −3 % de consommation | Niveau 10 |
| Chaussures et pédales | +2 / +4 / +6 % de vitesse en montée | Niveau 20 |
| Éclairage | Supprime le malus de nuit | Niveau 5 |
| Bidon | −0,5 / −1 / −2 % de consommation | Niveau 20 |

Partenariats de marque : chaque objet peut exister en version « marque » (vélo, casque, nutrition). Le bonus est identique à la version générique ; la marque paie pour la visibilité (objet mis en avant, défi sponsorisé, maillot de marque offert). On commence sans marque au MVP, avec des objets génériques, puis on démarche les marques avec des chiffres d'audience.

**Marques à approcher (idées, aucune contactée) :**

| Catégorie | Marques françaises | Pourquoi |
| --- | --- | --- |
| Nutrition | Overstims, Baouw, Meltonic | Gels et barres sont le cœur du jeu : placement naturel |
| Vélos | Lapierre, Look, Time, Van Rysel (Decathlon) | Le vélo est l'objet le plus visible à l'écran |
| Textile et casques | Café du Cycliste, Ekoï, Le Coq Sportif | Les maillots sont les cosmétiques les plus désirés |
| Roues | Mavic | Correspond à l'emplacement « roues » |

Commencer par la nutrition, marques plus petites et réactives, vers 5 000 joueurs actifs par mois ; les grandes marques de vélo plutôt à partir de 50 000. Aucun vrai nom de marque dans le jeu avant un contrat signé.

### 6.2 Badges

| Famille | Exemples | Nombre au lancement |
| --- | --- | --- |
| Cols | Galibier, Tourmalet, Ventoux, Izoard, Aubisque ; un badge par col catégorisé | \~300 |
| Régions | Un badge par région traversée, version or si toutes les préfectures sont visitées | 13 + 13 |
| Massifs | Alpes, Pyrénées, Massif central, Vosges, Jura, Corse : bronze, argent, or selon le nombre de cols | 6 × 3 |
| Lieux mythiques | Alpe d'Huez, Mont Ventoux, Champs-Élysées, Roubaix, Planche des Belles Filles | \~30 |
| Paliers de km | 100, 1 000, 5 000, 10 000, 40 075 (tour de la Terre), 100 000 km | 6 |
| Paliers de D+ | 8 849 m (Everest), 50 000 m, 100 000 m, 1 000 000 m | 4 |
| Spéciaux | Sous la neige, 3 cols HC en une semaine, Everesting (8 849 m de D+ sur un même col en 48 h) | \~15 |

Les badges s'affichent sur une carte de France qui se colore au fil des visites : c'est le palmarès visible du joueur.

### 6.3 Classements hebdomadaires

Chaque semaine (lundi 0 h au dimanche 23 h 59, heure de Paris), des classements en parallèle : ligue, amis, pays, mondial.

- **Ligues** : paliers Bronze, Argent, Or, Platine, Diamant, gagnés aux résultats. Tout le monde commence en Bronze ; chaque semaine, les 5 premiers d'un groupe montent et les 5 derniers descendent. **Dans chaque palier, les groupes de 30 sont formés par niveau proche** (un niveau 5 affronte des niveaux 3 à 8, pas un niveau 40). Les récompenses en pignons viennent de la ligue, pas du classement mondial.
- **Score de ligue unique : km + D+/50 m** (l'XP gagnée en roulant, sans l'XP de sommeil). 1 000 m de D+ valent autant que 20 km : la montagne ne pénalise pas au classement.
- **Amis** : ajout par code ami ou par lien de partage (SMS, WhatsApp), **sans import des contacts**. Fil d'activité simple (« Marie a passé le Tourmalet »).
- **Amis, pays et mondial** : classements de prestige, sans récompense en pignons, au choix en kilomètres ou en D+, avec badge « Top 100 ».
- **Confidentialité** : pseudo obligatoire, jamais de vrai nom ni de photo (avatar du cycliste uniquement). Vérification de l'âge à l'inscription : les moins de 15 ans ont un compte « jeune », absent des classements pays et monde, avec un fil d'activité visible des seuls amis et une demande de consentement envoyée aux parents par e-mail (RGPD). Politique de confidentialité à faire relire avant le lancement.
- Pas de classement séparé gratuit et payant : avec un écart de 5 %, ce n'est pas nécessaire et cela stigmatiserait les payants.

## 7. Monétisation

Le seul achat en argent réel est celui des **pignons**. Tout le reste (ravito, équipement, cosmétiques, options de confort) s'achète en pignons, qu'ils aient été gagnés en roulant ou achetés. Le joueur n'a qu'une monnaie à comprendre, et un joueur gratuit peut tout obtenir en roulant plus longtemps.

### 7.1 Packs de pignons (seule offre payante)

| Pack | Prix | Pignons | Bonus |
| --- | --- | --- | --- |
| Bidon | 0,99 € | 1 000 | — |
| Musette | 4,99 € | 5 500 | +10 % |
| Sacoche | 9,99 € | 12 000 | +20 % |
| Coffre de voiture suiveuse | 19,99 € | 26 000 | +30 % |
| Camion d'équipe | 49,99 € | 70 000 | +40 % |

Premier achat : pignons doublés, une seule fois par compte. C'est le levier de conversion le plus fort, sans créer d'offre à part.

### 7.2 Ce que les pignons achètent en plus du ravito

Pour que l'achat de pignons ait de la valeur alors que l'estomac limite la nourriture, il faut des dépenses attractives qui ne cassent pas l'équité :

| Achat en pignons | Prix | Effet | Pourquoi ce n'est pas pay-to-win |
| --- | --- | --- | --- |
| Ravito automatique | 300 pignons pour 24 h ou 6 000 pour 30 jours | Le coureur mange seul au bon moment, dans la limite de l'estomac | Fait ce qu'un joueur gratuit actif fait à la main |
| Stats avancées et export GPX | 4 000 pignons, définitif | Graphiques, historique détaillé, trace à partager | Aucun effet de jeu |
| Équipement | 1 500 à 8 000 pignons par pièce, 54 000 pour le plafond | Bonus plafonnés (+5 % vitesse, −5 % consommation) | Même plafond pour tous |
| Cosmétiques | 500 à 20 000 pignons | Maillots de clubs et d'époque, vélos, couleurs de trace, animations | Purement visuel |
| Marques partenaires (phase 2) | Contrat B2B, pas le joueur | Défis sponsorisés, objets de marque | Bonus identiques aux objets génériques |

Les profils Grimpeur, Baroudeur et Aventurier (section 3.8) ne s'achètent pas.

**Règles d'éthique à tenir :**

- Pas de loot box ni de tirage aléatoire payant (interdit ou encadré dans plusieurs pays européens, et mal perçu).
- Pas de « mur » : un joueur gratuit peut tout débloquer, en jouant plus longtemps.
- Prix affichés en euros à côté des pignons dans la boutique.
- Zéro publicité dans le jeu pour le moment (décision du 1er décembre 2026).

**Ordre de grandeur à viser :** dans ce genre de jeu, 2 à 5 % des joueurs actifs achètent chaque mois. Avec 10 000 joueurs actifs par mois, 3 % d'acheteurs et un panier moyen de 8 € par mois, on obtient environ 2 400 € bruts par mois, avant la commission des stores (15 % pour les petits éditeurs). Ce sont des hypothèses générales, non sourcées, à vérifier.

## 8. Écrans principaux

L'écran Carte est le cœur du jeu : 80 % des sessions doivent pouvoir se faire depuis lui, en moins de 30 secondes. Navigation par une barre en bas à 5 onglets : Carte, Ravito, Garage, Classements, Profil.

| Écran | Contenu | Action principale | MVP |
| --- | --- | --- | --- |
| Onboarding | Choix homme ou femme, prénom, maillot, départ commun à Paris, tutoriel de 3 écrans | Lancer la première étape | Oui |
| Carte | Position en direct, trace parcourue, étape en cours, jauges énergie et estomac, icône météo, vitesse, ETA, peloton (joueurs anonymes autour ; amis et groupe de ligue en v0.2) | Manger, pause, voir l'étape | Oui |
| Calque météo | Prévision à 48 h de plus en plus floue, animation des fronts | Planifier la route et le coucher | v0.2 |
| Choix d'étape | Villes, cols et lieux proposés autour, profil d'altitude, km, D+, cols, durée, gels conseillés, prévision météo à 6 h | Valider l'étape ou la mettre en file | Oui |
| Ravito (musette) | Stock de gels et barres, estomac, achat rapide | Manger | Oui |
| Nuit | Heure de coucher (20 h à 2 h, 8 h fixes), état de récupération | Régler le coucher, réveil anticipé | Oui |
| Profil et stats | Niveau, XP, km et D+ totaux, carte des visites, historique des étapes | Partager une étape | Oui |
| Badges (palmarès) | Carte de France colorée, collections par famille, progression | Voir le prochain badge | v0.2 |
| Classements | Amis, pays, monde, ligue ; km ou D+ ; semaine en cours et passée | Ajouter un ami | v0.2 |
| Garage | Emplacements d'équipement, cosmétiques, aperçu du cycliste | Équiper | v0.3 |
| Boutique | Packs de pignons, options, cosmétiques, offres de marque | Acheter | v0.3 |
| Réglages | Notifications, unités, compte, confidentialité | — | Oui |

**Notifications push (essentielles pour un jeu idle) :** trois niveaux de priorité, chacune désactivable.

| Priorité | Notifications | Règle |
| --- | --- | --- |
| 1. Il faut agir | Énergie sous 30 %, fringale, arrivée sans étape suivante, météo dangereuse sur l'itinéraire (col fermé, tempête) | Toujours envoyées, hors plafond |
| 2. Fierté | Col HC ou de 1re catégorie, badge rare, montée de palier de ligue | Maximum 6 par jour |
| 3. Information | Autres cols, nouvelle ville, dépassé par un ami, reprise après fringale | Regroupées dans un résumé (« 3 cols et 2 villes depuis ce matin ») |

- Pas de notification « coureur endormi » ni « réveil » : avec la nuit calquée, le joueur dort en même temps que son coureur.
- Silence pendant les heures de nuit du joueur ; résumé au réveil.
- Anti-spam : pas deux notifications du même type à moins d'1 h d'écart.
- Le serveur applique ces règles quand il programme les notifications à partir de la chronologie (9.1).

## 9. Architecture technique

Recommandation : **Flutter + Supabase**. Flutter donne une seule base de code Android et iOS avec une bonne carte (MapLibre) ; Supabase apporte Postgres avec PostGIS, indispensable pour les requêtes géographiques (villes proches, cols sur un tracé). Firebase reste possible, mais sa base NoSQL se prête mal à la géographie et aux classements.

&#91;embedded content: architecture · app, Supabase, 4 services externes\]

L'app n'envoie que des intentions (« choisir cette ville », « manger un gel », « faire une pause ») ; le serveur vérifie, calcule et renvoie l'état. Un joueur qui modifie l'app ne peut donc rien gagner.

### 9.1 Simulation « paresseuse » (le point clé)

On ne fait pas tourner une boucle toutes les secondes pour chaque joueur. Le serveur stocke un **état** (position sur le tracé, énergie, estomac, statut, horodatage) et le fait avancer jusqu'à « maintenant » seulement quand on en a besoin : ouverture de l'app, action du joueur, calcul du classement, notification.

1. Le tracé est découpé en segments de 100 m avec leur pente.
2. Pour avancer de t0 à t1, on parcourt les segments en appliquant les formules (vitesse, consommation), on change de statut (fringale, nuit, reprise) et on ajoute les gains (km, D+, cols, villes).
3. La météo (fronts générés avec une graine fixe) est déterministe et rejouable.
4. À chaque calcul, le serveur prévoit aussi les prochains événements (énergie sous 30 %, fringale, nuit, arrivée) et programme les notifications push correspondantes.

**Chronologie envoyée à l'app (validé) :** à chaque action ou ouverture de l'app, le serveur calcule environ 6 h de chronologie (heure, position, énergie, vitesse), jusqu'au prochain événement ou à la fin de la prévision météo exacte. L'app ne contient aucune formule de jeu : elle anime le coureur entre ces points. Avantages : une seule source de vérité (anti-triche), fonctionnement sans réseau pendant plusieurs heures, batterie préservée. La même chronologie sert à afficher les autres cyclistes (peloton).

**Moteur unique en TypeScript :** le simulateur de la phase 0 devient le moteur des fonctions serveur Supabase (elles aussi en TypeScript). Les formules sont écrites et testées une seule fois.

### 9.2 Données et services

| Besoin | Choix proposé | Remarque |
| --- | --- | --- |
| Routage vélo | GraphHopper auto-hébergé (profil vélo) | Alternatives : Valhalla, OSRM ; un serveur pour la France suffit au début. Le routeur ne fournit que la **forme du tracé** |
| Altitude (D+, pentes, cols) | Notre propre traitement : tracé découpé en segments de 100 m, altitude lue dans un modèle de relief stocké dans PostGIS | France : BD ALTI 25 m (IGN). Europe et monde plus tard : Copernicus GLO-30, plus propre que SRTM. Une seule chaîne pour le jeu, la carte et les badges. Licences IGN et Copernicus à vérifier pour un usage commercial |
| Villes | OpenStreetMap (place = city, town, village) | Import unique, mise à jour mensuelle |
| Cols | OpenStreetMap (mountain\_pass) + catégorie calculée (longueur × pente moyenne) avec notre altitude, puis figée en base | Liste des cols mythiques saisie à la main |
| Fond de carte | MapLibre + tuiles OpenFreeMap ou MapTiler | Gratuit ou peu cher au début |
| Météo | Générateur de fronts côté serveur, graine fixe | Par zone et par heure, selon saison et région ; prévision à 48 h ; aucun coût |
| Achats | RevenueCat | Gère Apple et Google, vérifie les reçus |
| Push | Firebase Cloud Messaging | Fonctionne aussi pour iOS |

### 9.3 Anti-triche

- Tout calcul de jeu côté serveur ; l'horloge de référence est celle du serveur.
- Achats validés par reçu (RevenueCat), jamais sur parole de l'app.
- Limites de fréquence sur les actions (ex. 1 changement d'itinéraire toutes les 10 minutes, 1 changement d'heure de coucher par jour).
- Détection d'anomalies sur les classements (km par jour au-delà du maximum théorique).

### 9.4 Carte stylisée à partir des données IGN

Recommandation : oui, c'est une bonne idée pour donner une identité forte au jeu, en 2D stylisée d'abord et en 3D plus tard. Depuis le 1er janvier 2021, les données publiques de l'IGN sont libres et gratuites ([source](https://next.ink/brief_article/les-donnees-publiques-de-lign-libres-et-gratuites-des-le-1er-janvier-2021/)).

- **Données :** BD TOPO pour les routes, villes, forêts et rivières ; BD ALTI 25 m pour le relief (la même source que le calcul des D+ et des cols, voir 9.2), plus juste que les données satellite SRTM. RGE ALTI (1 à 5 m) possible plus tard sur les seuls cols si besoin.
- **Rendu :** un style de carte maison (couleurs vives, forêts dessinées, cols marqués d'un drapeau, villes en icônes) posé sur les vraies routes. On gagne une identité unique, aucun frais de tuiles et un contrôle total.
- **Direction artistique :** créer notre propre univers visuel, sans reprendre le style d'un jeu existant précis.
- **Limite :** l'IGN ne couvre que la France. Pour l'Europe et le monde, il faudra OpenStreetMap. Le pipeline doit donc produire un format commun (tuiles vectorielles) qui accepte l'IGN pour la France et OSM ailleurs.
- **3D façon jeu console :** gros chantier et forte consommation de batterie pour un jeu idle. À garder pour une v2, par exemple une vue 3D au passage des cols mythiques.

### 9.5 Coût serveur selon la zone (estimation)

Le routage mondial reste abordable : quelques centaines d'euros par mois au plus. Le vrai coût, c'est la préparation des données et des imports de plusieurs heures.

| Zone | Mémoire pour le routage vélo avec altitude | Type de serveur | Coût mensuel approximatif |
| --- | --- | --- | --- |
| France | 8 à 16 Go | Serveur virtuel | 15 à 30 € |
| Europe | 32 à 64 Go | Serveur dédié | 50 à 90 € |
| Monde | 128 Go et plus | Serveur dédié haut de gamme | 120 à 250 € |

À ajouter : Supabase Pro (environ 25 $ par mois) et le stockage des tuiles de carte (quelques euros par mois). Ces chiffres sont des ordres de grandeur d'hébergeurs comme Hetzner ou OVH, non vérifiés. Recommandation : l'Europe en v1.x, le monde quand les revenus couvrent les coûts.

## 10. Roadmap MVP

Première version jouable par des testeurs en environ 10 semaines, monétisation en environ 18 semaines, en développant seul avec Claude Code. Les durées sont des estimations à temps partiel.

1. **Phase 0, simulateur (1 à 2 semaines).** Un moteur TypeScript, réutilisé ensuite tel quel par le serveur, qui rejoue 30 jours de jeu pour les profils A (passif), B (actif), C (acheteur) et un profil « joueur météo », avec les formules de ce document et le **générateur de fronts météo**. Sortie : tableau km, pignons, niveau par jour. C'est ici qu'on fixe 5 ou 10 pignons par km, les seuils de fringale et l'écart visé entre profils.
2. **Phase 1, socle (3 semaines).** Projet Flutter, Supabase (auth, base, PostGIS), import des villes et cols de France, service de routage vélo, **traitement de l'altitude BD ALTI** (segments de 100 m, catégories de cols), carte MapLibre.
3. **Phase 2, MVP jouable v0.1 (4 à 5 semaines).** Création du cycliste, choix d'étape, simulation serveur et chronologie, énergie, fringale, estomac, gels et barres, nuit calquée, niveau, pignons, cols et villes, **météo de base** (effets réels, prévision à 6 h sur l'écran d'étape, icône sur la carte), **peloton anonyme**, parcours de la première semaine, notifications push. Test fermé avec 20 à 50 amis (TestFlight et test interne Google Play).
4. **Phase 3, social v0.2 (3 semaines).** Amis (code et lien), classements hebdo amis, pays et monde, ligues, badges, amis et groupe de ligue sur la carte, **calque météo à 48 h** avec animation des fronts et événements rares.
5. **Phase 4, monétisation v0.3 (3 semaines).** Boutique de packs de pignons, achats intégrés (RevenueCat), premier achat doublé, équipements, cosmétiques, options en pignons (ravito auto, stats).
6. **Lancement v1.0 France.** Publication sur les stores, page de présentation, communautés vélo (Strava clubs, forums, réseaux).
7. **Après le lancement.** Europe puis monde, marques partenaires, défis sponsorisés, clubs et équipes, événements calqués sur les grandes courses (« rouler l'étape du jour » pendant le Tour).

## 11. Questions ouvertes

- [ ] **Nom Kilomania :** choisi le 1er décembre 2026. Aucune marque « Kilomania » sur le portail INPI (recherche faite par Y). Écartés : Pedaled (marque PEdALED de Selle Royal Group), KM 0 (marque française « KM0 » n° 4546433 qui couvre les jeux), Gruppetto (apps homonymes). Point de vigilance : une app [Cyclomania](https://mwm.ai/apps/cyclomania/1495253875) existe, au nom proche. Prochaines étapes : réserver le nom de domaine et les comptes réseaux, puis déposer la marque à l'INPI (classes 9 et 41, voire 28), idéalement relu par un conseil en propriété industrielle.

**Tranché le 1er décembre 2026 :** météo purement aléatoire ; D+ à 10 pignons par 100 m ; seul achat en argent réel = les pignons (pas de Pass ni d'abonnement) ; zéro publicité pour le moment ; homme et femme aux stats identiques ; nuit calquée ; départ commun à Paris ; vitesse plafonnée à 52 km/h sur le plat ; profils Grimpeur, Baroudeur, Aventurier ; plafond d'équipement en 12 à 16 semaines ; niveau maximum 50 au lancement, puis extensions ; joueurs mineurs acceptés, mais aucun achat sans accord parental (contrôles parentaux des stores : « Demander l'autorisation d'achat » chez Apple, Family Link chez Google, plus une vérification d'âge à l'inscription). Marques : voir 6.1. Coût du monde : voir 9.5.

**Tranché le 1er décembre 2026 (session de questions, deuxième partie) :**

1. Sommeil : nuit calquée prioritaire, 12,5 %/h ; à 0 % en journée, fringale au lieu du sommeil (3.4).
2. Fringale : 5 %/h sans XP, reprise automatique à 30 %, manger possible (3.4).
3. Plus de sieste en journée : bouton « Pause » à 5 %/h ; réveil anticipé possible, sans bonus de forme (3.4).
4. Nuit : 8 h fixes, coucher entre 20 h et 2 h, un changement par jour (3.4).
5. Météo : fronts qui se déplacent, prévision à 48 h de plus en plus floue, sans faux bulletin (3.7).
6. Itinéraire : changements gratuits (un toutes les 10 min), 3 montées rentables par col et par jour, badge Everesting (3.6, 4).
7. Ravito : gel immédiat à 200 pignons, barre diffusée sur 2 h à 120 pignons (3.3).
8. Ligues : paliers aux résultats, groupes par niveau, score km + D+/50 m (6.3).
9. Architecture : chronologie calculée par le serveur, moteur unique en TypeScript (9.1).
10. Météo dans la roadmap : générateur en phase 0, météo de base en v0.1, calque 48 h en v0.2 (10).
11. Altitude : le routeur donne le tracé, l'altitude vient de notre traitement BD ALTI 25 m (9.2).
12. Notifications : trois niveaux de priorité, silence pendant la nuit du joueur (8).
13. Confidentialité : amis par code ou lien, pas d'import des contacts, comptes « jeune » pour les moins de 15 ans (6.3).
14. Première semaine : objectifs proches de Paris, puis choix Roubaix, Normandie ou Morvan (3.6).
15. Peloton : amis et groupe de ligue avec pseudo, jusqu'à 30 anonymes autour ; anonymes en v0.1 (3.6).

À recalculer au simulateur : section 5 (profils, journée type), ratio de l'économie (4.3), gain du joueur météo.

# Design System — Kilomania

## Product Context
- **Quoi** : un jeu mobile de vélo où ton coureur roule en temps réel sur les vraies routes de France, même quand l'app est fermée. Le joueur choisit ses étapes, le nourrit, le fait dormir, l'équipe.
- **Pour qui** : cyclistes et passionnés de vélo, quelques minutes par jour, souvent dehors.
- **Espace** : jeu mobile en temps réel et cartographie vélo. Références visuelles : les maquettes de `docs/maquette/` (direction reprise, pas leur contenu : pas de watts, de pulsations ni de stratégie « Attaquer / Gérer / Économiser », pas de marque « Route de France » ou « Tour de France »).
- **Type** : app mobile (iPhone, Android), centrée sur la carte.
- **Memorable thing** : « Mon coureur est vraiment dehors, sur la route, en ce moment. »

## Aesthetic Direction
- **Direction** : organique de nuit, en aplats — un paysage de France à la tombée du jour, vu à travers une interface sombre.
- **Décoration** : intentionnelle. Toute la décoration vit dans la carte et la vue coureur ; l'interface n'en porte aucune.
- **Mood** : calme et vivant à la fois. L'interface est un cadre posé et constant ; ce qui bouge et change avec l'heure, c'est la fenêtre sur le coureur.
- **Références** : `docs/maquette/` (bleu sarcelle sombre, turquoise, cartes arrondies, carte satellite, profil d'altitude en aire).

### Carte
- **Vue large** (France, région) : carte vectorielle redessinée dans la palette — terres en sarcelle sombre, routes discrètes, eau plus foncée.
- **Zoom serré** (à partir du niveau 12 environ, l'échelle de la commune) : fondu vers la photo aérienne de l'IGN (BD ORTHO, Géoplateforme, licence ouverte Etalab, sans clé), assombrie d'un voile sarcelle à 25-30 % ; noms des villes et des cols au-dessus.
- **Trace** : parcourue en trait plein turquoise (ou la couleur de trace achetée), à venir en pointillés plus fins.

### Le coureur
- **Sur la carte** : pictogramme de cycliste vu du dessus, orienté selon le cap de la route, maillot et casque aux couleurs de sa tenue, **contour toujours turquoise**. Il pédale (2-3 images) quand il roule. Aspect selon le statut : pied à terre (pause, repos), petite tente et carte assombrie autour (nuit), halo corail (fringale). En vue large, il redevient un point.
- **Amis et peloton** : points simples à la couleur de leur maillot. Ton coureur est le seul personnage.

### Vue coureur
- Bascule « Carte / Coureur » sur l'onglet Carte ; le panneau du bas est identique dans les deux vues.
- Scène vectorielle en aplats, construite depuis les données : coureur de dos (maillot, casque, vélo en couleur) qui pédale ; route vers l'horizon ; décor selon la pente (plat : champs ; montée : virages et montagne ; col : panneau « COL DU … / ALT. … m ») ; ciel selon l'heure locale et la météo (aube, jour, crépuscule, nuit étoilée, pluie, vent dans les herbes). La nuit, le coureur dort sous la tente.
- 4 à 5 plans de profondeur, sans contour, de plus en plus clairs et bleutés avec la distance. Le turquoise n'y apparaît que sur le coureur.
- Dessin : première version vectorielle faite par Claude (`react-native-svg`), enrichissable plus tard par un illustrateur dans le même style.

### Organisation
- L'app s'ouvre sur la carte. Panneau du bas, tirable : statut et vitesse, jauges énergie et estomac, étape en cours avec profil d'altitude, actions **Manger / Ravito / Nuit** (Manger en bouton principal).
- 4 onglets : **Carte**, **Classements** (ligue et classements), **Garage** (équipement, cosmétiques, boutique de pignons), **Profil** (coureur, palmarès, amis ; Réglages derrière une icône).

### Logo
- **Logotype** : « KILOMANIA » en linéale condensée italique, dont la base suit le relief ; dessous, une trace turquoise (plat, lacets, montée, descente) terminée par un point, avec un petit cycliste blanc au sommet. Le cycliste n'était pas demandé dans le prompt ; il est gardé parce qu'il dit exactement « mon coureur, sur la route, en ce moment ».
- **Icône d'app** : le profil seul (plat, lacets, sommet, descente vers le point), sans texte ni cycliste, sur fond nuit `#0E2A30`. Trait épaissi par rapport à l'original pour rester lisible à 40-60 px.
- **Fichiers** (`app/assets/`) : `logo-kilomania.png` (2010 × 614, fond transparent, à utiliser sur la nuit ou la scène), `logo-kilomania-fond.png` (original ChatGPT, fond sarcelle), `icon.png` (1024, iOS : carré plein, l'arrondi est fait par le système), `android-icon-foreground.png` + `android-icon-background.png` + `android-icon-monochrome.png` (icône adaptative, tracé dans la zone sûre), `favicon.png`.
- **Limites** : images matricielles issues de ChatGPT, pas de vectoriel. Suffisant pour l'app (écran de démarrage, partage) ; une version vectorielle sera à redessiner pour l'impression ou un très grand format.
- **Origine** : générés avec ChatGPT à partir de ce prompt (puis détourés et recomposés aux formats des stores) :

```
Crée un logotype pour « KILOMANIA », un jeu mobile de vélo où un coureur roule en temps réel sur les vraies routes de France.
Texte : KILOMANIA, en capitales, dans une linéale condensée semi-grasse en italique (dans l'esprit de Barlow Condensed SemiBold Italic). Lettres nettes, sans effet 3D, sans ombre, sans dégradé.
Sous le mot : une seule ligne turquoise #35E0C2, d'épaisseur régulière, qui ondule comme un profil d'altitude de course cycliste (un plat, une montée en lacets, un sommet, une descente). Elle part sous le K, finit sous le A, et son extrémité droite se termine par un petit point plein, comme la position d'un coureur sur sa trace.
Couleurs : texte #EAF6F4 sur fond bleu sarcelle très sombre #0E2A30. Aucune autre couleur.
Style : plat, vectoriel, sobre, moderne, sportif. Pas de vélo, pas de cycliste, pas de montagne dessinée, pas de drapeau, pas de mascotte.
Livre trois versions : 1. le logotype horizontal sur fond #0E2A30 ; 2. le même sur fond transparent ; 3. une icône d'app carrée à coins arrondis : uniquement la ligne de profil turquoise et son point, centrés, grands, sur fond #0E2A30, sans texte.
```

### Icônes
- Lucide (`lucide-react-native`, sur `react-native-svg`), trait de 2 px, 22-24 px. Onglets : carte, trophée, vélo, silhouette.

## Typography
- **Display/Hero** : Barlow Condensed 600 (500 et 700 en appui, italique 700 pour le logotype) — titres d'écran, noms d'étape, gros chiffres (vitesse, km, D+, %, chronos), panneaux de col de la scène. Le condensé fait tenir « 1 860 m » ou « 48 min 12 s » en grand sur un écran étroit, et rappelle panneaux de route et chronos de course.
- **Body** : DM Sans 400 / 500 / 700 — texte, libellés, boutons secondaires, notifications. Ronde et très lisible en petit.
- **Data/Tables** : DM Sans avec `fontVariant: ["tabular-nums"]` — classements, journal des pignons, compteurs qui défilent (les chiffres ne « sautent » pas). Barlow Condensed aussi en chiffres tabulaires pour les gros compteurs.
- **Code** : JetBrains Mono (outils et documentation, jamais dans l'app).
- **Loading** : `@expo-google-fonts/barlow-condensed` et `@expo-google-fonts/dm-sans` (licence OFL), chargées au démarrage avec `useFonts`.
- **Scale** (pt) : 11 (onglets) / 13 (aide) / 15 (texte) / 17 (texte fort) / 20 (titre de bloc) / 24 (titre d'écran) / 34 (vitesse) / 48 (chiffre héros).

## Color
- **Approche** : restreinte. Une couleur = un sens ; plus elle est rare, plus elle pèse.
- **Primary** : turquoise `#35E0C2` — **toi, maintenant** : ton coureur (contour), ta trace par défaut, ton bouton d'action principal, l'onglet actif, l'énergie au-dessus de 30 %. Pressé : `#22B89E`. Texte posé dessus : `#06231F` (9,9:1).
- **Secondary** : or doux `#E6CC85` — pignons et récompenses (solde, prix, badges, montée en ligue).
- **Neutrals** (du plus clair au plus sombre) : texte `#EAF6F4` · texte 2 `#9DBCBF` · texte 3 `#7FA5A9` · relevé `#1B4650` · panneau `#143840` (92 % d'opacité sur la carte) · nuit `#0E2A30` · abysse `#0A2126`. Liseré des surfaces : `#EAF6F4` à 12 %.
- **Semantic** : attention (ambre) `#F59E2E` — énergie sous 30 %, estomac plein ; il faut agir (corail) `#FF6E5D` — fringale, tempête, col fermé, erreurs ; info `#8FB8C6` — nuit, informations neutres. Succès d'un achat : or.
- **Contrastes** (sur nuit / panneau) : texte 13,6 / 11,4 ; texte 2 7,5 / 6,2 ; texte 3 5,6 / 4,7 ; turquoise 9,0 / 7,5 ; ambre 7,0 / 5,9 ; corail 5,5 / 4,6. **Texte 3 jamais sur relevé (3,9:1)** ; corail sur relevé seulement pour des formes, pas du texte.
- **Couleurs des joueurs** : maillots, casques et traces cosmétiques gardent leurs couleurs. Une trace achetée remplace le turquoise uniquement sur la trace ; le contour du coureur reste turquoise.
- **Dark mode** : l'app est sombre en permanence. Pas de thème clair. Seules la scène et la carte suivent l'heure locale du coureur.

## Spacing
- **Base** : 4 px.
- **Densité** : confortable. Zones tactiles de 44 pt au moins ; chiffres importants grands et clairs (lecture en plein soleil).
- **Scale** : 2xs(2) xs(4) sm(8) md(16) lg(24) xl(32) 2xl(48) 3xl(64).

## Layout
- **Approche** : grille disciplinée pour l'interface ; la carte et la scène occupent tout l'écran derrière.
- **Grid** : une colonne, marges latérales de 16 pt ; le panneau du bas flotte à 8 pt des bords, au-dessus de la barre d'onglets.
- **Max content width** : largeur du téléphone (tablettes : contenu centré à 600 pt).
- **Surfaces** : panneaux sarcelle `#143840` à 92 %, sans flou, liseré clair de 1 px ; aucun effet de verre dépoli.
- **Border radius** : sm:8px (champs, puces), md:12px (cartes internes, boutons secondaires carrés), lg:16px (panneaux), full:9999px (boutons d'action en pilule, bascule Carte / Coureur).

## Motion
- **Approche** : intentionnelle. Le mouvement dit « il roule, maintenant » ; il vit dans la scène et sur la carte, pas dans les boutons.
- **Continu** : pédalage à une cadence liée à la vitesse ; plans du décor qui défilent selon la vitesse et s'arrêtent avec le coureur ; nuages, pluie et herbes selon la météo ; halo du coureur qui pulse lentement quand il roule.
- **Interface** : panneaux et onglets en glissement ou fondu.
- **Célébrations** (environ 1 s, rares) : col franchi (le panneau passe), nouvelle ville, badge, montée en ligue.
- **Easing** : enter(ease-out) exit(ease-in) move(ease-in-out).
- **Duration** : micro(50-100ms) court(150-250ms) moyen(250-400ms) long(400-700ms) ; célébrations ~1000ms.
- **Accessibilité** : avec « Réduire les animations », la scène devient une image fixe mise à jour chaque minute et les célébrations de simples fondus.
- **Batterie** : rien n'est animé en arrière-plan ou écran éteint ; cadence réduite en mode économie d'énergie.

## Decisions Log
| Date | Décision | Rationale |
|------|----------|-----------|
| 2026-12-09 | Création initiale | /design et /interroge à partir des maquettes de `docs/maquette/` ; l'app fonctionne (24 phases) avec un style par défaut. |
| 2026-12-09 | Carte vectorielle sombre en vue large, photo aérienne IGN en zoom serré | La photo montre la vraie route sous le coureur ; la carte sombre garde la vue large lisible. |
| 2026-12-09 | Coureur en pictogramme vu du dessus, orienté, animé, selon le statut | Passer de « un point sur une carte » à « mon coureur qui pédale sur cette route ». |
| 2026-12-09 | Carte au centre, actions dans le panneau, 4 onglets | Agir sans quitter le coureur des yeux ; 10 entrées dispersées ramenées à 4. |
| 2026-12-09 | Vue coureur : scène en aplats construite depuis les données | Voir son coureur de dos (souhait du porteur, écran 2 de la maquette) sans photos impossibles à obtenir pour chaque route. |
| 2026-12-09 | Thème sombre constant | Le cadre fixe fait ressortir la scène et la carte qui suivent l'heure ; un seul thème à maintenir. |
| 2026-12-09 | Barlow Condensed + DM Sans | Fidèle aux maquettes ; gros chiffres lisibles dehors. Barlow est hors de la liste de polices habituelle, choisie pour les maquettes et l'univers du vélo. |
| 2026-12-09 | Turquoise réservé au coureur ; ambre, corail, or pour les états | On retrouve son coureur partout ; les couleurs d'état gardent leur poids. |
| 2026-12-09 | Panneaux presque opaques sans flou | L'allure des maquettes sans le coût ni la mauvaise lisibilité du flou dehors. |
| 2026-12-09 | Logotype à trace turquoise, fait avec ChatGPT | Choix du porteur ; prompt consigné ci-dessus. |
| 2026-12-09 | Logotype avec cycliste au sommet ; icône au profil seul, trait épaissi | Résultat ChatGPT retenu tel quel pour le logotype ; icône recomposée en carré plein (iOS et Android font l'arrondi) et épaissie pour les petites tailles. |
| 2026-12-09 | Corail `#FF6B5A` → `#FF6E5D` | Mesuré à 4,49:1 sur le panneau (arrondi à 4,5 plus haut) ; éclairci d'un cran pour tenir 4,5:1, vérifié par tests/theme.test.ts. |
| 2026-12-17 | Carte : style propre (OpenFreeMap vectoriel + BD ORTHO IGN), fondu de 11,5 à 13, voile nuit à 28 % | Seuils testés (tests/carte.test.ts) ; photo chargée seulement près du seuil pour ne pas télécharger de tuiles invisibles. Noms des cols de l'étape posés au sommet. |
| 2026-12-17 | Peloton anonyme en points neutres (texte 3), amis et ligue à la couleur du maillot | Le serveur ne transmet pas la couleur des anonymes (anonymat) ; le turquoise reste réservé à ton coureur, dont le contour passe en turquoise dès maintenant. |
| 2026-12-17 | Coureur : pictogramme SVG dans un repère de carte à partir du zoom 10, point au contour turquoise en dessous ; tente dessinée de face | Vu du dessus, la tente se lisait comme un livre ouvert. Le pédalage alterne deux images toutes les 220 ms, seulement en roulant. « Réduire les animations » = le réglage système (iOS, Android) : l'app n'a pas de réglage propre. |
| 2026-12-17 | Vue coureur : scène SVG en aplats décrite par une fonction pure (scene.ts) ; carte gardée montée dessous | Terrain selon la pente des 300 m devant, panneau du col de 1 500 m avant à 200 m après le sommet, ciel en 4 moments (aube 5 h 30, jour 8 h, crépuscule 18 h 30, nuit 21 h, heure locale), vent visible au-dessus de 20 km/h. Revenir à la carte retrouve le même cadrage. |
| 2026-12-17 | Célébrations : une carte au centre de l'écran (icône, titre en Barlow, nom et pignons), entrée avec rebond puis fondu, environ 3 s ; un seul récapitulatif s'il y en a plusieurs | Même carte sur la carte et dans la vue coureur (le panneau du col de la scène fait déjà « passer » le col). Mémoire des moments célébrés sur le téléphone ; au premier lancement, l'historique n'est pas fêté. Les défis ont déjà leur propre affichage. |

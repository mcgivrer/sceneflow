# SceneFlow

Éditeur de **nœuds et de liens** (dans l'esprit de GitHub Actions) pour **scripter des scènes 3D** : éclairages, caméras, objets, environnements. Le graphe est un **scénario** compilé en **timeline** que l'on peut parcourir librement, avec un DSL lisible que le LLM embarqué de Chrome (**Gemini Nano**) peut produire.

> Prototype. Page autonome, sans serveur : tout tourne dans le navigateur.

![Interface complète](shots/01-ui-complete-t3.png)

## Principes

- **1 nœud Start et 1 nœud End** ; chaque nœud a une entrée et une sortie. Plusieurs liens peuvent partir d'une même sortie ou arriver sur une même entrée.
- **Conditions `if:` sur les liens** : tous les liens sortants dont la condition est vraie partent en parallèle. Les boucles (nœud *Boucle* : `i`, `done`, `count`) et les branches s'écrivent ainsi.
- **Poids d'un lien = dose** de l'action du nœud d'arrivée (intensité, part de mouvement, durée…). Deux caméras démarrées ensemble se mélangent selon leurs poids.
- **Scénario compilé en timeline** à partir d'une graine : retour arrière libre, déterminisme à graine égale, vue d'exécution (en attente / en cours / terminé) pilotée par la tête de lecture.
- **Scripts JS purs** `(t, d, i, rand, ctx) → valeurs`, évalués à la compilation (Web Worker, repli synchrone) et cuits en courbes.
- **Gemini Nano** (API Prompt de Chrome) : *intention puis retouches*. Une sortie JSON contrainte par schéma est compilée en graphe ; Nano ne produit jamais de JavaScript. Un **mode démo** par mots-clés prend le relais quand l'API est absente.
- **Rendu three.js** : modes trait, face, ombre, matériau, rendu ; ombres, éclairage d'environnement (PMREM), bloom, pluie, banque de 12 matériaux procéduraux.

## Exemple de DSL

```yaml
scenario: Ruelle SF sous la pluie
seed: 7
nodes:
  start: { type: start }
  lamps: { type: loop, count: 6 }
  lamp:  { type: light, kind: point, pos: ["= -6 + i*2.4", 3.3, -1.3] }
  end:   { type: end }
links:
  - { from: start, to: lamps }
  - { from: lamps, to: lamp, name: corps,  if: "!done" }
  - { from: lamp,  to: lamps, name: suivant }
  - { from: lamps, to: end,  name: fini,   if: "done" }
```

Le schéma exact (YAML, JSON, schémas pour Nano) est dans `src/lib/dsl.ts`.

## Démarrer

Prérequis : Node 22+ et npm.

```bash
npm install
npm run dev      # serveur de développement
npm test         # tests Node (compilateur, DSL, Nano)
npm run check    # svelte-check
npm run build    # produit dist/index.html, un seul fichier autonome
```

Gemini Nano nécessite un Chrome récent (API Prompt, desktop), environ 22 Go d'espace libre et un GPU de plus de 4 Go de VRAM, ou un CPU avec 16 Go de RAM. Sans cela, le mode démo reste disponible.

## Structure

| Chemin | Rôle |
|---|---|
| `src/lib/types.ts` | Graphe, timeline, problèmes |
| `src/lib/catalog.ts` | Catalogue des types de nœuds et paramètres |
| `src/lib/compile.ts` | Simulation du graphe vers la timeline |
| `src/lib/dsl.ts` | YAML ↔ graphe, schémas JSON pour Nano |
| `src/lib/nano.ts` | Intention, retouches, mode démo |
| `src/lib/stage.ts` | Rendu three.js piloté par la timeline |
| `src/components/` | Interface Svelte (graphe, inspecteur, timeline…) |
| `tests/` | Tests Node |

## Matériaux, environnements, météo, saisons

- **Matériaux** : ~60 matériaux procéduraux en 9 familles (`src/lib/materials.ts`), sans texture externe (reliefs générés par canvas, `proctex.ts`). L'inspecteur d'un nœud Objet propose un sélecteur par famille avec vignettes, et la création de matériaux personnalisés, sérialisés dans le DSL sous `materials:`.
- **Environnements** : sf-street, plaza, desert, forest, beach, mountain, medieval, studio, interior.
- **Météo** : clear, cloudy, fog, rain, storm (éclairs), snow, blizzard (tempête de neige), auto (tirage déterministe pondéré par la saison, selon la graine).
- **Saisons** : spring, summer, autumn, winter (feuillage, sol, neige, lumière) ; le nœud Environnement fond d'une saison à l'autre sur sa durée. Pluie, neige et éclairs sont pilotés par le temps de la timeline.

### Coût des ombres de lampes ponctuelles

Chaque lampe ponctuelle qui projette une ombre exige une cube shadow map : **6 rendus de la scène par image**, à la résolution choisie (256, 512 ou 1024 px par face). Le budget (0, 1, 2 ou 4 lampes) retient les lampes les plus fortes de la timeline ; par défaut 2 lampes à 512 px. Le soleil/la lune et les projecteurs gardent leur ombre propre.

## Ciel et météo (portage de STT)

Le ciel et la météo reprennent les modèles de la démo `inc-demo` du jeu **STT** (dépôt `mcgivrer/stt`, propriété de l'auteur ; sources lues, jamais modifiées) : fichier **`shared/inc-core.js`** (`ATMO_GLSL`, `CLOUD_GLSL`, `VNOISE_GLSL`, maillage du ciel, `SKY_PRESETS`/`skyAstro`/`updateSky`/`skyFog`, `WX`/`WINDS`/`updateWeather`, `PRECIP_VERT`/`PRECIP_FRAG`/`makePrecip`, `boltMat`/`strike`). Ce n'est pas une copie du fichier (15 000 lignes) mais un **portage** en trois modules, crédités dans leur en-tête :

- `src/lib/skysim.ts` (pur, sans three.js ni DOM) : position du soleil (latitude 48,86°, déclinaison selon la saison, durée du jour), facteurs jour/crépuscule, couleurs du ciel, diffusion Rayleigh + Mie (`atmoJS`), couleur de brume, vent (vitesse à rafales, direction qui tourne, chemin intégré), sol mouillé et couverture de neige (`GroundSim`, intégration par pas de 0,5 s mise en cache : fonction pure de la timeline), tracé des éclairs (`boltStrike`).
- `src/lib/skyshader.ts` (three.js) : shader du ciel (atmosphère, embrasement du couchant, halo et disque du soleil, étoiles, plafond nuageux fractal poussé par le vent, lueur des éclairs), précipitations instanciées avec flou de bougé (16 000 gouttes, 22 000 flocons), ruban d'éclair orienté vers la caméra.
- `src/lib/stage.ts` : branchement (uniformes partagés entre le ciel visible et celui de l'éclairage PMREM, brume `FogExp2` teintée par le ciel, sol mouillé/enneigé).

**Paramètres du nœud Environnement** (tous optionnels, anciennes valeurs inchangées) : `hour` (0 à 24, remplace `time` ; le soleil suit l'astronomie), `cloud` (couverture 0 à 1), `wind` (auto / calm / breeze / gale ; auto suit la météo), `intensity` (0 à 1,6, multiplie pluie et neige). Météo `blizzard` ajoutée. Déclarés dans le catalogue, `validate.ts` (avertissement hors bornes), les schémas de `dsl.ts` (énumérations fermées, sans `maxLength` ; Nano ne choisit que `vent`) et le mode démo (« blizzard », « tempête de neige », « vent », « à 18h30 », « minuit », « battante »). Nano ne produit jamais de JavaScript.

**Déterminisme** : aucune horloge ni `Math.random` ; vent, nuages, gouttes, sol et éclairs dépendent de la graine et du temps de la timeline (tests : même image au même instant, décalage des nuages identique en revenant en arrière).

**Qualité** (Options du viewport, « Qualité du ciel et de la météo ») : haute (100 % des particules, nuages à 4 octaves), moyenne (50 %), basse (25 %, 2 octaves de bruit de nuages).

- **Non repris de STT** : reflets de flaques (caméra miroir), brume en hauteur et lueur de ville (pas de ville), lumières de nuit des quartiers, caméra de pluie sur l'objectif. Pas de météo « zones » ni de vent par rafale individuelle sur les arbres.
- **Ajouts SceneFlow (absents de STT)** : la **lune** et ses phases (période synodique de 29,53 jours selon la saison), `hour` continu, `intensity`, `blizzard`.
- Limites : l'heure `hour` interpole des valeurs dérivées entre nœuds, ce n'est pas une piste continue ; les mesures de coût ne sont qu'indicatives (SwiftShader).

## Menu contextuel du graphe

- **Fond du graphe** (clic droit) : *Créer ▸* (sous-menus Flux, Scène, Action, comme la Palette, plus « Fixes » où Start et End sont grisés tant qu'ils existent), *Coller ici* (au point cliqué), *Tout sélectionner*.
- **Nœud** (ou la sélection s'il en fait partie, sinon il devient la sélection) : Copier, Couper, Coller, Dupliquer, Supprimer. **Lien** : seulement « Supprimer le lien ».
- **Appui long tactile** (500 ms, un seul doigt, annulé au-delà de 8 px de mouvement ou au second doigt) : même menu au même endroit. Le menu natif et la sélection de texte sont neutralisés sur le canevas du graphe seulement. Cibles de 44 px sous `pointer: coarse` ; sous-menu Créer déplié à la suite.
- **Clavier** : Maj+F10 ou touche Menu ouvrent le menu du nœud focalisé (sinon du fond) ; flèches, Entrée, Échap ; flèche droite/gauche pour le sous-menu. Raccourcis Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D, Ctrl+A et Suppr dans le graphe (affichés dans le menu sur desktop ; sans effet dans un champ de saisie ni sur un texte sélectionné).
- **Règles** : un seul Start et un seul End (aucune copie, coupe, duplication ni suppression : entrées grisées avec la raison en infobulle) ; copier garde les liens internes à la sélection et abandonne les liens vers l'extérieur ; coller crée des identifiants neufs (`hero` donne `hero_2`), des noms « (copie) » et décale de 30 px à chaque collage ; chaque action est **un seul pas d'historique** (Ctrl+Z). La logique pure est dans `src/lib/nodemenu.ts` (testée), l'état dans `app.svelte.ts`, l'interface dans `ContextMenu.svelte` et `Flow.svelte`.
- **Presse-papiers** : interne à l'application. Le système n'est écrit (JSON des nœuds) qu'à la copie, dans un `try/catch` : un iframe sandboxé qui le refuse ne bloque rien. Le collage ne lit jamais le presse-papiers système.
- **Limites** : appui long testé seulement par événements tactiles synthétisés (CDP), jamais sur un appareil réel ; pas de sélection multiple au toucher (« Tout sélectionner » dans le menu) ; la multi-sélection à la souris est Ctrl/Maj + clic ou rectangle ; le menu est fermé par le déplacement/zoom du graphe.

## Manipulation 3D

Dans la vue 3D, on manipule directement la scène ; chaque geste est écrit dans les paramètres du nœud créateur (Objet, Lampe) et recompilé à la fin du geste (aperçu direct pendant le glisser).

- **Sélection** : clic sur un objet ou une lampe, Maj+clic pour ajouter/retirer, glisser sur le fond pour un rectangle, Échap pour désélectionner. Cliquer un nœud du graphe sélectionne aussi ses entités. Les nœuds concernés sont entourés d'un **pointillé animé** (distinct de la sélection du nœud) avec un badge « n instances » pour une boucle.
- **Gizmo** : `W` déplacer, `E` tourner, `Q` sélection seule ; repère monde ou local ; aimantation optionnelle (grille 0,25 m, angle 15°) ; pivot au centre d'une sélection multiple. Un geste = une entrée d'historique (Ctrl+Z).
- **Expressions** : une position `= -6 + i*2.4` n'est jamais remplacée par un nombre ; le déplacement s'ajoute (`= -6 + i*2.4 + 0.5`), donc toutes les instances de la boucle bougent ensemble. Une rotation d'instance de boucle se fait sur place (sans orbite).
- **Position pilotée** : si un nœud Animer ou Script déplace l'entité à l'instant courant, un avertissement s'affiche dans la vue et seul le point de départ du nœud créateur est modifié.
- **Deux caméras** : la *vue d'édition* (clic droit = orbite, Maj+clic droit ou clic molette = panoramique, molette = zoom, `F` = cadrer la sélection) ne modifie jamais le scénario ; son état est conservé dans une clé séparée du stockage local, hors DSL. « Caler le plan sur cette vue » écrit position, point visé (coordonnées) et focale du nœud caméra choisi ; « Revenir à la vue du plan » rend la main à la caméra du scénario. La vue active est affichée en permanence.

## Disposition des vues

- **Séparateurs glissables** entre palette, graphe, colonne de droite (vue 3D / panneaux) et timeline : souris et tactile (pointer events), clavier (flèches ±16 px, Maj ±64 px, Début/Fin = bornes), double-clic ou Entrée = taille par défaut. Bornes minimales selon la fenêtre.
- Bouton **Disposition** (en-tête) : replier/afficher chaque vue et **Réinitialiser la disposition**. La disposition est mémorisée dans `localStorage` (clé `sceneflow.layout.v1`, format versionné, lecture protégée : contenu invalide = disposition par défaut).
- **Vue 3D détachable** (étape A) : « Détacher » la transforme en panneau flottant (entête de glissement, poignées d'arête et de coin, plein écran, « Rattacher », flèches au clavier, Alt+flèches pour redimensionner). C'est le même élément DOM et le même contexte WebGL : sélection, gizmo et caméra d'édition fonctionnent à l'identique. Position et taille sont mémorisées et le panneau reste dans l'écran.
- **Saisie d'intention** : une zone d'une ligne dans l'en-tête (Entrée = générer, Échap = annuler), boutons Générer / Retoucher animés pendant l'appel (état occupé, annulation, `prefers-reduced-motion` respecté), historique déroulant et popup d'aide « ? » (focus piégé, Échap, clic extérieur). Le mode démo simule au minimum 800 ms.

### Étape B (conception, non implémentée) : vrai pop-out de fenêtre navigateur

Principe : `window.open('', 'sceneflow-3d')` depuis un clic utilisateur ; la 2e fenêtre héberge un `Stage` (rendu three.js) et reçoit l'état par `BroadcastChannel('sceneflow')` : timeline compilée (structured clone), temps, sélection, options d'affichage, état de la caméra d'édition. Les gestes (clic, rectangle, gizmo) sont calculés dans la fenêtre qui les reçoit et renvoyés comme messages (`pick`, `gesture`) ; **la fenêtre principale reste l'unique propriétaire du graphe** (historique, compilation, sauvegarde) et rediffuse l'état. Le bundle monofichier est rechargé dans la 2e fenêtre avec `?role=view3d` (pas de réseau). Si le pop-up est bloqué (`window.open` renvoie `null`) : message lisible et repli sur le panneau flottant. Si la fenêtre principale se ferme, la 2e se ferme (événement `pagehide`) ; si la 2e se ferme, la vue se rattache.

Risques : deux contextes WebGL et deux compositeurs (mémoire et GPU), synchronisation du temps de lecture (dérive, il faut un maître d'horloge), latence des gestes (aperçu local puis confirmation), état de sélection concurrent, blocage des pop-ups, `BroadcastChannel` limité à une même origine (le chargement en `file://` peut isoler les origines selon le navigateur), clavier et focus répartis sur deux fenêtres, taille des messages (timeline complète à chaque recompilation : envoyer un diff ou un numéro de révision).

## Colonne de droite en accordéons

La colonne de droite empile quatre sections : **Inspecteur**, **Matériaux**, **DSL** et **Problèmes** (`src/components/Accordion.svelte`, logique pure et testée dans `src/lib/accordion.ts`).

- Plusieurs sections peuvent être ouvertes en même temps. Chaque en-tête est un bouton (`aria-expanded`, `aria-controls`, région étiquetée) et affiche un compteur : élément sélectionné, matériau de la sélection (ou taille de la banque), nombre de nœuds et de liens, erreurs et avertissements.
- Clavier : Entrée ou Espace ouvre et ferme ; flèches haut et bas, Début et Fin passent d'un en-tête à l'autre ; Alt + flèche haut ou bas déplace la section (boutons ▲ ▼ équivalents). Le réordonnancement se fait donc par boutons et clavier, pas par glisser-déposer.
- Entre deux sections ouvertes, un séparateur glissable (souris, tactile, flèches, double-clic = hauteur par défaut) transfère la place d'une section à sa voisine, avec un minimum de 80 px. La dernière section ouverte prend le reste ; si les hauteurs préférées dépassent la colonne, les autres rétrécissent.
- Matériaux et sélection : la section Matériaux agit sur les nœuds Objet de la sélection (vue 3D ou graphe). Un clic applique le matériau en un seul pas d'historique (annulable avec Ctrl+Z). Sans objet sélectionné, la banque se parcourt mais rien n'est modifié. L'inspecteur d'un objet propose « Ouvrir dans Matériaux ».
- Sélectionner un nœud du graphe ouvre l'Inspecteur. Option dans le menu Disposition (désactivée par défaut) : ouvrir Problèmes quand une erreur de validation apparaît.
- Sous 1000 px de large : une seule section ouverte à la fois, sans séparateurs.
- Persistance : état, ordre et hauteurs dans `sceneflow.layout.v1`, au format v2. Un format v1 est migré (tailles conservées, accordéons par défaut) ; un JSON invalide ou un champ erroné retombe sur les valeurs par défaut. « Réinitialiser la disposition » remet aussi les accordéons.

## Ambiances de rendu cinéma

Le nœud **Caméra** a un paramètre **Ambiance de rendu** (liste, « Standard » par défaut) : un look cinéma par plan. Les 13 ambiances et leurs valeurs numériques sont **reprises de STT (`shared/photo.js`, table `LOOKS`)** dans `src/lib/looks.ts` : Standard, Villeneuve, Nolan IMAX, Kodak 2383, Kubrick 2001, Nolan 35 mm, Noir & blanc, Sépia, Technicolor, Super 8, CRT, VHS, Vision nocturne. La chaîne de rendu est **réécrite et compacte** (`src/lib/lookpass.ts`, dernière passe du compositeur three.js) ; elle s'applique **dans le cadre du viewport** (y compris détaché en panneau flottant ou en plein écran), jamais au reste de l'interface.

- **Repris** : bandes de ratio (qui s'adaptent au ratio du viewport), étalonnage (saturation, contraste, gamma, lift, gain, ombres/hautes lumières, split), bloom (module le bloom existant), halation, vignettage, grain, aberration chromatique, monochrome viré (N&B, sépia, nuit), trichrome, exposition, flottement/pompage/poussières/rayure/fenêtre arrondie (Super 8, sépia), CRT et VHS simplifiés, oculaire d'intensificateur.
- **Non repris de STT** : profondeur de champ, flares anamorphiques et fantômes (paramètres `streak`/`ghost` conservés comme données, non rendus), gouttes sur l'objectif, adaptation d'exposition (iris), calques derrière le texte.
- **Fondu à la coupe** : trois pistes compilées (`cam.ambiance`, `cam.ambianceFrom`, `cam.ambianceMix`) ; les paramètres numériques sont interpolés sur la durée du nœud Caméra (coupe franche si la durée est 0), les booléens (fenêtre arrondie) basculent à mi-fondu. Deux plans simultanés : un plan Standard n'écrase pas l'ambiance d'un plan parallèle. Le paramètre s'appelle `ambiance` (et non `look`, déjà pris par le point visé de la caméra).
- **Vue d'édition libre** : la case « Aperçu ambiance » affiche ou masque l'ambiance (la vue du plan l'applique toujours). L'inspecteur montre une miniature calculée avec les mêmes valeurs.
- **Mode démo / Nano** : mots-clés nolan, imax, kubrick, noir et blanc, sépia, VHS, CRT, super 8, technicolor, vision nocturne, kodak, villeneuve (scène ou retouche « passe en sépia ») ; le schéma JSON de l'intention contient l'enum des ambiances.
- Le grain et le pompage dépendent du temps de la timeline (déterministes, aucune horloge réelle).

## Vérification de bout en bout (navigateur headless)

Six scripts dans `tests/e2e/` (`manipulation.py`, `disposition.py`, `ambiances.py`, `accordeons.py`, `ciel_meteo.py`, `menu_contextuel.py`) pilotent Chrome via Playwright (Python) sur `dist/index.html?debug` : `npm run build` puis `python3 tests/e2e/<script>.py` (Playwright Python, `/usr/bin/google-chrome`, rendu logiciel SwiftShader). Il lit la disposition depuis `localStorage` pour obtenir un viewport d'au moins 800 × 450, mesure l'écart moyen de pixels entre Standard et chaque ambiance (le test échoue si une ambiance donne la même image que Standard), vérifie le fondu, la vue d'édition, le panneau flottant, le plein écran et le redimensionnement, et écrit les captures `shots/ambiance_*.png`. `accordeons.py` écrit les captures `shots/acc_*.png` ; `ciel_meteo.py` écrit `shots/ciel_*.png` (jour, aube, crépuscule, nuit, lune, nuages, pluie, neige, blizzard, brouillard, orage, chacun vu de face et vers le ciel) et compare les qualités. `menu_contextuel.py` écrit `shots/menu_*.png` (la phase tactile émule un écran tactile et envoie des événements via CDP, vue 3D fermée pour que le rendu logiciel ne retarde pas les temporisations). Les crochets `window.__app` et `window.__stage` n'existent qu'avec `?debug`. Le rendu est logiciel (SwiftShader) : les temps ne sont pas représentatifs d'un GPU.

## Limites connues

Les performances sur GPU réel ne sont pas mesurées (captures faites en rendu logiciel) ; le chemin Gemini Nano réel et le Web Worker n'ont pas été exercés en test ; les nuages sont un plafond fractal (pas de volumétrie) ; l'intérieur ne bloque pas la lumière du soleil ; ajouter `?debug` à l'URL expose `window.__app` et `window.__stage`.

## Feuille de route

Phase 2 : éditeur 3D d'objets (points, arêtes, faces) et sculpt.

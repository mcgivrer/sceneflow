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
- **Post-traitement léger** (`src/lib/post.ts`) : une scène antialiasée ×4 résolue une seule fois, un bloom par pyramide (demi-résolution → 1/256) et une passe de sortie unique. Poids calés sur l'ancien `UnrealBloomPass` (écart moyen mesuré : environ 2/255 sur la scène d'exemple).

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
| `src/lib/groups.ts` | Groupes et arbre de scène : transformations emboîtées, rangement, lignes de l'arbre |
| `src/lib/dsl.ts` | YAML ↔ graphe, schémas JSON pour Nano |
| `src/lib/nano.ts` | Intention, retouches, mode démo |
| `src/lib/stage.ts` | Rendu three.js piloté par la timeline |
| `src/lib/dock.ts`, `hosts.ts`, `dockdrag.svelte.ts` | Disposition libre : arbre de zones (pur), hôtes persistants des vues, glisser-déposer |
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

- `src/lib/wxsurface.ts` : météo sur les surfaces, reprise de `apps/infinity-network-city/src/city.mjs` et greffée sur tous les matériaux standard (décors et objets). **Sol mouillé** : bitume foncé, flaques, reflets de la scène étirés vers la caméra (caméra miroir à l'échelle 0,4) ; terre, sable et herbe reflètent moins. **Parois** : lustre rasant. **Neige** : par plaques, puis sur tout ce qui regarde le ciel (toits, objets, arbres).
- `src/lib/wxlens.ts` : météo à l'écran, reprise de `shared/photo.js` : perles et gouttes qui glissent sur l'objectif (vue du plan seulement), nappes de pluie inclinées par le vent, éclair.
- **Débris** emportés à partir de 9 m/s de vent (feuilles, papiers).
- **Mis à l'échelle** : inc-demo filme des avenues de 200 m, nos scènes font 20 m. Volumes et tailles des particules, flaques et étirement des reflets sont réduits. **Ajout SceneFlow** : ronds des gouttes dans les flaques.
- Options de la vue 3D : « Reflets du sol mouillé » (un second rendu de la scène, seulement quand le sol est mouillé ; coupé en qualité basse) et « Gouttes sur l'objectif ».

**Paramètres du nœud Environnement** (tous optionnels, anciennes valeurs inchangées) : `hour` (0 à 24, remplace `time` ; le soleil suit l'astronomie), `cloud` (couverture 0 à 1), `wind` (auto / calm / breeze / gale ; auto suit la météo), `intensity` (0 à 1,6, multiplie pluie et neige). Météo `blizzard` ajoutée. Déclarés dans le catalogue, `validate.ts` (avertissement hors bornes), les schémas de `dsl.ts` (énumérations fermées, sans `maxLength` ; Nano ne choisit que `vent`) et le mode démo (« blizzard », « tempête de neige », « vent », « à 18h30 », « minuit », « battante »). Nano ne produit jamais de JavaScript.

**Déterminisme** : aucune horloge ni `Math.random` ; vent, nuages, gouttes, sol et éclairs dépendent de la graine et du temps de la timeline (tests : même image au même instant, décalage des nuages identique en revenant en arrière).

**Qualité** (Options du viewport, « Qualité du ciel et de la météo ») : haute (100 % des particules, nuages à 4 octaves), moyenne (50 %), basse (25 %, 2 octaves de bruit de nuages).

- **Non repris de STT** : brume en hauteur et lueur de ville, traces de pneus et de pas dans la neige, météo automatique qui change toute seule (ici, la timeline décide), vent sur les arbres.
- **Ajouts SceneFlow (absents de STT)** : la **lune** et ses phases (période synodique de 29,53 jours selon la saison), `hour` continu, `intensity`, `blizzard`.
- Limites : l'heure `hour` interpole des valeurs dérivées entre nœuds, ce n'est pas une piste continue ; les mesures de coût ne sont qu'indicatives (SwiftShader).

## Arbre de scène et groupes (lot 13)

La vue **Scène** montre le contenu de la scène en arborescence : environnement, caméras, **groupes**, puis objets et lampes. Elle est **dérivée du graphe** : rien n'est dupliqué, le graphe reste la seule source et l'arbre ne fait que ranger. Par défaut elle est empilée au-dessus de la palette ; comme toute vue, elle s'ancre ailleurs ou se détache.

- **Sélection commune** aux trois vues : une ligne sélectionne le nœud dans le graphe et ses entités dans la vue 3D, et inversement. Ctrl et Maj + clic pour en prendre plusieurs. Dans la vue 3D, un **double-clic** sur un objet sélectionne son groupe.
- **Grouper** (`Ctrl+G`), **dissocier** (`Ctrl+Maj+G`), glisser-déposer dans un groupe ou à la racine, menu contextuel « Ranger dans ▸ » (clic droit, `Maj+F10`, appui long au doigt). **Rien ne bouge à l'écran** : positions, rotations, échelles et nœuds Animer sont convertis dans le nouveau repère, expressions comprises (`= -2 + i*2` devient `= (-2 + i*2)*0.5 + 3`). Ce qui ne peut pas l'être (script, paramètre entièrement en expression) est signalé.
- **Un seul groupe par nœud**, groupes **imbriqués** sans limite. Seuls les objets et les lampes se rangent ; une caméra ou l'environnement reste à la racine.
- **Œil** (`H`) : ni rendu, ni éclairage. **Cadenas** (`L`) : ni clic, ni gizmo dans la vue 3D. Les deux s'héritent et valent aussi pour un nœud seul ; ils sont enregistrés dans le scénario.
- Une ligne estompée n'existe pas encore à l'instant affiché (l'infobulle dit quand elle apparaît) ; `×6` compte les instances d'une boucle ; le filtre ignore les accents et garde les groupes parents.
- Clavier : flèches (gauche et droite replient et déplient), Début, Fin, Entrée, `F2` renommer, Suppr, `Alt+↑/↓` ordre des groupes.

**Propriétés d'un groupe** (inspecteur) : position, rotation, échelle uniforme et **pivot** (le gizmo s'y place ; « Centrer le pivot » le met au milieu du contenu, au niveau du sol) ; matériau, couleur et éclat communs ; intensité des lampes (multiplicateur) ; ombres projetées ou non. Pour une propriété commune, le groupe le plus proche l'emporte ; le nœud garde sa propre valeur, rendue dès qu'on la retire du groupe.

**Dans le scénario**, un groupe est une cible comme une autre : `Animer` ou `Script` avec `target: rue` déplace, tourne ou met à l'échelle l'ensemble, `intensity` fait varier ses lampes, `color` teinte ses objets, et une caméra peut le viser.

```yaml
nodes:
  sign: { type: object, shape: sign, pos: [3.6, 0, -3], group: enseigne }
  neon: { type: light, pos: [3.4, 2.6, -2.2], group: enseigne }
groups:
  enseigne: { name: Enseigne et sa lumière, pivot: [3.6, 0, -3], parent: facade }
  facade: { rot: [0, 15, 0], material: metal, intensity: 0.8, locked: true }
```

**Code** : `src/lib/groups.ts` (pur, testé dans `tests/groups.test.ts`) porte les similitudes emboîtées $T_g = T_{parent} \circ (p + pivot,\; q,\; s) \circ (-pivot)$, les opérations et les lignes de l'arbre ; `scenemenu.ts` le menu ; `SceneTree.svelte` et `GroupInspector.svelte` l'interface. Le compilateur ajoute une entité `group` par groupe (pistes `pos`, `rot`, `scale`, `pivot`, `intensity`) ; `stage.ts` calcule une transformation par groupe et par image, puis l'applique aux entités.

**Limites** : les valeurs d'un groupe sont des nombres, pas des expressions ; l'échelle est uniforme ; une caméra ne suit pas un groupe (elle peut seulement le viser) ; Gemini Nano et le mode démo ne créent pas de groupes.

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

- **Séparateurs glissables** entre les zones côte à côte ou empilées : souris et tactile (pointer events), clavier (flèches ±16 px, Maj ±64 px, Début/Fin = bornes), double-clic ou Entrée = parts égales des deux zones voisines. Une zone ne descend pas sous 120 px.
- Bouton **Disposition** (en-tête) : replier/afficher chaque vue (le groupe « Panneaux » commande les quatre sections), **Réinitialiser la disposition** (arbre, accordéons et panneaux flottants). La disposition est mémorisée dans `localStorage` (clé `sceneflow.layout.v3`, voir « Disposition libre »), lecture protégée : contenu invalide = disposition par défaut.
- **Vue 3D détachable** : « Détacher » (barre de la vue 3D, ou menu de la poignée) la transforme en panneau flottant ; c'est le même élément DOM et le même contexte WebGL : sélection, gizmo et caméra d'édition fonctionnent à l'identique. Le détail des panneaux flottants est dans « Disposition libre ». Le bouton « ⤢ » agrandit la vue 3D (seule vue affichée) ; « ⤡ » restaure.
- **Saisie d'intention** : une zone d'une ligne dans l'en-tête (Entrée = générer, Échap = annuler), boutons Générer / Retoucher animés pendant l'appel (état occupé, annulation, `prefers-reduced-motion` respecté), historique déroulant et popup d'aide « ? » (focus piégé, Échap, clic extérieur). Le mode démo simule au minimum 800 ms.

## Disposition libre (lot 11)

Chaque vue peut être déplacée, détachée ou rattachée : **Scène, Palette, Graphe, Vue 3D, Timeline** et, indépendamment, **Inspecteur, Matériaux, DSL, Problèmes**. L'en-tête de l'application reste fixe. La disposition par défaut reproduit l'ancienne grille, avec l'arbre de scène au-dessus de la palette (une disposition enregistrée avant lui le reçoit au même endroit, sans autre changement).

**Modèle** (`src/lib/dock.ts`, pur, sans DOM, testé dans `tests/ancrage.test.ts`) : un *arbre de découpes* (découpe horizontale = côte à côte, verticale = empilée, tailles relatives) dont les feuilles sont des **zones**. Une zone contient une vue (sans en-tête) ou plusieurs vues empilées en accordéon (ouverte/fermée, hauteur, compteurs, ▲ ▼). À l'arbre s'ajoute la liste des **panneaux flottants**. Invariants garantis à chaque opération : chaque vue exactement une fois (zone ou panneau), jamais de zone vide, jamais de découpe à un seul enfant ni de découpes imbriquées de même sens, tailles normalisées.

**Déposer** (poignée ⠿ de chaque vue, souris, tactile et stylet ; seuil de 6 px à la souris, 10 px au doigt ; Échap annule) :

| Cible | Effet |
|---|---|
| Bord de la fenêtre (24 px) : gauche, droite | nouvelle zone pleine hauteur, 25 % de la largeur |
| Bord de la fenêtre : haut, bas | nouvelle **bande** pleine largeur ; un dépôt suivant sur le même bord s'ajoute **côte à côte** dans la bande (zones multiples ; la timeline par défaut est une bande) |
| Bord d'une zone (gauche, droite, haut, bas) | la zone est **divisée en deux perpendiculairement** (50/50, ajustable) : la vue déposée prend la moitié du côté visé |
| Bande d'en-tête d'une zone (ou pastille d'une zone à vue unique) | la vue est empilée dans la zone |
| Centre d'une zone | aucune cible ; relâcher ici fait de la vue un panneau flottant |

Un aperçu translucide montre la zone qui serait créée. Déposer une vue seule sur le bord de sa propre zone ne change rien.

**Panneaux flottants** : dans la page (pas une fenêtre du navigateur ; l'étape B ci-dessous reste hors périmètre). Déplaçables par l'en-tête (glisser ; flèches, Alt+flèches pour redimensionner), redimensionnables par les 8 arêtes et coins, plein écran (double-clic sur l'en-tête), « Rattacher », poignée ⠿ pour les ancrer, premier plan au clic, plusieurs à la fois, toujours bornés à l'écran (200 × 120 minimum). « Rattacher » restitue la place et la taille d'origine tant que la disposition n'a pas changé depuis le détachement (mémoire de retour) ; sinon la vue va dans sa dernière zone (empilée) ou, si elle n'existe plus, sur son bord par défaut (palette à gauche, timeline en bas, le reste à droite). Une vue ne se perd jamais.

**Clavier et accessibilité** : la poignée de chaque vue est un bouton focusable (`aria-label` « Déplacer la vue … ») ; Entrée, Espace, touche Menu ou Maj+F10 ouvrent le menu « Déplacer vers ▸ Gauche / Droite / Haut / Bas de la fenêtre », « Détacher » / « Rattacher », « Plein écran », « Monter / Descendre dans la zone », « Agrandir ». Zones et panneaux ont un rôle et un nom ARIA. La zone de saisie de la poignée fait 44 px de haut à la souris et la poignée mesure 44 × 44 px sous `pointer: coarse` ; la poignée a `touch-action: none` pour que le glisser ne fasse pas défiler la page.

**Vues persistantes** (`src/lib/hosts.ts`) : un seul élément DOM par vue, créé une fois et déplacé d'une zone à l'autre ; chaque composant est monté une seule fois. Le canvas WebGL de la vue 3D et l'état de Svelte Flow ne sont donc jamais recréés (le canvas se redimensionne par `ResizeObserver`). Conséquence : les sections repliées restent montées (l'éditeur DSL relit son texte dès qu'il redevient visible).

**Vue étroite** (< 1000 px) : pile plate (3D, sections avec une seule ouverte, graphe, palette, timeline) avec les mêmes hôtes ; glisser et séparateurs désactivés ; la disposition enregistrée n'est pas modifiée.

**Persistance** : `sceneflow.layout.v3` (`{ v: 3, dock }`). Les formats v1 et v2 (clé `sceneflow.layout.v1`) sont migrés à la lecture (tailles converties en parts, repliages en vues masquées, panneau 3D flottant et accordéons conservés). Lecture protégée : JSON invalide, vue inconnue ou en double, arbre incohérent = disposition par défaut sans erreur ; vue manquante = ajoutée sur son bord par défaut.

**Limites** : les tailles sont des **proportions** (elles suivent la fenêtre, contrairement aux anciennes largeurs en pixels) ; la mémoire de retour d'un détachement est perdue si l'on a modifié la disposition entre-temps ; un panneau flottant n'est pas une cible de dépôt ; sous 1000 px les panneaux flottants ne sont pas affichés ; le glisser tactile est testé par événements simulés, pas sur un vrai écran tactile.

### Étape B (conception, non implémentée) : vrai pop-out de fenêtre navigateur

Principe : `window.open('', 'sceneflow-3d')` depuis un clic utilisateur ; la 2e fenêtre héberge un `Stage` (rendu three.js) et reçoit l'état par `BroadcastChannel('sceneflow')` : timeline compilée (structured clone), temps, sélection, options d'affichage, état de la caméra d'édition. Les gestes (clic, rectangle, gizmo) sont calculés dans la fenêtre qui les reçoit et renvoyés comme messages (`pick`, `gesture`) ; **la fenêtre principale reste l'unique propriétaire du graphe** (historique, compilation, sauvegarde) et rediffuse l'état. Le bundle monofichier est rechargé dans la 2e fenêtre avec `?role=view3d` (pas de réseau). Si le pop-up est bloqué (`window.open` renvoie `null`) : message lisible et repli sur le panneau flottant. Si la fenêtre principale se ferme, la 2e se ferme (événement `pagehide`) ; si la 2e se ferme, la vue se rattache.

Risques : deux contextes WebGL et deux compositeurs (mémoire et GPU), synchronisation du temps de lecture (dérive, il faut un maître d'horloge), latence des gestes (aperçu local puis confirmation), état de sélection concurrent, blocage des pop-ups, `BroadcastChannel` limité à une même origine (le chargement en `file://` peut isoler les origines selon le navigateur), clavier et focus répartis sur deux fenêtres, taille des messages (timeline complète à chaque recompilation : envoyer un diff ou un numéro de révision).

## Accordéons (sections empilées dans une zone)

Dans la disposition par défaut, la colonne de droite empile quatre sections : **Inspecteur**, **Matériaux**, **DSL** et **Problèmes**. Toute zone qui contient plusieurs vues se comporte ainsi (`src/components/DockZone.svelte` ; logique pure et testée dans `src/lib/accordion.ts` et `src/lib/dock.ts`) ; chaque section peut aussi être déplacée seule (voir « Disposition libre »).

- Plusieurs sections peuvent être ouvertes en même temps. Chaque en-tête est un bouton (`aria-expanded`, `aria-controls`, région étiquetée) et affiche un compteur : élément sélectionné, matériau de la sélection (ou taille de la banque), nombre de nœuds et de liens, erreurs et avertissements.
- Clavier : Entrée ou Espace ouvre et ferme ; flèches haut et bas, Début et Fin passent d'un en-tête à l'autre ; Alt + flèche haut ou bas déplace la section dans la zone (boutons ▲ ▼ équivalents).
- Entre deux sections ouvertes, un séparateur glissable (souris, tactile, flèches, double-clic = hauteur par défaut) transfère la place d'une section à sa voisine, avec un minimum de 80 px. La dernière section ouverte prend le reste ; si les hauteurs préférées dépassent la zone, les autres rétrécissent.
- Matériaux et sélection : la section Matériaux agit sur les nœuds Objet de la sélection (vue 3D ou graphe). Un clic applique le matériau en un seul pas d'historique (annulable avec Ctrl+Z). Sans objet sélectionné, la banque se parcourt mais rien n'est modifié. L'inspecteur d'un objet propose « Ouvrir dans Matériaux ».
- Option dans le menu Disposition (désactivée par défaut) : ouvrir Problèmes quand une erreur de validation apparaît.
- Sous 1000 px de large : une seule section ouverte à la fois, sans séparateurs.
- Persistance : dans `sceneflow.layout.v3` (voir « Disposition libre »). Un ancien format v1 ou v2 est migré (tailles conservées, accordéons par défaut).

## Ambiances de rendu cinéma

Le nœud **Caméra** a un paramètre **Ambiance de rendu** (liste, « Standard » par défaut) : un look cinéma par plan. Les 13 ambiances et leurs valeurs numériques sont **reprises de STT (`shared/photo.js`, table `LOOKS`)** dans `src/lib/looks.ts` : Standard, Villeneuve, Nolan IMAX, Kodak 2383, Kubrick 2001, Nolan 35 mm, Noir & blanc, Sépia, Technicolor, Super 8, CRT, VHS, Vision nocturne. La chaîne de rendu est **réécrite et compacte** (`src/lib/lookpass.ts`, dernière passe du compositeur three.js) ; elle s'applique **dans le cadre du viewport** (y compris détaché en panneau flottant ou en plein écran), jamais au reste de l'interface.

- **Repris** : bandes de ratio (qui s'adaptent au ratio du viewport), étalonnage (saturation, contraste, gamma, lift, gain, ombres/hautes lumières, split), bloom (module le bloom existant), halation, vignettage, grain, aberration chromatique, monochrome viré (N&B, sépia, nuit), trichrome, exposition, flottement/pompage/poussières/rayure/fenêtre arrondie (Super 8, sépia), CRT et VHS simplifiés, oculaire d'intensificateur.
- **Non repris de STT** : profondeur de champ, flares anamorphiques et fantômes (paramètres `streak`/`ghost` conservés comme données, non rendus), gouttes sur l'objectif, adaptation d'exposition (iris), calques derrière le texte.
- **Fondu à la coupe** : trois pistes compilées (`cam.ambiance`, `cam.ambianceFrom`, `cam.ambianceMix`) ; les paramètres numériques sont interpolés sur la durée du nœud Caméra (coupe franche si la durée est 0), les booléens (fenêtre arrondie) basculent à mi-fondu. Deux plans simultanés : un plan Standard n'écrase pas l'ambiance d'un plan parallèle. Le paramètre s'appelle `ambiance` (et non `look`, déjà pris par le point visé de la caméra).
- **Vue d'édition libre** : la case « Aperçu ambiance » affiche ou masque l'ambiance (la vue du plan l'applique toujours). L'inspecteur montre une miniature calculée avec les mêmes valeurs.
- **Mode démo / Nano** : mots-clés nolan, imax, kubrick, noir et blanc, sépia, VHS, CRT, super 8, technicolor, vision nocturne, kodak, villeneuve (scène ou retouche « passe en sépia ») ; le schéma JSON de l'intention contient l'enum des ambiances.
- Le grain et le pompage dépendent du temps de la timeline (déterministes, aucune horloge réelle).

**Ambiance d'ouverture** : si le premier plan du scénario est une coupe franche (durée nulle), son ambiance vaut dès t = 0, et non à partir de l'instant où la caméra est atteinte : la choisir change tout de suite l'image. Pour un plan dont l'ambiance n'est pas celle affichée, l'inspecteur indique « Visible à X s, quand ce plan démarre. » et propose le bouton « Aller à ce plan ».

## Icônes et infobulles (lot 12)

Tous les boutons d'action de l'éditeur sont des **icônes** (SVG en ligne, aucune dépendance ni réseau) avec infobulle ; seuls restent en texte les libellés qui n'ont pas de pictogramme clair (voir plus bas).

- **Jeu d'icônes** : dessiné et validé hors du code, versionné dans `src/assets/icons.json` (`{ id, label, tip, key?, group, svg }`, `svg` = contenu d'un `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">`). `npm run icons` (`tools/icons.mjs`) le valide (identifiants uniques, champs requis, balises SVG autorisées) et génère `src/lib/icons.ts` (ne pas l'éditer ; un test échoue s'il est périmé). **Changer un dessin ou une infobulle = remplacer le JSON et relancer `npm run icons`**, sans toucher aux composants. Les types de nœuds (`node-<type>`) et les vues (`VIEW_ICONS` dans `dock.ts`) y sont aussi : plus aucun glyphe Unicode n'est dessiné dans l'interface.
- **Composants** : `Icon.svelte` (`name`, `size`) et `IconButton.svelte` (`icon`, `pressed` pour une bascule, `active`, `primary`, `busy`, `extra`, `tip` et `label` pour préciser la bulle et le nom accessible, `text` pour garder un mot d'état à côté de l'icône, `variant="ghost"`, `compact`). Le nom accessible (`aria-label`) vient du JSON ; une bascule porte `aria-pressed` ; l'état actif se voit **autrement que par la couleur** (fond, bordure et filet de 3 px sous l'icône) ; cible de 32 px (24 px en `compact`), **44 px sous `@media (pointer: coarse)`**. « Générer » garde son animation (balayage lumineux, icône qui pulse, `aria-busy`) et prend le nom « Génération… » pendant l'appel.
- **Infobulles** (`src/lib/tooltip.ts`, action `use:tip`) : texte français et **raccourci réel** (« Déplacer (W) »), après ~400 ms au survol et au focus clavier (`:focus-visible`) ; au doigt, **appui long de 500 ms** (l'action n'est alors pas déclenchée, l'infobulle reste ~3 s). Un seul élément `#sf-tip` monté dans `document.body` (jamais rogné par une zone), replacé pour rester dans la fenêtre ; fermé par Échap, perte de focus, clic ou défilement. Le calcul de position et le texte sont purs (`src/lib/toolbar.ts`, testés). La poignée de la Palette est à droite de sa zone pour ne pas couvrir le titre. Les poignées de glisser (`noPress`) n'ont pas d'infobulle à l'appui long : cet appui est déjà un geste.
- **Repli « … »** : la barre de la vue 3D tient toujours sur **une seule ligne**. Si la zone est étroite, `splitBar` (pur, testé) replie dans un menu « … » (le menu contextuel du lot 10) les boutons les moins critiques : Agrandir, Détacher et Options d'abord, puis les modes inactifs, puis repère et aimant, enfin les outils ; le mode actif reste toujours visible. Largeurs testées : 260, 360, 520 et 800 px, dans une zone ancrée et dans un panneau flottant. À la largeur par défaut de la colonne de droite (430 px), Agrandir, Détacher, Options et le mode Matériau passent dans le menu « … ».
- **Menus contextuels et menus de vue** : le texte des entrées est conservé, l'icône est ajoutée devant (`MenuItem.icon`, testé : chaque icône citée existe). Entrées de « Créer » : icône du type de nœud.
- **Restent en texte** (pas de pictogramme clair, ou le texte *est* la donnée) : les entrées de la palette (libellé + icône du type), les titres de section de l'accordéon (icône de la vue + texte + chevron déplier/replier), les lignes de la timeline (icône du type + identifiant), les onglets YAML / JSON / Schémas et ceux des schémas, les familles et vignettes de matériaux, les exemples de prompts, les entrées de l'historique, la liste des problèmes, la liste déroulante de caméra de la vue 3D, et les bascules de la vue étroite (icône + nom de la vue). Les trois boutons de zoom intégrés à Svelte Flow gardent leurs icônes et leur bulle natives (noms accessibles passés en français) : le jeu n'a pas d'icône de zoom.

**Raccourcis clavier** (affichés dans les infobulles et les menus) : `Q` sélection, `W` déplacer, `E` tourner, `F` cadrer, `H` masquer, `L` verrouiller, `Ctrl+G` / `Ctrl+Maj+G` grouper / dissocier, `Espace` lecture/pause, `Ctrl+Z` / `Ctrl+Y` annuler / rétablir, `Ctrl+C` / `X` / `V` / `D` / `A` copier, couper, coller, dupliquer, tout sélectionner dans le graphe, `Suppr` supprimer, `Entrée` générer, `Échap` interrompre la génération ou fermer, `Alt+↑` / `Alt+↓` monter ou descendre une section, `Maj+F10` ou touche Menu : menu contextuel.

## Vérification de bout en bout (navigateur headless)

**Tout lancer** : `npm run build` puis `npm run e2e` (`tools/e2e.mjs`) exécute les scripts l'un après l'autre (jamais en parallèle), affiche un **bilan par script** (nombre d'OK et de KO, code de sortie, durée) et sort avec un **code non nul** au moindre KO ; `npm run e2e -- icones ancrage` n'en lance que certains. Tous les scripts lancent Chrome par le module commun `tests/e2e/navigateur.py`.

- **Par défaut : rendu logiciel** (SwiftShader ou llvmpipe selon la machine). Le `renderer` WebGL est affiché au lancement de chaque script.
- **`GPU=1` : carte graphique réelle** (pas de `--use-angle=swiftshader`, `--ignore-gpu-blocklist`). Le script **échoue** si le rendu WebGL est logiciel (SwiftShader, llvmpipe…) : un rendu logiciel n'est jamais pris pour une mesure GPU. `CHROME=<chemin>` impose le navigateur ; sinon Chrome est cherché sous Windows, macOS, Linux et WSL (à défaut Playwright prend `channel='chrome'`). Sous WSL, `DISPLAY` et `WAYLAND_DISPLAY` sont retirés de l'environnement (le WebGL headless s'y bloque) et le GPU passe par Mesa d3d12 (`--use-angle=gl-egl`, `GALLIUM_DRIVER=d3d12`, `/usr/lib/wsl/lib`).
- Windows (PowerShell) : `npm run build; $env:GPU = '1'; npm run e2e` (un seul script : `$env:GPU = '1'; python tests\e2e\icones.py`) ; autre Chrome : `$env:CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`.
- WSL ou Linux : `npm run build && GPU=1 npm run e2e` (ou `GPU=1 CHROME=/usr/bin/google-chrome python3 tests/e2e/icones.py`).
- Prérequis : Python 3 avec Playwright (`pip install playwright`, le navigateur de Playwright n'est pas nécessaire, c'est Chrome installé qui sert). **Seul le mode logiciel a été exécuté** pour ce dépôt ; le mode `GPU=1` (détection du navigateur sous Windows et WSL, arguments GPU, refus du rendu logiciel) n'a pu être vérifié que sur son chemin d'échec (ici le rendu est logiciel, le script s'arrête bien avec un message). Les seuils de temps et de pixels des scripts ont été réglés en rendu logiciel : un écart sur GPU est à examiner, pas forcément un défaut.

Huit scripts dans `tests/e2e/` (`manipulation.py`, `disposition.py`, `ambiances.py`, `accordeons.py`, `ciel_meteo.py`, `menu_contextuel.py`, `ancrage.py`, `icones.py`) pilotent Chrome via Playwright (Python) sur `dist/index.html?debug` : `npm run build` puis `python3 tests/e2e/<script>.py` (Playwright Python, `/usr/bin/google-chrome`, rendu logiciel SwiftShader). Il lit la disposition depuis `localStorage` pour obtenir un viewport d'au moins 800 × 450, mesure l'écart moyen de pixels entre Standard et chaque ambiance (le test échoue si une ambiance donne la même image que Standard), vérifie le fondu, la vue d'édition, le panneau flottant, le plein écran et le redimensionnement, et écrit les captures `shots/ambiance_*.png`. `accordeons.py` écrit les captures `shots/acc_*.png` ; `ciel_meteo.py` écrit `shots/ciel_*.png` (jour, aube, crépuscule, nuit, lune, nuages, pluie, neige, blizzard, brouillard, orage, chacun vu de face et vers le ciel) et compare les qualités. `ancrage.py` (92 contrôles : chaque vue vers chaque bord, division de zones, bandes haut et bas, panneaux flottants, persistance, clavier, tactile simulé, vue étroite) écrit `shots/anc_*.png` ; `icones.py` (noms accessibles uniques, infobulles au survol, au focus et à l'appui long simulé par CDP, états `aria-pressed`, une seule ligne et aucun débordement à 260/360/520/800 px, repli « … ») écrit `shots/ico_*.png` ; `menu_contextuel.py` écrit `shots/menu_*.png` (la phase tactile émule un écran tactile et envoie des événements via CDP, vue 3D fermée pour que le rendu logiciel ne retarde pas les temporisations). Les crochets `window.__app` et `window.__stage` n'existent qu'avec `?debug`. Le rendu est logiciel (SwiftShader) : les temps ne sont pas représentatifs d'un GPU.

## Limites connues

Les performances sur GPU réel ne sont pas mesurées (captures faites en rendu logiciel) ; le chemin Gemini Nano réel et le Web Worker n'ont pas été exercés en test ; les nuages sont un plafond fractal (pas de volumétrie) ; l'intérieur ne bloque pas la lumière du soleil ; ajouter `?debug` à l'URL expose `window.__app` et `window.__stage`.

## Feuille de route

Phase 2 : éditeur 3D d'objets (points, arêtes, faces) et sculpt.

## Licence

[Apache License 2.0](LICENSE) — © 2026 Frédéric Delorme.

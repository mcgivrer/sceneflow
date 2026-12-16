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

## Limites connues

Les lumières ponctuelles ne projettent pas d'ombre ; la mise en page mobile est minimale ; le chemin Gemini Nano réel et le Web Worker n'ont pas été exercés en test ; les performances sur GPU réel ne sont pas mesurées.

## Feuille de route

Phase 2 : éditeur 3D d'objets (points, arêtes, faces), sculpt, éditeur de matériaux avec banque d'environ 50 matériaux, environnements prédéfinis avec météo et saisons.

## Licence

[Apache License 2.0](LICENSE) — © 2026 Frédéric Delorme.

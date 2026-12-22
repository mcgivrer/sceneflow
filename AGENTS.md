# AGENTS.md

Consignes pour tout agent de code travaillant sur SceneFlow. Voir `README.md` pour la vue d'ensemble.

## Langue

Interface, commentaires, messages de commit et documentation en **français**.

## Commandes

```bash
npm install
npm run dev
npm test         # tests Node ; produit .tmp-test/ (ignoré par git)
npm run check    # svelte-check : doit rester à 0 erreur, 0 avertissement
npm run build    # dist/index.html monofichier
```

Avant tout commit : `npm test`, `npm run check` et `npm run build` doivent passer.

## Architecture

Svelte 5 (runes) + TypeScript + Vite, Svelte Flow pour le graphe, three.js pour le rendu. Le graphe (`Graph`) est compilé en `Timeline` (`src/lib/compile.ts`) ; le rendu (`src/lib/stage.ts`) ne fait que lire la timeline via `evalTrack(t)`. Ne jamais faire dépendre le compilateur du DOM ou de three.js.

## Règles du produit à respecter

- Un seul Start et un seul End ; une entrée et une sortie par nœud.
- La logique de flux est sur les **liens** (`if:`) ; le **poids** d'un lien est la dose de l'action d'arrivée.
- Toute boucle a une sortie et tout cycle passe par un nœud Boucle (`src/lib/validate.ts`).
- Les scripts JS sont **purs et déterministes** (`rand()` seedé, pas d'horloge, pas de réseau).
- **Gemini Nano ne génère jamais de JavaScript** : il choisit des types de nœuds et des paramètres du catalogue, sous contrainte de JSON Schema (`responseConstraint` passé comme objet, sans `maxLength`).
- Le mode démo (mots-clés) doit toujours fonctionner sans Nano.

## Conventions

- **Une demande = une branche = une PR** (règle de l'utilisateur du 22/12/2026). Chaque demande est développée et poussée dans sa propre branche (`feat/…`, `fix/…`, `perf/…`, `docs/…`), jamais ajoutée à la branche d'une autre demande. L'intégration dans `main` se fait uniquement par PR, fusionnée par l'utilisateur.
- Partir de `main` ; si la demande dépend d'une branche pas encore intégrée, partir de celle-ci et indiquer dans la PR après laquelle la fusionner. La PR vise toujours `main` : une PR qui viserait une autre branche n'arriverait pas dans `main`. Le corps de la PR dit ce qui change, ce qui a été vérifié et ce qui ne l'a pas été.
- `main` reste stable. Commits conventionnels (`feat:`, `fix:`, `perf:`, `test:`, `docs:`, `chore:`), un commit par bloc cohérent.
- Pousser la branche de travail après chaque commit (`git -c push.negotiate=true push -u origin <branche>`), sur autorisation de l'utilisateur du 17/12/2026. Ne jamais pousser sur `main`, ne jamais forcer, ne jamais réécrire l'historique déjà poussé ni supprimer de branche distante. `main` n'évolue que par une PR fusionnée par l'utilisateur.
- Page autonome : aucune dépendance réseau à l'exécution, pas de `alert`/`confirm`/`prompt`, pas de téléchargement automatique (offrir un bouton Copier).
- Ajouter un type de nœud : le déclarer dans `catalog.ts`, le gérer dans `compile.ts` et `validate.ts`, l'inclure dans les schémas de `dsl.ts`, couvrir par un test.
- Retirer les crochets de débogage `window.__app` et `window.__stage` avant toute publication.

# CLAUDE.md

@AGENTS.md

## Spécifique à Claude Code

- Réponds et commite en français.
- Pour toute modification du compilateur ou du DSL, écris ou adapte d'abord un test dans `tests/`, puis lance `npm test`.
- Pour tout changement visible, vérifie dans un navigateur headless et enregistre une capture dans `shots/` ; ne dis pas qu'une chose est vérifiée si tu ne l'as pas exécutée.
- Les documents d'architecture (DAT) et de spécification sont en **Markdown** dans `src/docs/`, au thème McGivrer, avec diagrammes Mermaid, formules en LaTeX et images dans `src/docs/img/`.
- Une demande = une branche = une PR (voir AGENTS.md). Pousse la branche de travail après chaque commit sur GitHub (`mcgivrer/sceneflow`, public), jamais sur `main`, jamais en force (voir AGENTS.md) ; l'identité git est Frédéric Delorme.

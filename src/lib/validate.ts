import type { Graph, LinkDef, Problem } from './types';
import { KINDS } from './catalog';
import { checkExpr, exprBody, isExpr } from './expr';
import { RESERVED_IDS, canGroup, groupList, inCycle } from './groups';
import { MATERIALS } from './catalog';

export const linkId = (l: LinkDef, i: number) => l.id ?? `${l.from}→${l.to}#${i}`;

/** Composantes fortement connexes (Tarjan). */
export function sccs(g: Graph): string[][] {
  const adj = new Map<string, string[]>();
  for (const n of g.nodes) adj.set(n.id, []);
  for (const l of g.links) adj.get(l.from)?.push(l.to);
  let index = 0;
  const idx = new Map<string, number>(), low = new Map<string, number>(), on = new Set<string>();
  const stack: string[] = [], out: string[][] = [];
  const visit = (v: string) => {
    idx.set(v, index); low.set(v, index); index++; stack.push(v); on.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!adj.has(w)) continue;
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do { w = stack.pop()!; on.delete(w); comp.push(w); } while (w !== v);
      out.push(comp);
    }
  };
  for (const n of g.nodes) if (!idx.has(n.id)) visit(n.id);
  return out;
}

/** Nœuds qui appartiennent à un cycle. */
export function cyclicNodes(g: Graph): Set<string> {
  const self = new Set(g.links.filter((l) => l.from === l.to).map((l) => l.from));
  const s = new Set<string>(self);
  for (const c of sccs(g)) if (c.length > 1) c.forEach((x) => s.add(x));
  return s;
}

export function validate(g: Graph): Problem[] {
  const P: Problem[] = [];
  const ids = new Set(g.nodes.map((n) => n.id));
  const starts = g.nodes.filter((n) => n.type === 'start');
  const ends = g.nodes.filter((n) => n.type === 'end');
  if (starts.length !== 1) P.push({ level: 'error', msg: `Il faut exactement 1 nœud Start (trouvé ${starts.length}).`, fatal: true });
  if (ends.length !== 1) P.push({ level: 'error', msg: `Il faut exactement 1 nœud End (trouvé ${ends.length}).`, fatal: true });

  g.links.forEach((l, i) => {
    const id = linkId(l, i);
    if (!ids.has(l.from) || !ids.has(l.to)) P.push({ level: 'error', msg: `Lien ${l.from} → ${l.to} : nœud inconnu.`, linkId: id, fatal: true });
    const from = g.nodes.find((n) => n.id === l.from), to = g.nodes.find((n) => n.id === l.to);
    if (from && !KINDS[from.type].out) P.push({ level: 'error', msg: `${from.id} (${KINDS[from.type].label}) n'a pas de sortie.`, linkId: id, fatal: true });
    if (to && !KINDS[to.type].in) P.push({ level: 'error', msg: `${to.id} (${KINDS[to.type].label}) n'a pas d'entrée.`, linkId: id, fatal: true });
    if (l.if) { const e = checkExpr(l.if.replace(/^\s*=/, '')); if (e) P.push({ level: 'error', msg: `Condition « ${l.if} » : ${e}`, linkId: id }); }
    if (l.weight !== undefined && (!Number.isFinite(l.weight) || l.weight < 0)) P.push({ level: 'warn', msg: `Poids invalide sur ${l.from} → ${l.to}.`, linkId: id });
  });

  for (const n of g.nodes) {
    const k = KINDS[n.type];
    if (!k) { P.push({ level: 'error', msg: `Type inconnu « ${n.type} ».`, nodeId: n.id }); continue; }
    for (const [key, v] of Object.entries(n.params ?? {})) {
      const vals = Array.isArray(v) ? v : [v];
      for (const x of vals) if (isExpr(x)) { const e = checkExpr(exprBody(x)); if (e) P.push({ level: 'error', msg: `${n.id}.${key} : ${e}`, nodeId: n.id }); }
      const spec = k.params.find((p) => p.key === key);
      if (spec?.kind === 'select' && typeof v === 'string' && !isExpr(v) && !spec.options!.includes(v) && !(key === 'material' && g.materials?.[v]))
        P.push({ level: 'warn', msg: `${n.id}.${key} : « ${v} » n'est pas dans le catalogue.`, nodeId: n.id });
      // bornes du catalogue pour les paramètres numériques de l'environnement (heure, nuages, intensité)
      if (n.type === 'environment' && spec?.kind === 'number' && typeof v === 'number' && ((spec.min !== undefined && v < spec.min) || (spec.max !== undefined && v > spec.max)))
        P.push({ level: 'warn', msg: `${n.id}.${key} : ${v} est hors de [${spec.min}, ${spec.max}] (valeur bornée à la compilation).`, nodeId: n.id });
    }
    if (n.type === 'script') {
      try { new Function('t', 'd', 'i', 'rand', 'ctx', 'Math', n.code ?? ''); }
      catch (e) { P.push({ level: 'error', msg: `Script ${n.id} : ${(e as Error).message}`, nodeId: n.id }); }
    }
    if ((n.type === 'animate' || n.type === 'script') && !String(n.params.target ?? '').trim())
      P.push({ level: 'warn', msg: `${n.id} : aucune cible.`, nodeId: n.id });
    if (n.group && !canGroup(n)) P.push({ level: 'warn', msg: `${n.id} : un nœud ${k.label} ne se range pas dans un groupe (ignoré).`, nodeId: n.id });
    else if (n.group && !g.groups?.[n.group]) P.push({ level: 'warn', msg: `${n.id} : groupe « ${n.group} » inconnu, le nœud reste à la racine.`, nodeId: n.id });
  }

  // Groupes : identifiants (ce sont aussi des cibles d'Animer), parents, matériau commun
  for (const d of groupList(g)) {
    if (ids.has(d.id)) P.push({ level: 'error', msg: `Le groupe « ${d.id} » porte le même identifiant qu'un nœud.`, groupId: d.id, fatal: true });
    if (RESERVED_IDS.includes(d.id)) P.push({ level: 'error', msg: `« ${d.id} » est réservé : choisis un autre identifiant de groupe.`, groupId: d.id, fatal: true });
    if (d.parent && !g.groups![d.parent]) P.push({ level: 'warn', msg: `Groupe « ${d.id} » : parent « ${d.parent} » inconnu, le groupe reste à la racine.`, groupId: d.id });
    else if (inCycle(g, d.id)) P.push({ level: 'error', msg: `Groupe « ${d.id} » : il est contenu dans lui-même (parent « ${d.parent} »).`, groupId: d.id });
    if (d.material && !MATERIALS.includes(d.material) && !g.materials?.[d.material]) P.push({ level: 'warn', msg: `Groupe « ${d.id} » : matériau « ${d.material} » absent du catalogue.`, groupId: d.id });
  }

  // Atteignabilité
  const start = starts[0];
  if (start) {
    const seen = new Set<string>([start.id]);
    const q = [start.id];
    while (q.length) { const v = q.shift()!; for (const l of g.links) if (l.from === v && !seen.has(l.to)) { seen.add(l.to); q.push(l.to); } }
    for (const n of g.nodes) if (!seen.has(n.id)) P.push({ level: 'warn', msg: `${n.id} n'est jamais atteint depuis Start.`, nodeId: n.id });
    if (ends[0] && !seen.has(ends[0].id)) P.push({ level: 'error', msg: 'End n\'est pas atteignable depuis Start.', nodeId: ends[0].id });
  }

  // Boucles : chaque cycle doit passer par un nœud Boucle, et chaque Boucle doit avoir une sortie.
  for (const c of sccs(g)) {
    const cyclic = c.length > 1 || g.links.some((l) => l.from === c[0] && l.to === c[0]);
    if (cyclic && !c.some((id) => g.nodes.find((n) => n.id === id)?.type === 'loop'))
      P.push({ level: 'error', msg: `Cycle sans nœud Boucle (${c.join(' → ')}) : scénario infini.`, nodeId: c[0], fatal: true });
  }
  for (const n of g.nodes.filter((x) => x.type === 'loop')) {
    const outs = g.links.filter((l) => l.from === n.id);
    if (!outs.some((l) => /\bdone\b|\bi\b|\bcount\b/.test(l.if ?? '')))
      P.push({ level: 'error', msg: `Boucle ${n.id} : aucun lien sortant conditionné (utilise done / !done).`, nodeId: n.id, fatal: true });
  }
  return P;
}

// Logique pure des barres d'icônes : texte de tooltip, placement dans la fenêtre, répartition boutons visibles / repliés (testée).
export interface Rect { x: number; y: number; w: number; h: number; }

/** Texte d'un tooltip : libellé français + raccourci clavier éventuel, ex. « Déplacer (W) ». */
export const tipText = (label: string, shortcut?: string) => (shortcut ? `${label} (${shortcut})` : label);

/** Position d'un tooltip de taille `s` près de `a`, sous le bouton si la place le permet, sinon au-dessus ; toujours dans la fenêtre. */
export function placeTip(a: Rect, s: { w: number; h: number }, win: { w: number; h: number }, gap = 8, margin = 6): { x: number; y: number; below: boolean } {
  const below = a.y + a.h + gap + s.h <= win.h - margin || a.y - gap - s.h < margin;
  const y = Math.max(margin, Math.min(win.h - margin - s.h, below ? a.y + a.h + gap : a.y - gap - s.h));
  const x = Math.max(margin, Math.min(win.w - margin - s.w, a.x + a.w / 2 - s.w / 2));
  return { x, y, below };
}

export interface BarItem { id: string; prio: number; }
/**
 * Répartit les boutons entre la barre et le menu « … » selon la largeur disponible.
 * Chaque bouton occupe `itemW` px ; si tout ne tient pas, le bouton « … » (`moreW`) est réservé et on replie
 * d'abord les boutons de plus grande priorité (les moins critiques), à égalité les derniers de la barre. L'ordre est conservé.
 */
export function splitBar(items: BarItem[], avail: number, itemW: number, moreW: number): { shown: string[]; folded: string[] } {
  const n = items.length;
  if (avail <= 0 || n * itemW <= avail) return { shown: items.map((i) => i.id), folded: [] };
  const cap = Math.max(0, Math.floor((avail - moreW) / itemW)), drop = n - cap;
  const order = items.map((it, i) => ({ id: it.id, prio: it.prio, i })).sort((a, b) => b.prio - a.prio || b.i - a.i).slice(0, drop).map((x) => x.id);
  const gone = new Set(order);
  return { shown: items.filter((i) => !gone.has(i.id)).map((i) => i.id), folded: items.filter((i) => gone.has(i.id)).map((i) => i.id) };
}

// Génère src/lib/icons.ts depuis le jeu d'icônes (tableau JSON de { id, label, tip, key?, group, svg }).
// Usage : node tools/icons.mjs [chemin/icons.json]   (défaut : src/assets/icons.json)
// Remplacer le dessin d'une icône = modifier le JSON puis relancer ce script (aucune autre modification).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const src = process.argv[2] ?? fileURLToPath(new URL('../src/assets/icons.json', import.meta.url));
const list = JSON.parse(readFileSync(src, 'utf8'));
if (!Array.isArray(list)) throw new Error('le JSON doit être un tableau');
const ok = /^(?:<(?:path|circle|rect|line|polyline|polygon|ellipse|g)\b[^<>]*\/>|<g\b[^<>]*>|<\/g>|\s)*$/;
const seen = new Set();
for (const i of list) {
  for (const k of ['id', 'label', 'tip', 'group', 'svg']) if (typeof i[k] !== 'string' || !i[k]) throw new Error(`icône ${i.id ?? '?'} : champ « ${k} » manquant`);
  if (seen.has(i.id)) throw new Error('id en double : ' + i.id); seen.add(i.id);
  if (!ok.test(i.svg) || /\bon\w+\s*=|javascript:|<script/i.test(i.svg)) throw new Error(`icône ${i.id} : balises SVG non autorisées`);
}
const q = (s) => JSON.stringify(s);
const rows = list.map((i) => `  ${q(i.id)}: { id: ${q(i.id)}, label: ${q(i.label)}, tip: ${q(i.tip)}, ${i.key ? 'key: ' + q(i.key) + ', ' : ''}group: ${q(i.group)}, svg: ${q(i.svg)} }`).join(',\n');
writeFileSync(new URL('../src/lib/icons.ts', import.meta.url), `// GÉNÉRÉ par tools/icons.mjs depuis le jeu d'icônes (icons.json) : ne pas modifier à la main.
// Contenu interne d'un <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">.
export interface IconDef { id: string; label: string; tip: string; key?: string; group: string; svg: string; }
const defs = {
${rows}
} satisfies Record<string, IconDef>;
export type IconId = keyof typeof defs;
export const ICONS: Record<IconId, IconDef> = defs;
export const ICON_IDS = Object.keys(defs) as IconId[];
`);
console.log(list.length + ' icônes écrites dans src/lib/icons.ts');

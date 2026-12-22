// Banque de matériaux procéduraux (aucune texture externe). Extensible : registerMaterial() et matériaux
// personnalisés du scénario (setCustomMaterials). Les « bump » sont générés par canvas (proctex.ts).
export type BumpKind = 'none' | 'grain' | 'bricks' | 'planks' | 'weave' | 'bumps' | 'cracks' | 'waves' | 'speckle' | 'hammered';
export const BUMP_KINDS: BumpKind[] = ['none', 'grain', 'bricks', 'planks', 'weave', 'bumps', 'cracks', 'waves', 'speckle', 'hammered'];
export const BUMP_LABELS: Record<BumpKind, string> = {
  none: 'Aucun', grain: 'Brossé', bricks: 'Briques', planks: 'Planches', weave: 'Tissage', bumps: 'Bosses',
  cracks: 'Fissures', waves: 'Vagues', speckle: 'Mouchetis', hammered: 'Martelé'
};

export interface MaterialDef {
  id: string;
  label: string;
  family: string;
  color: string;           // couleur par défaut (aperçu) ; remplace celle de l'objet si « fixed »
  fixed?: boolean;
  roughness: number;       // 0..1
  metalness: number;       // 0..1
  clearcoat?: number;      // 0..1
  emissive?: number;       // intensité d'émission (0 = aucune), couleur = couleur du matériau
  opacity?: number;        // 0..1
  bump?: BumpKind;
  bumpScale?: number;      // force du relief 0..3
  scale?: number;          // répétition de la texture procédurale 1..12
}

export const FAMILIES: { id: string; label: string }[] = [
  { id: 'metal', label: 'Métaux' }, { id: 'bois', label: 'Bois' }, { id: 'pierre', label: 'Pierre et béton' },
  { id: 'tissu', label: 'Tissus' }, { id: 'plastique', label: 'Plastiques' }, { id: 'verre', label: 'Verre et eau' },
  { id: 'sol', label: 'Sol et terre' }, { id: 'neon', label: 'Néons et émissifs' }, { id: 'organique', label: 'Organiques' }
];

type Opt = Partial<Omit<MaterialDef, 'id' | 'label' | 'family' | 'color' | 'roughness' | 'metalness'>>;
const M = (id: string, label: string, family: string, color: string, roughness: number, metalness: number, o: Opt = {}): MaterialDef =>
  ({ id, label, family, color, roughness, metalness, ...o });

export const MATERIAL_BANK: MaterialDef[] = [
  // Métaux
  M('metal', 'Métal', 'metal', '#9aa3ad', 0.32, 1),
  M('brushed', 'Acier brossé', 'metal', '#aab1b8', 0.5, 0.9, { bump: 'grain', bumpScale: 0.4, scale: 4 }),
  M('chrome', 'Chrome', 'metal', '#e8edf2', 0.05, 1, { fixed: true }),
  M('aluminium', 'Aluminium', 'metal', '#c4c9cf', 0.38, 1, { fixed: true, bump: 'grain', bumpScale: 0.25, scale: 5 }),
  M('gold', 'Or', 'metal', '#e6b84a', 0.22, 1, { fixed: true }),
  M('copper', 'Cuivre', 'metal', '#c9763f', 0.3, 1, { fixed: true }),
  M('bronze', 'Bronze', 'metal', '#9c6b34', 0.4, 0.95, { fixed: true }),
  M('iron', 'Fonte', 'metal', '#2b2d31', 0.62, 0.85, { fixed: true, bump: 'hammered', bumpScale: 0.6, scale: 3 }),
  M('rust', 'Rouille', 'metal', '#7a3b1e', 0.92, 0.3, { fixed: true, bump: 'bumps', bumpScale: 1.2, scale: 4 }),
  M('titanium', 'Titane', 'metal', '#7f8590', 0.28, 1, { fixed: true }),
  // Bois
  M('oak', 'Chêne', 'bois', '#a9763f', 0.62, 0, { fixed: true, bump: 'planks', bumpScale: 0.5, scale: 3 }),
  M('pine', 'Pin', 'bois', '#d2a86a', 0.7, 0, { fixed: true, bump: 'planks', bumpScale: 0.45, scale: 3 }),
  M('walnut', 'Noyer', 'bois', '#5a3a24', 0.55, 0, { fixed: true, bump: 'planks', bumpScale: 0.5, scale: 3 }),
  M('plywood', 'Contreplaqué', 'bois', '#c9a06a', 0.8, 0, { fixed: true, bump: 'grain', bumpScale: 0.3, scale: 3 }),
  M('bark', 'Écorce', 'bois', '#4a3a2c', 1, 0, { fixed: true, bump: 'cracks', bumpScale: 1.6, scale: 3 }),
  M('varnished', 'Bois verni', 'bois', '#8a5530', 0.25, 0, { fixed: true, clearcoat: 0.8, bump: 'planks', bumpScale: 0.3, scale: 3 }),
  // Pierre et béton
  M('concrete', 'Béton', 'pierre', '#7d8087', 0.97, 0, { fixed: true, bump: 'speckle', bumpScale: 0.5, scale: 4 }),
  M('asphalt', 'Asphalte', 'pierre', '#25282d', 0.85, 0.05, { fixed: true, bump: 'speckle', bumpScale: 0.8, scale: 6 }),
  M('marble', 'Marbre', 'pierre', '#e9e6e0', 0.15, 0, { fixed: true, clearcoat: 0.6, bump: 'cracks', bumpScale: 0.12, scale: 2 }),
  M('granite', 'Granit', 'pierre', '#6c6e73', 0.55, 0, { fixed: true, bump: 'speckle', bumpScale: 0.35, scale: 6 }),
  M('brick', 'Brique', 'pierre', '#9a4a36', 0.9, 0, { fixed: true, bump: 'bricks', bumpScale: 1.2, scale: 3 }),
  M('sandstone', 'Grès', 'pierre', '#c4a574', 0.95, 0, { fixed: true, bump: 'bumps', bumpScale: 0.7, scale: 4 }),
  M('slate', 'Ardoise', 'pierre', '#3a3f48', 0.7, 0.05, { fixed: true, bump: 'cracks', bumpScale: 0.6, scale: 3 }),
  M('cobble', 'Pavés', 'pierre', '#706c66', 0.92, 0, { fixed: true, bump: 'hammered', bumpScale: 1.4, scale: 4 }),
  M('plaster', 'Plâtre', 'pierre', '#e4ddcf', 0.95, 0, { bump: 'bumps', bumpScale: 0.25, scale: 3 }),
  // Tissus
  M('cotton', 'Coton', 'tissu', '#d8d4c8', 1, 0, { bump: 'weave', bumpScale: 0.5, scale: 8 }),
  M('leather', 'Cuir', 'tissu', '#6b3f2a', 0.55, 0, { bump: 'bumps', bumpScale: 0.6, scale: 6, clearcoat: 0.15 }),
  M('velvet', 'Velours', 'tissu', '#6a1f3a', 1, 0, { bump: 'weave', bumpScale: 0.15, scale: 10 }),
  M('denim', 'Jean', 'tissu', '#2f4670', 0.95, 0, { bump: 'weave', bumpScale: 0.8, scale: 10 }),
  M('canvas', 'Toile', 'tissu', '#b9a98a', 0.98, 0, { bump: 'weave', bumpScale: 0.7, scale: 6 }),
  M('silk', 'Soie', 'tissu', '#c9b6d8', 0.3, 0, { bump: 'weave', bumpScale: 0.1, scale: 12, clearcoat: 0.3 }),
  // Plastiques
  M('matte', 'Mat', 'plastique', '#8a95a5', 0.92, 0),
  M('plastic', 'Plastique', 'plastique', '#d04a4a', 0.38, 0, { clearcoat: 0.4 }),
  M('glossy', 'Brillant', 'plastique', '#4a7fd0', 0.12, 0.05, { clearcoat: 1 }),
  M('rubber', 'Caoutchouc', 'plastique', '#17181a', 1, 0, { fixed: true, bump: 'bumps', bumpScale: 0.25, scale: 6 }),
  M('acrylic', 'Acrylique', 'plastique', '#9fd4ff', 0.08, 0, { opacity: 0.7, clearcoat: 1 }),
  M('carbon', 'Carbone', 'plastique', '#15171a', 0.3, 0.2, { fixed: true, clearcoat: 0.9, bump: 'weave', bumpScale: 0.4, scale: 10 }),
  // Verre et eau
  M('glass', 'Verre', 'verre', '#cfe8f2', 0.04, 0, { opacity: 0.35 }),
  M('frosted', 'Verre dépoli', 'verre', '#dbe9ef', 0.55, 0, { opacity: 0.55, bump: 'speckle', bumpScale: 0.3, scale: 8 }),
  M('water', 'Eau', 'verre', '#2f7fa8', 0.05, 0.1, { fixed: true, opacity: 0.7, bump: 'waves', bumpScale: 0.6, scale: 3 }),
  M('ice', 'Glace', 'verre', '#bfe6f5', 0.12, 0, { fixed: true, opacity: 0.75, clearcoat: 0.8, bump: 'cracks', bumpScale: 0.2, scale: 3 }),
  M('crystal', 'Cristal', 'verre', '#c8b6ff', 0.02, 0, { opacity: 0.6, clearcoat: 1, bump: 'hammered', bumpScale: 0.3, scale: 3 }),
  // Sol et terre
  M('dirt', 'Terre', 'sol', '#5a4330', 1, 0, { fixed: true, bump: 'bumps', bumpScale: 1, scale: 5 }),
  M('sand', 'Sable', 'sol', '#d1b27a', 1, 0, { fixed: true, bump: 'speckle', bumpScale: 0.6, scale: 8 }),
  M('mud', 'Boue', 'sol', '#3d2e22', 0.35, 0, { fixed: true, bump: 'bumps', bumpScale: 0.9, scale: 4 }),
  M('grass', 'Herbe', 'sol', '#4f8a3a', 1, 0, { fixed: true, bump: 'speckle', bumpScale: 0.7, scale: 8 }),
  M('snow', 'Neige', 'sol', '#f2f6fb', 0.9, 0, { fixed: true, bump: 'bumps', bumpScale: 0.25, scale: 5 }),
  M('gravel', 'Gravier', 'sol', '#8b8780', 1, 0, { fixed: true, bump: 'hammered', bumpScale: 1.2, scale: 8 }),
  // Néons et émissifs
  M('neon', 'Néon', 'neon', '#ff3fa4', 0.4, 0, { emissive: 0.9 }),
  M('neon_cyan', 'Néon cyan', 'neon', '#35e0ff', 0.4, 0, { fixed: true, emissive: 0.9 }),
  M('neon_green', 'Néon vert', 'neon', '#5bff7a', 0.4, 0, { fixed: true, emissive: 0.9 }),
  M('bulb', 'Ampoule chaude', 'neon', '#ffc27a', 0.5, 0, { fixed: true, emissive: 1.6 }),
  M('lava', 'Lave', 'neon', '#ff5a1a', 0.7, 0, { fixed: true, emissive: 0.8, bump: 'bumps', bumpScale: 1.3, scale: 3 }),
  M('hologram', 'Hologramme', 'neon', '#5ee6d0', 0.2, 0, { emissive: 1.1, opacity: 0.6 }),
  // Organiques
  M('skin', 'Peau', 'organique', '#e0b89a', 0.6, 0, { fixed: true, bump: 'bumps', bumpScale: 0.12, scale: 10 }),
  M('leaf', 'Feuille', 'organique', '#3f8a35', 0.6, 0, { fixed: true, bump: 'waves', bumpScale: 0.2, scale: 4 }),
  M('moss', 'Mousse', 'organique', '#4d6b2a', 1, 0, { fixed: true, bump: 'speckle', bumpScale: 1, scale: 8 }),
  M('bone', 'Os', 'organique', '#e6dcc4', 0.6, 0, { fixed: true, bump: 'speckle', bumpScale: 0.15, scale: 6 }),
  M('wax', 'Cire', 'organique', '#efe1b8', 0.4, 0, { fixed: true, clearcoat: 0.3 })
];

// Matériaux personnalisés du scénario (sérialisés dans le DSL sous « materials: »)
let custom: Record<string, MaterialDef> = {};
export function setCustomMaterials(m: Record<string, MaterialDef> | undefined) { custom = m ?? {}; }
export const customMaterials = () => custom;

export function registerMaterial(def: MaterialDef) {
  const i = MATERIAL_BANK.findIndex((m) => m.id === def.id);
  if (i >= 0) MATERIAL_BANK[i] = def; else MATERIAL_BANK.push(def);
}
export const materialDef = (id: string): MaterialDef =>
  custom[id] ?? MATERIAL_BANK.find((m) => m.id === id) ?? MATERIAL_BANK.find((m) => m.id === 'matte')!;

const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
/** Nettoie un matériau venu du DSL (valeurs bornées, id imposé). */
export function sanitizeMaterial(raw: unknown, id: string): MaterialDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const d: MaterialDef = {
    id, label: String(r.label ?? r.name ?? id).slice(0, 40), family: FAMILIES.some((f) => f.id === r.family) ? String(r.family) : 'plastique',
    color: /^#[0-9a-f]{6}$/i.test(String(r.color)) ? String(r.color) : '#8a95a5',
    roughness: clamp(r.roughness, 0, 1, 0.6), metalness: clamp(r.metalness, 0, 1, 0)
  };
  if (r.fixed === true) d.fixed = true;
  if (r.clearcoat !== undefined) d.clearcoat = clamp(r.clearcoat, 0, 1, 0);
  if (r.emissive !== undefined) d.emissive = clamp(r.emissive, 0, 5, 0);
  if (r.opacity !== undefined) d.opacity = clamp(r.opacity, 0.05, 1, 1);
  if (BUMP_KINDS.includes(r.bump as BumpKind) && r.bump !== 'none') d.bump = r.bump as BumpKind;
  if (r.bumpScale !== undefined) d.bumpScale = clamp(r.bumpScale, 0, 3, 0.5);
  if (r.scale !== undefined) d.scale = clamp(r.scale, 1, 12, 4);
  return d;
}

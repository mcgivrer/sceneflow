// Banque de matériaux procéduraux (sans texture). Extensible via registerMaterial().
export interface MaterialDef {
  id: string;
  label: string;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  emissive?: number;        // part de la couleur émise
  opacity?: number;
  transmission?: number;
  tint?: string;            // si défini, remplace la couleur de l'objet
}

export const MATERIAL_BANK: MaterialDef[] = [
  { id: 'matte', label: 'Mat', roughness: 0.92, metalness: 0 },
  { id: 'metal', label: 'Métal', roughness: 0.32, metalness: 1 },
  { id: 'glossy', label: 'Brillant', roughness: 0.12, metalness: 0.05, clearcoat: 1 },
  { id: 'neon', label: 'Néon', roughness: 0.4, metalness: 0, emissive: 0.9 },
  { id: 'concrete', label: 'Béton', roughness: 0.97, metalness: 0, tint: '#7d8087' },
  { id: 'asphalt', label: 'Asphalte', roughness: 0.85, metalness: 0.05, tint: '#25282d' },
  { id: 'brushed', label: 'Acier brossé', roughness: 0.5, metalness: 0.9 },
  { id: 'plastic', label: 'Plastique', roughness: 0.38, metalness: 0, clearcoat: 0.4 },
  { id: 'rubber', label: 'Caoutchouc', roughness: 1, metalness: 0, tint: '#17181a' },
  { id: 'glass', label: 'Verre', roughness: 0.04, metalness: 0, opacity: 0.35, transmission: 0.8 },
  { id: 'gold', label: 'Or', roughness: 0.22, metalness: 1, tint: '#e6b84a' },
  { id: 'hologram', label: 'Hologramme', roughness: 0.2, metalness: 0, emissive: 1.1, opacity: 0.6 }
];

export function registerMaterial(def: MaterialDef) {
  const i = MATERIAL_BANK.findIndex((m) => m.id === def.id);
  if (i >= 0) MATERIAL_BANK[i] = def; else MATERIAL_BANK.push(def);
}
export const materialDef = (id: string): MaterialDef =>
  MATERIAL_BANK.find((m) => m.id === id) ?? MATERIAL_BANK[0];

import type { MaterialDef } from './materials';
// ─── Modèle du DSL ─────────────────────────────────────────────
export type NodeKind =
  | 'start' | 'end'
  | 'environment' | 'object' | 'light' | 'camera'
  | 'animate' | 'wait' | 'loop' | 'script';

export type Ease = 'linear' | 'in' | 'out' | 'inOut';
export type Scalar = string | number | boolean | null;
export type ParamValue = Scalar | Scalar[];

export interface NodeDef {
  id: string;
  type: NodeKind;
  name?: string;
  params: Record<string, ParamValue>;
  duration?: number | string;
  ease?: Ease;
  code?: string;
  group?: string;     // groupe de la scène (un seul par nœud ; nœuds Objet et Lumière)
  hidden?: boolean;   // masqué : ni rendu, ni éclairage
  locked?: boolean;   // verrouillé : ni clic ni gizmo dans la vue 3D
}

/** Groupe de la scène : transformation autour d'un pivot, visibilité, verrou et propriétés communes à ses membres. Valeurs numériques (pas d'expression). */
export interface GroupDef {
  id: string;
  name?: string;
  parent?: string;                         // groupe parent (imbrication)
  pos?: [number, number, number];
  rot?: [number, number, number];          // degrés, ordre YXZ comme les objets
  scale?: number;                          // uniforme
  pivot?: [number, number, number];        // centre de rotation et d'échelle, dans le repère du contenu
  hidden?: boolean;
  locked?: boolean;
  material?: string;                       // matériau commun (remplace celui des objets ; le groupe le plus proche l'emporte)
  color?: string;                          // couleur commune (couleur de départ des objets)
  emissive?: number;                       // éclat commun (0 = éteint)
  shadows?: boolean;                       // false : les membres ne projettent pas d'ombre
  intensity?: number;                      // multiplicateur des lampes du groupe (1 = normal)
}

export interface LinkDef {
  id?: string;
  from: string;
  to: string;
  name?: string;
  if?: string;
  weight?: number;
}

export interface Graph {
  scenario: string;
  seed: number;
  nodes: NodeDef[];
  links: LinkDef[];
  layout?: Record<string, [number, number]>;
  materials?: Record<string, MaterialDef>;   // matériaux personnalisés
  groups?: Record<string, GroupDef>;         // groupes de la scène, dans l'ordre d'affichage de l'arbre
}

// ─── Timeline compilée ─────────────────────────────────────────
export type KeyValue = number | number[] | string | boolean;
export interface Key { t: number; v: KeyValue; ease?: Ease; step?: boolean }

export type EntityKind = 'object' | 'light' | 'env' | 'camera' | 'group';
export interface EntityDef {
  id: string;
  kind: EntityKind;
  nodeId: string;
  createdAt: number;
  // propriétés fixes (forme, matériau, type de lumière…)
  fixed: Record<string, Scalar>;
  group?: string;       // groupe contenant l'entité (ou groupe parent, pour un groupe)
}

export interface Exec {
  nodeId: string;
  t0: number;
  t1: number;
  dose: number;
  iter: number;         // n-ième exécution de ce nœud
  loopI?: number;       // valeur de i si dans une boucle
}

export interface Problem {
  level: 'error' | 'warn';
  msg: string;
  nodeId?: string;
  linkId?: string;
  groupId?: string;
  fatal?: boolean;   // empêche la compilation
}

export interface Timeline {
  duration: number;
  seed: number;
  entities: Record<string, EntityDef>;
  tracks: Record<string, Key[]>;
  execs: Exec[];
  linkHits: Record<string, number>;   // nombre de passages par lien
  linkTimes: Record<string, number[]>; // instants de passage par lien
  endReached: boolean;
  problems: Problem[];
  ms: number;
}

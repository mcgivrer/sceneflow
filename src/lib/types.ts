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
}

// ─── Timeline compilée ─────────────────────────────────────────
export type KeyValue = number | number[] | string | boolean;
export interface Key { t: number; v: KeyValue; ease?: Ease; step?: boolean }

export type EntityKind = 'object' | 'light' | 'env' | 'camera';
export interface EntityDef {
  id: string;
  kind: EntityKind;
  nodeId: string;
  createdAt: number;
  // propriétés fixes (forme, matériau, type de lumière…)
  fixed: Record<string, Scalar>;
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

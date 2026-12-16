// Expressions du DSL : conditions de liens (if:) et paramètres préfixés par « = ».
// Elles sont compilées avec new Function, dans le Worker de compilation.

export interface Scope {
  i: number;
  done: boolean;
  count: number;
  n: number;          // nombre d'exécutions précédentes du nœud
  t: number;          // temps courant (s)
  seed: number;
  rand: () => number;
  loops: Record<string, number>;
}

const NAMES = ['i', 'done', 'count', 'n', 't', 'seed', 'rand', 'loops', 'Math'];
const cache = new Map<string, Function>();

export function makeMath(rand: () => number) {
  const m: Record<string, unknown> = {};
  for (const k of Object.getOwnPropertyNames(Math)) m[k] = (Math as unknown as Record<string, unknown>)[k];
  m.random = rand;
  return Object.freeze(m);
}

export function compileExpr(src: string): Function {
  let f = cache.get(src);
  if (!f) {
    f = new Function(...NAMES, `"use strict"; return (${src});`);
    cache.set(src, f);
  }
  return f;
}

export function evalExpr(src: string, s: Scope): unknown {
  const f = compileExpr(src);
  return f(s.i, s.done, s.count, s.n, s.t, s.seed, s.rand, s.loops, makeMath(s.rand));
}

/** Vérifie la syntaxe d'une expression sans l'exécuter. */
export function checkExpr(src: string): string | null {
  try { compileExpr(src); return null; } catch (e) { return (e as Error).message; }
}

export const isExpr = (v: unknown): v is string => typeof v === 'string' && v.trim().startsWith('=');
export const exprBody = (v: string) => v.trim().slice(1);

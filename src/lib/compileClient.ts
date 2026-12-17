// Compilation dans un Web Worker (scripts JS isolés), avec repli synchrone.
import type { Graph, Timeline } from './types';
import { compile } from './compile';
import CompileWorker from './compile.worker?worker&inline';

let worker: Worker | null = null;
let workerBroken = false;
let seq = 0;
const pending = new Map<number, { ok: (t: Timeline) => void; ko: (m: string) => void }>();

function ensureWorker(): Worker | null {
  if (workerBroken) return null;
  if (worker) return worker;
  try {
    const w = new CompileWorker();
    w.onmessage = (e: MessageEvent<{ id: number; tl?: Timeline; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.tl) p.ok(e.data.tl); else p.ko(e.data.error ?? 'erreur inconnue');
    };
    w.onerror = () => {
      workerBroken = true; worker = null;
      for (const p of pending.values()) p.ko('__fallback__');
      pending.clear();
    };
    worker = w;
  } catch { workerBroken = true; worker = null; }
  return worker;
}

export type CompileMode = 'worker' | 'direct';
export interface CompileResult { timeline: Timeline; mode: CompileMode; }

export function compileAsync(graph: Graph, seed: number, timeoutMs = 6000): Promise<CompileResult> {
  const plain = JSON.parse(JSON.stringify(graph)) as Graph;
  const sync = (): CompileResult => ({ timeline: compile(plain, seed), mode: 'direct' });
  const w = ensureWorker();
  if (!w) return Promise.resolve(sync());
  const id = ++seq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      w.terminate(); worker = null;
      const tl = compile({ ...plain, nodes: plain.nodes.map((n) => (n.type === 'script' ? { ...n, code: 'return {};' } : n)) }, seed);
      tl.problems.push({ level: 'error', msg: 'Compilation interrompue (délai dépassé) : un script boucle probablement. Scripts neutralisés.' });
      resolve({ timeline: tl, mode: 'direct' });
    }, timeoutMs);
    pending.set(id, {
      ok: (timeline) => { clearTimeout(timer); resolve({ timeline, mode: 'worker' }); },
      ko: (m) => { clearTimeout(timer); if (m === '__fallback__') resolve(sync()); else { const tl = compile({ ...plain, nodes: [] }, seed); tl.problems.push({ level: 'error', msg: m }); resolve({ timeline: tl, mode: 'worker' }); } }
    });
    w.postMessage({ id, graph: plain, seed });
  });
}

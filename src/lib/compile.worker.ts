/// <reference lib="webworker" />
import { compile } from './compile';
import type { Graph } from './types';

self.onmessage = (e: MessageEvent<{ id: number; graph: Graph; seed: number }>) => {
  const { id, graph, seed } = e.data;
  try { (self as unknown as Worker).postMessage({ id, tl: compile(graph, seed) }); }
  catch (err) { (self as unknown as Worker).postMessage({ id, error: (err as Error).message }); }
};

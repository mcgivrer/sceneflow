// État partagé de la barre « Intention » (en-tête) : génération et retouches par LLM, annulation, historique.
import { app } from './app.svelte';
import { intentFromText, nanoStatus, retouch } from './nano';
import type { NanoState } from './nano';

export interface HistoryItem { text: string; kind: 'gen' | 'refine'; mode: 'nano' | 'demo' | ''; log: string[]; at: number; }

class Intent {
  prompt = $state('');
  busy = $state(false);
  what = $state<'gen' | 'refine' | ''>('');
  progress = $state(0);
  errMsg = $state('');
  note = $state('');
  log = $state<string[]>([]);
  lastMode = $state<'nano' | 'demo' | ''>('');
  intentJson = $state('');
  history = $state<HistoryItem[]>([]);
  status = $state<NanoState>('absent');
  private ctl: AbortController | null = null;

  async init() { this.status = await nanoStatus(); }

  /** Exécute une opération LLM : état occupé, annulation, erreur lisible ; toujours remis à zéro à la fin. */
  private async run(kind: 'gen' | 'refine', job: (signal: AbortSignal) => Promise<void>) {
    if (this.busy || !this.prompt.trim()) return;
    this.busy = true; this.what = kind; this.log = []; this.progress = 0; this.errMsg = ''; this.note = '';
    this.ctl = new AbortController();
    try { await job(this.ctl.signal); }
    catch (e) {
      if ((e as Error).name === 'AbortError') this.note = 'Génération annulée : le graphe n\'a pas été modifié.';
      else this.errMsg = 'La génération a échoué : ' + ((e as Error).message || 'erreur inconnue') + '. Réessaie ou reformule la demande.';
    } finally { this.busy = false; this.what = ''; this.ctl = null; }
    if (this.note || this.errMsg) app.say(this.errMsg || this.note);
  }
  private push(kind: 'gen' | 'refine') {
    this.history = [{ text: this.prompt, kind, mode: this.lastMode, log: [...this.log], at: Date.now() }, ...this.history].slice(0, 20);
  }
  generate() {
    return this.run('gen', async (signal) => {
      const r = await intentFromText(this.prompt, (p) => (this.progress = p), { signal });
      app.replaceGraph(r.graph);
      this.lastMode = r.mode; this.note = r.note; this.intentJson = JSON.stringify(r.intent, null, 2);
      this.log = [`Graphe généré : ${r.graph.nodes.length} nœuds, ${r.graph.links.length} liens.`];
      this.push('gen');
      app.say(this.log[0]);
    });
  }
  refine() {
    return this.run('refine', async (signal) => {
      const r = await retouch(this.prompt, app.graph, { signal });
      this.lastMode = r.mode; this.note = r.note; this.log = r.log;
      if (r.graph !== app.graph && r.log.some((l) => /^[+~−]/.test(l))) app.setGraph(r.graph);
      this.push('refine');
      app.say(r.log[0] ?? 'Retouche terminée.');
    });
  }
  cancel() { this.ctl?.abort(); }
}
export const intent = new Intent();

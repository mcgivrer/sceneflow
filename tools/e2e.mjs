// Lance les scripts e2e de tests/e2e/ l'un après l'autre (jamais en parallèle : le rendu logiciel serait instable),
// affiche un bilan par script et sort avec un code non nul au moindre KO ou script en échec.
// Usage : npm run e2e [-- nom1 nom2 …]   |   GPU=1 npm run e2e   |   CHROME=<chemin> npm run e2e
// Prérequis : `npm run build` (dist/index.html), Python 3 avec Playwright (`pip install playwright`), Chrome installé.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const dossier = join(racine, 'tests', 'e2e');
if (!existsSync(join(racine, 'dist', 'index.html'))) { console.error('dist/index.html absent : lancer `npm run build` d\'abord.'); process.exit(2); }

const tous = readdirSync(dossier).filter((f) => f.endsWith('.py') && f !== 'navigateur.py').map((f) => f.slice(0, -3)).sort();
const voulus = process.argv.slice(2);
const liste = voulus.length ? voulus : tous;
const inconnus = liste.filter((n) => !tous.includes(n));
if (inconnus.length) { console.error('Script(s) inconnu(s) : ' + inconnus.join(', ') + ' (disponibles : ' + tous.join(', ') + ')'); process.exit(2); }

// Python : python3 (Linux, macOS, WSL), python ou le lanceur `py -3` (Windows)
const candidats = [['python3', []], ['python', []], ['py', ['-3']]];
const python = candidats.find(([cmd, a]) => { const r = spawnSync(cmd, [...a, '-c', 'import playwright'], { stdio: 'ignore' }); return r.status === 0; });
if (!python) { console.error('Python 3 avec Playwright introuvable (pip install playwright).'); process.exit(2); }

const wsl = process.platform === 'linux' && (process.env.WSL_DISTRO_NAME || /microsoft/i.test(readFileSync('/proc/version', 'utf8')));
const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
if (wsl) { delete env.DISPLAY; delete env.WAYLAND_DISPLAY; }

const bilan = [];
for (const nom of liste) {
  console.log(`\n===== ${nom} =====`);
  const t0 = Date.now();
  const r = await new Promise((fin) => {
    let ok = 0, ko = 0, tampon = '';
    const compter = (txt) => { tampon += txt; const l = tampon.split('\n'); tampon = l.pop(); for (const x of l) { if (/^OK /.test(x)) ok++; else if (/^KO /.test(x)) ko++; } };
    const p = spawn(python[0], [...python[1], join(dossier, nom + '.py')], { cwd: racine, env, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => { process.stdout.write(d); compter(d.toString('utf8')); });
    p.stderr.on('data', (d) => process.stderr.write(d));
    p.on('error', (e) => { console.error(e.message); fin({ ok, ko, code: 1 }); });
    p.on('close', (code) => { compter('\n'); fin({ ok, ko, code: code ?? 1 }); });
  });
  bilan.push({ nom, ...r, s: Math.round((Date.now() - t0) / 1000) });
}

console.log(`\n===== Bilan e2e (${process.env.GPU && process.env.GPU !== '0' ? 'GPU' : 'rendu logiciel'}) =====`);
let echec = false;
for (const b of bilan) {
  const bon = b.code === 0 && b.ko === 0;
  if (!bon) echec = true;
  console.log(`${bon ? 'OK ' : 'KO '} ${b.nom.padEnd(18)} ${String(b.ok).padStart(3)} OK  ${String(b.ko).padStart(3)} KO  sortie ${b.code}  ${b.s} s`);
}
console.log(echec ? 'ÉCHEC : au moins un script en erreur.' : 'Tout est vert.');
process.exit(echec ? 1 : 0);

"""Vérification headless du ciel et de la météo (lot 9, portage STT). Usage : python3 tests/e2e/ciel_meteo.py  (après `npm run build`).
Capture shots/ciel_<cas>.png (>= 800x450), vérifie les pistes, le déterminisme du rendu et mesure le coût par qualité (indicatif : SwiftShader)."""
import base64, json, os, sys
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
LAYOUT = {"v": 1, "palW": 150, "rightW": 1100, "tlH": 110, "vpH": 640, "open": {"pal": True, "graph": True, "vp": True, "panel": True, "tl": True}, "float": {"on": False, "full": False, "rect": {"x": 200, "y": 120, "w": 900, "h": 560}}}
CASES = {  # nom : paramètres de l'environnement
  'jour': dict(time='day', weather='clear'), 'aube': dict(hour=6.4, weather='clear'), 'crepuscule': dict(hour=19.6, weather='clear'),
  'nuit': dict(time='night', weather='clear'), 'lune': dict(hour=23, weather='clear'), 'nuages': dict(time='day', weather='cloudy'),
  'pluie': dict(time='night', weather='rain'), 'pluie_jour': dict(time='day', weather='rain'), 'neige': dict(time='day', weather='snow', season='winter'),
  'blizzard': dict(time='day', weather='blizzard', season='winter'), 'brouillard': dict(time='day', weather='fog'), 'orage': dict(time='night', weather='storm'),
}
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)
with sync_playwright() as p:
    b = lancer(p)
    ctx = b.new_context(viewport={'width': 1800, 'height': 1000}); ctx.add_init_script("localStorage.setItem('sceneflow.layout.v1', %r)" % json.dumps(LAYOUT)); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(1800)
    W = lambda ms=400: pg.wait_for_timeout(ms)
    cs = pg.evaluate("[__stage.renderer.domElement.clientWidth, __stage.renderer.domElement.clientHeight]"); check('viewport >= 800x450', cs[0] >= 800 and cs[1] >= 450, str(cs))
    pg.evaluate("__app.select(null)")
    def setenv(d, t=7):
        js = "(()=>{const n=__app.graph.nodes.find(n=>n.type==='environment'); const keep={preset:n.params.preset}; n.params={...keep,time:'day',weather:'clear',season:'summer',hour:null,cloud:null,wind:'auto',intensity:null,...%s}; __app.scheduleCompile(0); __app.t=%s})()" % (json.dumps(d), t)
        old = pg.evaluate_handle('__app.tl'); pg.evaluate(js)
        pg.wait_for_function('o => __app.tl !== o && __stage.tl && __stage.tl.ms !== undefined', arg=old, timeout=60000)   # nouvelle timeline compilée…
        W(150); pg.evaluate('t => { __stage.setTime(t); __stage.frame(); }', t)                                           # …et rendue : aucune image périmée, même sous charge
    def cam(look, pos=(0, 1.7, 6)):
        pg.evaluate("(()=>{const c=__app.graph.nodes.find(n=>n.id==='cam1'); c.params.pos=%s; c.params.look=%r; c.params.ambiance='neutre'; __app.scheduleCompile(0)})()" % (json.dumps(list(pos)), look)); W(700)
    def snap(name):
        d = pg.evaluate("__stage.snapshot()"); png = base64.b64decode(d.split(',')[1]); open(SH + f'ciel_{name}.png', 'wb').write(png)
        return int.from_bytes(png[16:20], 'big'), int.from_bytes(png[20:24], 'big')
    def mean(): return pg.evaluate("""(()=>{const s=__stage.renderer.domElement,c=document.createElement('canvas');c.width=s.width;c.height=s.height;const x=c.getContext('2d');x.drawImage(s,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let r=0,g=0,b=0,n=0;for(let k=0;k<d.length;k+=16){r+=d[k];g+=d[k+1];b+=d[k+2];n++}return [r/n,g/n,b/n]})()""")
    M = {}; Q = {}
    for name, d in CASES.items():
        setenv(d); W(900)
        w_, h_ = snap(name); M[name] = mean()
        cam('0,40,-50'); snap(name + '_ciel'); Q[name] = mean(); cam('0,1.4,0')
        check(f'capture {name} : {w_}x{h_}', w_ >= 800 and h_ >= 450, 'moy RVB ' + ','.join(f'{x:.0f}' for x in M[name]))
    lum = lambda k: sum(M[k]) / 3
    lq = lambda k: sum(Q[k]) / 3
    check('ciel : le jour est plus clair que la nuit', lq('jour') > lq('nuit') + 40, f"{lq('jour'):.0f} vs {lq('nuit'):.0f}")
    check('ciel : couvert plus gris (moins bleu relatif) que le ciel clair', (Q['nuages'][2] - Q['nuages'][0]) < (Q['jour'][2] - Q['jour'][0]), f"{Q['nuages']} vs {Q['jour']}")
    check('l\'aube et le crépuscule sont entre les deux', lum('nuit') < lum('aube') < lum('jour') + 5 and lum('nuit') < lum('crepuscule'), f"{lum('aube'):.0f}/{lum('crepuscule'):.0f}")
    check('l\'orage est plus sombre que le ciel couvert', lum('orage') < lum('nuages'))
    # lune : on vise sa direction et on vérifie qu'un disque clair apparaît au centre (nuit claire, minuit)
    for name, d in (('lune_visee', dict(hour=23, weather='clear')), ('lune_nuages', dict(hour=23, weather='cloudy'))):
        setenv(d); md = pg.evaluate("__stage.skyU.uMoonDir.value.toArray()"); cam('%.3f,%.3f,%.3f' % (md[0] * 50, 1.7 + md[1] * 50, 6 + md[2] * 50)); W(700); snap(name)
        c = pg.evaluate("""(()=>{const s=__stage.renderer.domElement,c=document.createElement('canvas');c.width=s.width;c.height=s.height;const x=c.getContext('2d');x.drawImage(s,0,0);const d=x.getImageData(s.width/2-12,s.height/2-12,24,24).data;let m=0;for(let k=0;k<d.length;k+=4)m=Math.max(m,d[k]);const e=x.getImageData(4,4,24,24).data;let q=0;for(let k=0;k<e.length;k+=4)q=Math.max(q,e[k]);return [m,q]})()""")
        if name == 'lune_visee': check('la lune est visible dans sa direction (centre clair, coin sombre)', c[0] > 150 and c[1] < 100, str(c))
    cam('0,1.4,0')
    # pistes / paramètres
    setenv(dict(time='day', weather='blizzard', season='winter'))
    check('blizzard : neige forte + vent de tempête', pg.evaluate("[__app.tl.tracks['env.snow'][0].v, __app.tl.tracks['env.wind'][0].v]") == [1.6, 18], pg.evaluate("JSON.stringify([__app.tl.tracks['env.snow'],__app.tl.tracks['env.wind']].map(t=>t&&t[0]&&t[0].v))"))
    setenv(dict(hour=12, weather='clear')); a = mean()
    setenv(dict(hour=12, weather='clear')); bm = mean()
    check('rendu rejouable : même état, même image', max(abs(x - y) for x, y in zip(a, bm)) < 1.0, str([a, bm]))
    # déterminisme du chemin du vent : t=10 puis t=5 puis t=10
    setenv(dict(time='day', weather='rain'), 10); W(700); x1 = pg.evaluate("__stage.skyU.uCloudOff.value.toArray()")
    pg.evaluate("__app.t=5"); W(500); pg.evaluate("__app.t=10"); W(700); x2 = pg.evaluate("__stage.skyU.uCloudOff.value.toArray()")
    check('décalage des nuages fonction du seul temps', abs(x1[0] - x2[0]) < 1e-6 and abs(x1[1] - x2[1]) < 1e-6, str([x1, x2]))
    # météo à une heure donnée : la pluie mouille le sol, le sol sèche ensuite
    setenv(dict(time='day', weather='snow', season='summer'), 1); r1 = pg.evaluate("__stage.ground.at(1).cover"); r2 = pg.evaluate("__stage.ground.at(20).cover")
    check('la neige s\'accumule sur le sol au fil du temps', r2 > r1 + 0.1, f'{r1:.2f} -> {r2:.2f}')
    # qualité et coût (indicatif : rendu logiciel)
    setenv(dict(time='night', weather='storm'), 7)
    costs = {}
    for q in ('high', 'medium', 'low'):
        pg.evaluate(f"__app.opts.skyQuality='{q}'"); W(1200)
        costs[q] = pg.evaluate("""new Promise(r=>{const a=[];let last=0;__stage.onFrame=()=>{const n=performance.now();if(last)a.push(n-last);last=n;if(a.length>=8){__stage.onFrame=null;a.sort((x,y)=>x-y);r(a[Math.floor(a.length/2)])}}})""")
        print(f'  intervalle médian entre images, qualité {q} : {costs[q]:.0f} ms (SwiftShader, indicatif)', flush=True)
        snap('qualite_' + q)
    print('  (mesure indicative : en rendu logiciel le coût est dominé par les ombres et le bloom, la qualité du ciel n\'y change rien de mesurable)', str(costs), flush=True)
    pg.evaluate("__app.opts.skyQuality='high'")
    # météo portée d'inc-demo : sol miroir, neige sur les objets, écran, débris
    def wx(d, t=9): setenv(d, t); W(900); return pg.evaluate("""(()=>{const o={};__stage.scene.traverse(m=>{if(m.isMesh&&m.material.userData&&m.material.userData.wx)o[m.material.userData.wx]=(o[m.material.userData.wx]||0)+1});const s=__stage,w=s.post.weather;
      return {mat:o,miroir:s.wxFlat&&s.mirror.rt.width>2,rt:[s.mirror.rt.width,s.renderer.domElement.width],lens:w?w.lens:0,sheet:w?w.sheet:0,debris:s.debrisFx.mesh.visible,neige:s.snowFx.mesh.visible}})()""")
    r = wx(dict(time='night', weather='rain'))
    check('pluie : sols et objets portent la météo', r['mat'].get('flat', 0) >= 1 and r['mat'].get('object', 0) >= 5, str(r['mat']))
    check('pluie : miroir du sol à échelle réduite, nappes et gouttes à l\'écran', r['miroir'] and r['rt'][0] < r['rt'][1] * 0.5 and r['lens'] > 0.3 and r['sheet'] > 0.5, str(r))
    pg.evaluate("__app.t=9"); W(500); base = mean(); pg.evaluate("__app.opts.wetReflections=false"); W(1200); off = mean(); pg.evaluate("__app.opts.wetReflections=true")
    check('option « Reflets du sol mouillé » : l\'image change', max(abs(x - y) for x, y in zip(base, off)) > 0.8, f'{base} vs {off}')
    r = wx(dict(time='day', weather='cloudy', wind='gale')); check('vent fort sans pluie : débris, pas de gouttes', r['debris'] and r['lens'] == 0, str(r))
    r = wx(dict(time='day', weather='clear')); check('temps sec : ni débris ni météo à l\'écran', not r['debris'] and r['sheet'] == 0, str(r))
    check('aucune erreur de page ni de console', not errs, str(errs[:3]))
    b.close()
bad = [n for n, ok in res if not ok]
print(f'\n{len(res) - len(bad)}/{len(res)} OK'); sys.exit(1 if bad else 0)

"""Vérification headless des ambiances de rendu (lot 5). Usage : python3 tests/e2e/ambiances.py  (après `npm run build`).
Capture une image par ambiance dans shots/ambiance_<id>.png et teste l'inspecteur, le fondu et l'aperçu en vue d'édition."""
import base64, json, os, sys
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
# disposition mémorisée : colonne de droite large pour un viewport d'au moins 800 x 450 (le script n'injecte plus de CSS)
LAYOUT = {"v": 1, "palW": 150, "rightW": 1100, "tlH": 110, "vpH": 640, "open": {"pal": True, "graph": True, "vp": True, "panel": True, "tl": True}, "float": {"on": False, "full": False, "rect": {"x": 200, "y": 120, "w": 900, "h": 560}}}
IDS = ['neutre', 'denis', 'imax', 'kodak', 'kubrick', 'nolan35', 'nb', 'sepia', 'technicolor', 'super8', 'crt', 'vhs', 'nuit']
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)
with sync_playwright() as p:
    b = lancer(p)
    ctx = b.new_context(viewport={'width': 1800, 'height': 1000}); ctx.add_init_script("localStorage.setItem('sceneflow.layout.v1', %r)" % json.dumps(LAYOUT)); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(1800)
    W = lambda ms=500: pg.wait_for_timeout(ms)
    cs = pg.evaluate("[__stage.renderer.domElement.clientWidth, __stage.renderer.domElement.clientHeight]"); check('viewport >= 800x450', cs[0] >= 800 and cs[1] >= 450, str(cs))
    def until(js, timeout=30000):
        pg.wait_for_function(js, timeout=timeout)   # attend qu'une image ait été rendue avec l'état voulu (rendu logiciel lent)
    pg.evaluate("__app.select(null); __app.t=7"); W(600)
    # --- inspecteur : choisir l'ambiance du plan par la liste
    pg.click('.svelte-flow__node[data-id="cam1"]'); W(500)
    sel = pg.locator('select:has(option[value="kubrick"])'); check('liste Ambiance dans l\'inspecteur', sel.count() == 1)
    labels = sel.locator('option').all_inner_texts(); check('libellés FR, Standard en premier', labels[0] == 'Standard' and 'Nolan 35 mm' in labels and 'Vision nocturne' in labels, str(labels))
    sel.select_option('sepia'); W(900)
    check('choix écrit dans le nœud', pg.evaluate("__app.graph.nodes.find(n=>n.id==='cam1').params.ambiance") == 'sepia')
    check('piste cam.ambiance compilée', pg.evaluate("__app.tl.tracks['cam.ambiance']?.[0]?.v") == 'sepia')
    until("__stage.look.pass.enabled"); check('passe d\'ambiance active dans le viewport', pg.evaluate("__stage.look.pass.enabled"))
    check('miniature d\'aperçu affichée', pg.locator('canvas[aria-label^="Aperçu de l"]').count() == 1)
    pg.screenshot(path=SH + 'ambiance_inspecteur.png')
    pg.keyboard.press('Control+z'); until("!__stage.look.pass.enabled")
    check('annuler remet Standard', not pg.evaluate("__stage.look.pass.enabled"))
    # --- ambiance d'ouverture : le premier plan (coupe franche, à t0 > 0) s'applique dès t = 0
    pg.evaluate("(()=>{__app.graph.nodes.find(n=>n.id==='cam1').params.ambiance='sepia';__app.playing=false;__app.t=0;__app.scheduleCompile(0)})()")
    t0 = pg.evaluate("__app.tl.execs.find(e=>e.nodeId==='cam1').t0")
    until("__stage.look.pass.enabled && __stage.look.pass.uniforms.uMono.value > 0.5 && __stage.look.pass.uniforms.uTime.value < 0.02")
    check(f'ambiance d\'ouverture : active à t = 0 alors que le premier plan démarre à {t0:.1f} s', t0 > 1 and pg.evaluate("__app.t") == 0 and pg.evaluate("__stage.look.pass.enabled"))
    hint = pg.locator('.insp .hint', has_text='Visible à'); go = pg.locator('.insp button[aria-label="Aller à ce plan"]')
    check('ambiance d\'ouverture visible : ni indication ni bouton « Aller à ce plan »', hint.count() == 0 and go.count() == 0)
    # --- plan suivant : son ambiance n'est pas affichée à t = 0, l'inspecteur le dit et propose d'y aller
    pg.evaluate("(()=>{const g=__app.graph;g.nodes.find(n=>n.id==='cam1').params.ambiance='neutre';g.nodes.find(n=>n.id==='camA').params.ambiance='nb';__app.t=0;__app.scheduleCompile(0);__app.select('camA')})()"); W(900)
    ta = pg.evaluate("__app.tl.execs.find(e=>e.nodeId==='camA').t0"); want = f'Visible à {ta:.1f}'.replace('.', ',') + ' s, quand ce plan démarre.'
    check('inspecteur : « Visible à X s, quand ce plan démarre. »', hint.count() == 1 and hint.inner_text() == want, hint.inner_text() if hint.count() else 'absent')
    check('inspecteur : bouton-icône « Aller à ce plan » (view-plan)', go.count() == 1 and go.get_attribute('data-icon') == 'view-plan')
    go.scroll_into_view_if_needed(); go.click(); until("__stage.look.pass.enabled && __stage.look.pass.uniforms.uMono.value > 0.9")
    check('« Aller à ce plan » : lecture arrêtée sur le plan, ambiance pleinement visible', not pg.evaluate("__app.playing") and pg.evaluate("__app.t") >= ta, f'{pg.evaluate("__app.t"):.2f} s')
    W(300); check('une fois sur le plan, l\'indication et le bouton disparaissent', hint.count() == 0 and go.count() == 0)
    pg.evaluate("(()=>{__app.graph.nodes.find(n=>n.id==='camA').params.ambiance='neutre';__app.t=7;__app.scheduleCompile(0);__app.select('cam1')})()"); W(900)
    # --- une capture par ambiance, même scène
    for i in IDS:
        pg.evaluate(f"(()=>{{__app.graph.nodes.find(n=>n.id==='cam1').params.ambiance='{i}';__app.scheduleCompile(0);__app.t=7}})()"); W(300)
        until(f"__stage.look.pass.enabled === ({i!r} !== 'neutre') && (({i!r} === 'neutre') || __stage.look.pass.uniforms.uSat.value !== 1 || __stage.look.pass.uniforms.uMono.value > 0 || __stage.look.pass.uniforms.uCrt.value > 0 || __stage.look.pass.uniforms.uVhs.value > 0)"); W(400)
        d = pg.evaluate("__stage.snapshot()"); png = base64.b64decode(d.split(',')[1]); open(SH + f'ambiance_{i}.png', 'wb').write(png)
        w_, h_ = int.from_bytes(png[16:20], 'big'), int.from_bytes(png[20:24], 'big')
        diff = pg.evaluate(f"""(()=>{{const s=__stage.renderer.domElement,c=document.createElement('canvas');c.width=s.width;c.height=s.height;const x=c.getContext('2d');x.drawImage(s,0,0);const d=x.getImageData(0,0,c.width,c.height).data;
          window.__caps=window.__caps||{{}};window.__caps[{i!r}]=d;if({i!r}==='neutre')return 0;const r=window.__caps['neutre'];let sum=0;for(let k=0;k<d.length;k+=4*7){{sum+=Math.abs(d[k]-r[k])+Math.abs(d[k+1]-r[k+1])+Math.abs(d[k+2]-r[k+2])}}return sum/(d.length/(4*7))/3}})()""")
        check(f'capture {i} : {w_}x{h_}, écart moyen vs Standard = {diff:.1f}/255', w_ >= 800 and h_ >= 450 and (i == 'neutre' or diff > 3), '')
    again = pg.evaluate("(()=>{const s=__stage.renderer.domElement,c=document.createElement('canvas');c.width=s.width;c.height=s.height;const x=c.getContext('2d');x.drawImage(s,0,0);return 0})()")
    # bandes : en 2.39 le haut du cadre est noir
    pg.evaluate("__app.graph.nodes.find(n=>n.id==='cam1').params.ambiance='denis';__app.scheduleCompile(0)"); until("__stage.look.pass.uniforms.uBars.value > 0.2"); W(300)
    px = pg.evaluate("(()=>{const c=document.createElement('canvas');const s=__stage.renderer.domElement;c.width=s.width;c.height=s.height;const x=c.getContext('2d');x.drawImage(s,0,0);const d=x.getImageData(Math.floor(s.width/2),3,1,1).data;const w=x.getImageData(Math.floor(s.width/2)-10,Math.floor(s.height/2)-10,21,21).data;let m=[0,0,0];for(let k=0;k<w.length;k+=4){if(w[k]+w[k+1]+w[k+2]>m[0]+m[1]+m[2])m=[w[k],w[k+1],w[k+2]]}return [Array.from(d),m]})()")
    check('bandes noires dans le cadre du viewport (pixel du haut noir, centre non noir)', sum(px[0][:3]) < 6 and sum(px[1][:3]) > 20, str(px))   # centre : pixel le plus clair d'un carré 21 x 21 (un pixel isolé peut tomber entre deux fenêtres sombres)
    check('HUD intact (le rendu ne touche que le canvas)', pg.locator('[data-zone=vp] .bar').count() == 1)
    # --- fondu à la coupe : camA (sépia) sur sa durée
    pg.evaluate("(()=>{const g=__app.graph;g.nodes.find(n=>n.id==='cam1').params.ambiance='neutre';g.nodes.find(n=>n.id==='camA').params.ambiance='nb';__app.scheduleCompile(0)})()"); W(1000)
    ex = pg.evaluate("__app.tl.execs.filter(e=>e.nodeId==='camA').map(e=>[e.t0,e.t1])[0]")
    vals = []
    for f in (0.0, 0.5, 1.0):
        tt = ex[0] + (ex[1]-ex[0])*f + (0.01 if f==0 else -0.01 if f==1 else 0)
        pg.evaluate(f"__app.t={tt}"); until(f"Math.abs(__stage.look.pass.uniforms.uTime.value - {tt}) < 0.02 && __stage.look.pass.enabled")
        vals.append(pg.evaluate("__stage.look.pass.uniforms.uMono.value"))
    check('fondu progressif du noir et blanc (mono 0 -> 0,5 -> 1)', vals[0] < 0.1 and 0.3 < vals[1] < 0.7 and vals[2] > 0.9, str(vals))
    pg.evaluate(f"__app.t={ex[0]+(ex[1]-ex[0])*0.5}"); W(500)
    d = pg.evaluate("__stage.snapshot()"); open(SH + 'ambiance_fondu_mi_course.png', 'wb').write(base64.b64decode(d.split(',')[1]))
    # --- vue d'édition : case « Aperçu ambiance »
    pg.evaluate("__app.t=%s" % (ex[1] + 0.2)); until("__stage.look.pass.enabled")
    check('plan : ambiance active', pg.evaluate("__stage.look.pass.enabled"))
    pg.mouse.move(1300, 400); pg.mouse.down(button='right'); pg.mouse.move(1340, 380, steps=4); pg.mouse.up(button='right'); until("__app.viewMode === 'edit'"); W(600)
    check('vue d\'édition : aperçu actif par défaut', pg.evaluate("__app.viewMode") == 'edit' and pg.evaluate("__stage.look.pass.enabled"))
    pg.locator('button[aria-label="Aperçu ambiance"][aria-pressed=true]').click(); until("!__stage.look.pass.enabled")
    check('aperçu désactivé : image brute en vue d\'édition', not pg.evaluate("__stage.look.pass.enabled"))
    pg.screenshot(path=SH + 'ambiance_vue_edition_sans_apercu.png')
    pg.locator('button[aria-label="Aperçu ambiance"][aria-pressed=false]').click(); W(300)
    pg.click('button[aria-label="Vue du plan"]'); until("__stage.viewMode === 'plan' && __stage.look.pass.enabled")
    check('retour plan : ambiance active', pg.evaluate("__stage.look.pass.enabled"))
    # --- panneau flottant : le rendu s'applique dans le viewport détaché
    pg.click('button[aria-label="Détacher"]'); W(1500)
    check('panneau flottant : ambiance toujours active', pg.evaluate("__stage.look.pass.enabled"))
    pg.screenshot(path=SH + 'ambiance_panneau_flottant.png')
    # plein écran du panneau flottant : le pass suit la taille réelle du canvas (uRes = taille x pixel ratio)
    sync = "(()=>{const s=__stage.renderer.domElement,u=__stage.look.pass.uniforms.uRes.value,pr=__stage.renderer.getPixelRatio();return Math.abs(u.x-s.clientWidth*pr)<2&&Math.abs(u.y-s.clientHeight*pr)<2&&s.clientWidth>0})()"
    check('pass synchronisé avec la taille du canvas (flottant)', pg.evaluate(sync))
    pg.click('button[aria-label="Plein écran"]'); until("__stage.renderer.domElement.clientWidth >= 1700"); W(400)
    check('plein écran : pass synchronisé et actif', pg.evaluate(sync) and pg.evaluate("__stage.look.pass.enabled"), str(pg.evaluate("[__stage.renderer.domElement.clientWidth, __stage.renderer.domElement.clientHeight, __stage.look.pass.uniforms.uAspect.value]")))
    d = pg.evaluate("__stage.snapshot()"); open(SH + 'ambiance_plein_ecran.png', 'wb').write(base64.b64decode(d.split(',')[1]))
    pg.click('button[aria-label="Plein écran"]'); W(500)
    pg.click('button[aria-label="Rattacher"]'); W(400)
    # redimensionnement par le séparateur de la colonne de droite : le pass suit, les bandes se recalculent (ratio du viewport)
    pg.evaluate("__app.graph.nodes.find(n=>n.id==='cam1').params.ambiance='nolan35';__app.scheduleCompile(0)"); until("__stage.look.pass.enabled")
    bars0 = pg.evaluate("__stage.look.pass.uniforms.uBars.value")
    sp = pg.locator('.dockarea .split.h > .sp .spl').nth(1).bounding_box(); pg.mouse.move(sp['x'] + sp['width'] / 2, sp['y'] + sp['height'] / 2); pg.mouse.down(); pg.mouse.move(sp['x'] + 400, sp['y'] + 40, steps=6); pg.mouse.up(); W(1500)
    check('séparateur : pass resynchronisé', pg.evaluate(sync), str(pg.evaluate("[__stage.renderer.domElement.clientWidth, __stage.look.pass.uniforms.uRes.value.x]")))
    bars1 = pg.evaluate("__stage.look.pass.uniforms.uBars.value")
    check('bandes recalculées selon le nouveau ratio', abs(bars1 - bars0) > 0.02, f'{bars0:.3f} -> {bars1:.3f}')
    d = pg.evaluate("__stage.snapshot()"); open(SH + 'ambiance_redimensionne.png', 'wb').write(base64.b64decode(d.split(',')[1]))
    # pixel ratio : simulation d'un écran dense (le pass reçoit taille x ratio)
    pg.evaluate("__stage.renderer.setPixelRatio(2); __stage.resize()"); W(1200)
    check('resize() relit le pixel ratio, pass synchronisé (dpr headless = 1)', pg.evaluate(sync))
    # --- DSL
    if pg.locator('#acch-dsl').get_attribute('aria-expanded') != 'true': pg.click('#acch-dsl')   # accordéon DSL (lot 5b)
    W(500)
    txt = pg.locator('.dsl textarea').first.input_value(); check('DSL YAML contient ambiance', 'ambiance: nb' in txt)
    print('erreurs console:', [e for e in errs if 'GL Driver' not in e][:3])
    ko = [x[0] for x in res if not x[1]]; print('RESULT', len(res) - len(ko), '/', len(res), 'KO:', ko)
    b.close()
    raise SystemExit(1 if ko else 0)

"""Vérification headless des ambiances de rendu (lot 5). Usage : python3 tests/e2e/ambiances.py  (après `npm run build`).
Capture une image par ambiance dans shots/ambiance_<id>.png et teste l'inspecteur, le fondu et l'aperçu en vue d'édition."""
import base64, json, os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
CSS = ".app{grid-template-columns:150px 1fr 960px!important;grid-template-rows:54px 1fr 60px!important}.right{grid-template-rows:1fr 120px!important}"
IDS = ['neutre', 'denis', 'imax', 'kodak', 'kubrick', 'nolan35', 'nb', 'sepia', 'technicolor', 'super8', 'crt', 'vhs', 'nuit']
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1600, 'height': 960}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.add_style_tag(content=CSS); pg.wait_for_timeout(1800)
    W = lambda ms=500: pg.wait_for_timeout(ms)
    def until(js, timeout=30000):
        pg.wait_for_function(js, timeout=timeout)   # attend qu'une image ait été rendue avec l'état voulu (rendu logiciel lent)
    pg.evaluate("__app.select(null); __app.t=1"); W(600)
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
    # --- une capture par ambiance, même scène
    for i in IDS:
        pg.evaluate(f"(()=>{{__app.graph.nodes.find(n=>n.id==='cam1').params.ambiance='{i}';__app.scheduleCompile(0);__app.t=1}})()"); W(300)
        until(f"__stage.look.pass.enabled === ({i!r} !== 'neutre') && (({i!r} === 'neutre') || __stage.look.pass.uniforms.uSat.value !== 1 || __stage.look.pass.uniforms.uMono.value > 0 || __stage.look.pass.uniforms.uCrt.value > 0 || __stage.look.pass.uniforms.uVhs.value > 0)"); W(400)
        d = pg.evaluate("__stage.snapshot()"); open(SH + f'ambiance_{i}.png', 'wb').write(base64.b64decode(d.split(',')[1]))
        check(f'capture {i}', pg.evaluate("__stage.look.pass.enabled") == (i != 'neutre'))
    # bandes : en 2.39 le haut du cadre est noir
    pg.evaluate("__app.graph.nodes.find(n=>n.id==='cam1').params.ambiance='denis';__app.scheduleCompile(0)"); until("__stage.look.pass.uniforms.uBars.value > 0.2"); W(300)
    px = pg.evaluate("(()=>{const c=document.createElement('canvas');const s=__stage.renderer.domElement;c.width=s.width;c.height=s.height;const x=c.getContext('2d');x.drawImage(s,0,0);const d=x.getImageData(Math.floor(s.width/2),3,1,1).data;const m=x.getImageData(Math.floor(s.width/2),Math.floor(s.height/2),1,1).data;return [Array.from(d),Array.from(m)]})()")
    check('bandes noires dans le cadre du viewport (pixel du haut noir, centre non noir)', sum(px[0][:3]) < 6 and sum(px[1][:3]) > 20, str(px))
    check('HUD intact (le rendu ne touche que le canvas)', pg.locator('.vpw .bar').count() == 1)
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
    pg.locator('.lk input').uncheck(); until("!__stage.look.pass.enabled")
    check('aperçu désactivé : image brute en vue d\'édition', not pg.evaluate("__stage.look.pass.enabled"))
    pg.screenshot(path=SH + 'ambiance_vue_edition_sans_apercu.png')
    pg.locator('.lk input').check(); W(300)
    pg.click('button:has-text("Revenir à la vue du plan")'); until("__stage.viewMode === 'plan' && __stage.look.pass.enabled")
    check('retour plan : ambiance active', pg.evaluate("__stage.look.pass.enabled"))
    # --- panneau flottant : le rendu s'applique dans le viewport détaché
    pg.click('button:has-text("Détacher")'); W(1500)
    check('panneau flottant : ambiance toujours active', pg.evaluate("__stage.look.pass.enabled"))
    pg.screenshot(path=SH + 'ambiance_panneau_flottant.png')
    pg.click('button:has-text("Rattacher")'); W(400)
    # --- DSL
    pg.click('nav button:has-text("DSL")'); W(500)
    txt = pg.locator('.dsl textarea').first.input_value(); check('DSL YAML contient ambiance', 'ambiance: nb' in txt)
    print('erreurs console:', [e for e in errs if 'GL Driver' not in e][:3])
    ko = [x[0] for x in res if not x[1]]; print('RESULT', len(res) - len(ko), '/', len(res), 'KO:', ko)

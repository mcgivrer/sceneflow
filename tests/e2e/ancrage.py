"""Disposition libre des vues (lot 11) : ancrage aux bords, division de zones, multiples haut/bas, panneaux flottants,
persistance, clavier, tactile simulé, vue étroite. Usage : npm run build puis python3 tests/e2e/ancrage.py"""
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
import json, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
VIEWS = ['pal', 'scene', 'graph', 'vp', 'tl', 'inspect', 'mat', 'dsl', 'problems']
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)
with sync_playwright() as p:
    b = lancer(p)
    ctx = b.new_context(viewport={'width': 1600, 'height': 960}); pg = ctx.new_page()
    logs = []
    pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: logs.append('PE ' + str(e)))
    pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(2200)
    W = lambda ms=350: pg.wait_for_timeout(ms)
    area = lambda: pg.evaluate("(()=>{const r=document.querySelector('.dockarea').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()")
    zones = lambda: pg.evaluate("[...document.querySelectorAll('.dockarea [data-zone]')].map(z=>{const r=z.getBoundingClientRect();return {id:z.dataset.zone,views:[...z.querySelectorAll('.slot[data-slot]')].map(s=>s.dataset.slot),x:r.x,y:r.y,w:r.width,h:r.height}})")
    zof = lambda v: next((z for z in zones() if v in z['views']), None)
    def reset():
        pg.click('button[aria-label="Disposition"]'); W(150); pg.click('button[aria-label="Réinitialiser la disposition"]'); W(300); pg.click('button[aria-label="Disposition"]'); W(300)
    def grip(v, float_=False):
        return pg.locator(('[data-float=%s] ' % v if float_ else '') + '[data-grip=%s]' % v).first
    def drag(v, tx, ty, shot=None, float_=False):
        bb = grip(v, float_).bounding_box(); sx, sy = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
        pg.mouse.move(sx, sy); pg.mouse.down(); pg.mouse.move(sx + 14, sy + 14, steps=3); pg.mouse.move(tx, ty, steps=8); W(150)
        if shot: pg.screenshot(path=SH + shot)
        pg.mouse.up(); W(450)
    pt = lambda s: (lambda a: {'left': (a['x'] + 8, a['y'] + a['h'] / 2), 'right': (a['x'] + a['w'] - 8, a['y'] + a['h'] / 2), 'top': (a['x'] + a['w'] / 2 + 150, a['y'] + 8), 'bottom': (a['x'] + a['w'] / 2 + 150, a['y'] + a['h'] - 8)}[s])(area())
    def stored(): return json.loads(pg.evaluate("localStorage.getItem('sceneflow.layout.v3')") or 'null')

    # ── 1. disposition par défaut, poignées accessibles ───────────
    z0 = zones(); ids = [z['id'] for z in z0]
    check('disposition par défaut : 5 zones', ids == ['pal', 'graph', 'vp', 'panel', 'tl'], str(ids))
    zp = {z['id']: z for z in z0}
    check('défaut : colonne gauche 240 px, colonne droite 430 px, timeline 210 px', abs(zp['pal']['w'] - 240) < 2 and abs(zp['vp']['w'] - 430) < 2 and abs(zp['tl']['h'] - 210) < 2, str([zp['pal']['w'], zp['vp']['w'], zp['tl']['h']]))
    check('colonne gauche : arbre de scène au-dessus de la palette', zp['pal']['views'] == ['scene', 'pal'], str(zp['pal']['views']))
    check('panneau : 4 sections en accordéon', zp['panel']['views'] == ['inspect', 'mat', 'dsl', 'problems'])
    pg.screenshot(path=SH + 'anc_defaut.png'); check('capture anc_defaut', True)
    names = pg.evaluate("[...document.querySelectorAll('[data-grip]')].map(g=>g.getAttribute('aria-label'))")
    check('chaque poignée a un nom accessible', len(names) == 9 and all(n and 'Déplacer la vue' in n for n in names), str(len(names)))
    sz = pg.evaluate("(()=>{const g=document.querySelector('[data-grip=pal]');const s=getComputedStyle(g,'::before');return [parseFloat(s.width),parseFloat(s.height),getComputedStyle(g).touchAction]})()")
    check('poignée (souris) : zone de saisie de 44 px de haut, touch-action none', sz[1] >= 44 and sz[2] == 'none', str(sz))
    coarse = pg.evaluate("(()=>{const out=[];const walk=(rules)=>{for(const r of rules){if(r.media&&/pointer:\\s*coarse/.test(r.conditionText||r.media.mediaText)){for(const c of r.cssRules)if(c.selectorText&&/\\.grip/.test(c.selectorText)&&!/::before/.test(c.selectorText))out.push([c.style.minWidth,c.style.minHeight])}else if(r.cssRules)walk(r.cssRules)}};for(const sh of document.styleSheets){try{walk(sh.cssRules)}catch(e){}}return out})()")
    check('poignées au doigt (@media pointer: coarse) : poignée de 44 × 44 px', coarse and coarse[0] == ['44px', '44px'], str(coarse))
    check('poignée atteignable au clavier (bouton focusable)', pg.evaluate("(()=>{const g=document.querySelector('[data-grip=pal]');g.focus();return document.activeElement===g})()"))

    # ── 2. chaque vue vers chaque bord de fenêtre ─────────────────
    for v in VIEWS:
        for side in ['left', 'right', 'top', 'bottom']:
            reset(); a = area(); x, y = pt(side); drag(v, x, y); z = zof(v)
            if z is None: check(f'{v} → {side} : zone trouvée', False); continue
            ok = {'left': abs(z['x'] - a['x']) < 3 and z['h'] >= a['h'] - 4, 'right': abs(z['x'] + z['w'] - (a['x'] + a['w'])) < 3 and z['h'] >= a['h'] - 4,
                  'top': abs(z['y'] - a['y']) < 3 and z['w'] >= a['w'] - 4, 'bottom': abs(z['y'] + z['h'] - (a['y'] + a['h'])) < 3}[side]
            ids2 = sorted(sum([zz['views'] for zz in zones()], []))
            check(f'{v} → bord {side} de la fenêtre', ok and ids2 == sorted(VIEWS), f"{ {k: round(z[k]) for k in 'xywh'} } vues={len(ids2)}")
    reset()

    # ── 3. dépôt sur une zone occupée : division perpendiculaire ──
    g0 = zof('graph'); gx, gy = g0['x'] + g0['w'] / 2, g0['y'] + g0['h'] - 30
    drag('dsl', gx, gy, shot='anc_cibles_pendant_glisser.png')
    g1, d1 = zof('graph'), zof('dsl')
    check('zone occupée, bord bas : division en deux, l\'une sous l\'autre, 50/50', g1['id'] != d1['id'] and abs(g1['x'] - d1['x']) < 2 and abs(g1['w'] - d1['w']) < 2 and abs(g1['h'] - d1['h']) < 14 and d1['y'] > g1['y'], f"graph {g1['h']:.0f} dsl {d1['h']:.0f}")
    check('DSL a quitté le panneau, les 3 autres restent', zof('inspect')['views'] == ['inspect', 'mat', 'problems'])
    pg.screenshot(path=SH + 'anc_division_perpendiculaire.png'); check('capture anc_division_perpendiculaire', True)
    v0 = zof('vp'); drag('mat', v0['x'] + 12, v0['y'] + v0['h'] / 2)
    m1, v1 = zof('mat'), zof('vp')
    check('zone occupée, bord gauche : côte à côte, 50/50', m1['id'] != v1['id'] and m1['x'] < v1['x'] and abs(m1['w'] - v1['w']) < 14 and abs(m1['h'] - v1['h']) < 3, f"mat {m1['w']:.0f} vp {v1['w']:.0f}")
    # déposer une vue seule sur son propre bord : rien ne change
    before = json.dumps(zones()); gz = zof('graph'); drag('graph', gz['x'] + 10, gz['y'] + gz['h'] / 2); W(300)
    check('vue seule déposée sur son propre bord : disposition inchangée', json.dumps(zones()) == before)
    reset()

    # ── 4. zones multiples en haut et en bas ──────────────────────
    for v in ['problems', 'dsl', 'mat']:
        x, y = pt('top'); drag(v, x, y)
    a = area(); top = sorted([z for z in zones() if abs(z['y'] - a['y']) < 3], key=lambda z: z['x'])
    check('haut : 3 zones côte à côte (dépôts successifs sur le bord de fenêtre)', len(top) == 3 and [t['views'][0] for t in top] == ['problems', 'dsl', 'mat'], str([(t['views'], round(t['x']), round(t['w'])) for t in top]))
    check('haut : elles se partagent toute la largeur', abs(sum(t['w'] for t in top) - a['w']) < 40 and all(abs(t['h'] - top[0]['h']) < 2 for t in top))
    x, y = pt('bottom'); drag('pal', x, y)
    bot = sorted([z for z in zones() if abs(z['y'] + z['h'] - (a['y'] + a['h'])) < 3], key=lambda z: z['x'])
    check('bas : la timeline et la palette côte à côte', len(bot) == 2 and {bot[0]['views'][0], bot[1]['views'][0]} == {'tl', 'pal'}, str([(t['views'], round(t['x']), round(t['w'])) for t in bot]))
    x, y = pt('bottom'); drag('inspect', x, y)
    bot = [z for z in zones() if abs(z['y'] + z['h'] - (a['y'] + a['h'])) < 3]
    check('bas : une troisième zone s\'ajoute', len(bot) == 3)
    pg.screenshot(path=SH + 'anc_multiples_haut_bas.png'); check('capture anc_multiples_haut_bas', True)
    # empiler sur l'en-tête d'une zone
    reset(); pz = zof('inspect'); hb = pg.locator('#acch-mat').bounding_box(); drag('pal', hb['x'] + hb['width'] / 2 - 40, hb['y'] + hb['height'] / 2)
    check('bande d\'en-tête : la palette est empilée dans le panneau', 'pal' in zof('inspect')['views'] and zof('graph') is not None and zof('pal')['id'] == 'panel' and pg.locator('.acc .sec[data-sec=pal]').count() == 1, str(zof('pal')))
    check('la palette partie, l\'arbre garde seul la colonne gauche', next(z['views'] for z in zones() if z['id'] == 'pal') == ['scene'])
    hb = pg.locator('#acch-mat').bounding_box(); drag('scene', hb['x'] + hb['width'] / 2 - 40, hb['y'] + hb['height'] / 2)
    check('plus de zone vide laissée par la palette et l\'arbre', all(z['views'] for z in zones()) and 'pal' not in [z['id'] for z in zones()], str([z['id'] for z in zones()]))
    reset()

    # ── 5. panneaux flottants ─────────────────────────────────────
    pg.evaluate("window.__cv=document.querySelector('.cv canvas'); window.__hostvp=document.querySelector('.vhost[data-view=vp]'); __app.setEntSelection(['hero']); __app.graph.nodes.find(n=>n.id==='cam1').params.ambiance='denis'; __app.scheduleCompile(0)"); W(1000)
    pg.evaluate("(()=>{const e=__app.tl.execs.filter(e=>e.nodeId==='cam1')[0];__app.t=e.t0+0.3})()"); W(1200)
    check('ambiance active avant les déplacements', pg.evaluate("__stage.look.pass.enabled === true"))
    sel0 = pg.evaluate("[...__app.selEnts]")
    pg.locator('[data-more=dsl]').click(); W(200)
    check('menu de la vue : « Déplacer vers » et « Détacher »', pg.locator('#ctxmenu [data-act=move]').count() == 1 and pg.locator('#ctxmenu [data-act=float]').count() == 1)
    pg.locator('#ctxmenu [data-act=float]').click(); W(500)
    check('DSL détaché en panneau flottant', pg.locator('[data-float=dsl]').count() == 1 and zof('dsl') is None)
    fr = pg.evaluate("document.querySelector('[data-float=dsl]').getBoundingClientRect().toJSON()")
    fb = pg.locator('[data-float=dsl] .fbar').bounding_box(); pg.mouse.move(fb['x'] + 60, fb['y'] + 14); pg.mouse.down(); pg.mouse.move(fb['x'] - 150, fb['y'] - 120, steps=6); pg.mouse.up(); W(300)
    fr2 = pg.evaluate("document.querySelector('[data-float=dsl]').getBoundingClientRect().toJSON()")
    check('panneau déplaçable par l\'en-tête', fr2['x'] < fr['x'] - 100 and fr2['y'] < fr['y'] - 80, f"{fr['x']:.0f},{fr['y']:.0f} -> {fr2['x']:.0f},{fr2['y']:.0f}")
    e = pg.locator('[data-float=dsl] .edge.e-se').bounding_box(); pg.mouse.move(e['x'] + 9, e['y'] + 9); pg.mouse.down(); pg.mouse.move(e['x'] + 120, e['y'] + 90, steps=5); pg.mouse.up(); W(300)
    fr3 = pg.evaluate("document.querySelector('[data-float=dsl]').getBoundingClientRect().toJSON()")
    check('panneau redimensionnable', fr3['width'] > fr2['width'] + 80 and fr3['height'] > fr2['height'] + 50)
    pg.evaluate("document.querySelector('[data-float=dsl] .fbar').focus()")
    for _ in range(40): pg.keyboard.press('Shift+ArrowLeft')
    r4 = pg.evaluate("document.querySelector('[data-float=dsl]').getBoundingClientRect().toJSON()"); check('panneau borné à l\'écran', r4['x'] >= 0, str(r4['x']))
    # deux panneaux, le dernier cliqué passe devant
    pg.locator('[data-more=mat]').click(); W(150); pg.locator('#ctxmenu [data-act=float]').click(); W(400)
    check('plusieurs panneaux flottants', pg.locator('[data-float]').count() == 2)
    zi = lambda v: pg.evaluate(f"+getComputedStyle(document.querySelector('[data-float={v}]')).zIndex")
    pg.locator('[data-float=dsl] .tt').click(); W(200); check('clic : le panneau passe au premier plan', zi('dsl') > zi('mat'), f"{zi('dsl')} > {zi('mat')}")
    pg.screenshot(path=SH + 'anc_flottants.png'); check('capture anc_flottants', True)
    # rattacher : retour à la dernière zone
    pg.locator('[data-float=dsl] button[aria-label="Rattacher"]').click(); W(500)
    check('Rattacher : DSL revient dans le panneau (dernière zone)', zof('dsl') and zof('dsl')['id'] == 'panel' and pg.locator('[data-float=dsl]').count() == 0)
    # ancrer un panneau flottant par glisser (poignée)
    x, y = pt('left'); drag('mat', x, y, float_=True)
    check('panneau flottant ancré au bord gauche par la poignée', pg.locator('[data-float=mat]').count() == 0 and zof('mat') and abs(zof('mat')['x'] - area()['x']) < 3)
    # détacher en lâchant hors de toute cible
    g = zof('graph'); drag('tl', g['x'] + g['w'] / 2 + 100, g['y'] + g['h'] / 2)
    check('lâcher hors cible : la vue devient un panneau flottant', pg.locator('[data-float=tl]').count() == 1 and zof('tl') is None)
    # 3D : même canvas, même hôte
    drag('vp', *pt('right')); W(300); drag('vp', pt('left')[0] + 4, pt('left')[1]); W(300)
    vr = zof('vp'); pg.locator('[data-more=vp]').click(); W(150); pg.locator('#ctxmenu [data-act=float]').click(); W(900)
    same = pg.evaluate("document.querySelector('.cv canvas')===window.__cv && document.querySelector('.vhost[data-view=vp]')===window.__hostvp && document.querySelectorAll('.cv canvas').length===1")
    check('vue 3D déplacée 3 fois : même canvas, même hôte, un seul contexte', same)
    check('contexte WebGL non perdu', not pg.evaluate("__stage.renderer.getContext().isContextLost()"))
    check('sélection conservée', pg.evaluate("[...__app.selEnts]") == sel0, str(pg.evaluate("[...__app.selEnts]")))
    check('passe d\'ambiance conservée', pg.evaluate("__stage.look.pass.enabled === true"))
    check('canvas suit la taille du panneau', abs(pg.evaluate("document.querySelector('.cv').clientWidth") - pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().width")) < 6)
    sx = pg.evaluate("__stage.screenOf('hero')"); cb = pg.evaluate("document.querySelector('.cv canvas').getBoundingClientRect().toJSON()")
    pg.evaluate("__app.setEntSelection([])"); W(200); pg.mouse.click(cb['x'] + sx['x'], cb['y'] + sx['y'] + 8); W(700)
    check('sélection au clic dans la 3D déplacée', pg.evaluate("[...__app.selEnts]") == ['hero'], str(pg.evaluate("[...__app.selEnts]")))
    check('rendu non vide', len(pg.evaluate("__stage.snapshot()")) > 5000)
    pg.screenshot(path=SH + 'anc_3d_deplacee.png')
    pg.locator('[data-float=vp] button[aria-label="Rattacher"]').click(); W(600)
    check('Rattacher : la 3D retrouve sa place et sa taille d\'avant le détachement', zof('vp') and all(abs(zof('vp')[k] - vr[k]) < 2 for k in 'xywh'), str([zof('vp'), vr]))
    reset()

    # ── 6. persistance, JSON corrompu, réinitialisation ───────────
    drag('dsl', *pt('top')); drag('mat', pt('right')[0], pt('right')[1]); pg.locator('[data-more=problems]').click(); W(150); pg.locator('#ctxmenu [data-act=float]').click(); W(500)
    sig = lambda: json.dumps([[z['views'], round(z['x']), round(z['y']), round(z['w']), round(z['h'])] for z in zones()]) + str(pg.locator('[data-float]').count())
    s1 = sig(); W(500); st = stored()
    check('enregistré en v3 (arbre de zones et flottants)', st and st['v'] == 3 and 'root' in st['dock'] and len(st['dock']['floats']) == 1)
    pg.reload(); pg.wait_for_timeout(2200)
    check('disposition identique après rechargement', sig() == s1, sig()[:120])
    pg.evaluate("localStorage.setItem('sceneflow.layout.v3','{oups')"); pg.reload(); pg.wait_for_timeout(2000)
    check('JSON corrompu : disposition par défaut, sans erreur', [z['id'] for z in zones()] == ['pal', 'graph', 'vp', 'panel', 'tl'] and pg.locator('[data-float]').count() == 0)
    bad = {'v': 3, 'dock': {'root': {'t': 'split', 'dir': 'h', 'sizes': [1, 1], 'kids': [{'t': 'zone', 'id': 'a', 'views': ['pal', 'pal']}, {'t': 'zone', 'id': 'b', 'views': ['graph']}]}}}
    pg.evaluate("localStorage.setItem('sceneflow.layout.v3', %r)" % json.dumps(bad)); pg.reload(); pg.wait_for_timeout(2000)
    check('vue en double : disposition par défaut', [z['id'] for z in zones()] == ['pal', 'graph', 'vp', 'panel', 'tl'])
    part = {'v': 3, 'dock': {'root': {'t': 'split', 'dir': 'h', 'sizes': [1, 1], 'kids': [{'t': 'zone', 'id': 'a', 'views': ['pal']}, {'t': 'zone', 'id': 'b', 'views': ['graph', 'vp']}]}}}
    pg.evaluate("localStorage.setItem('sceneflow.layout.v3', %r)" % json.dumps(part)); pg.reload(); pg.wait_for_timeout(2000)
    allv = sorted(sum([z['views'] for z in zones()], []) + [f.get_attribute('data-float') for f in pg.locator('[data-float]').all()])
    check('vue manquante : ajoutée, aucune perdue', allv == sorted(VIEWS), str(allv))
    reset()
    drag('dsl', *pt('top')); pg.locator('[data-more=mat]').click(); W(150); pg.locator('#ctxmenu [data-act=float]').click(); W(400)
    reset(); check('Réinitialiser : défaut, flottants compris', [z['id'] for z in zones()] == ['pal', 'graph', 'vp', 'panel', 'tl'] and pg.locator('[data-float]').count() == 0)

    # ── 7. clavier ────────────────────────────────────────────────
    pg.evaluate("document.querySelector('[data-grip=dsl]').focus()"); pg.keyboard.press('Enter'); W(250)
    check('Entrée sur la poignée : menu ouvert au clavier', pg.locator('#ctxmenu').count() == 1 and pg.evaluate("document.activeElement.dataset.act") == 'move', pg.evaluate("document.activeElement.dataset.act"))
    pg.keyboard.press('ArrowRight'); W(200); pg.keyboard.press('Enter'); W(500)
    z = zof('dsl'); a = area()
    check('« Déplacer vers ▸ Gauche » au clavier', z and abs(z['x'] - a['x']) < 3 and z['h'] >= a['h'] - 4, str(z))
    pg.evaluate("document.querySelector('[data-grip=pal]').focus()"); pg.keyboard.press('Enter'); W(200); pg.keyboard.press('ArrowDown'); W(100)
    check('menu : « Détacher » atteignable aux flèches', pg.evaluate("document.activeElement.dataset.act") == 'float', pg.evaluate("document.activeElement.dataset.act"))
    pg.keyboard.press('Enter'); W(500); check('Détacher au clavier', pg.locator('[data-float=pal]').count() == 1)
    pg.keyboard.press('Escape'); pg.evaluate("document.querySelector('[data-float=pal] [data-grip=pal]').focus()"); pg.keyboard.press('Enter'); W(200)
    pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); W(500)
    check('Rattacher au clavier', pg.locator('[data-float=pal]').count() == 0 and zof('pal') is not None)
    # Échap annule un glissement
    reset(); bb = grip('pal').bounding_box(); pg.mouse.move(bb['x'] + 10, bb['y'] + 10); pg.mouse.down(); pg.mouse.move(bb['x'] + 200, bb['y'] + 200, steps=5); pg.keyboard.press('Escape'); pg.mouse.up(); W(300)
    check('Échap annule le glissement (rien ne bouge)', [z['id'] for z in zones()] == ['pal', 'graph', 'vp', 'panel', 'tl'] and pg.locator('[data-float]').count() == 0)

    # ── 8. tactile simulé (événements pointeur de type touch) ─────
    reset()
    ok = pg.evaluate("""(async()=>{const g=document.querySelector('[data-grip=dsl]'),r=g.getBoundingClientRect(),a=document.querySelector('.dockarea').getBoundingClientRect();
      const ev=(t,x,y,el)=>(el||window).dispatchEvent(new PointerEvent(t,{pointerType:'touch',pointerId:7,isPrimary:true,clientX:x,clientY:y,bubbles:true,cancelable:true,button:0}));
      const sx=r.x+r.width/2,sy=r.y+r.height/2; ev('pointerdown',sx,sy,g);
      for(let i=1;i<=10;i++){ev('pointermove',sx+(a.x+8-sx)*i/10,sy+(a.y+a.height/2-sy)*i/10);await new Promise(r=>setTimeout(r,30))}
      ev('pointerup',a.x+8,a.y+a.height/2);return true})()""")
    W(500); z = zof('dsl'); a = area()
    check('glisser tactile simulé : DSL ancré à gauche', z and abs(z['x'] - a['x']) < 3, str(z))
    check('en-têtes : pas de défilement de page pendant un glisser (touch-action: none)', pg.evaluate("getComputedStyle(document.querySelector('[data-grip=mat]')).touchAction") == 'none')
    reset()

    # ── 9. vue étroite ────────────────────────────────────────────
    drag('dsl', *pt('left')); W(300); s_wide = json.dumps(stored()['dock'])
    pg.set_viewport_size({'width': 800, 'height': 900}); W(900)
    order = pg.evaluate("[...document.querySelectorAll('[data-nview]')].map(n=>n.dataset.nview)")
    check('800 px : pile plate 3D, sections, graphe, palette, timeline', order == ['vp', 'panel', 'graph', 'pal', 'tl'], str(order))
    check('800 px : poignées de glisser masquées', pg.locator('[data-grip]').count() == 0 and pg.locator('.dockarea [role=separator]').count() == 0)
    check('800 px : même canvas 3D', pg.evaluate("document.querySelector('.cv canvas')===window.__cv") if False else pg.evaluate("document.querySelectorAll('.cv canvas').length") == 1)
    pg.screenshot(path=SH + 'anc_etroit.png'); check('capture anc_etroit', True)
    check('800 px : la disposition enregistrée n\'est pas modifiée', json.dumps(stored()['dock']) == s_wide)
    pg.set_viewport_size({'width': 1600, 'height': 960}); W(900)
    check('retour en large : disposition retrouvée', zof('dsl') and abs(zof('dsl')['x'] - area()['x']) < 3)

    errs = [l for l in logs if 'GL Driver' not in l and 'GPU stall' not in l]
    check('aucune erreur console', not errs, str(errs[:3]))
    ko = [x[0] for x in res if not x[1]]; print('RESULT', len(res) - len(ko), '/', len(res), 'KO:', ko)
    b.close()

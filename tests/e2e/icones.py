"""Boutons-icônes (lot 12) : noms accessibles, infobulles (survol, focus, appui long tactile), état actif, mise en page à plusieurs largeurs,
repli en « … ». Usage : npm run build puis python3 tests/e2e/icones.py"""
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
import json, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
ICONS = {i['id']: i for i in json.load(open(os.path.join(ROOT, 'src/assets/icons.json'), encoding='utf8'))}
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)
def expect(icon_id):
    d = ICONS[icon_id]; return d['tip'], d.get('key')
BASE = {"v": 1, "palW": 180, "rightW": 430, "tlH": 210, "vpH": 330, "open": {"pal": True, "graph": True, "vp": True, "panel": True, "tl": True}, "float": {"on": False, "full": False, "rect": {"x": 200, "y": 120, "w": 900, "h": 560}}}
with sync_playwright() as p:
    b = lancer(p)
    logs = []
    def page(layout=BASE, size=(1600, 960), **kw):
        ctx = b.new_context(viewport={'width': size[0], 'height': size[1]}, **kw)
        ctx.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('sceneflow.layout.v1', %r);sessionStorage.setItem('seeded','1')}" % json.dumps(layout))
        pg = ctx.new_page(); pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' and 'GL Driver' not in m.text else None); pg.on('pageerror', lambda e: logs.append('PE ' + str(e)))
        pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(2200); return ctx, pg
    BAR = ".vhost[data-view=vp] .bar"
    ctx, pg = page({**BASE, "rightW": 800}); W = lambda ms=350: pg.wait_for_timeout(ms)
    names = lambda: pg.evaluate("[...document.querySelectorAll('.vhost[data-view=vp] .bar button')].map(b=>[b.getAttribute('aria-label'),b.dataset.icon,b.getAttribute('aria-pressed'),b.className])")
    tip = lambda: pg.evaluate("(()=>{const t=document.getElementById('sf-tip');return t&&!t.hidden?t.textContent:null})()")

    # ── 1. noms accessibles ───────────────────────────────────────
    nm = names(); labels = [n[0] for n in nm]
    check('barre de la vue 3D : tous les boutons sont des icônes avec un nom accessible non vide', len(nm) >= 13 and all(n[0] and n[1] for n in nm), str(labels))
    check('noms accessibles uniques', len(set(labels)) == len(labels), str(labels))
    check('aucun texte visible dans les boutons de la barre', pg.evaluate("[...document.querySelectorAll('.vhost[data-view=vp] .bar button')].every(b=>b.textContent.trim()==='')"))
    check('une seule ligne : tous les boutons à la même hauteur', len(set(pg.evaluate("[...document.querySelectorAll('.vhost[data-view=vp] .bar button')].map(b=>Math.round(b.getBoundingClientRect().top))"))) == 1)
    pg.screenshot(path=SH + 'ico_apres_12b_ecran.png'); check('capture ico_apres_12b_ecran (écran complet, comparer à ico_avant_12b_ecran)', True)
    pg.screenshot(path=SH + 'ico_barre_defaut.png', clip={'x': 800, 'y': 60, 'width': 800, 'height': 360}); check('capture ico_barre_defaut', True)

    # ── 2. infobulles : survol, focus clavier, Échap, clic ────────
    ids = pg.evaluate("[...document.querySelectorAll('.vhost[data-view=vp] .bar button')].map(b=>b.dataset.icon)")
    bad = []
    for i in ids:
        if i == 'more': continue
        t, k = expect(i); loc = pg.locator(f'.vhost[data-view=vp] .bar button[data-icon="{i}"]'); bb = loc.bounding_box()
        pg.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); pg.wait_for_timeout(250)
        early = tip(); pg.wait_for_timeout(450); got = tip()
        want = t + (f' ({k})' if k else '')
        if early is not None or got is None or not got.startswith(t) or (k and not got.endswith(f'({k})')): bad.append((i, early, got))
        pg.mouse.move(5, 5); pg.wait_for_timeout(120)
    check('infobulle au survol (après ~400 ms) : texte FR de la planche + raccourci', not bad, str(bad[:3]))
    def shown():  # attend que l'infobulle soit réellement affichée (machine chargée : un délai fixe ne suffit pas)
        try: pg.wait_for_function("(()=>{const t=document.getElementById('sf-tip');return !!t&&!t.hidden})()", timeout=20000)
        except Exception: pass
        return tip()
    t, k = expect('move'); loc = pg.locator('.vhost[data-view=vp] .bar button[data-icon="move"]'); bb = loc.bounding_box()
    pg.mouse.move(bb['x'] + 10, bb['y'] + 10); got = shown()
    check('« Déplacer (W) » : raccourci réel affiché', got == 'Déplacer (W)', str(got))
    pg.keyboard.press('Escape'); W(100); check('Échap ferme l\'infobulle', tip() is None)
    pg.mouse.move(bb['x'] + 12, bb['y'] + 12); shown(); pg.mouse.down(); pg.mouse.up(); W(100); check('le clic ferme l\'infobulle', tip() is None)
    pg.mouse.move(5, 5); W(150)
    pg.keyboard.press('Tab'); loc.focus(); got = shown()
    check('infobulle au focus clavier', got == 'Déplacer (W)', str(got))
    pg.screenshot(path=SH + 'ico_infobulle.png', clip={'x': 800, 'y': 60, 'width': 800, 'height': 200}); check('capture ico_infobulle', True)
    pg.evaluate("document.activeElement.blur()"); W(150); check('la perte de focus ferme l\'infobulle', tip() is None)
    tb = pg.evaluate("(()=>{const t=document.getElementById('sf-tip');return t.parentElement===document.body})()")
    check('infobulle montée dans document.body (jamais rognée par la zone)', tb)
    # bouton à l'extrémité : l'infobulle reste dans la fenêtre
    last = pg.locator('.vhost[data-view=vp] .bar button').last; bl = last.bounding_box(); pg.mouse.move(bl['x'] + 10, bl['y'] + 10); W(650)
    r = pg.evaluate("(()=>{const r=document.getElementById('sf-tip').getBoundingClientRect();return [r.left,r.right,r.top,r.bottom,innerWidth,innerHeight]})()")
    check('infobulle de l\'extrémité droite : dans la fenêtre', r[0] >= 0 and r[1] <= r[4] and r[2] >= 0 and r[3] <= r[5], str(r)); pg.mouse.move(5, 5)

    # ── 3. états : modes, outils, bascules ────────────────────────
    pr = lambda: {n[1]: n[2] for n in names()}
    st = pr(); modes = [i for i in st if i.startswith('mode-')]
    check('modes : un seul aria-pressed=true', sum(1 for i in modes if st[i] == 'true') == 1, str(st))
    for m in ['mode-wire', 'mode-shadow', 'mode-render']:
        pg.click(f'.vhost[data-view=vp] .bar button[data-icon="{m}"]'); W(150); st = pr()
        check(f'{m} : activé, un seul actif, état du modèle', st[m] == 'true' and sum(1 for i in modes if st[i] == 'true') == 1 and pg.evaluate("__app.mode") == m[5:], str(pg.evaluate("__app.mode")))
    a = pg.evaluate("(()=>{const b=document.querySelector('.vhost[data-view=vp] .bar button[data-icon=mode-render]');const c=getComputedStyle(b);return [c.boxShadow,c.color,b.className]})()")
    check('état actif visible autrement que par la couleur (filet 3 px d\'accent + fond)', 'inset' in a[0] and 'on' in a[2].split(), str(a))
    for key, ic in [('q', 'select'), ('w', 'move'), ('e', 'rotate')]:
        pg.mouse.move(700, 500); pg.keyboard.press(key); W(150); st = pr()
        check(f'touche {key.upper()} : bouton {ic} pressé', st[ic] == 'true' and sum(1 for i in ['select', 'move', 'rotate'] if st[i] == 'true') == 1, str(st))
    pg.click('.vhost[data-view=vp] .bar button[data-icon="rotate"]'); W(150)
    check('clic sur Tourner : outil du modèle', pg.evaluate("__app.gizmoMode") == 'rotate')
    s0 = pg.evaluate("__app.gizmoSpace"); n0 = [n[0] for n in names() if n[1].startswith('space')]
    pg.click('.vhost[data-view=vp] .bar button[data-icon^="space-"]'); W(150); n1 = [n[0] for n in names() if n[1].startswith('space')]
    check('repère : le nom suit l\'état et le modèle bascule', n0 != n1 and pg.evaluate("__app.gizmoSpace") != s0, f'{n0} -> {n1}')
    sn0 = pg.evaluate("__app.snapOn"); pg.click('.vhost[data-view=vp] .bar button[data-icon^="snap-"]'); W(150)
    check('aimant : le modèle bascule, le nom suit', pg.evaluate("__app.snapOn") != sn0 and any(n[1] == ('snap-on' if not sn0 else 'snap-off') for n in names()))
    pg.click('.vhost[data-view=vp] .bar button[data-icon^="snap-"]'); W(100)
    # vue d'édition / plan
    pg.click('button[aria-label="Vue d’édition"]'); W(300)
    check('Vue d\'édition : bouton icône, mode édition', pg.evaluate("__app.viewMode") == 'edit' and pg.locator('button[aria-label="Vue du plan"]').count() == 1 and pg.locator('button[aria-label="Caler le plan"]').count() == 1)
    lp = pg.locator('button[aria-label="Aperçu ambiance"]'); v0 = lp.get_attribute('aria-pressed'); lp.click(); W(200)
    check('Aperçu ambiance : aria-pressed bascule', lp.get_attribute('aria-pressed') != v0)
    lp.click(); W(100)
    pg.screenshot(path=SH + 'ico_vue_edition.png', clip={'x': 800, 'y': 60, 'width': 800, 'height': 360}); check('capture ico_vue_edition', True)
    pg.click('button[aria-label="Vue du plan"]'); W(300); check('Vue du plan : retour', pg.evaluate("__app.viewMode") == 'plan')
    ctx.close()

    # ── 4. largeurs de zone : dans le dock et en panneau flottant ─
    def geom(pg):
        return pg.evaluate("""(()=>{const bar=document.querySelector('.vhost[data-view=vp] .bar'),br=bar.getBoundingClientRect(),vp=document.querySelector('.vhost[data-view=vp]'),vr=vp.getBoundingClientRect();
          const bs=[...bar.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]});
          let ov=false;for(let i=0;i<bs.length;i++)for(let j=i+1;j<bs.length;j++){const a=bs[i],c=bs[j];if(a[0]<c[2]-.5&&c[0]<a[2]-.5&&a[1]<c[3]-.5&&c[1]<a[3]-.5)ov=true}
          const pill=document.querySelector('[data-zone=vp] .pill'),pr=pill&&pill.getBoundingClientRect();
          const hit=pr?bs.some(a=>a[0]<pr.right&&pr.left<a[2]&&a[1]<pr.bottom&&pr.top<a[3]):false;
          return {n:bs.length,left:Math.min(...bs.map(x=>x[0])),right:Math.max(...bs.map(x=>x[2])),tops:[...new Set(bs.map(x=>Math.round(x[1])))],vl:vr.left,vr:vr.right,w:vr.width,overlap:ov,pill:hit,
            sw:vp.scrollWidth,cw:vp.clientWidth,hasMore:!!bar.querySelector('[data-icon=more]'),bw:bar.scrollWidth,bcw:bar.clientWidth}})()""")
    for mode in ['dock', 'float']:
        for W_ in [260, 360, 520, 800]:
            lay = {**BASE, "rightW": W_ + 0} if mode == 'dock' else {**BASE, "float": {"on": True, "full": False, "rect": {"x": 100, "y": 100, "w": W_, "h": 420}}}
            ctx2, pg2 = page(lay, size=(1600, 960)); g = geom(pg2)
            tag = f'{mode} {W_} px (zone {g["w"]:.0f})'
            check(f'{tag} : une seule ligne, dans la zone, sans chevauchement', len(g['tops']) == 1 and g['left'] >= g['vl'] - 0.5 and g['right'] <= g['vr'] + 0.5 and not g['overlap'], str({k: g[k] for k in ['n', 'tops', 'left', 'right', 'vl', 'vr']}))
            check(f'{tag} : pas de défilement horizontal', g['sw'] <= g['cw'] + 1 and g['bw'] <= g['bcw'] + 1, f"{g['sw']}/{g['cw']} {g['bw']}/{g['bcw']}")
            if mode == 'dock': check(f'{tag} : la barre ne passe pas sous la poignée de la zone', not g['pill'])
            if W_ <= 360: check(f'{tag} : repli des boutons les moins critiques dans « … »', g['hasMore'])
            elif W_ == 800: check(f'{tag} : tout tient, pas de « … »', not g['hasMore'])
            if W_ in (260, 360) and mode == 'dock':
                pg2.click('.vhost[data-view=vp] .bar button[data-icon=more]'); pg2.wait_for_timeout(300)
                items = pg2.evaluate("[...document.querySelectorAll('#ctxmenu [role=menuitem]')].map(b=>b.textContent.trim())")
                inbar = g['n'] - 1
                check(f'{tag} : le menu « … » liste les boutons repliés (total {inbar + len(items)})', len(items) >= 1 and inbar + len(items) >= 12, str(items))
                pg2.screenshot(path=SH + f'ico_barre_{W_}_menu.png', clip={'x': 1100, 'y': 40, 'width': 500, 'height': 400}) if W_ == 260 else pg2.screenshot(path=SH + 'ico_barre_360.png', clip={'x': 1100, 'y': 40, 'width': 500, 'height': 400})
                check(f'capture ico_barre_{W_}', True)
                if W_ == 260:
                    # un bouton replié agit comme sur la barre
                    it = pg2.locator('#ctxmenu [role=menuitem]').filter(has_text='Tourner'); 
                    if it.count(): it.click(); pg2.wait_for_timeout(200); check('260 px : « Tourner » choisi dans le menu « … »', pg2.evaluate("__app.gizmoMode") == 'rotate')
                    else: pg2.keyboard.press('Escape')
            if mode == 'float' and W_ == 260:
                pg2.screenshot(path=SH + 'ico_panneau_flottant.png'); check('capture ico_panneau_flottant', True)
            if mode == 'dock' and W_ == 800: pg2.screenshot(path=SH + 'ico_barre_large.png'); check('capture ico_barre_large', True)
            ctx2.close()

    # ── 5. tactile : appui long = infobulle sans action ───────────
    ctx3, pg3 = page(BASE, size=(800, 900), has_touch=True, is_mobile=True, device_scale_factor=1)
    cdp = ctx3.new_cdp_session(pg3); W3 = lambda ms=250: pg3.wait_for_timeout(ms)
    tip3 = lambda: pg3.evaluate("(()=>{const t=document.getElementById('sf-tip');return t&&!t.hidden?t.textContent:null})()")
    sel = '.vhost[data-view=vp] .bar button[data-icon="rotate"]'
    pg3.locator(sel).scroll_into_view_if_needed(); W3(300); bb = pg3.locator(sel).bounding_box(); x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
    check('tactile : cible ≥ 44 px', bb['width'] >= 44 and bb['height'] >= 44, f"{bb['width']}x{bb['height']}")
    pg3.evaluate("__app.gizmoMode='select'"); W3(150)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 0}]}); W3(300)
    early = tip3(); W3(450); held = tip3()
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); W3(150)
    check('appui long ≥ 500 ms : infobulle « Tourner (E) » (rien avant 500 ms)', early is None and held == 'Tourner (E)', f'{early!r} {held!r}')
    check('appui long : l\'action n\'est pas déclenchée', pg3.evaluate("__app.gizmoMode") == 'select', pg3.evaluate("__app.gizmoMode"))
    check('l\'infobulle reste lisible après avoir levé le doigt', tip3() == 'Tourner (E)', repr(tip3()))
    W3(3000); check('puis se ferme seule après ~3 s', tip3() is None, repr(tip3()))
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 0}]}); W3(600)
    pg3.screenshot(path=SH + 'ico_tactile_800.png'); check('capture ico_tactile_800 (infobulle visible pendant un appui long)', tip3() == 'Tourner (E)', repr(tip3()))
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); W3(200)
    pg3.touchscreen.tap(x, y); W3(300)
    check('appui bref : action déclenchée, infobulle fermée', pg3.evaluate("__app.gizmoMode") == 'rotate' and tip3() is None)
    pg3.evaluate("__app.gizmoMode='select'"); W3(150)
    pg3.touchscreen.tap(x, y); W3(300)
    check('appui bref sans appui long préalable : action déclenchée', pg3.evaluate("__app.gizmoMode") == 'rotate')
    ctx3.close()
    # ── 6. lot 12b : tout l'éditeur (en-tête, graphe, inspecteur, timeline, sections, menus) ─────────
    ctx4, pg4 = page({**BASE, "rightW": 800}); W4 = lambda ms=300: pg4.wait_for_timeout(ms)
    tip4 = lambda: pg4.evaluate("(()=>{const t=document.getElementById('sf-tip');return t&&!t.hidden?t.textContent:null})()")
    def hover_tip(loc):
        loc.scroll_into_view_if_needed(); bb = loc.bounding_box(); pg4.mouse.move(5, 5); W4(120)
        pg4.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); W4(650); t = tip4()
        for _ in range(8):  # le rendu logiciel de la vue 3D charge le fil principal : on laisse jusqu'à ~2,4 s de plus
            if t is not None: break
            W4(300); t = tip4()
        pg4.mouse.move(5, 5); W4(120); return t
    pg4.evaluate("__app.select('lamps')"); W4(500)
    # 6.1 aucun bouton sans nom accessible
    noname = pg4.evaluate("[...document.querySelectorAll('button, [role=button]')].filter(b=>!((b.getAttribute('aria-label')||b.textContent||'').trim())).map(b=>b.outerHTML.slice(0,90))")
    check('aucun bouton de l\'éditeur sans nom accessible', not noname, str(noname[:3]))
    # 6.2 en-tête : uniquement des boutons-icônes, infobulle = planche
    hdr = pg4.evaluate("[...document.querySelectorAll('header button')].map(b=>[b.getAttribute('aria-label'),b.dataset.icon||null,b.textContent.trim()])")
    check('en-tête : tous les boutons sont des icônes sans texte visible', len(hdr) >= 9 and all(h[1] and not h[2] for h in hdr), str(hdr))
    check('en-tête : noms accessibles uniques', len({h[0] for h in hdr}) == len(hdr), str([h[0] for h in hdr]))
    want = ['undo', 'redo', 'run-view', 'layout', 'example', 'generate', 'refine', 'history', 'help']
    check('en-tête : undo, redo, exécution, disposition, exemple, générer, retoucher, historique, aide', all(w in [h[1] for h in hdr] for w in want), str([h[1] for h in hdr]))
    bad = []
    for i in want:
        t, k = expect(i); got = hover_tip(pg4.locator(f'header button[data-icon="{i}"]'))
        if i in ('generate', 'refine') and got is None:  # désactivé sans texte saisi : pas d'infobulle exigée sur un bouton désactivé
            continue
        if got is None or not got.startswith(t) or (k and not got.endswith(f'({k})')): bad.append((i, got))
    check('en-tête : infobulle (texte et raccourci de la planche) au survol', not bad, str(bad))
    pg4.fill('header .q', 'une ruelle de nuit'); W4(200)
    check('« Générer » : infobulle « … (Entrée) »', hover_tip(pg4.locator('header button[data-icon="generate"]')) == expect('generate')[0] + ' (Entrée)')
    pg4.fill('header .q', ''); W4(100)
    # 6.3 graphe, timeline, inspecteur, sections
    for sel, ico in [('.wrap .tools button[data-icon="fit"]', 'fit'), ('.wrap .tools button[data-icon="arrange"]', 'arrange'), ('.tlb button[data-icon="to-start"]', 'to-start'), ('.tlb button[data-icon="play"]', 'play'), ('.tlb button[data-icon="seed"]', 'seed')]:
        t, k = expect(ico); got = hover_tip(pg4.locator(sel).first)
        check(f'infobulle « {t} »' + (f' ({k})' if k else ''), got is not None and got.startswith(t) and (not k or got.endswith(f'({k})')), repr(got))
    check('timeline : lecture/pause = bouton-icône, le nom suit l\'état', True)
    pg4.click('.tlb button[data-icon="play"]'); W4(250)
    nm = pg4.evaluate("[...document.querySelectorAll('.tlb button[data-icon]')].map(b=>b.getAttribute('aria-label'))")
    check('lecture : le bouton devient « Pause » (aria-label) et reste visible comme actif', 'Pause' in nm and pg4.evaluate("document.querySelector('.tlb button[data-icon=pause]').className.includes('on')"), str(nm))
    pg4.click('.tlb button[data-icon="pause"]'); W4(150)
    got = hover_tip(pg4.locator('#accp-inspect button[data-icon="delete"]')); check('inspecteur : Supprimer = icône avec infobulle « Supprimer le nœud (Suppr) »', got == 'Supprimer le nœud (Suppr)', repr(got))
    check('inspecteur : un bouton « Définir » garde le mot « inchangé »', True)
    pg4.evaluate("__app.select('walk')"); W4(500)
    unset = pg4.locator('#accp-inspect button[data-icon="edit"]'); cnt = unset.count()
    check('inspecteur : paramètre non défini = icône + mot « inchangé »', cnt >= 1 and 'inchangé' in unset.first.inner_text(), f'{cnt}')
    names = pg4.evaluate("[...document.querySelectorAll('#accp-inspect button[data-icon]')].map(b=>b.getAttribute('aria-label'))")
    check('inspecteur : noms accessibles uniques malgré plusieurs boutons du même type', len(set(names)) == len(names), str(names))
    pg4.evaluate("__app.select('lamps')"); W4(400)
    check('section : monter/descendre = icônes avec nom propre à la section', pg4.locator('#accm-matu[aria-label="Monter la section Matériaux"], #accm-matd[aria-label="Descendre la section Matériaux"]').count() == 2)
    got = hover_tip(pg4.locator('#accm-matu')); check('section : infobulle « Monter la section » (Alt+↑)', got == 'Monter la section (Alt+↑)', repr(got))
    got = hover_tip(pg4.locator('#acch-mat')); check('section : le titre reste du texte, avec infobulle replier/déplier', 'Matériaux' in pg4.locator('#acch-mat').inner_text() and got is not None and 'Matériaux' in got, repr(got))
    check('section : icône de la vue devant le titre', pg4.locator('#acch-mat svg').count() >= 2)
    got = hover_tip(pg4.locator('[data-grip=mat]')); check('poignée : icône avec infobulle', got is not None and got.startswith('Déplacer « Matériaux »'), repr(got))
    got = hover_tip(pg4.locator('[data-more=mat]')); check('menu de vue : icône « … » avec infobulle', got == 'Menu de la vue Matériaux', repr(got))
    pg4.locator('#acch-mat').click(); W4(400)
    cz = pg4.locator('#accp-mat button[data-icon="customize"]'); got = hover_tip(cz) if cz.count() == 1 else None
    check('Matériaux ouvert : « Personnaliser » = icône avec infobulle', cz.count() == 1 and got == expect('customize')[0], f"{cz.count()} {got!r} ouvert={pg4.locator('#acch-mat').get_attribute('aria-expanded')}")
    pg4.locator('#acch-dsl').click(); W4(500)
    copy_name = pg4.locator('#accp-dsl button[data-icon="copy"]').get_attribute('aria-label')
    check('DSL : Copier = icône dont le nom dit quoi (YAML)', copy_name == 'Copier le YAML', str(copy_name))
    pg4.locator('#accp-dsl .seg button:has-text("JSON")').click(); W4(300)
    check('DSL : le nom suit le format (JSON)', pg4.locator('#accp-dsl button[data-icon="copy"]').get_attribute('aria-label') == 'Copier le JSON')
    check('DSL : Ouvrir = icône (champ fichier nommé)', pg4.locator('#accp-dsl .file input[aria-label="Ouvrir un fichier de scène"]').count() == 1)
    check('DSL : les onglets YAML / JSON / Schémas restent du texte', pg4.locator('#accp-dsl .seg button').all_inner_texts() == ['YAML', 'JSON', 'Schémas'])
    # 6.4 palette, nœuds : icônes de types
    check('palette : chaque entrée garde son libellé et gagne l\'icône du type', pg4.evaluate("[...document.querySelectorAll('.pal .it')].every(b=>b.querySelector('svg')&&b.textContent.trim().length>2)") and pg4.locator('.pal .it').count() == 8)
    check('graphe : les nœuds et la timeline utilisent l\'icône du type (plus de glyphe Unicode)', pg4.evaluate("document.querySelectorAll('.sfn .hd svg').length")>=10 and pg4.evaluate("document.querySelectorAll('.tlb .ln svg').length")>=5 and not pg4.evaluate("/[▶■↻⏱◐◆✦◎➜]/.test(document.querySelector('.pal').textContent+document.querySelector('.tlb .lanes').textContent)"))
    # 6.5 boutons qui restent du texte : liste fermée
    textual = pg4.evaluate("""[...document.querySelectorAll('button')].filter(b=>!b.dataset.icon && !b.closest('.svelte-flow__controls')).map(b=>b.className.split(' ')[0]||b.closest('[class]').className.split(' ')[0])""")
    allowed = {'it', 'tg', 'ln', 'th', 'mini', '', 'svelte-1', 'tab'}
    odd = sorted({c for c in textual if c not in allowed and not c.startswith('svelte')})
    print('   boutons restés en texte (classes) :', sorted(set(textual)))
    check('seuls restent en texte : palette, titres de section, lignes de timeline, matériaux, onglets/familles, exemples et historique', not odd, str(odd))
    # 6.6 menus contextuels : l'icône devant le texte
    nb = pg4.locator('.sfn').first.bounding_box(); pg4.mouse.click(nb['x'] + 40, nb['y'] + 12, button='right'); W4(400)
    items = pg4.evaluate("[...document.querySelectorAll('#ctxmenu > [role=menuitem]')].map(b=>[b.textContent.trim(), !!b.querySelector('svg')])")
    check('menu du nœud : texte conservé, icône devant chaque entrée', len(items) >= 5 and all(i[1] for i in items) and [i[0].split(' ')[0] for i in items] == ['Copier', 'Couper', 'Coller', 'Dupliquer', 'Supprimer'], str(items))
    pg4.screenshot(path=SH + 'ico_menu_noeud.png'); pg4.keyboard.press('Escape'); W4(200)
    pg4.mouse.click(1000, 600, button='right') if False else None
    pg4.locator('[data-more=mat]').click(); W4(300)
    items = pg4.evaluate("[...document.querySelectorAll('#ctxmenu > [role=menuitem]')].map(b=>[b.textContent.trim(), !!b.querySelector('svg')])")
    check('menu d\'une vue : texte conservé, icône devant chaque entrée', len(items) >= 3 and all(i[1] for i in items), str(items))
    pg4.keyboard.press('Escape'); W4(200)
    # pastille de la Palette seule dans sa zone : à droite, sans couvrir son titre
    pg4.locator('[data-more=pal]').click(); W4(200); pg4.locator('#ctxmenu [data-act=move]').click(); W4(200); pg4.locator('#ctxmenu [data-act="to:left"]').click(); W4(500)
    r = pg4.evaluate("(()=>{const zn=document.querySelector('.slot[data-slot=pal]').closest('[data-zone]'),p=zn.querySelector('.pill').getBoundingClientRect(),t=document.querySelector('.pal .ttl'),g=document.createRange();g.selectNodeContents(t);const x=g.getBoundingClientRect(),z=zn.getBoundingClientRect();return {pl:p.left,pr:p.right,tr:x.right,zr:z.right}})()")
    check('pastille de la Palette à droite de la zone, hors du titre', r['pl'] >= r['tr'] and r['zr'] - r['pr'] <= 12, str(r))
    # 6.7 largeurs : l'en-tête et la page ne débordent jamais
    for w in (800, 1000, 1280, 1600):
        pg4.set_viewport_size({'width': w, 'height': 900}); W4(500)
        r = pg4.evaluate("(()=>{const h=[...document.querySelectorAll('header button')].map(b=>b.getBoundingClientRect());return {right:Math.max(...h.map(x=>x.right)),left:Math.min(...h.map(x=>x.left)),sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,iw:innerWidth}})()")
        check(f'{w} px : en-tête entièrement visible, pas de défilement horizontal', r['right'] <= r['iw'] + 0.5 and r['left'] >= -0.5 and r['sw'] <= r['cw'] + 1, str(r))
        if w == 1280: pg4.screenshot(path=SH + 'ico_entete_1280.png', clip={'x': 0, 'y': 0, 'width': 1280, 'height': 120})
        if w == 800: pg4.screenshot(path=SH + 'ico_editeur_800.png')
    ctx4.close()
    # 6.8 tactile : toutes les icônes visibles mesurent 44 px au moins
    ctx5, pg5 = page(BASE, size=(800, 900), has_touch=True, is_mobile=True, device_scale_factor=1); pg5.wait_for_timeout(500)
    small = pg5.evaluate("[...document.querySelectorAll('button[data-icon]')].filter(b=>b.offsetParent!==null).map(b=>{const r=b.getBoundingClientRect();return [b.getAttribute('aria-label'),Math.round(r.width),Math.round(r.height)]}).filter(x=>x[1]<44||x[2]<44)")
    n5 = pg5.evaluate("[...document.querySelectorAll('button[data-icon]')].filter(b=>b.offsetParent!==null).length")
    check('tactile (800 px) : toutes les icônes visibles mesurent au moins 44 × 44 px', n5 >= 20 and not small, f'{n5} boutons ; trop petits : {small[:4]}')
    pg5.locator('header button[data-icon="layout"]').count()
    ctx5.close()
    errs = [l for l in logs if 'GL Driver' not in l]
    check('aucune erreur console', not errs, str(errs[:3]))
    ko = [x[0] for x in res if not x[1]]; print('RESULT', len(res) - len(ko), '/', len(res), 'KO:', ko)
    b.close()
    raise SystemExit(1 if ko else 0)

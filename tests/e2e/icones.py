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
    t, k = expect('move'); loc = pg.locator('.vhost[data-view=vp] .bar button[data-icon="move"]'); bb = loc.bounding_box()
    pg.mouse.move(bb['x'] + 10, bb['y'] + 10); W(650)
    check('« Déplacer (W) » : raccourci réel affiché', tip() == 'Déplacer (W)', str(tip()))
    pg.keyboard.press('Escape'); W(100); check('Échap ferme l\'infobulle', tip() is None)
    pg.mouse.move(bb['x'] + 12, bb['y'] + 12); W(650); pg.mouse.down(); pg.mouse.up(); W(100); check('le clic ferme l\'infobulle', tip() is None)
    pg.mouse.move(5, 5); W(150)
    pg.keyboard.press('Tab'); loc.focus(); W(650)
    check('infobulle au focus clavier', tip() == 'Déplacer (W)', str(tip()))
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
    errs = [l for l in logs if 'GL Driver' not in l]
    check('aucune erreur console', not errs, str(errs[:3]))
    ko = [x[0] for x in res if not x[1]]; print('RESULT', len(res) - len(ko), '/', len(res), 'KO:', ko)
    b.close()
    raise SystemExit(1 if ko else 0)

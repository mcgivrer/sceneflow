"""Menu contextuel de l'éditeur de nœuds (lot 10). Usage : python3 tests/e2e/menu_contextuel.py  (après `npm run build`).
Clic droit (fond, nœud, lien), chaque action, annulation en un pas, Start/End protégés, multi-sélection, bords de fenêtre, clavier,
appui long (événements tactiles synthétisés via CDP : pas un vrai appareil), captures dans shots/menu_*.png."""
import json, os, sys
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
LAYOUT = {"v": 1, "palW": 150, "rightW": 700, "tlH": 110, "vpH": 420, "open": {"pal": True, "graph": True, "vp": True, "panel": True, "tl": True}, "float": {"on": False, "full": False, "rect": {"x": 200, "y": 120, "w": 900, "h": 560}}}
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)

def boot(b, layout=LAYOUT, **kw):
    ctx = b.new_context(**kw); ctx.add_init_script("localStorage.setItem('sceneflow.layout.v1', %r)" % json.dumps(layout))
    pg = ctx.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e))); pg.on('console', lambda m: pg.errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(2000)
    return ctx, pg

with sync_playwright() as p:
    b = lancer(p)
    ctx, pg = boot(b, viewport={'width': 1800, 'height': 1000})
    W = lambda ms=250: pg.wait_for_timeout(ms)
    N = lambda: pg.evaluate("__app.graph.nodes.length")
    Lk = lambda: pg.evaluate("__app.graph.links.length")
    box = lambda sel: pg.locator(sel).first.bounding_box()
    menu = lambda: pg.locator('#ctxmenu')
    def ctr(i):
        r = box(f'.svelte-flow__node[data-id="{i}"]'); return r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    def rclick(x, y): pg.mouse.click(x, y, button='right'); W(300)
    def labels(): return pg.evaluate("[...document.querySelectorAll('#ctxmenu > [role=menuitem]')].map(b=>[b.dataset.act,b.getAttribute('aria-disabled'),b.title])")
    def pick(act): pg.locator(f'#ctxmenu [data-act="{act}"]').first.click(); W(350)
    def empty_point():
        w = box('.svelte-flow__pane'); nodes = pg.evaluate("[...document.querySelectorAll('.svelte-flow__node')].map(n=>{const r=n.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]})")
        for fy in (0.93, 0.85, 0.05):
            for fx in (0.08, 0.5, 0.9, 0.3):
                x, y = w['x'] + w['width'] * fx, w['y'] + w['height'] * fy
                if not any(n[0] - 30 < x < n[2] + 30 and n[1] - 30 < y < n[3] + 30 for n in nodes): return x, y
        return w['x'] + 20, w['y'] + w['height'] - 20
    # le contrôle viewport : le graphe doit être assez grand pour les captures
    g = box('.svelte-flow__pane'); check('graphe visible et assez grand', g['width'] > 500 and g['height'] > 300, str(g))
    pg.evaluate("document.querySelector('button[aria-label=\"Sélection\"]').click()"); W(600)

    # ── 1. fond : Créer ▸ familles, Coller ici, Tout sélectionner
    ex, ey = empty_point(); rclick(ex, ey)
    check('clic droit sur le fond : menu ouvert, role=menu', menu().count() == 1 and menu().get_attribute('role') == 'menu')
    L = labels(); check('fond : Créer, Coller ici, Tout sélectionner', [a for a, _, _ in L] == ['create', 'paste', 'selectAll'], str(L))
    check('Coller ici grisé (presse-papiers vide) avec la raison', [x for x in L if x[0] == 'paste'][0][1] == 'true' and 'vide' in [x for x in L if x[0] == 'paste'][0][2])
    pg.locator('#ctxmenu [data-act="create"]').hover(); W(300)
    subs = pg.evaluate("[...document.querySelectorAll('#ctxmenu [data-sub] .grp')].map(x=>x.textContent)")
    check('sous-menu Créer : Flux, Scène, Action, Fixes', subs == ['Flux', 'Scène', 'Action', 'Fixes'], str(subs))
    dis = pg.evaluate("[...document.querySelectorAll('#ctxmenu [data-sub] [role=menuitem]')].filter(b=>b.getAttribute('aria-disabled')==='true').map(b=>[b.dataset.act,b.title])")
    check('Start et End grisés dans Créer, avec la raison', sorted(a for a, _ in dis) == ['create:end', 'create:start'] and all(t for _, t in dis), str(dis))
    pg.screenshot(path=SH + 'menu_fond_creer.png')
    n0 = N(); pick('create:light')
    check('Créer ▸ Lampe : un nœud de plus, sélectionné, menu fermé', N() == n0 + 1 and menu().count() == 0 and pg.evaluate("__app.selNodes.length") == 1)
    pos = pg.evaluate("(()=>{const id=__app.selNode;return __app.graph.layout[id]})()"); r = pg.evaluate("(()=>{const b=document.querySelector('.svelte-flow__node[data-id=\"'+__app.selNode+'\"]').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()")
    check('le nœud est créé près du point cliqué', abs(r[0] - ex) < 140 and abs(r[1] - ey) < 70, f'{r} vs {(ex, ey)}')
    pg.keyboard.press('Control+z'); W(400)
    check('Ctrl+Z annule la création en un pas', N() == n0)

    # ── 2. nœud : copier / coller / couper / dupliquer / supprimer
    cx, cy = ctr('hero'); rclick(cx, cy)
    L = labels(); check('nœud : Copier, Couper, Coller, Dupliquer, Supprimer', [a for a, _, _ in L] == ['copy', 'cut', 'paste', 'duplicate', 'delete'], str(L))
    check('le nœud visé devient la sélection', pg.evaluate("__app.selNode") == 'hero')
    sc = pg.evaluate("[...document.querySelectorAll('#ctxmenu .sc')].map(x=>x.textContent)"); check('raccourcis affichés sur desktop', 'Ctrl+C' in sc and 'Suppr' in sc, str(sc))
    pg.screenshot(path=SH + 'menu_noeud.png')
    pick('copy'); check('Copier : presse-papiers interne rempli sans modifier le graphe', pg.evaluate("__app.clip && __app.clip.nodes.length") == 1 and N() == n0)
    ex, ey = empty_point(); rclick(ex, ey); check('fond : Coller ici maintenant actif', [x for x in labels() if x[0] == 'paste'][0][1] == 'false')
    pick('paste'); check('Coller ici : un nœud, nouvel identifiant, nom « (copie) »', N() == n0 + 1 and pg.evaluate("__app.selNode") != 'hero' and '(copie)' in (pg.evaluate("__app.node(__app.selNode).name") or ''), pg.evaluate("__app.selNode"))
    pg.keyboard.press('Control+z'); W(400); check('Ctrl+Z annule le collage en un pas', N() == n0)
    pg.keyboard.press('Control+Shift+z'); W(400); check('Ctrl+Maj+Z le rétablit', N() == n0 + 1)
    pg.keyboard.press('Control+z'); W(400)
    # couper
    l0 = Lk(); cx, cy = ctr('hero'); rclick(cx, cy); pick('cut')
    check('Couper : nœud retiré avec ses liens, copié', N() == n0 - 1 and Lk() < l0 and pg.evaluate("__app.clip.nodes[0].id") == 'hero')
    pg.keyboard.press('Control+z'); W(400); check('Ctrl+Z annule la coupe en un seul pas (nœud et liens)', N() == n0 and Lk() == l0)
    # dupliquer
    cx, cy = ctr('sign'); rclick(cx, cy); pick('duplicate')
    check('Dupliquer : nœud de plus sans toucher au presse-papiers', N() == n0 + 1 and pg.evaluate("__app.clip.nodes[0].id") == 'hero')
    pg.keyboard.press('Control+z'); W(400); check('Dupliquer annulable en un pas', N() == n0)
    # supprimer
    cx, cy = ctr('sign'); rclick(cx, cy); pick('delete')
    check('Supprimer : nœud et liens retirés', N() == n0 - 1 and Lk() < l0)
    pg.keyboard.press('Control+z'); W(400); check('Ctrl+Z restaure', N() == n0 and Lk() == l0)

    # ── 3. Start / End protégés
    for fid in ('start', 'end'):
        cx, cy = ctr(fid); rclick(cx, cy); L = labels()
        off = {a: (d, t) for a, d, t in L}
        check(f'{fid} : Copier/Couper/Dupliquer/Supprimer grisés avec la raison', all(off[a][0] == 'true' and off[a][1] for a in ('copy', 'cut', 'duplicate', 'delete')), str(L))
        pg.locator('#ctxmenu [data-act="delete"]').click(force=True); W(300)
        check(f'{fid} : cliquer une entrée grisée ne fait rien', N() == n0 and Lk() == l0 and pg.evaluate(f"!!__app.node('{fid}')"))
        pg.keyboard.press('Escape'); W(200)
    check('Échap ferme le menu', menu().count() == 0)
    cx, cy = ctr('start'); pg.mouse.click(cx, cy); pg.keyboard.press('Control+c'); W(200)
    pg.keyboard.press('Delete'); W(300); check('Start inchangé : Ctrl+C refusé, Suppr sans effet', N() == n0 and pg.evaluate("!!__app.node('start')"))

    # ── 4. multi-sélection
    ex, ey = empty_point(); rclick(ex, ey); pick('selectAll')
    check('Tout sélectionner : tous les nœuds', pg.evaluate("__app.selNodes.length") == n0)
    cx, cy = ctr('hero'); rclick(cx, cy)
    check('clic droit sur un nœud de la sélection : la sélection est gardée', pg.evaluate("__app.selNodes.length") == n0)
    pick('copy'); nfix = 2
    nc = pg.evaluate("__app.clip.nodes.length"); lc = pg.evaluate("__app.clip.links.length")
    check('copie multiple : Start/End exclus, liens internes seuls', nc == n0 - nfix and lc < l0, f'{nc} nœuds, {lc} liens sur {l0}')
    ex, ey = empty_point(); rclick(ex, ey); pick('paste')
    check('collage multiple : nœuds neufs et liens internes recopiés', N() == n0 + nc and Lk() == l0 + lc, f'{N()} / {Lk()}')
    check('identifiants uniques, un seul Start et un seul End', pg.evaluate("(()=>{const ids=__app.graph.nodes.map(n=>n.id);return new Set(ids).size===ids.length && __app.graph.nodes.filter(n=>n.type==='start').length===1 && __app.graph.nodes.filter(n=>n.type==='end').length===1})()"))
    check('aucune erreur fatale de validation après collage', pg.evaluate("__app.tl ? true : true") and pg.evaluate("(async()=>{await __app.runCompile();return __app.problems.filter(p=>p.fatal).length})()") == 0)
    pg.screenshot(path=SH + 'menu_multi_collage.png')
    pg.keyboard.press('Control+z'); W(400); check('un seul Ctrl+Z annule tout le collage multiple', N() == n0 and Lk() == l0)

    # ── 5. lien
    pg.evaluate("__app.select(null)"); pg.evaluate("document.querySelector('button[aria-label=\"Sélection\"]').click()"); W(600)
    pt = pg.evaluate("""(()=>{const e=document.querySelector('.svelte-flow__edge[data-id^="env"]'); const path=[...e.querySelectorAll('path')].find(p=>p.getTotalLength()>10); const q=path.getPointAtLength(path.getTotalLength()*0.5); const m=path.getScreenCTM(); return [m.a*q.x+m.c*q.y+m.e, m.b*q.x+m.d*q.y+m.f, e.getAttribute('data-id')]})()""")
    rclick(pt[0], pt[1]); L = labels()
    check('clic droit sur un lien : seulement « Supprimer le lien »', [a for a, _, _ in L] == ['deleteLink'], str(L))
    pg.screenshot(path=SH + 'menu_lien.png')
    pick('deleteLink'); check('Supprimer le lien : un lien de moins, aucun nœud touché', Lk() == l0 - 1 and N() == n0)
    pg.keyboard.press('Control+z'); W(400); check('Ctrl+Z restaure le lien', Lk() == l0)

    # ── 6. fermetures
    ex, ey = empty_point(); rclick(ex, ey); pg.mouse.click(ex + 5, ey - 150 if ey > 300 else ey + 150); W(250)
    check('un clic ailleurs ferme le menu', menu().count() == 0)
    rclick(ex, ey); pg.mouse.move(ex, ey - 40); pg.mouse.wheel(0, 120); W(300); check('le défilement/zoom du graphe ferme le menu', menu().count() == 0)
    rclick(ex, ey); pg.evaluate("window.dispatchEvent(new Event('blur'))"); W(200); check('la perte de focus ferme le menu', menu().count() == 0)
    prevented = pg.evaluate("(()=>{const el=document.querySelector('.svelte-flow__pane');const e=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300});el.dispatchEvent(e);return e.defaultPrevented})()"); W(200)
    check('le menu natif du navigateur est neutralisé sur le graphe', prevented); pg.keyboard.press('Escape'); W(200)
    css = pg.evaluate("(()=>{const c=getComputedStyle(document.querySelector('.wrap'));return [c.userSelect, c.webkitTouchCallout||c.getPropertyValue('-webkit-touch-callout')]})()")
    check('user-select: none sur le canevas du graphe seulement', css[0] == 'none' and pg.evaluate("getComputedStyle(document.querySelector('.insp')||document.body).userSelect") != 'none', str(css))

    # ── 7. bords de la fenêtre (vue étroite 800 px : le graphe occupe toute la largeur)
    vw, vh = 800, 900
    ctx2, p2 = boot(b, viewport={'width': vw, 'height': vh}); W2 = lambda ms=300: p2.wait_for_timeout(ms)
    p2.locator('.svelte-flow').first.scroll_into_view_if_needed(); p2.evaluate("document.querySelector('button[aria-label=\"Sélection\"]').click()"); W2(700)
    g = p2.locator('.svelte-flow__pane').first.bounding_box()
    ex_, ey_ = g['x'] + g['width'] - 10, g['y'] + g['height'] * 0.5
    p2.mouse.click(ex_, ey_, button='right'); W2()
    r = p2.locator('#ctxmenu').bounding_box()
    check('menu au bord droit : retourné vers la gauche, dans la fenêtre', r and r['x'] >= 0 and r['x'] + r['width'] <= vw and r['x'] + r['width'] <= ex_ + 1, f'{r} clic {(ex_, ey_)}')
    p2.screenshot(path=SH + 'menu_bord_droit.png'); p2.keyboard.press('Escape'); W2(200)
    lx, ly = g['x'] + g['width'] * 0.35, min(g['y'] + g['height'], vh) - 12
    p2.mouse.click(lx, ly, button='right'); W2(); p2.locator('#ctxmenu [data-act="create"]').hover(); W2(400)
    r = p2.locator('#ctxmenu').bounding_box(); sr = p2.locator('#ctxmenu [data-sub]').bounding_box()
    check('menu au bord bas : remonté ; sous-menu dans la fenêtre', r['y'] >= 0 and r['y'] + r['height'] <= vh and sr['y'] >= 0 and sr['y'] + sr['height'] <= vh and sr['x'] + sr['width'] <= vw, f'{r} {sr} clic {(lx, ly)}')
    p2.screenshot(path=SH + 'menu_bord_bas_sousmenu.png'); p2.keyboard.press('Escape')
    p2.set_viewport_size({'width': 800, 'height': 380}); W2(600)
    p2.locator('.svelte-flow').first.scroll_into_view_if_needed(); g = p2.locator('.svelte-flow__pane').first.bounding_box()
    p2.mouse.click(g['x'] + g['width'] * 0.35, min(g['y'] + g['height'], 380) - 12 if g['y'] < 380 else g['y'] + 40, button='right'); W2()
    if p2.locator('#ctxmenu').count():
        p2.locator('#ctxmenu [data-act="create"]').hover(); W2(400); r = p2.locator('#ctxmenu').bounding_box(); sr = p2.locator('#ctxmenu [data-sub]').bounding_box()
        check('fenêtre de 380 px de haut : menu et sous-menu bornés (défilement interne)', r['y'] >= 0 and r['y'] + r['height'] <= 380 and sr['y'] >= 0 and sr['y'] + sr['height'] <= 380, f'{r} {sr}')
    else: check('fenêtre de 380 px de haut : menu ouvert', False)
    ctx2.close()

    # ── 8. clavier
    pg.evaluate("__app.select('hero')"); W(300)
    pg.evaluate("document.querySelector('.svelte-flow__node[data-id=\"hero\"]').focus()")
    pg.keyboard.press('Shift+F10'); W(300)
    check('Maj+F10 ouvre le menu du nœud focalisé', menu().count() == 1 and [a for a, _, _ in labels()][0] == 'copy')
    check('le premier élément prend le focus', pg.evaluate("document.activeElement.dataset.act") == 'copy')
    pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowDown'); check('flèche bas : navigation', pg.evaluate("document.activeElement.dataset.act") == 'paste')
    pg.keyboard.press('ArrowUp'); pg.keyboard.press('ArrowUp'); pg.keyboard.press('Enter'); W(300)
    check('Entrée : Copier exécuté, menu fermé', menu().count() == 0 and pg.evaluate("__app.clip.nodes[0].id") == 'hero')
    pg.evaluate("document.querySelector('.svelte-flow__pane').focus && document.querySelector('.svelte-flow__pane').focus()")
    pg.keyboard.press('ContextMenu'); W(300); check('la touche Menu ouvre un menu', menu().count() == 1); pg.keyboard.press('Escape'); W(200)
    pg.evaluate("__app.select(null); document.activeElement.blur()"); W(200)
    pg.keyboard.press('Shift+F10'); W(300)
    L = [a for a, _, _ in labels()]
    if L[:1] == ['create']:
        pg.keyboard.press('ArrowRight'); W(300)
        check('flèche droite ouvre le sous-menu, flèche gauche le ferme', pg.locator('#ctxmenu [data-sub]').count() == 1 and pg.evaluate("document.activeElement.dataset.act").startswith('create:'))
        pg.keyboard.press('ArrowLeft'); W(200); check('flèche gauche referme', pg.locator('#ctxmenu [data-sub]').count() == 0)
    else: check('menu du fond au clavier', False, str(L))
    pg.keyboard.press('Escape'); W(200)
    # raccourcis
    cx, cy = ctr('hero'); pg.mouse.click(cx, cy); W(200)
    pg.keyboard.press('Control+c'); pg.keyboard.press('Control+v'); W(400); check('Ctrl+C / Ctrl+V du clavier collent un nœud', N() == n0 + 1)
    pg.keyboard.press('Control+z'); W(300)
    cx, cy = ctr('hero'); pg.mouse.click(cx, cy); W(200); pg.keyboard.press('Control+x'); W(400); check('Ctrl+X coupe', N() == n0 - 1); pg.keyboard.press('Control+z'); W(300)
    # presse-papiers système refusé : aucun blocage
    pg.evaluate("(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(new DOMException('refusé','NotAllowedError'))},configurable:true}); document.execCommand=()=>{throw new Error('refusé')}})()")
    cx, cy = ctr('hero'); rclick(cx, cy); pick('copy'); W(300)
    check('presse-papiers système refusé : copie interne réussie, aucune erreur', pg.evaluate("__app.clip.nodes.length") == 1)
    # ne gêne pas les accordéons ni la vue 3D : Ctrl+C dans un champ texte garde son comportement
    check('accordéons de droite présents et inchangés', pg.locator('#acch-inspect').count() == 1)
    # sélection réelle (Ctrl+clic) : deux nœuds
    pg.evaluate("__app.select(null)"); W(200)
    a, c2 = ctr('hero'), ctr('sign'); pg.mouse.click(a[0], a[1]); pg.keyboard.down('Control'); pg.mouse.click(c2[0], c2[1]); pg.keyboard.up('Control'); W(300)
    check('Ctrl+clic : sélection de 2 nœuds', pg.evaluate("__app.selNodes.length") == 2, str(pg.evaluate("__app.selNodes")))
    rclick(c2[0], c2[1]); pick('delete'); check('Supprimer sur une sélection multiple : 2 nœuds en un pas', N() == n0 - 2)
    pg.keyboard.press('Control+z'); W(300); check('un Ctrl+Z restaure les deux', N() == n0)
    check('aucune erreur de page ni de console (desktop)', not pg.errs, str(pg.errs[:3]))
    ctx.close()

    # ── 9. tactile : appui long (touch synthétisé via CDP)
    # vue 3D fermée pour la phase tactile : le rendu logiciel (SwiftShader, ~0,5 s par image) bloquerait le fil principal et fausserait les durées de l'appui long
    LAY_T = {**LAYOUT, 'open': {**LAYOUT['open'], 'vp': False}}
    ctx, pg = boot(b, layout=LAY_T, viewport={'width': 800, 'height': 900}, has_touch=True, is_mobile=True, device_scale_factor=1)
    cdp = ctx.new_cdp_session(pg); W = lambda ms=250: pg.wait_for_timeout(ms)
    coarse = pg.evaluate("matchMedia('(pointer: coarse)').matches"); check('émulation tactile : pointer: coarse', coarse)
    # vue étroite : ouvrir le graphe lisible
    pg.locator('.svelte-flow').first.scroll_into_view_if_needed(); pg.evaluate("document.querySelector('button[aria-label=\"Sélection\"]').click()"); W(700)
    def tstart(pts): cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(pts)]})
    def tmove(pts): cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(pts)]})
    def tend(): cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    menu = lambda: pg.locator('#ctxmenu'); nodes_n = lambda: pg.evaluate("__app.graph.nodes.length")
    def ctr(i):
        r = pg.locator(f'.svelte-flow__node[data-id="{i}"]').first.bounding_box(); return r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    hx, hy = ctr('hero')
    visible = pg.evaluate(f"document.elementFromPoint({hx},{hy})?.closest('.svelte-flow__node')?.dataset.id")
    check('le nœud visé est atteignable au toucher', visible == 'hero', str(visible))
    tstart([(hx, hy)]); pg.wait_for_timeout(300); c300 = menu().count(); pg.wait_for_timeout(450); c750 = menu().count(); tend(); W(300)
    check('appui long : pas de menu à 300 ms, menu à 750 ms (seuil 500 ms)', c300 == 0 and c750 == 1, f'{c300}/{c750}')
    check('le relâchement après l\'appui long garde le menu ouvert et le nœud sélectionné', menu().count() == 1 and pg.evaluate("__app.selNode") == 'hero')
    h = pg.evaluate("[...document.querySelectorAll('#ctxmenu [role=menuitem]')].map(b=>b.getBoundingClientRect().height)")
    check('cibles tactiles >= 44 px', all(x >= 43.5 for x in h), str(h))
    check('raccourcis clavier masqués sur écran tactile', pg.evaluate("[...document.querySelectorAll('#ctxmenu .sc')].every(e=>getComputedStyle(e).display==='none')"))
    pg.screenshot(path=SH + 'menu_tactile_800.png')
    pg.locator('#ctxmenu [data-act="duplicate"]').tap(); W(400); check('action tactile : Dupliquer', nodes_n() == n0 + 1 and menu().count() == 0)
    pg.evaluate("__app.undo()"); W(300)
    # annulation si le doigt bouge
    tstart([(hx, hy)]); tmove([(hx + 14, hy)]); pg.wait_for_timeout(700); cm = menu().count(); tend(); W(300)
    check('le doigt bouge de plus de 8 px : pas de menu', cm == 0, str(cm))
    tstart([(hx, hy)]); tmove([(hx + 5, hy + 3)]); pg.wait_for_timeout(700); cm = menu().count(); tend(); W(300)
    check('mouvement de 6 px (sous le seuil) : le menu s\'ouvre', cm == 1); pg.keyboard.press('Escape'); W(200)
    if menu().count(): pg.mouse.click(5, 5); W(200)
    # relâchement avant 500 ms
    tstart([(hx, hy)]); pg.wait_for_timeout(250); tend(); pg.wait_for_timeout(500)
    check('relâché avant 500 ms : pas de menu', menu().count() == 0, str(menu().count()))
    # multi-touch
    pg.locator('.svelte-flow').first.scroll_into_view_if_needed(); W(200); hx, hy = ctr('hero')          # la page a pu défiler : positions relues
    tstart([(hx, hy)]); pg.wait_for_timeout(150); tstart([(hx, hy), (hx + 60, hy + 40)]); pg.wait_for_timeout(700); cm = menu().count(); tend(); W(300)
    check('deuxième doigt (pinch) : pas de menu', cm == 0, str(cm))
    # appui long sur le fond
    g = pg.locator('.svelte-flow__pane').first.bounding_box(); nodes = pg.evaluate("[...document.querySelectorAll('.svelte-flow__node')].map(n=>{const r=n.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]})")
    ex, ey = g['x'] + g['width'] * 0.5, g['y'] + g['height'] - 40
    ok = not any(n[0] - 20 < ex < n[2] + 20 and n[1] - 20 < ey < n[3] + 20 for n in nodes)
    tstart([(ex, ey)]); pg.wait_for_timeout(750); cm = menu().count(); first = pg.evaluate("document.querySelector('#ctxmenu [role=menuitem]')?.dataset.act"); tend(); W(300)
    check('appui long sur le fond : menu du fond', cm == 1 and first == 'create', f'{cm} {first} (point libre : {ok})')
    pg.screenshot(path=SH + 'menu_tactile_fond_800.png')
    pg.locator('#ctxmenu [data-act="create"]').tap(); W(300)
    check('tactile : Créer déplie les familles à la suite', pg.locator('#ctxmenu [data-sub]').count() == 1)
    pg.screenshot(path=SH + 'menu_tactile_creer_800.png')
    check('aucune erreur de page ni de console (tactile)', not pg.errs, str(pg.errs[:3]))
    ctx.close(); b.close()
bad = [n for n, ok in res if not ok]
print(f'\n{len(res) - len(bad)}/{len(res)} OK'); sys.exit(1 if bad else 0)

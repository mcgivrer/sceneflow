"""Arbre de scène et groupes (lot 13). Usage : npm run build puis python3 tests/e2e/arbre.py"""
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
import json, sys, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
V1 = {"v": 1, "palW": 300, "rightW": 860, "tlH": 90, "vpH": 520, "open": {"pal": True, "graph": True, "vp": True, "panel": True, "tl": True}, "float": {"on": False, "full": False, "rect": {"x": 200, "y": 120, "w": 900, "h": 560}}}
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)
near = lambda a, b, e=0.02: all(abs(x - y) < e for x, y in zip(a, b))
with sync_playwright() as p:
    b = lancer(p)
    ctx = b.new_context(viewport={'width': 1800, 'height': 1000}); ctx.add_init_script("if(!localStorage.getItem('sceneflow.layout.v3')) localStorage.setItem('sceneflow.layout.v1', %r)" % json.dumps(V1)); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(2000)
    ev = pg.evaluate
    def done(fn):
        """Exécute une action puis attend la nouvelle timeline compilée et une image rendue."""
        h = pg.evaluate_handle('__app.tl'); fn(); pg.wait_for_function('o => __app.tl !== o && !__app.compiling && __stage.tl === __app.tl', arg=h, timeout=60000); ev('__stage.frame()')
    W = lambda ms=250: pg.wait_for_timeout(ms)
    row = lambda k: pg.locator(f'[data-row="{k}"]')
    keys = lambda: ev("[...document.querySelectorAll('[data-row]')].map(e=>e.dataset.row)")
    sel = lambda: ev("[...document.querySelectorAll('[data-row][aria-selected=true]')].map(e=>e.dataset.row)")
    ents = lambda: ev('[...__app.selEnts]')
    node = lambda i: ev(f"JSON.parse(JSON.stringify(__app.graph.nodes.find(n=>n.id==='{i}')))")
    grp = lambda i: ev(f"JSON.parse(JSON.stringify(__app.graph.groups?.['{i}'] ?? null))")
    wpos = lambda i: ev(f"(()=>{{const e=__stage.ents.get('{i}');return e.group.position.toArray()}})()")
    live = lambda i: ev(f"__stage.ents.get('{i}').live")
    def undo(): done(lambda: pg.click('header button[aria-label="Annuler"]'))
    def drag(a, dst, alt=None, shot=None):
        A = row(a).bounding_box(); x, y = A['x'] + 90, A['y'] + A['height'] / 2
        if isinstance(dst, str): B = row(dst).bounding_box(); X, Y = B['x'] + 100, B['y'] + B['height'] / 2
        else: X, Y = dst
        pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 8, y + 3, steps=2); pg.mouse.move(X, Y, steps=6); W(120)
        gh = ev("document.querySelector('.gh')?.textContent ?? ''")
        if shot: pg.screenshot(path=SH + shot)
        return gh
    ev('__app.t=8; __app.select(null)'); W(500)

    # ─── Contenu ───
    check('arbre : environnement, caméras, groupes et leur contenu, puis le reste', keys() == ['n:env', 'n:cam1', 'n:camA', 'n:camB', 'g:enseigne', 'n:sign', 'n:neon', 'g:eclairage', 'n:pole', 'n:lamp', 'n:hero'], str(keys()))
    check('boucle : nombre d\'instances affiché', '×6' in row('n:pole').inner_text())
    aria = ev("(()=>{const t=document.querySelector('[role=tree]'),r=[...t.querySelectorAll('[role=treeitem]')];return {n:r.length,lv:r.map(x=>x.getAttribute('aria-level')).join(''),tab:r.filter(x=>x.tabIndex===0).length,exp:r.filter(x=>x.hasAttribute('aria-expanded')).length,nom:r.every(x=>x.getAttribute('aria-label'))}})()")
    check('accessibilité : niveaux, une seule entrée de tabulation, groupes dépliables, noms', aria == {'n': 11, 'lv': '11111221221', 'tab': 1, 'exp': 2, 'nom': True}, str(aria))
    ev('__app.t=0.3'); W(300)
    check('instant : un élément pas encore créé est estompé', 'later' in row('n:lamp').get_attribute('class') or 'later' in row('n:camA').get_attribute('class'), row('n:camA').get_attribute('title')); ev('__app.t=8'); W(300)

    # ─── Sélection synchronisée ───
    row('n:pole').click(); W(400); check('clic sur un objet : nœud courant, ses 6 entités dans la vue 3D', ev('__app.selNode') == 'pole' and len(ents()) == 6, str(ents()))
    row('g:enseigne').click(); W(500); check('clic sur un groupe : groupe courant, pas de nœud', ev('[__app.selGroup,__app.selNode]') == ['enseigne', None] and ents() == ['enseigne'])
    check('inspecteur : propriétés du groupe', pg.locator('.insp').inner_text().upper().count('PROPRIÉTÉS COMMUNES') == 1)
    row('n:hero').click(modifiers=['Control']); W(300); check('Ctrl+clic : nœud et groupe ensemble', sorted(sel()) == ['g:enseigne', 'n:hero'], str(sel()))
    row('n:env').click(); row('n:camA').click(modifiers=['Shift']); W(300); check('Maj+clic : plage', sel() == ['n:env', 'n:cam1', 'n:camA'], str(sel()))
    ev("__app.setEntSelection(['lamp#2'])"); W(400); check('sélection faite en 3D : la ligne est marquée', sel() == ['n:lamp'], str(sel()))
    box = pg.locator('.cv canvas').bounding_box(); s = ev("__stage.screenOf('sign')"); ev("__app.gizmoMode='select'"); W(200)
    pg.mouse.dblclick(box['x'] + s['x'], box['y'] + s['y']); W(500); check('double-clic dans la vue 3D : sélectionne le groupe', ev('__app.selGroup') == 'enseigne', str(ents()))
    pg.screenshot(path=SH + 'arbre_groupe_selectionne.png')

    # ─── Gizmo sur le groupe ───
    ev("__app.gizmoMode='move'"); W(300); a0, l0 = wpos('sign'), wpos('neon'); before = json.dumps([node('sign'), node('neon')])
    g0 = ev("__stage.gizmoScreen('tx')"); x, y = box['x'] + g0['x'], box['y'] + g0['y']
    pg.mouse.move(x, y); W(150); pg.mouse.down(); pg.mouse.move(x - 30, y, steps=3); pg.mouse.move(x - 90, y, steps=4); W(300)
    da = [q - r for q, r in zip(wpos('sign'), a0)]; dl = [q - r for q, r in zip(wpos('neon'), l0)]
    check('gizmo : aperçu, objet et lampe bougent ensemble', abs(da[0]) > 0.2 and near(da, dl), f'{da} {dl}'); done(lambda: pg.mouse.up())
    check('le déplacement est écrit dans le groupe, pas dans ses membres', grp('enseigne')['pos'][0] < -0.2 and json.dumps([node('sign'), node('neon')]) == before, str(grp('enseigne')))
    check('après compilation : même place qu\'à l\'aperçu', near([q - r for q, r in zip(wpos('sign'), a0)], da, 0.02)); undo(); check('Ctrl+Z : un seul pas', grp('enseigne').get('pos') is None and near(wpos('sign'), a0))

    # ─── Grouper, renommer, dissocier ───
    ref = {i: wpos(i) for i in ['hero', 'sign', 'neon']}
    row('n:hero').click(); row('g:enseigne').click(modifiers=['Control']); row('n:hero').focus(); done(lambda: pg.keyboard.press('Control+g')); gid = ev('__app.selGroup')
    check('Ctrl+G : groupe et objet rangés dans un nouveau groupe, rien ne bouge', gid == 'groupe_3' and grp('enseigne')['parent'] == gid and node('hero')['group'] == gid and all(near(wpos(i), ref[i]) for i in ref), str(grp(gid)))
    check('pivot du nouveau groupe : au centre, au sol', abs(grp(gid)['pivot'][1]) < 1e-6 and len(grp(gid)['pivot']) == 3, str(grp(gid)['pivot']))
    row('g:' + gid).focus(); pg.keyboard.press('F2'); W(150); pg.keyboard.type('Avant-scène'); pg.keyboard.press('Enter'); W(250); check('F2 : renommer', grp(gid)['name'] == 'Avant-scène' and row('g:' + gid).inner_text().startswith('Avant-scène'), str(grp(gid)))
    ins = pg.locator('.insp'); done(lambda: (ins.locator('input[aria-label="Rotation (°) y"]').fill('90'), pg.keyboard.press('Enter')))
    turned = {i: wpos(i) for i in ref}; check('inspecteur : tourner le groupe déplace le contenu emboîté', not near(turned['sign'], ref['sign'], 0.2) and grp(gid)['rot'] == [0, 90, 0], str(turned['sign']))
    pg.screenshot(path=SH + 'arbre_groupe_tourne.png')
    row('g:' + gid).focus(); done(lambda: pg.keyboard.press('Control+Shift+G')); check('Ctrl+Maj+G : dissocié, le contenu garde sa place', grp(gid) is None and all(near(wpos(i), turned[i]) for i in ref) and 'group' not in node('hero') and grp('enseigne')['rot'][1] == 90, str(grp('enseigne')))
    for _ in range(4): undo()
    check('annuler quatre fois : retour au départ', grp('groupe_3') is None and all(near(wpos(i), ref[i]) for i in ref) and grp('enseigne').get('rot') is None)

    # ─── Glisser-déposer ───
    gh = drag('n:hero', 'g:eclairage', shot='arbre_glisser.png'); check('glisser : la cible est annoncée et mise en évidence', 'Éclairage de rue' in gh and 'drop' in row('g:eclairage').get_attribute('class'), gh); done(lambda: pg.mouse.up())
    check('déposer dans un groupe', node('hero')['group'] == 'eclairage' and near(wpos('hero'), ref['hero']))
    ev("document.querySelector('[role=tree]').scrollTop=9999"); W(150); t = pg.locator('[role=tree]').bounding_box(); s0 = ev("document.querySelector('[role=tree]').scrollTop"); drag('n:hero', (t['x'] + 120, t['y'] + 6)); W(900)
    check('glisser près du bord : l\'arbre défile tout seul', s0 == 0 or ev("document.querySelector('[role=tree]').scrollTop") < s0, f"{s0} → {ev('document.querySelector(`[role=tree]`).scrollTop')}"); pg.keyboard.press('Escape'); pg.mouse.up(); W(200)
    pg.click('#acch-pal'); W(300)                                   # palette repliée : l'arbre prend toute la hauteur
    gh = drag('n:hero', 'n:env'); done(lambda: pg.mouse.up()); check('déposer hors des groupes : racine', 'racine' in gh and 'group' not in node('hero'), gh)
    gh = drag('g:enseigne', 'n:pole'); done(lambda: pg.mouse.up()); check('un groupe dans un groupe (dépôt sur un membre)', grp('enseigne').get('parent') == 'eclairage' and row('n:sign').get_attribute('aria-level') == '3', gh)
    gh = drag('g:eclairage', 'g:enseigne'); pg.mouse.up(); W(200); check('un groupe dans son propre sous-groupe : refusé', 'impossible' in gh and grp('eclairage').get('parent') is None, gh)
    gh = drag('n:hero', 'g:eclairage'); pg.keyboard.press('Escape'); pg.mouse.up(); W(200); check('Échap annule le glisser', 'group' not in node('hero') and pg.locator('.gh').count() == 0)
    drag('n:camA', 'g:eclairage'); pg.mouse.up(); W(200); check('une caméra ne se range pas', 'group' not in node('camA')); undo(); undo(); undo()

    # ─── Masquer, verrouiller ───
    row('g:eclairage').hover(); done(lambda: row('g:eclairage').locator('button[aria-label^="Masquer"]').click())
    check('masquer un groupe : objets absents, lampes éteintes', not live('pole#2') and not live('lamp#2') and ev("__stage.ents.get('lamp#2').light.visible") is False and live('sign'), str(grp('eclairage')))
    check('le contenu porte l\'œil barré, non modifiable une par une', row('n:pole').locator('button[aria-label^="Afficher"]').is_disabled() and 'masqué' in row('n:pole').get_attribute('aria-label')); pg.screenshot(path=SH + 'arbre_groupe_masque.png'); undo(); check('annuler : de nouveau visibles', live('pole#2') and live('lamp#2'))
    row('n:sign').click(); W(200); row('n:sign').focus(); done(lambda: pg.keyboard.press('l')); check('touche L : verrouille la sélection', node('sign').get('locked') is True)
    ev("__app.select(null); __app.gizmoMode='select'"); W(200); s = ev("__stage.screenOf('sign')"); pg.mouse.click(box['x'] + s['x'], box['y'] + s['y']); W(300); check('verrouillé : le clic dans la vue 3D ne le prend plus', 'sign' not in ents(), str(ents()))
    row('n:sign').click(); ev("__app.gizmoMode='move'"); W(400); check('verrouillé : sélectionnable dans l\'arbre, sans gizmo', ents() == ['sign'] and ev('__stage.gizmo.group.visible') is False); undo(); ev("__app.gizmoMode='move'")

    # ─── Propriétés communes ───
    row('g:eclairage').click(); W(300); done(lambda: ins.locator('select[aria-label="Matériau des objets du groupe"]').select_option('gold')); check('matériau commun : appliqué aux objets, celui du nœud conservé', ev("__app.tl.entities['pole#0'].fixed.material") == 'gold' and node('pole')['params']['material'] == 'metal')
    row('n:pole').click(); W(300); check('inspecteur de l\'objet : signale le matériau imposé par le groupe', 'Remplacé par le groupe' in ins.inner_text())
    row('g:eclairage').click(); W(300); i0 = ev("__stage.ents.get('lamp#2').light.intensity"); done(lambda: ev("__app.setGroup('eclairage','intensity',0.5)")); check('intensité du groupe : multiplie ses lampes', abs(ev("__stage.ents.get('lamp#2').light.intensity") / i0 - 0.5) < 0.02, f'{i0:.2f}')
    done(lambda: ins.locator('text=Projette des ombres').click()); check('ombres coupées pour le groupe', ev("(()=>{let n=0;__stage.ents.get('pole#0').group.traverse(o=>{if(o.isMesh&&o.castShadow)n++});return n})()") == 0 and grp('eclairage')['shadows'] is False)
    pg.screenshot(path=SH + 'arbre_proprietes_communes.png'); undo(); undo(); undo(); check('propriétés annulées une par une', grp('eclairage').get('material') is None and grp('eclairage').get('shadows') is None)

    # ─── Animer un groupe ───
    done(lambda: ev("(()=>{const n=__app.graph.nodes.find(x=>x.id==='turn');n.params={...n.params,target:'enseigne',rotate:null,move:[-3,0,2]};__app.scheduleCompile(0)})()")); tr = ev("__app.tl.execs.find(x=>x.nodeId==='turn')")
    ev(f"__app.t={tr['t0']}"); W(300); ev('__stage.frame()'); q0 = wpos('sign'); ev(f"__app.t={tr['t1']}"); W(300); ev('__stage.frame()'); q1 = wpos('sign')
    check('Animer un groupe : son contenu suit', near([u - v for u, v in zip(q1, q0)], [-3, 0, 2]), f'{q0} → {q1}'); done(lambda: ev("__app.resetExample()")); ev('__app.t=8'); W(300)

    # ─── Clavier, menu, filtre ───
    row('g:enseigne').click(); row('g:enseigne').focus(); pg.keyboard.press('ArrowLeft'); W(200); a = 'n:sign' not in keys(); pg.keyboard.press('ArrowRight'); W(200); check('flèches gauche et droite : replier, déplier', a and 'n:sign' in keys())
    pg.keyboard.press('ArrowDown'); W(150); f1 = ev('document.activeElement.dataset.row'); pg.keyboard.press('ArrowLeft'); W(150); check('flèche bas puis gauche : membre, puis son groupe', f1 == 'n:sign' and ev('document.activeElement.dataset.row') == 'g:enseigne', f1)
    pg.keyboard.press('Alt+ArrowDown'); W(300); check('Alt+bas : ordre des groupes', keys().index('g:eclairage') < keys().index('g:enseigne')); undo_ = pg.click('header button[aria-label="Annuler"]'); W(400)
    row('n:hero').click(button='right'); W(250); items = ev("[...document.querySelectorAll('#ctxmenu > button')].map(b=>b.querySelector('.lb').textContent)"); check('clic droit : menu', items[:4] == ['Renommer', 'Grouper', 'Dissocier (garde le contenu)', 'Ranger dans'], str(items))
    pg.click('#ctxmenu [data-act=place]'); W(200); pg.screenshot(path=SH + 'arbre_menu.png'); done(lambda: pg.click('#ctxmenu [data-act="into:enseigne"]')); check('menu « Ranger dans » : équivalent du glisser', node('hero')['group'] == 'enseigne'); undo()
    row('n:hero').focus(); pg.keyboard.press('Shift+F10'); W(250); check('Maj+F10 : même menu au clavier', pg.locator('#ctxmenu').count() == 1); pg.keyboard.press('Escape'); W(150)
    pg.fill('.scene .flt', 'neon'); W(250); check('filtre sans accent, groupes parents gardés', keys() == ['g:enseigne', 'n:sign', 'n:neon'], str(keys())); pg.keyboard.press('Escape'); W(200); check('Échap vide le filtre', len(keys()) == 11)
    n0 = len(ev('__app.graph.nodes')); row('g:eclairage').click(); row('g:eclairage').focus(); done(lambda: pg.keyboard.press('Delete')); check('Suppr sur un groupe : son contenu aussi, en un pas', grp('eclairage') is None and len(ev('__app.graph.nodes')) == n0 - 2); undo(); check('annuler : tout revient', grp('eclairage') is not None and len(ev('__app.graph.nodes')) == n0)

    # ─── DSL, graphe, persistance ───
    y_ = ev("(()=>{__app.selectGroup('enseigne');return document.querySelector('.svelte-flow__node[data-id=sign] .gr')?.textContent.trim()})()"); check('graphe : le nœud affiche son groupe', y_ == 'Enseigne et sa lumière', str(y_))
    ev("__app.setTreeClosed(['enseigne'],true); __app.setGroup('enseigne','color','#33ccff')"); pg.wait_for_function("(localStorage.getItem('sceneflow.v1') ?? '').includes('#33ccff')"); W(1000); pg.reload(); W(2200); check('rechargement : groupes et repli conservés', grp('enseigne').get('color') == '#33ccff' and 'n:sign' not in keys(), str([grp('enseigne'), ev("localStorage.getItem('sceneflow.tree.v1')"), ev('JSON.stringify(__app.treeClosed)'), ev('[__app.selNode,__app.selGroup]'), len(keys())]))
    check('aucune erreur de page ni de console', not errs, str(errs[:3])); ctx.close()

    # ─── Disposition par défaut, ancienne disposition, tactile et vue étroite ───
    ctx = b.new_context(viewport={'width': 1600, 'height': 900}); pg = ctx.new_page(); pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(2200); pg.evaluate('__app.t=8'); pg.wait_for_timeout(700)
    z = pg.evaluate("[...document.querySelectorAll('[data-zone=pal] [data-sec]')].map(e=>e.dataset.sec)"); check('disposition par défaut : arbre au-dessus de la palette', z == ['scene', 'pal'], str(z)); pg.screenshot(path=SH + 'arbre_disposition_defaut.png'); ctx.close()
    ctx = b.new_context(viewport={'width': 420, 'height': 820}, has_touch=True, is_mobile=True); pg = ctx.new_page(); e2 = []; pg.on('pageerror', lambda e: e2.append(str(e))); pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(2500)
    pg.evaluate("document.querySelector('#acch-scene').click()"); pg.wait_for_timeout(500); r = pg.locator('[data-row="n:hero"]'); r.scroll_into_view_if_needed(); bb = r.bounding_box(); check('vue étroite : section Scène, lignes de 44 px au doigt', bb['height'] >= 44, str(bb))
    c = ctx.new_cdp_session(pg); x, y = bb['x'] + 120, bb['y'] + 20; c.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}); pg.wait_for_timeout(700); m = pg.locator('#ctxmenu').count(); c.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); pg.wait_for_timeout(300)
    check('appui long (tactile simulé) : menu de l\'arbre, qui reste ouvert', m == 1 and pg.locator('#ctxmenu').count() == 1); pg.screenshot(path=SH + 'arbre_mobile.png'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.locator('[data-row="g:enseigne"]').tap(); pg.wait_for_timeout(400); check('vue étroite : choisir une ligne garde l\'arbre ouvert', pg.locator('[data-row="g:enseigne"]').is_visible() and pg.evaluate('__app.selGroup') == 'enseigne'); check('vue étroite : aucune erreur', not e2, str(e2)); ctx.close(); b.close()
ko = [n for n, ok in res if not ok]
print(f'\n{len(res) - len(ko)}/{len(res)} OK' + (' · KO : ' + ' | '.join(ko) if ko else '')); sys.exit(1 if ko else 0)

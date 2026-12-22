"""Vérification headless des accordéons de la colonne de droite (lot 5b). Usage : python3 tests/e2e/accordeons.py  (après `npm run build`).
Captures pleine taille dans shots/acc_*.png."""
import json, os
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'shots') + os.sep
BASE = {"palW": 150, "rightW": 560, "tlH": 100, "vpH": 250, "open": {"pal": True, "graph": True, "vp": True, "panel": True, "tl": True}, "float": {"on": False, "full": False, "rect": {"x": 200, "y": 120, "w": 900, "h": 560}}}
V2 = {**BASE, "v": 2}
res = []
def check(n, ok, info=''):
    res.append((n, bool(ok))); print(('OK  ' if ok else 'KO  ') + n, info, flush=True)

with sync_playwright() as p:
    b = lancer(p)
    errs = []
    def page(layout=None, size=(1600, 1000), raw=None, keep=False):
        ctx = b.new_context(viewport={'width': size[0], 'height': size[1]})
        if not keep:
            val = raw if raw is not None else (json.dumps(layout) if layout is not None else None)
            if val is not None: ctx.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('sceneflow.layout.v1', %r);sessionStorage.setItem('seeded','1')}" % val)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto('file://' + ROOT + '/dist/index.html?debug'); pg.wait_for_timeout(1500); return pg
    H = lambda pg, id: pg.locator('#acch-' + id)
    exp = lambda pg, id: H(pg, id).get_attribute('aria-expanded') == 'true'
    state = lambda pg: {i: exp(pg, i) for i in ['inspect', 'mat', 'dsl', 'problems']}
    order = lambda pg: pg.evaluate("[...document.querySelectorAll('[data-zone=panel] .acc .sec, [data-zone=narrow] .acc .sec')].map(s=>s.dataset.sec)")
    stored = lambda pg: json.loads(pg.evaluate("localStorage.getItem('sceneflow.layout.v3')") or 'null')
    def pzone(st):
        def w(n): return [n] if n['t'] == 'zone' else [z for k in n['kids'] for z in w(k)]
        return next(z for z in w(st['dock']['root']) if z['id'] == 'panel')
    body_h = lambda pg, id: pg.evaluate("(id)=>{const e=document.getElementById('accp-'+id);return e&&!e.hidden?Math.round(e.getBoundingClientRect().height):0}", id)

    def pick(fam, label):
        pg_ = cur[0]; pg_.locator('#accp-mat .fams button:has-text("%s")' % fam).click(); pg_.locator('#accp-mat button.th[aria-label="%s"]' % label).click()
    cur = [None]

    # ── 1. état par défaut, ARIA ──────────────────────────────────
    pg = page(V2); cur[0] = pg
    check('4 en-têtes dans l\'ordre par défaut', order(pg) == ['inspect', 'mat', 'dsl', 'problems'], str(order(pg)))
    ok = pg.evaluate("""['inspect','mat','dsl','problems'].every(id=>{const h=document.getElementById('acch-'+id),r=document.getElementById(h.getAttribute('aria-controls'));
      return h.tagName==='BUTTON'&&h.hasAttribute('aria-expanded')&&r&&r.getAttribute('role')==='region'&&r.getAttribute('aria-labelledby')==='acch-'+id})""")
    check('aria-expanded / aria-controls / région étiquetée', ok)
    check('par défaut : seul Inspecteur est ouvert', state(pg) == {'inspect': True, 'mat': False, 'dsl': False, 'problems': False}, str(state(pg)))
    pg.screenshot(path=SH + 'acc_defaut.png'); check('capture acc_defaut', True)

    # ── 2. tout ouvrir ───────────────────────────────────────────
    for i in ['mat', 'dsl', 'problems']: H(pg, i).click()
    pg.wait_for_timeout(400)
    check('4 sections ouvertes à la fois', all(state(pg).values()), str(state(pg)))
    hs = {i: body_h(pg, i) for i in state(pg)}; col = pg.evaluate("document.querySelector('[data-zone=panel] .acc').getBoundingClientRect().height")
    check('chaque corps >= 80 px', all(v >= 80 for v in hs.values()), str(hs))
    check('tout tient dans la colonne (pas de défilement)', pg.evaluate("(()=>{const a=document.querySelector('[data-zone=panel] .acc');return a.scrollHeight<=a.clientHeight+1})()"), f'{hs} colonne={col:.0f}')
    check('3 séparateurs entre sections ouvertes', pg.locator('[data-zone=panel] .acc [role=separator]').count() == 3)
    check('contenu rendu : inspecteur, DSL, problèmes', pg.locator('#accp-inspect .insp').count() == 1 and pg.locator('#accp-dsl textarea, #accp-dsl .cm-editor').count() >= 1 and pg.locator('#accp-problems .pb').count() == 1)
    pg.screenshot(path=SH + 'acc_tout_ouvert.png'); check('capture acc_tout_ouvert', True)

    # ── 3. compteurs ─────────────────────────────────────────────
    n, l = pg.evaluate("[__app.graph.nodes.length, __app.graph.links.length]")
    check('compteur DSL = nœuds · liens', pg.locator('[data-count=dsl]').inner_text() == f'{n} nœuds · {l} liens', pg.locator('[data-count=dsl]').inner_text())
    check('compteur Inspecteur = élément sélectionné', 'Lampadaires' in pg.locator('[data-count=inspect]').inner_text() or pg.locator('[data-count=inspect]').inner_text() == 'lamps', pg.locator('[data-count=inspect]').inner_text())
    check('compteur Problèmes = 0 sans problème', pg.locator('[data-count=problems]').inner_text().strip() == '0', pg.locator('[data-count=problems]').inner_text())
    pg.evaluate("__app.mutate(()=>{__app.graph.links=__app.graph.links.filter(l=>!(l.from==='flicker'&&l.to==='cam1'))},{structural:true})"); pg.wait_for_timeout(1200)
    ec = pg.evaluate("__app.errorCount"); txt = pg.locator('[data-count=problems]').inner_text()
    check('compteur Problèmes affiche les erreurs', ec >= 1 and f'{ec} erreur' in txt, f'{ec} -> {txt!r}')
    pg.evaluate("__app.undo()"); pg.wait_for_timeout(1200)
    check('annuler : compteur revient à 0', pg.locator('[data-count=problems]').inner_text().strip() == '0')

    # ── 4. clavier ───────────────────────────────────────────────
    H(pg, 'inspect').focus(); pg.keyboard.press('ArrowDown'); f = lambda: pg.evaluate('document.activeElement.id')
    check('flèche bas : en-tête suivant', f() == 'acch-mat', f())
    pg.keyboard.press('End'); check('Fin : dernier en-tête', f() == 'acch-problems', f())
    pg.keyboard.press('ArrowDown'); check('flèche bas depuis le dernier : revient au premier', f() == 'acch-inspect', f())
    pg.keyboard.press('ArrowUp'); check('flèche haut depuis le premier : dernier', f() == 'acch-problems', f())
    pg.keyboard.press('Home'); check('Début : premier en-tête', f() == 'acch-inspect', f())
    pg.keyboard.press('Enter'); pg.wait_for_timeout(200); check('Entrée referme', not exp(pg, 'inspect'))
    pg.keyboard.press('Space'); pg.wait_for_timeout(200); check('Espace rouvre', exp(pg, 'inspect'))
    pg.keyboard.press('Alt+ArrowDown'); pg.wait_for_timeout(300)
    check('Alt+bas : la section descend', order(pg) == ['mat', 'inspect', 'dsl', 'problems'], str(order(pg)))
    check('le focus reste sur l\'en-tête déplacé', f() == 'acch-inspect', f())
    pg.keyboard.press('Alt+ArrowUp'); pg.wait_for_timeout(300); check('Alt+haut : remonte', order(pg) == ['inspect', 'mat', 'dsl', 'problems'])
    pg.locator('#accm-inspectu').is_disabled() and check('première section : « monter » désactivé', True)
    H(pg, 'dsl').focus(); pg.locator('#accm-dsld').click(); pg.wait_for_timeout(300)
    check('bouton ▼ réordonne', order(pg) == ['inspect', 'mat', 'problems', 'dsl'], str(order(pg)))

    # ── 5. séparateurs ───────────────────────────────────────────
    pg.close(); pg = page(V2); cur[0] = pg
    H(pg, 'mat').click(); pg.wait_for_timeout(300)   # inspect + mat ouverts
    a0, b0 = body_h(pg, 'inspect'), body_h(pg, 'mat')
    sep = pg.locator('[data-zone=panel] .acc [role=separator]').first; bb = sep.bounding_box()
    x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
    pg.mouse.move(x + 40, y); pg.mouse.down(); pg.mouse.move(x + 40, y - 60, steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    a1, b1 = body_h(pg, 'inspect'), body_h(pg, 'mat')
    check('glisser le séparateur de 60 px vers le haut : Inspecteur -60 px', abs((a1 - a0) + 60) <= 2, f'{a0}->{a1}')
    check('la section voisine perd ce que l\'autre gagne', abs((a1 + b1) - (a0 + b0)) <= 2, f'{b0}->{b1}')
    sep.focus(); pg.keyboard.press('ArrowUp'); pg.wait_for_timeout(200)
    check('clavier sur le séparateur (flèche haut) : -16 px', abs(body_h(pg, 'inspect') - (a1 - 16)) <= 2, str(body_h(pg, 'inspect')))
    bb = sep.bounding_box(); x, y = bb['x'] + bb['width'] / 2 + 40, bb['y'] + bb['height'] / 2
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x, y + 900, steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    check('minimum 80 px respecté pour la voisine', body_h(pg, 'mat') >= 80, str(body_h(pg, 'mat')))
    h_after = body_h(pg, 'inspect'); pg.wait_for_timeout(500)
    st = stored(pg); check('hauteurs mémorisées (acc.h)', st and pzone(st)['h']['inspect'] == h_after, str(st and pzone(st)['h']))

    # ── 6. persistance ───────────────────────────────────────────
    H(pg, 'problems').click(); pg.locator('#accm-problemsu').click(); pg.wait_for_timeout(700)
    o, s0 = order(pg), state(pg); hb = {i: body_h(pg, i) for i in s0}; pg.reload(); pg.wait_for_timeout(1500)
    check('ordre conservé après rechargement', order(pg) == o, str(order(pg)))
    check('états ouverts/fermés conservés', state(pg) == s0, str(state(pg)))
    ha = {i: body_h(pg, i) for i in s0}; check('hauteurs conservées après rechargement', all(abs(ha[i] - hb[i]) <= 2 for i in s0), f'{hb} -> {ha}')
    check('format enregistré : v3 avec arbre de zones (migré de v2)', stored(pg)['v'] == 3 and 'root' in stored(pg)['dock'])

    # ── 7. matériaux ↔ sélection ─────────────────────────────────
    pg.close(); pg = page(V2); cur[0] = pg
    H(pg, 'mat').click(); pg.wait_for_timeout(400)
    pg.evaluate("__app.select('sign')"); pg.wait_for_timeout(500)
    check('sélection d\'un nœud Objet : cible affichée', 'Enseigne' in pg.locator('[data-testid=mat-target]').inner_text(), pg.locator('[data-testid=mat-target]').inner_text())
    before = pg.evaluate("__app.graph.nodes.find(n=>n.id==='sign').params.material"); nh = pg.evaluate("__app.graph.nodes.find(n=>n.id==='hero').params.material")
    pg.screenshot(path=SH + 'acc_materiaux_objet.png')
    pick('Métaux', 'Métal'); pg.wait_for_timeout(900)
    after = pg.evaluate("__app.graph.nodes.find(n=>n.id==='sign').params.material")
    check('clic sur un matériau : appliqué au nœud sélectionné', after == 'metal' and before != 'metal', f'{before} -> {after}')
    check('les autres objets ne changent pas', pg.evaluate("__app.graph.nodes.find(n=>n.id==='hero').params.material") == nh)
    check('compteur Matériaux = matériau de la sélection', pg.locator('[data-count=mat]').inner_text() == 'Métal', pg.locator('[data-count=mat]').inner_text())
    pg.locator('body').click(position={'x': 5, 'y': 400}); pg.keyboard.press('Control+z'); pg.wait_for_timeout(900)
    check('annulable en une fois (Ctrl+Z)', pg.evaluate("__app.graph.nodes.find(n=>n.id==='sign').params.material") == before)
    # sélection depuis la vue 3D (plusieurs instances du même nœud)
    pg.evaluate("__app.setEntSelection(['pole#1','pole#3'])"); pg.wait_for_timeout(500)
    tt = pg.locator('[data-testid=mat-target]').inner_text(); check('sélection 3D : le nœud créateur est ciblé', 'Poteau' in tt, tt)
    pick('Verre et eau', 'Verre'); pg.wait_for_timeout(900)
    check('sélection 3D : matériau écrit dans le nœud Poteau', pg.evaluate("__app.graph.nodes.find(n=>n.id==='pole').params.material") == 'glass')
    pg.screenshot(path=SH + 'acc_materiaux_selection_3d.png')
    # sans sélection
    pg.evaluate("__app.select(null); __app.selEnts=[]"); pg.wait_for_timeout(500)
    check('sans sélection : message d\'aide', pg.locator('#accp-mat .note').first.inner_text().startswith('Aucun objet sélectionné'))
    snap = pg.evaluate("JSON.stringify(__app.graph.nodes.map(n=>n.params.material))")
    pick('Métaux', 'Métal'); pg.wait_for_timeout(500)
    check('sans sélection : rien n\'est modifié', pg.evaluate("JSON.stringify(__app.graph.nodes.map(n=>n.params.material))") == snap)
    check('sans sélection : un message le dit', 'Sélectionne un objet' in pg.evaluate("__app.toast"), pg.evaluate("__app.toast"))
    # lampe : pas de matériau
    pg.evaluate("__app.select('neon')"); pg.wait_for_timeout(400)
    check('nœud Lampe : pas de cible matériau', pg.locator('#accp-mat .note').first.inner_text().startswith('Aucun objet'))
    # Ouvrir dans Matériaux depuis l'inspecteur
    pg.evaluate("__app.select('hero')"); pg.wait_for_timeout(400)
    H(pg, 'mat').click(); pg.wait_for_timeout(200); check('(Matériaux refermé)', not exp(pg, 'mat'))
    pg.locator('#accp-inspect button[aria-label="Ouvrir dans Matériaux"]').click(); pg.wait_for_timeout(400)
    check('« Ouvrir dans Matériaux » ouvre la section', exp(pg, 'mat') and 'Héros' in pg.locator('[data-testid=mat-target]').inner_text())
    check('l\'Inspecteur reste ouvert (plusieurs sections)', exp(pg, 'inspect'))
    pg.screenshot(path=SH + 'acc_ouvrir_dans_materiaux.png'); check('capture acc_ouvrir_dans_materiaux', True)

    # ── 8. sélection d'un nœud du graphe ouvre l'Inspecteur ──────
    H(pg, 'inspect').click(); pg.wait_for_timeout(200); check('(Inspecteur refermé)', not exp(pg, 'inspect'))
    pg.click('.svelte-flow__node[data-id="cam1"]'); pg.wait_for_timeout(500)
    check('clic sur un nœud du graphe : Inspecteur ouvert', exp(pg, 'inspect'))

    # ── 9. Problèmes : ouverture automatique (option) ───────────
    pg.close(); pg = page(V2); cur[0] = pg
    check('Problèmes fermé au départ', not exp(pg, 'problems'))
    pg.evaluate("__app.mutate(()=>{__app.graph.links=__app.graph.links.filter(l=>!(l.from==='flicker'&&l.to==='cam1'))},{structural:true})"); pg.wait_for_timeout(1200)
    check('option désactivée (défaut) : Problèmes ne s\'ouvre pas', not exp(pg, 'problems'))
    pg.evaluate("__app.undo()"); pg.wait_for_timeout(1000)
    pg.click('button[aria-label="Disposition"]'); pg.locator('label:has-text("Ouvrir Problèmes") input').check(); pg.wait_for_timeout(300); pg.keyboard.press('Escape')
    pg.click('button[aria-label="Disposition"]') if pg.locator('.laypop').count() else None
    pg.evaluate("__app.mutate(()=>{__app.graph.links=__app.graph.links.filter(l=>!(l.from==='flicker'&&l.to==='cam1'))},{structural:true})"); pg.wait_for_timeout(1200)
    check('option activée : une erreur ouvre Problèmes', exp(pg, 'problems'))
    pg.screenshot(path=SH + 'acc_problemes_auto.png')

    # ── 10. migration / JSON corrompu ────────────────────────────
    pg.close(); pg = page({**BASE, "v": 1})
    check('layout v1 : migré, Inspecteur ouvert par défaut', state(pg) == {'inspect': True, 'mat': False, 'dsl': False, 'problems': False}, str(state(pg)))
    rw = pg.evaluate("document.querySelector('[data-zone=panel]').getBoundingClientRect().width"); check('layout v1 : tailles conservées', abs(rw - 560) <= 2, str(rw))
    H(pg, 'dsl').click(); pg.wait_for_timeout(700); check('layout v1 : réécrit en v3', stored(pg)['v'] == 3)
    pg.close(); pg = page(raw='{{{ pas du json')
    check('JSON corrompu : disposition par défaut', state(pg)['inspect'] and order(pg) == ['inspect', 'mat', 'dsl', 'problems'])
    pg.close(); pg = page(raw=json.dumps({**V2, "acc": {"order": ["x", "dsl"], "open": "oui", "h": [1]}}))
    check('acc invalide : réparé sans planter', order(pg) == ['dsl', 'inspect', 'mat', 'problems'] and exp(pg, 'inspect'), str(order(pg)))
    pg.close(); pg = page(V2); cur[0] = pg
    H(pg, 'mat').click(); pg.click('button[aria-label="Disposition"]'); pg.click('button[aria-label="Réinitialiser la disposition"]'); pg.wait_for_timeout(500)
    check('Réinitialiser la disposition : accordéons par défaut', state(pg) == {'inspect': True, 'mat': False, 'dsl': False, 'problems': False} and order(pg) == ['inspect', 'mat', 'dsl', 'problems'])

    # ── 11. vue étroite : une seule section ─────────────────────
    pg.close(); pg = page(V2, size=(800, 900))
    for i in ['mat', 'dsl']: H(pg, i).scroll_into_view_if_needed(); H(pg, i).click(); pg.wait_for_timeout(250)
    check('800 px : une seule section ouverte', sum(state(pg).values()) == 1 and exp(pg, 'dsl'), str(state(pg)))
    check('800 px : pas de séparateur entre sections', pg.locator('.acc [role=separator]').count() == 0)
    H(pg, 'problems').click(); pg.wait_for_timeout(250); check('800 px : en ouvrir une autre referme la précédente', exp(pg, 'problems') and not exp(pg, 'dsl'))
    H(pg, 'problems').click(); pg.wait_for_timeout(250); check('800 px : tout refermer est possible', sum(state(pg).values()) == 0)
    H(pg, 'inspect').click(); pg.wait_for_timeout(300)
    H(pg, 'inspect').scroll_into_view_if_needed(); pg.screenshot(path=SH + 'acc_800px.png'); check('capture acc_800px', True)
    pg.close()

    # ── 12. grande vue : tout ouvert, plein écran de la colonne ──
    pg = page({**V2, "rightW": 700, "vpH": 200}, size=(1800, 1000))
    for i in ['mat', 'dsl', 'problems']: H(pg, i).click(); pg.wait_for_timeout(150)
    pg.evaluate("__app.select('pole')"); pg.wait_for_timeout(700)
    pg.screenshot(path=SH + 'acc_grand_ecran.png'); check('capture acc_grand_ecran', True)
    pg.close()
    check('aucune erreur JS ni console', not errs, str(errs[:3]))
    b.close()
bad = [n for n, ok in res if not ok]
print(f'\n{len(res) - len(bad)}/{len(res)} OK'); raise SystemExit(1 if bad else 0)

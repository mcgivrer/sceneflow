"""Disposition, séparateurs, panneau flottant et bouton Générer (lot 4). Usage : npm run build puis python3 tests/e2e/disposition.py"""
from playwright.sync_api import sync_playwright
from navigateur import lancer  # SwiftShader par défaut, GPU=1 pour la carte graphique (voir navigateur.py)
import json, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH=os.path.join(ROOT,'shots')+os.sep
res=[]
def check(n,ok,info=''):
    res.append((n,bool(ok))); print(('OK  ' if ok else 'KO  ')+n, info, flush=True)
with sync_playwright() as p:
    b = lancer(p)
    ctx=b.new_context(viewport={'width':1600,'height':960}); pg=ctx.new_page()
    logs=[]; pg.on('console',lambda m: logs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e: logs.append('PE '+str(e)))
    pg.goto('file://'+ROOT+'/dist/index.html?debug&demoms=3000'); pg.wait_for_timeout(1800)
    W=lambda ms=400: pg.wait_for_timeout(ms)
    # ---- 1. bouton Générer
    pg.fill('.ib .q','Une ruelle de nuit sous la pluie, 3 caisses rouges et un personnage, travelling'); W()
    g=pg.locator('button.gen').first
    n0=pg.evaluate("__app.graph.nodes.length"); title0=pg.evaluate("__app.graph.scenario")
    g.click(); W(250)
    check('bouton occupé: aria-busy', g.get_attribute('aria-busy')=='true')
    check('bouton désactivé (pas de double envoi)', g.is_disabled())
    check('nom accessible « Génération… » pendant l\'appel (bouton-icône)', g.get_attribute('aria-label')=='Génération…', str(g.get_attribute('aria-label')))
    check('animation de balayage active', pg.evaluate("getComputedStyle(document.querySelector('button.gen.busy'),'::after').animationName").endswith('sweep'))
    check('bouton Annuler visible', pg.locator('.ib button.cancel').count()==1)
    pg.screenshot(path=SH+'lay_generer_en_cours.png', clip={'x':900,'y':760,'width':700,'height':200}) if False else pg.screenshot(path=SH+'lay_generer_en_cours.png')
    pg.click('.ib button.cancel'); W(300)
    check('annulation : retour à l\'état normal', g.get_attribute('aria-busy')=='false' and not g.is_disabled() and g.get_attribute('aria-label')=='Générer')
    check('annulation : graphe non modifié', pg.evaluate("__app.graph.nodes.length")==n0 and pg.evaluate("__app.graph.scenario")==title0)
    check('message d\'annulation lisible', 'annulée' in pg.locator('.ib .sr').inner_text())
    # Échap annule aussi
    g.click(); W(200); pg.keyboard.press('Escape'); W(300)
    check('Échap annule', g.get_attribute('aria-busy')=='false' and 'annulée' in pg.locator('.ib .sr').inner_text())
    # succès (durée minimale ~800 ms)
    import time; t0=time.time(); g.click(); pg.wait_for_function("document.querySelector('button.gen').getAttribute('aria-busy')==='false'", timeout=15000); dt=time.time()-t0
    check('succès après durée minimale démo (3 s via ?demoms)', dt>=2.7, f'{dt:.2f}s'); W(500)
    check('graphe remplacé après succès', pg.evaluate("__app.graph.scenario")!=title0 or pg.evaluate("__app.graph.nodes.length")!=n0)
    # retouche : même traitement
    r=pg.locator('button.gen').nth(1); r.click(); W(250)
    check('retouche : état occupé', r.get_attribute('aria-busy')=='true' and r.get_attribute('aria-label')=='Retouche…')
    pg.wait_for_function("document.querySelectorAll('button.gen')[1].getAttribute('aria-busy')==='false'", timeout=15000)
    # reduced motion
    pg2=ctx.new_page(); pg2.emulate_media(reduced_motion='reduce'); pg2.goto('file://'+ROOT+'/dist/index.html?debug&demoms=3000'); pg2.wait_for_timeout(1500)
    pg2.fill('.ib .q','une ruelle de nuit'); pg2.locator('button.gen').first.click(); pg2.wait_for_timeout(250)
    check('prefers-reduced-motion : pas d\'animation', pg2.evaluate("getComputedStyle(document.querySelector('button.gen.busy'),'::after').animationName")=='none')
    pg2.close()
    pg.evaluate("__app.resetExample()"); W(600)
    # ---- aide « ? » et saisie une ligne
    g.click(); 
    pg.wait_for_function("document.querySelector('button.gen').getAttribute('aria-busy')==='false'", timeout=15000)
    pg.evaluate("__app.resetExample()"); W(400)
    pg.fill('.ib .q','passe en plein jour'); pg.press('.ib .q','Enter'); W(300)
    check('Entrée lance la génération', pg.locator('.ib button.gen').first.get_attribute('aria-busy')=='true')
    pg.keyboard.press('Escape'); W(400)
    check('Échap annule (focus dans la zone)', pg.locator('.ib button.gen').first.get_attribute('aria-busy')=='false')
    check('zone de saisie sur une seule ligne dans le header', pg.evaluate("(()=>{const q=document.querySelector('.ib .q');return q.tagName==='INPUT'&&q.closest('header')!==null&&q.getBoundingClientRect().height<=48})()"))
    check('onglet Intention supprimé du panneau', pg.locator('nav button:has-text("Intention")').count()==0)
    pg.click('button.help'); W(300)
    check('popup d\'aide ouverte (role=dialog, aria-modal)', pg.locator('[role=dialog][aria-modal=true]').count()==1)
    pg.screenshot(path=SH+'lay_aide_popup.png')
    for _ in range(12): pg.keyboard.press('Tab')
    check('focus piégé dans la popup', pg.evaluate("!!document.activeElement.closest('[role=dialog]')"))
    pg.keyboard.press('Escape'); W(300); check('Échap ferme l\'aide', pg.locator('[role=dialog]').count()==0)
    check('focus rendu au bouton ?', pg.evaluate("document.activeElement.classList.contains('help')"))
    pg.click('button.help'); W(200); pg.mouse.click(10,500); W(300); check('clic extérieur ferme l\'aide', pg.locator('[role=dialog]').count()==0)
    pg.click('button.help'); W(200); pg.locator('[role=dialog] .mini').first.click(); W(300)
    check('exemple de l\'aide copié dans la zone', len(pg.input_value('.ib .q'))>20)
    pg.click('button[aria-label="Historique"]'); W(300); pg.screenshot(path=SH+'lay_historique.png'); check('historique listé', pg.locator('.hp .mini').count()>=1); pg.click('button[aria-label="Historique"]')

    # ---- 2. séparateurs
    pg.screenshot(path=SH+'lay_defaut.png')
    rw=lambda: pg.evaluate("document.querySelector('[data-zone=vp]').getBoundingClientRect().width")
    sp=pg.locator('.dockarea .split.h > .sp .spl').nth(1); bx=sp.bounding_box(); w0=rw()
    pg.mouse.move(bx['x']+bx['width']/2,bx['y']+bx['height']/2); pg.mouse.down(); pg.mouse.move(bx['x']-120,bx['y']+60,steps=6); pg.mouse.up(); W(400)
    check('glisser le séparateur droit élargit la colonne', rw()>w0+100, f'{w0:.0f} -> {rw():.0f}')
    th=lambda: pg.evaluate("document.querySelector('[data-zone=tl]').getBoundingClientRect().height")
    sp3=pg.locator('.dockarea > .split.v > .sp .spl').first; b3=sp3.bounding_box(); h0=th()
    pg.mouse.move(b3['x']+b3['width']/2,b3['y']+b3['height']/2); pg.mouse.down(); pg.mouse.move(b3['x']+10,b3['y']-90,steps=6); pg.mouse.up(); W(300)
    check('glisser le séparateur de la timeline', th()>h0+70, f'{h0:.0f} -> {th():.0f}')
    vh=lambda: pg.evaluate("document.querySelector('[data-zone=vp]').getBoundingClientRect().height")
    b4=pg.locator('.dockarea .split.h .split.v > .sp .spl').first.bounding_box(); v0=vh()
    pg.mouse.move(b4['x']+b4['width']/2,b4['y']+b4['height']/2); pg.mouse.down(); pg.mouse.move(b4['x']+10,b4['y']+80,steps=6); pg.mouse.up(); W(300)
    check('séparateur vue 3D / panneaux', vh()>v0+60, f'{v0:.0f} -> {vh():.0f}')
    pw=lambda: pg.evaluate("document.querySelector('[data-zone=pal]').getBoundingClientRect().width")
    b1=pg.locator('.dockarea .split.h > .sp .spl').first.bounding_box(); p0=pw()
    pg.mouse.move(b1['x']+b1['width']/2,b1['y']+b1['height']/2); pg.mouse.down(); pg.mouse.move(b1['x']+60,b1['y']+10,steps=5); pg.mouse.up(); W(300)
    check('séparateur palette', pw()>p0+40, f'{p0:.0f} -> {pw():.0f}')
    cv=lambda: pg.evaluate("(()=>{const c=document.querySelector('.cv canvas').getBoundingClientRect();return [Math.round(c.width),Math.round(c.height),document.querySelector('.cv canvas').width]})()")
    check('canvas 3D suit la taille du viewport', abs(cv()[0]-pg.evaluate("document.querySelector('.cv').clientWidth"))<2, str(cv()))
    pg.screenshot(path=SH+'lay_separateurs_deplaces.png')
    # clavier
    s2=pg.locator('.dockarea .split.h > .sp .spl').nth(1); s2.focus(); w1=rw(); pg.keyboard.press('ArrowLeft'); W(200); check('clavier : flèche gauche agrandit', rw()>=w1+15, f'{w1:.0f}->{rw():.0f}')
    pg.keyboard.press('Shift+ArrowRight'); W(200); check('clavier : Maj+flèche pas large', rw()<=w1-40, f'{rw():.0f}')
    # persistance
    W(500); saved=pg.evaluate("JSON.parse(localStorage.getItem('sceneflow.layout.v3'))"); check('disposition enregistrée (format v3, arbre de zones)', saved and saved['v']==3 and 'root' in saved['dock'], json.dumps(saved)[:120])
    wsave=rw(); pg.reload(); pg.wait_for_timeout(1800); check('disposition relue après rechargement', abs(rw()-wsave)<2, f'{wsave:.0f} vs {rw():.0f}')
    # double-clic = défaut
    sp=pg.locator('.dockarea .split.h > .sp .spl').nth(1); sp.dblclick(); W(300); gw=pg.evaluate("document.querySelector('[data-zone=graph]').getBoundingClientRect().width"); check('double-clic : parts égales des deux zones voisines', abs(rw()-gw)<4, f'{rw():.0f} vs {gw:.0f}')
    # JSON corrompu
    pg.evaluate("localStorage.setItem('sceneflow.layout.v3','{oups')"); pg.reload(); pg.wait_for_timeout(1500); check('stockage corrompu : défaut sans erreur', abs(rw()-430)<2)
    # réinitialiser
    b3=pg.locator('.dockarea > .split.v > .sp .spl').first.bounding_box(); pg.mouse.move(b3['x']+20,b3['y']+4); pg.mouse.down(); pg.mouse.move(b3['x']+20,b3['y']-100,steps=4); pg.mouse.up(); W(300)
    pg.click('button[aria-label="Disposition"]'); W(200); pg.screenshot(path=SH+'lay_menu_disposition.png')
    pg.click('button[aria-label="Réinitialiser la disposition"]'); W(400); check('réinitialiser la disposition', abs(th()-210)<2, f'{th():.0f}')
    # repli
    pg.locator('.laypop label:has-text("Timeline") input').uncheck(); W(300); check('repli de la timeline', pg.locator('[data-zone=tl]').count()==0)
    pg.locator('.laypop label:has-text("Timeline") input').check(); pg.click('button[aria-label="Disposition"]'); W(300)
    # ---- 3. panneau flottant
    ncv=pg.evaluate("document.querySelectorAll('.cv canvas').length")
    pg.evaluate("__app.t=6; __app.select(null); __app.gizmoMode='move'"); W(400)
    # à la largeur par défaut (430 px) « Détacher » est replié dans le menu « … » de la barre de la vue 3D
    if pg.locator('.vhost[data-view=vp] .bar button[aria-label="Détacher"]').count(): pg.click('.vhost[data-view=vp] .bar button[aria-label="Détacher"]')
    else: pg.click('.vhost[data-view=vp] .bar button[aria-label="Plus"]'); W(200); pg.click('#ctxmenu [role=menuitem]:has-text("Détacher")')
    W(800)
    check('vue 3D flottante', pg.locator('[data-float=vp]').count()==1)
    r=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().toJSON()"); print(r)
    check('un seul canvas / contexte WebGL', pg.evaluate("document.querySelectorAll('.cv canvas').length")==ncv==1)
    check('contexte non perdu', not pg.evaluate("__stage.renderer.getContext().isContextLost()"))
    pg.screenshot(path=SH+'lay_panneau_flottant.png')
    # déplacement par l'entête
    fb=pg.locator('.fbar').bounding_box(); pg.mouse.move(fb['x']+80,fb['y']+14); pg.mouse.down(); pg.mouse.move(fb['x']-120,fb['y']-100,steps=6); pg.mouse.up(); W(300)
    r2=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().toJSON()")
    check('déplacement par l\'entête', r2['x']<r['x']-100 and r2['y']<r['y']-80, f"{r['x']:.0f},{r['y']:.0f} -> {r2['x']:.0f},{r2['y']:.0f}")
    # hors écran impossible
    fb=pg.locator('.fbar').bounding_box(); pg.mouse.move(fb['x']+80,fb['y']+14); pg.mouse.down(); pg.mouse.move(-500,-500,steps=6); pg.mouse.up(); W(300)
    r3=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().toJSON()"); check('reste dans l\'écran', r3['x']>=0 and r3['y']>=0, f"{r3['x']},{r3['y']}")
    # redimensionnement par le coin se
    e=pg.locator('.edge.e-se').bounding_box(); pg.mouse.move(e['x']+9,e['y']+9); pg.mouse.down(); pg.mouse.move(e['x']+200,e['y']+120,steps=6); pg.mouse.up(); W(500)
    r4=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().toJSON()")
    check('redimensionnement par le coin', r4['width']>r3['width']+150 and r4['height']>r3['height']+80, f"{r3['width']:.0f}x{r3['height']:.0f} -> {r4['width']:.0f}x{r4['height']:.0f}")
    check('canvas suit le panneau', abs(pg.evaluate("document.querySelector('.cv').clientWidth")-r4['width'])<6)
    # clavier
    pg.locator('.fbar').focus(); pg.keyboard.press('Shift+ArrowRight'); W(200); r5=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().x"); check('flèches déplacent le panneau', r5>r4['x']+50 or r4['x']+r4['width']+64>1600)
    # sélection + gizmo dans le panneau flottant
    sx=pg.evaluate("__stage.screenOf('hero')"); cb=pg.evaluate("document.querySelector('.cv canvas').getBoundingClientRect().toJSON()")
    pg.mouse.click(cb['x']+sx['x'],cb['y']+sx['y']+8); W(600)
    check('sélection au clic dans le panneau flottant', pg.evaluate("[...__app.selEnts]")==['hero'], str(pg.evaluate("[...__app.selEnts]")))
    h=pg.evaluate("__stage.gizmoScreen('tx')"); p0=pg.evaluate("JSON.stringify(__app.graph.nodes.find(n=>n.id==='hero').params.pos)")
    pg.mouse.move(cb['x']+h['x'],cb['y']+h['y']); W(150); pg.mouse.down(); pg.mouse.move(cb['x']+h['x']+40,cb['y']+h['y'],steps=5); pg.mouse.up(); W(900)
    check('gizmo fonctionne dans le panneau flottant', pg.evaluate("JSON.stringify(__app.graph.nodes.find(n=>n.id==='hero').params.pos)")!=p0)
    pg.keyboard.press('Control+z'); W(600)
    pg.mouse.move(cb['x']+cb['width']/2,cb['y']+cb['height']/2); pg.mouse.down(button='right'); pg.mouse.move(cb['x']+cb['width']/2+60,cb['y']+cb['height']/2-20,steps=5); pg.mouse.up(button='right'); W(300)
    check('caméra d\'édition fonctionne dans le panneau', pg.evaluate("__app.viewMode")=='edit')
    pg.screenshot(path=SH+'lay_panneau_flottant_selection.png')
    # plein écran
    pg.click('button[aria-label="Plein écran"]'); W(700)
    rf=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().toJSON()"); check('plein écran', rf['width']>=1599 and rf['height']>=959, f"{rf['width']}x{rf['height']}")
    pg.screenshot(path=SH+'lay_panneau_plein_ecran.png')
    pg.click('button[aria-label="Plein écran"]'); W(400)
    # mémorisation + rechargement
    W(500); rsv=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().toJSON()"); pg.reload(); pg.wait_for_timeout(2000)
    ra=pg.evaluate("document.querySelector('[data-float=vp]')?.getBoundingClientRect().toJSON()")
    check('flottant mémorisé après rechargement (position/taille)', ra and abs(ra['x']-rsv['x'])<2 and abs(ra['width']-rsv['width'])<2, str(ra and [round(ra['x']),round(ra['width'])]))
    # fenêtre réduite : reste à l'écran
    pg.set_viewport_size({'width':1100,'height':700}); W(800)
    rb=pg.evaluate("document.querySelector('[data-float=vp]').getBoundingClientRect().toJSON()"); check('fenêtre réduite : panneau reste visible', rb['x']+rb['width']<=1101 and rb['y']+rb['height']<=701 and rb['x']>=0, f"{rb['x']:.0f},{rb['y']:.0f} {rb['width']:.0f}x{rb['height']:.0f}")
    pg.set_viewport_size({'width':1600,'height':960}); W(500)
    pg.click('button[aria-label="Rattacher"]'); W(800)
    check('rattacher remet la vue dans la colonne', pg.locator('[data-float=vp]').count()==0 and pg.evaluate("document.querySelectorAll('.cv canvas').length")==1)
    check('contexte WebGL non perdu / non dupliqué', not pg.evaluate("__stage.renderer.getContext().isContextLost()"))
    pg.screenshot(path=SH+'lay_rattache.png')
    print('erreurs console:', [l for l in logs if 'GL Driver' not in l][:5])
    ko=[x[0] for x in res if not x[1]]; print('RESULT', len(res)-len(ko),'/',len(res),'KO:',ko)

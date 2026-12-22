"""Lancement commun de Chrome pour les scripts e2e.

Par défaut : rendu logiciel (SwiftShader ou llvmpipe selon la machine), comme avant.
`GPU=1`     : carte graphique réelle (pas de SwiftShader) ; le script ÉCHOUE si le rendu WebGL est logiciel
              (SwiftShader, llvmpipe, softpipe…), pour ne jamais prendre un rendu logiciel pour une mesure GPU.
`CHROME=<chemin>` : navigateur à utiliser (sinon : Chrome installé, cherché sous Windows, WSL, Linux et macOS).

Usage dans un script : `from navigateur import lancer` puis `b = lancer(p)` avec `p` de `sync_playwright()`.
Le `renderer` WebGL est affiché au lancement."""
import os, re, shutil, sys

GPU = os.environ.get('GPU', '').strip().lower() not in ('', '0', 'false', 'non')
LOGICIEL = re.compile(r'swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic', re.I)


def sous_wsl():
    if sys.platform != 'linux': return False
    if os.environ.get('WSL_DISTRO_NAME') or os.environ.get('WSL_INTEROP'): return True
    try: return 'microsoft' in open('/proc/version', encoding='utf8', errors='ignore').read().lower()
    except OSError: return False


def trouver_chrome():
    """Chemin du navigateur, ou None (Playwright prendra alors `channel='chrome'`)."""
    c = os.environ.get('CHROME')
    if c: return c
    cands = []
    if sys.platform == 'win32':
        for base in (os.environ.get('PROGRAMFILES'), os.environ.get('PROGRAMFILES(X86)'), os.environ.get('LOCALAPPDATA')):
            if base: cands.append(os.path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    elif sys.platform == 'darwin':
        cands.append('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    else:
        for n in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'):
            w = shutil.which(n)
            if w: cands.append(w)
    for c in cands:
        if c and os.path.exists(c): return c
    return None


def arguments():
    a = ['--ignore-gpu-blocklist']
    if sys.platform != 'win32': a.append('--no-sandbox')
    if not GPU:
        a += ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    elif sous_wsl():
        a += ['--use-angle=gl-egl']  # Mesa d3d12 (WSLg) ; sous Windows natif, ANGLE choisit D3D11 seul
    return a


def lancer(p):
    """Lance Chrome (SwiftShader par défaut, GPU réel avec GPU=1) et vérifie le rendu WebGL. Renvoie le navigateur."""
    if sous_wsl():  # WSLg : le WebGL headless se bloque si DISPLAY ou WAYLAND_DISPLAY sont définis
        os.environ.pop('DISPLAY', None); os.environ.pop('WAYLAND_DISPLAY', None)
        if GPU:
            os.environ.setdefault('GALLIUM_DRIVER', 'd3d12')
            if os.path.isdir('/usr/lib/wsl/lib') and '/usr/lib/wsl/lib' not in os.environ.get('LD_LIBRARY_PATH', ''):
                os.environ['LD_LIBRARY_PATH'] = '/usr/lib/wsl/lib:' + os.environ.get('LD_LIBRARY_PATH', '')
    chemin = trouver_chrome()
    opts = {'args': arguments()}
    if chemin: opts['executable_path'] = chemin
    else: opts['channel'] = 'chrome'
    b = p.chromium.launch(**opts)
    r = renderer(b)
    print(f"navigateur : {chemin or 'channel=chrome'} · mode : {'GPU' if GPU else 'logiciel'} · renderer : {r}", flush=True)
    if GPU and (not r or LOGICIEL.search(r)):
        b.close()
        sys.exit(f"ÉCHEC : GPU=1 mais le rendu WebGL est logiciel ({r or 'WebGL indisponible'}). Vérifier le pilote, CHROME=<chemin>, ou lancer sans GPU=1.")
    return b


def renderer(b):
    ctx = b.new_context(); pg = ctx.new_page()
    try:
        return pg.evaluate("""() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return '';
          const e = gl.getExtension('WEBGL_debug_renderer_info'); return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); }""")
    finally:
        ctx.close()

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { MenuItem } from '../lib/nodemenu';
  import Icon from './Icon.svelte';

  let { items, x, y, onpick, onclose, label = 'Menu contextuel' }: { items: MenuItem[]; x: number; y: number; onpick: (id: string) => void; onclose: () => void; label?: string } = $props();
  let root: HTMLDivElement;
  let pos = $state({ left: 0, top: 0, maxH: 600 });
  let sub = $state<string | null>(null);       // sous-menu ouvert
  let sp = $state({ left: 0, top: 0 });        // position fixe du sous-menu (hors du défilement du menu parent)

  /** Position bornée dans la fenêtre : retourne vers la gauche / le haut si ça déborde, défile si trop haut. */
  function place() {
    if (!root) return;
    const m = 8, W = window.innerWidth, H = window.innerHeight, r = root.getBoundingClientRect();
    const maxH = H - 2 * m;
    const h = Math.min(r.height, maxH);
    let left = x, top = y;
    if (left + r.width > W - m) left = Math.max(m, x - r.width);
    if (top + h > H - m) top = Math.max(m, y - h);
    pos = { left, top, maxH };
  }
  function placeSub() {
    const a = sub ? root?.querySelector<HTMLElement>('[data-act="' + sub + '"]') : null, s = root?.querySelector<HTMLElement>('[data-sub]');
    if (!a || !s) return;
    const m = 8, W = window.innerWidth, H = window.innerHeight, ar = a.getBoundingClientRect(), sr = s.getBoundingClientRect();
    let left = ar.right - 4; if (left + sr.width > W - m) left = Math.max(m, ar.left - sr.width + 4);
    sp = { left, top: Math.max(m, Math.min(ar.top - 4, H - sr.height - m)) };
  }
  $effect(() => { void sub; tick().then(placeSub); });
  onMount(() => {
    document.body.appendChild(root);               // hors du panneau du graphe (son filtre de flou ferait de lui le repère du position: fixed)
    place();
    const prev = document.activeElement as HTMLElement | null;
    focusFirst(root);
    const out = (e: Event) => { if (!root.contains(e.target as Node)) onclose(); };
    const wheel = (e: WheelEvent) => { if (!root.contains(e.target as Node)) onclose(); };
    const blur = () => onclose();
    window.addEventListener('pointerdown', out, true);
    window.addEventListener('wheel', wheel, { capture: true, passive: true });
    window.addEventListener('blur', blur); window.addEventListener('resize', blur);
    return () => {
      window.removeEventListener('pointerdown', out, true); window.removeEventListener('wheel', wheel, true);
      window.removeEventListener('blur', blur); window.removeEventListener('resize', blur);
      root.remove();
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
    };
  });
  $effect(() => { void items; void x; void y; tick().then(place); });

  const btns = (menu: Element) => Array.from(menu.children).filter((c): c is HTMLButtonElement => c instanceof HTMLButtonElement);
  function focusFirst(menu: Element) { btns(menu)[0]?.focus({ preventScroll: true }); }

  function activate(it: MenuItem, e?: MouseEvent) {
    // à la souris, le survol a déjà ouvert le sous-menu : le clic ne doit pas le refermer
    if (it.children) { sub = sub === it.id && (e as PointerEvent | undefined)?.pointerType !== 'mouse' ? null : it.id; return; }
    if (!it.enabled) return;
    onpick(it.id);
  }
  function key(e: KeyboardEvent) {
    const t = e.target as HTMLElement, menu = t.closest('[role="menu"]');
    if (!menu) return;
    const list = btns(menu), i = list.indexOf(t as HTMLButtonElement);
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') { stop(); onclose(); }
    else if (e.key === 'ArrowDown') { stop(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { stop(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === 'Home') { stop(); list[0]?.focus(); }
    else if (e.key === 'End') { stop(); list[list.length - 1]?.focus(); }
    else if (e.key === 'ArrowRight' && t.getAttribute('aria-haspopup')) { stop(); sub = t.dataset.act ?? null; tick().then(() => { const s = root.querySelector('[data-sub="' + t.dataset.act + '"]'); if (s) focusFirst(s); }); }
    else if (e.key === 'ArrowLeft' && menu.hasAttribute('data-sub')) { stop(); const id = menu.getAttribute('data-sub'); sub = null; (root.querySelector('[data-act="' + id + '"]') as HTMLElement | null)?.focus(); }
    else if (e.key === 'Tab') { stop(); onclose(); }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div id="ctxmenu" class="cm" role="menu" tabindex="-1" aria-label={label} bind:this={root} onkeydown={key} oncontextmenu={(e) => e.preventDefault()}
  style="left:{pos.left}px;top:{pos.top}px;max-height:{pos.maxH}px">
  {#each items as it (it.id)}
    {#if it.sep}<div class="sep" role="separator"></div>
    {:else}
      <button role="menuitem" class="mi" data-act={it.id} tabindex="-1" aria-disabled={!it.enabled && !it.children} aria-haspopup={it.children ? 'menu' : undefined} aria-expanded={it.children ? sub === it.id : undefined}
        class:off={!it.enabled && !it.children} title={it.reason ?? ''} onclick={(e) => activate(it, e)}
        onpointerenter={(e) => { if (e.pointerType === 'mouse') sub = it.children ? it.id : null; }}>
        <span class="lead">{#if it.icon}<Icon name={it.icon} size={16} />{:else if items.some((x) => x.icon)}<span class="ph"></span>{/if}<span class="lb">{it.label}</span></span>
        {#if it.children}<span class="ar" aria-hidden="true">▸</span>{:else if it.shortcut}<span class="sc">{it.shortcut}</span>{/if}
      </button>
      {#if it.children && sub === it.id}
        <div class="cm sub" style="left:{sp.left}px;top:{sp.top}px" role="menu" aria-label={it.label} data-sub={it.id}>
          {#each it.children as c (c.id)}
            {#if c.children}
              <div class="grp" role="presentation">{c.label}</div>
              {#each c.children as k (k.id)}
                <button role="menuitem" class="mi" data-act={k.id} tabindex="-1" aria-disabled={!k.enabled} class:off={!k.enabled} title={k.reason ?? ''} onclick={() => activate(k)}><span class="lead">{#if k.icon}<Icon name={k.icon} size={16} />{:else if c.children.some((x) => x.icon)}<span class="ph"></span>{/if}<span class="lb">{k.label}</span></span></button>
              {/each}
            {:else}
              <button role="menuitem" class="mi" data-act={c.id} tabindex="-1" aria-disabled={!c.enabled} class:off={!c.enabled} title={c.reason ?? ''} onclick={() => activate(c)}><span class="lead">{#if c.icon}<Icon name={c.icon} size={16} />{:else if it.children.some((x) => x.icon)}<span class="ph"></span>{/if}<span class="lb">{c.label}</span></span></button>
            {/if}
          {/each}
        </div>
      {/if}
    {/if}
  {/each}
</div>

<style>
  .cm { position: fixed; z-index: 1000; min-width: 210px; padding: 4px; overflow-y: auto; overflow-x: visible; display: flex; flex-direction: column; background: rgba(9, 15, 22, .97); border: 1px solid var(--line); box-shadow: 0 8px 28px rgba(0, 0, 0, .6); font-size: 13px; }
  .mi { display: flex; align-items: center; justify-content: space-between; gap: 18px; text-align: left; background: transparent; border: 1px solid transparent; min-height: 32px; width: 100%; padding: 4px 10px; }
  .mi:hover:not(.off), .mi:focus-visible { background: rgba(94, 230, 208, .12); border-color: var(--accent); color: #fff; outline: none; }
  .mi.off { opacity: .42; cursor: not-allowed; }
  .lead { display: inline-flex; align-items: center; gap: 10px; min-width: 0; } .ph { width: 16px; flex: none; } .lead :global(.ico) { color: var(--accent); }
  .sc { color: var(--muted); font-size: 11px; }
  .ar { color: var(--accent); }
  .sep { height: 1px; background: var(--line2); margin: 4px 2px; }
  .grp { font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); padding: 6px 10px 2px; }
  .sub { max-height: calc(100vh - 16px); }
  @media (pointer: coarse) {
    .mi { min-height: 44px; font-size: 15px; }
    .sc { display: none; }
    .cm { min-width: 240px; }
    .sub { position: static !important; margin: 0 0 0 12px; border: 0; box-shadow: none; background: transparent; min-width: 0; }
  }
</style>

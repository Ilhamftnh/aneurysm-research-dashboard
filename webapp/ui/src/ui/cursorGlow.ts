/* Cursor glow: the panel under the pointer lights up where the cursor is.
 *
 * One listener for the whole document, not one per panel. pointermove fires
 * as fast as the display refreshes, so the handler only records coordinates
 * and every DOM write happens once per frame inside a rAF. Setting custom
 * properties straight from the event handler is the usual way this pattern
 * ends up costing a page its scroll performance.
 *
 * The light is painted as a background-image on the panel itself (see the
 * cursor glow block in ui.css). That layer sits above the panel's own
 * background colour and below all of its content, so nothing drawn on top
 * is ever tinted — scan slices, charts and the anatomy illustration
 * included. That rules out the whole class of "the decoration recoloured
 * the data" bug, which on a page of medical imagery is not a cosmetic
 * concern. It is also why the glow is not a pseudo-element: putting one
 * behind the content would mean adding position and isolation to every
 * panel in the application, and getting that wrong moves things.
 *
 * closest() returns the innermost match, so a card inside a section lights
 * the card rather than both.
 *
 * Off entirely for a coarse pointer — there is no cursor to follow on a
 * touch screen and a sticky :hover would strand one panel lit — and for
 * anyone who has asked for reduced motion.
 */

/* Panels that take the light. Surfaces with a background of their own, big
   enough for a 200px light to read on. Deliberately not .section: those are
   transparent, so the gradient would float free of any panel edge. */
const PANELS = [
  '.card',
  '.note',
  '.disclosure',
  '.evidence-card',
  /* .ro-k is deliberately absent: the two big result cards do a whole-card
     reveal of their own in research-overview.css, and running a cursor
     light over that was two effects arguing. */
  '.ro-next-card',
  '.ro-headline li',
  '.ro-why-grid article',
  '.ro-cmp',
  '.mc-kpis li',
].join(',');

export function startCursorGlow(): () => void {
  const fine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? true;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (!fine || calm) return () => { /* nothing was started */ };

  let lit: HTMLElement | null = null;
  let next: HTMLElement | null = null;
  let x = 0;
  let y = 0;
  let raf = 0;

  const clear = (el: HTMLElement | null) => {
    if (!el) return;
    el.removeAttribute('data-lit');
    el.style.removeProperty('--gx');
    el.style.removeProperty('--gy');
  };

  const paint = () => {
    raf = 0;
    if (next !== lit) {
      clear(lit);
      lit = next;
      lit?.setAttribute('data-lit', '');
    }
    if (!lit) return;
    const box = lit.getBoundingClientRect();
    lit.style.setProperty('--gx', `${(x - box.left).toFixed(1)}px`);
    lit.style.setProperty('--gy', `${(y - box.top).toFixed(1)}px`);
  };

  const wake = () => { if (!raf) raf = requestAnimationFrame(paint); };

  const onMove = (event: PointerEvent) => {
    const target = event.target as Element | null;
    next = (target?.closest?.(PANELS) as HTMLElement | null) ?? null;
    x = event.clientX;
    y = event.clientY;
    wake();
  };

  /* The pointer leaving the window, and the window losing focus, both strand
     the last panel lit otherwise. */
  const onOut = () => { next = null; wake(); };

  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onOut, { passive: true });
  window.addEventListener('blur', onOut);

  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerleave', onOut);
    window.removeEventListener('blur', onOut);
    clear(lit);
    lit = null;
  };
}

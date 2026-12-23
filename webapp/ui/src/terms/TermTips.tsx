import { useEffect, useRef, useState, type ReactNode } from 'react';
import { findTerms, termById, type Term } from './terms';

/* Definitions on hover, for every page at once.
 *
 * Two parts. The first use of each defined word in a block is given a dotted
 * underline with the CSS Highlight API, which paints text without touching
 * the page's own elements. Then one listener looks at the word under the
 * pointer and shows its definition. A label that is not plain text (a tile,
 * a chart heading) can name its term with data-term, and <T> makes a word
 * reachable by keyboard.
 */
const BLOCK = 'section,figure,.card,li,tr,table,details,header,aside,dl,p';
const SKIP = 'script,style,code,.rail,.mobile-bar,.tip,[data-no-terms],select,option,canvas';

type Tip = { term: Term; x: number; y: number; below: boolean };
type Caret = { node: Node; offset: number };

function caretAt(x: number, y: number): Caret | null {
  const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  if (d.caretPositionFromPoint) { const p = d.caretPositionFromPoint(x, y); return p && { node: p.offsetNode, offset: p.offset }; }
  const r = document.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

function wordAt(x: number, y: number, target: Element): { term: Term; box: DOMRect } | null {
  const named = target.closest<HTMLElement>('[data-term]');
  if (named) { const term = termById.get(named.dataset.term!); if (term) return { term, box: named.getBoundingClientRect() }; }
  if (target.closest(SKIP)) return null;
  const c = caretAt(x, y);
  if (!c || c.node.nodeType !== Node.TEXT_NODE) return null;
  for (const hit of findTerms(c.node.textContent ?? '')) {
    if (c.offset < hit.from || c.offset > hit.to) continue;
    const range = document.createRange();
    range.setStart(c.node, hit.from); range.setEnd(c.node, hit.to);
    for (const box of range.getClientRects())
      if (x >= box.left - 2 && x <= box.right + 2 && y >= box.top - 2 && y <= box.bottom + 2) return { term: hit.term, box };
  }
  return null;
}

function underline() {
  const css = CSS as unknown as { highlights?: Map<string, unknown> };
  const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  const main = document.getElementById('main');
  if (!css.highlights || !H || !main) return;
  const seen = new WeakMap<Element, Set<string>>(), ranges: Range[] = [];
  const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const host = n.parentElement;
    if (!host || (n.textContent ?? '').trim().length < 2 || host.closest(SKIP) || host.closest('h1,h2,h3,h4,a,summary,button,.btn,.vh,label,.next')) continue;
    const block = host.closest(BLOCK) ?? main;
    const used = seen.get(block) ?? new Set<string>(); seen.set(block, used);
    for (const hit of findTerms(n.textContent!)) {
      if (used.has(hit.term.id)) continue;
      used.add(hit.term.id);
      const r = document.createRange(); r.setStart(n, hit.from); r.setEnd(n, hit.to); ranges.push(r);
    }
  }
  css.highlights.set('term', new H(...ranges));
}

export function TermTips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const now = useRef<string | null>(null);

  useEffect(() => {
    let wait = 0, close = 0;
    const show = (term: Term, box: DOMRect) => {
      clearTimeout(close);
      const key = term.id + Math.round(box.left) + Math.round(box.top);
      if (now.current === key) return;
      now.current = key; clearTimeout(wait);
      wait = window.setTimeout(() => {
        const below = box.top < 230;
        setTip({ term, below, x: Math.max(172, Math.min(innerWidth - 172, box.left + Math.min(box.width, 240) / 2)), y: below ? box.bottom + 10 : box.top - 10 });
      }, 110);
    };
    const hide = () => { clearTimeout(wait); now.current = null; clearTimeout(close); close = window.setTimeout(() => setTip(null), 90); };
    let queued = false;
    const move = (e: PointerEvent) => {
      if (queued || e.pointerType === 'touch' || e.buttons) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const hit = e.target instanceof Element && wordAt(e.clientX, e.clientY, e.target);
        hit ? show(hit.term, hit.box) : hide();
      });
    };
    const tap = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      const hit = e.target instanceof Element && !e.target.closest('a,button,input,label') && wordAt(e.clientX, e.clientY, e.target);
      hit ? show(hit.term, hit.box) : hide();
    };
    const focus = (e: FocusEvent) => {
      const el = (e.target as Element).closest?.<HTMLElement>('.t[data-term]');
      const term = el && termById.get(el.dataset.term!);
      if (el && term) show(term, el.getBoundingClientRect());
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerup', tap);
    document.addEventListener('focusin', focus); document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, { passive: true });

    let timer = 0;
    const later = () => { clearTimeout(timer); timer = window.setTimeout(underline, 350); };
    const mo = new MutationObserver(later);
    mo.observe(document.getElementById('root')!, { childList: true, subtree: true });
    later();
    return () => {
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', tap);
      document.removeEventListener('focusin', focus); document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key); window.removeEventListener('scroll', hide);
      mo.disconnect(); clearTimeout(timer); clearTimeout(wait); clearTimeout(close);
    };
  }, []);

  if (!tip) return null;
  return (
    <div className={'tip' + (tip.below ? ' below' : '')} role="tooltip" id="term-tip" style={{ left: tip.x, top: tip.y }}>
      <strong>{tip.term.name}</strong>
      <p>{tip.term.text}</p>
      {tip.term.how && <p className="tip-how">{tip.term.how}</p>}
    </div>
  );
}

/** A defined word that can also be reached with the keyboard. */
export function T({ k, children }: { k: string; children: ReactNode }) {
  return <span className="t" tabIndex={0} data-term={k} aria-description={termById.get(k)?.text}>{children}</span>;
}

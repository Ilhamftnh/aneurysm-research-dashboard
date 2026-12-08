/* Scroll-triggered entrance, the companion to Reveal.
 *
 * ui.css already carries the .reveal / .reveal.is-in keyframes, the child
 * stagger and the reduced-motion opt-out, and Reveal.tsx already replays
 * them whenever a key changes. What was missing was the other trigger: a
 * section that should arrive as the reader reaches it rather than when the
 * page mounts. That is this hook, and it is deliberately the only thing it
 * does, so the vocabulary of the motion stays in CSS where the rest of the
 * design tokens live.
 *
 * One observer serves every element that asks. A page with a dozen
 * revealing sections should not hold a dozen observers, and the entrance is
 * a one-shot: once an element has arrived it is unobserved, so scrolling
 * back up never replays it. Re-animating content the reader has already
 * read is motion for its own sake.
 *
 * The .reveal class hides children until is-in lands, so a browser with no
 * IntersectionObserver would leave the page blank. There the content is
 * shown at once instead: the animation is how it arrives, never whether it
 * is readable.
 */
import { useEffect, useRef } from 'react';

const ARRIVED = 'is-in';

let observer: IntersectionObserver | null = null;

function shared(): IntersectionObserver {
  if (observer) return observer;
  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add(ARRIVED);
      observer?.unobserve(entry.target);
    }
  }, {
    /* Trip a little before the element is fully on screen, so the gesture
       is finishing as the reader gets to it rather than starting then. */
    rootMargin: '0px 0px -7% 0px',
    threshold: 0.08,
  });
  return observer;
}

export function useReveal<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      node.classList.add(ARRIVED);
      return;
    }

    const io = shared();
    io.observe(node);
    return () => io.unobserve(node);
  }, []);

  return ref;
}

/* ------------------------------------------------------- reduced motion
 * One place to ask, kept live: a reader who switches the setting mid-visit
 * gets still numbers from the next change on.
 */
import { useState as useStateM } from 'react';

const REDUCE = '(prefers-reduced-motion: reduce)';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useStateM(() =>
    typeof window !== 'undefined' && !!window.matchMedia?.(REDUCE).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(REDUCE);
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/* A number that moves from its previous value to its new one.
 *
 * It always lands exactly on `value`: the tween only decides what is drawn
 * on the frames in between. With reduced motion, or when there is no prior
 * value (unless fromZero), it shows the value at once. */
export function useTween(value: number | null | undefined,
  { duration = 400, fromZero = false }: { duration?: number; fromZero?: boolean } = {}) {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useStateM<number | null>(
    value == null ? null : fromZero && !reduced ? 0 : value);
  const prev = useRef<number | null>(fromZero ? 0 : null);

  useEffect(() => {
    if (value == null) { setShown(null); prev.current = null; return; }
    const from = prev.current;
    prev.current = value;
    if (reduced || from == null || from === value) { setShown(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(k === 1 ? value : from + (value - from) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced, duration]);

  return shown;
}

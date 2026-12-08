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

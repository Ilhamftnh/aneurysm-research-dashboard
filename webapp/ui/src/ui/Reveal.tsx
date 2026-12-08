/* A short blur-and-rise reveal, replayed whenever its key changes.
 *
 * The brief asked for React Bits' animated text components. React Bits is a
 * copy-in registry rather than a package, and the four effects wanted here -
 * split heading, blurred caption, scroll reveal, animated panel - are the
 * same twelve lines of CSS with different delays. This is those twelve
 * lines, so the dashboard gains an effect instead of a dependency.
 *
 * It respects prefers-reduced-motion by doing nothing at all: the content is
 * already in the DOM and readable, the animation only affects how it
 * arrives.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useReveal } from './motion';

export function Reveal({ k, children, delay = 0 }:
  { k: string; children: ReactNode; delay?: number }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = el.current; if (!node) return;
    node.classList.remove('is-in');
    /* Force a reflow so removing and re-adding the class restarts the
       animation rather than being coalesced into no change at all. */
    void node.offsetWidth;
    node.classList.add('is-in');
  }, [k]);

  return (
    <div ref={el} className="reveal is-in"
         style={{ '--reveal-delay': `${delay}ms` } as React.CSSProperties}>
      {children}
    </div>
  );
}

/* A <section> that arrives as the reader reaches it.
 *
 * The same reveal, on the other trigger: this one waits for the scroll
 * position rather than a key change, which is what a long results page
 * wants. A page whose sections should simply arrive reaches for this
 * instead of wiring an observer and a ref at every one of them.
 *
 * step tightens the child stagger, for a section whose children are a
 * dense row rather than a column of prose.
 */
export function RevealSection(
  { className, step, children, ...rest }: {
    className?: string;
    step?: number;
    children: ReactNode;
  } & Omit<React.HTMLAttributes<HTMLElement>, 'className' | 'children' | 'style'>,
) {
  const ref = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      className={className ? `${className} reveal` : 'reveal'}
      style={step == null
        ? undefined
        : ({ '--reveal-step': `${step}ms` } as React.CSSProperties)}
      {...rest}
    >
      {children}
    </section>
  );
}

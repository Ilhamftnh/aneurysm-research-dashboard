/* The Overview hero figure, wrapped for React.
 *
 * The scene module and the 4.5 MB atlas model are both pulled in after the
 * page has painted, not with it: this is the landing page, and a decorative
 * figure must not stand between a reader and the result. Until the brain has
 * loaded the canvas stays transparent, so the layout never jumps — the box
 * reserves its own space from the first frame.
 *
 * It degrades in the two ways that matter. No WebGL and nothing is rendered
 * at all; the figure is decorative and the result beside it is not. Reduced
 * motion and the scene draws one frame and stops, which the scene module
 * handles — see HeroBust.ts.
 */
import { useEffect, useRef, useState } from 'react';
import { webglAvailable } from './Viewport';
import type { HeroBustHandle } from './HeroBust';

const LABEL = 'Illustration: a translucent human head and shoulders in '
  + 'profile with an anatomical reference model of the brain and cerebral '
  + 'arteries inside it, turning slowly. It is a generic anatomical model, '
  + 'not a scan of a participant, and shows no detections.';

export function HeroFigure() {
  const host = useRef<HTMLDivElement>(null);
  const [ok] = useState(webglAvailable);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ok || !host.current) return;
    const el = host.current;
    let handle: HeroBustHandle | null = null;
    let cancelled = false;

    /* After paint, and after the browser says it is idle, so the model
       competes with nothing the reader is waiting on. */
    const start = () => {
      if (cancelled) return;
      import('./HeroBust').then(({ createHeroBust }) => {
        if (cancelled) return;
        handle = createHeroBust(el, { onReady: () => !cancelled && setReady(true) });
      }).catch(() => { /* decorative: a failure leaves an empty box */ });
    };
    const idle = (window as unknown as {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    }).requestIdleCallback;
    const id = idle ? idle(start, { timeout: 1800 }) : window.setTimeout(start, 350);

    return () => {
      cancelled = true;
      const cancelIdle = (window as unknown as {
        cancelIdleCallback?: (h: number) => void;
      }).cancelIdleCallback;
      if (idle && cancelIdle) cancelIdle(id);
      else window.clearTimeout(id);
      handle?.destroy();
    };
  }, [ok]);

  if (!ok) return null;

  return (
    <figure className={'ro-figure' + (ready ? ' is-in' : '')} aria-hidden={!ready}>
      <div ref={host} className="ro-figure-host" role="img" aria-label={LABEL} />
      <figcaption>Anatomical reference, not a participant scan</figcaption>
    </figure>
  );
}

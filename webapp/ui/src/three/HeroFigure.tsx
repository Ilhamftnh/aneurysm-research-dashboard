/* The Overview hero figure: the illustration first, then the real thing.
 *
 * Two layers. The supplied illustration paints immediately, at 65 kB, so
 * the hero is never an empty box. Behind it a WebGL scene loads the brain
 * atlas and the generated bust (HeroBust.ts) and starts turning; once it is
 * ready the illustration crossfades out and the model takes over.
 *
 * The reason for the swap is the rotation. The illustration is one flat
 * image: it cannot pass 90 degrees without showing its own edge, and past
 * that its mirror, which would put the brain on the wrong side of the head.
 * A full half-turn needs geometry, so geometry is what does it — left
 * profile through full face to right profile and back.
 *
 * Where the model cannot run, the illustration simply stays: no WebGL, or a
 * model that fails to load, leaves a correct still picture rather than a
 * hole. Under reduced motion the scene draws one frame and never schedules
 * another, which HeroBust.ts handles.
 */
import { useEffect, useRef, useState } from 'react';
import { webglAvailable } from './Viewport';
import type { HeroBustHandle } from './HeroBust';

const POSTER = '/static/app/anatomy/bust-illustration.png';

const LABEL = 'A human head and shoulders in side profile, shown '
  + 'translucent so the brain and the cerebral arteries are visible inside, '
  + 'turning slowly through a half circle. The brain is an anatomical '
  + 'reference model, not a scan of a participant, and no detections are '
  + 'marked on it.';

export function HeroFigure() {
  const host = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!webglAvailable() || !host.current) return;
    const el = host.current;
    let handle: HeroBustHandle | null = null;
    let cancelled = false;

    /* After paint, and after the browser says it is idle: this is the
       landing page, and 4.5 MB of atlas must not stand between a reader and
       the result. The illustration is already on screen meanwhile. */
    const start = () => {
      if (cancelled) return;
      import('./HeroBust').then(({ createHeroBust }) => {
        if (cancelled) return;
        handle = createHeroBust(el, { onReady: () => !cancelled && setLive(true) });
      }).catch(() => { /* the illustration stays; nothing to report */ });
    };
    const idle = (window as unknown as {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    }).requestIdleCallback;
    const id = idle ? idle(start, { timeout: 2000 }) : window.setTimeout(start, 400);

    return () => {
      cancelled = true;
      const cancelIdle = (window as unknown as {
        cancelIdleCallback?: (h: number) => void;
      }).cancelIdleCallback;
      if (idle && cancelIdle) cancelIdle(id);
      else window.clearTimeout(id);
      handle?.destroy();
    };
  }, []);

  return (
    <figure className={'ro-figure' + (live ? ' is-live' : '')}>
      <div className="ro-fig-stack" role="img" aria-label={LABEL}>
        <img className="ro-fig-poster" src={POSTER} alt="" aria-hidden="true"
             width={560} height={513} decoding="async" />
        <div className="ro-fig-host" ref={host} />
      </div>
      <figcaption>Anatomical reference, not a participant scan</figcaption>
    </figure>
  );
}

/* The Overview hero figure: the anatomical illustration, turning in space.
 *
 * It is one flat image on a plane in CSS 3D, and that sets the limit on
 * what this can be. There is no back of the head and no depth in a PNG, so
 * the figure cannot actually turn around — past roughly twenty degrees a
 * plane stops reading as a solid and starts reading as a card being turned
 * over. The yaw here stays inside that, and the cursor tilt adds a few more
 * degrees on two axes, which together give the parallax of something
 * sitting in space without ever showing the trick. If a real turn is wanted
 * back, it needs a mesh again: see HeroBust.ts in the history, which drove
 * the brain atlas and could rotate a full 137 degrees because there was
 * geometry behind it.
 *
 * Three nested transforms rather than one, because they have different
 * sources: perspective on the outside, the cursor tilt in the middle from
 * an inline style, and the keyframe yaw on the inside. Animating a custom
 * property would have collapsed them into one element but needs @property,
 * and losing that support loses the whole transform.
 *
 * Costs far less than what it replaces. The old figure pulled a 4.5 MB
 * model and the Draco decoder onto the landing page; this is a 65 kB image
 * and no WebGL context at all.
 */
import { useEffect, useRef, useState } from 'react';

/* PNG, not WebP: webp is not in main.py's media allow-list, and quantising
   this image to 200 colours lands at 65 kB anyway — smaller than the webp
   and with no banding in the soft translucent gradients. Nothing to add to
   the server, nothing to restart. */
const SRC = '/static/app/anatomy/bust-illustration.png';

const LABEL = 'Illustration of a human head and shoulders in side profile, '
  + 'shown translucent so the brain and the cerebral arteries are visible '
  + 'inside. It is a drawing, not a scan of a participant, and no '
  + 'detections are marked on it.';

/* How far the cursor tilts it, in degrees, at the edges of the box. Small:
   the plane has to stay close to face-on to keep reading as solid. */
/* Kept small so the worst case — the cursor at a corner while the keyframe
   is at the end of its sweep — stays at twenty degrees, where the plane is
   still reading as a solid. */
const TILT_X = 5;
const TILT_Y = 6;

export function HeroFigure() {
  const host = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const box = host.current;
    const plate = tilt.current;
    if (!box || !plate) return;

    const fine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? true;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (!fine || calm) return;

    let raf = 0;
    let rx = 0;
    let ry = 0;

    const apply = () => {
      raf = 0;
      plate.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    };

    /* Tracked against the whole hero row, not the image: tying it to the
       figure's own box means the tilt only moves while the pointer is over
       a 250px square, which reads as a hover effect rather than as the
       figure noticing where you are. */
    const area = box.closest('.ro-lede') ?? box;

    const onMove = (event: PointerEvent) => {
      const r = area.getBoundingClientRect();
      const nx = ((event.clientX - r.left) / r.width - 0.5) * 2;
      const ny = ((event.clientY - r.top) / r.height - 0.5) * 2;
      ry = Math.max(-1, Math.min(1, nx)) * TILT_Y;
      rx = Math.max(-1, Math.min(1, ny)) * -TILT_X;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onOut = () => { rx = 0; ry = 0; if (!raf) raf = requestAnimationFrame(apply); };

    area.addEventListener('pointermove', onMove as EventListener, { passive: true });
    area.addEventListener('pointerleave', onOut as EventListener, { passive: true });
    window.addEventListener('blur', onOut);

    return () => {
      cancelAnimationFrame(raf);
      area.removeEventListener('pointermove', onMove as EventListener);
      area.removeEventListener('pointerleave', onOut as EventListener);
      window.removeEventListener('blur', onOut);
    };
  }, []);

  return (
    <figure className={'ro-figure' + (ready ? ' is-in' : '')}>
      <div className="ro-fig3d" ref={host}>
        <div className="ro-fig-tilt" ref={tilt}>
          <div className="ro-fig-spin">
            <img src={SRC} alt={LABEL} width={600} height={550}
                 decoding="async" onLoad={() => setReady(true)} />
          </div>
        </div>
      </div>
      <figcaption>Illustration, not a participant scan</figcaption>
    </figure>
  );
}

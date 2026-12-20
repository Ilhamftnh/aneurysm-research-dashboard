/* The Overview hero figure: a four-view turntable of the illustration.
 *
 * Not a rendered video and not a 3D model. The reference supplied four
 * finished views of one figure — front, both profiles and back — and those
 * are the frames. They crossfade in turn order, front to right profile to
 * back to left profile and round, so the loop closes on itself and the
 * anatomy, lighting and proportions are identical throughout because every
 * frame is the same artwork rather than an interpolation of it.
 *
 * Four frames is a 90-degree step, which on its own dissolves rather than
 * turns. Two things carry the direction across each gap: the frames
 * overlap, so one is always fading in as the other leaves, and the whole
 * stack sways horizontally on the same cycle, which gives the eye
 * continuous motion through the middle of a dissolve where the crossfade
 * alone would read as a blend.
 *
 * The frames are aligned on the rotation axis rather than on their own
 * bounding boxes: the crown and the narrowest point of the neck are pinned
 * to the same place in every frame, within a pixel, so the head does not
 * jump between views. Box-aligning them instead would swing the figure by
 * the length of the nose every quarter turn.
 *
 * The arteries pulse through a saturation oscillation on the whole stack
 * rather than a mask. Saturation lifts the reds far more than the near
 * neutral tissue around them, so the vessels breathe and the ivory does
 * not — and nothing has to be cut out of the artwork to do it.
 */

const VIEWS = ['front', 'right', 'back', 'left'] as const;

const LABEL = 'A human head and shoulders shown translucent, with the brain '
  + 'and the cerebral arteries visible inside, turning slowly through a full '
  + 'circle. It is an illustration, not a scan of a participant, and no '
  + 'detections are marked on it.';

export function HeroFigure() {
  return (
    <figure className="ro-figure">
      <div className="ro-turn" role="img" aria-label={LABEL}>
        {VIEWS.map((v, i) => (
          <img key={v} className="ro-turn-f" data-phase={i}
               src={`/static/app/anatomy/turn-${v}.png`} alt="" aria-hidden="true"
               width={560} height={543}
               decoding="async" loading={i === 0 ? 'eager' : 'lazy'} />
        ))}
      </div>
      <figcaption>Illustration, not a participant scan</figcaption>
    </figure>
  );
}

import { useEffect, useRef } from 'react';

/* The candidate itself, cut out of the scan: a square of real voxels drawn
   without smoothing, so a reader can see that an image is a grid of
   brightness values. Read from the served slice; nothing is redrawn. */
export function VoxelPatch({ scan, pos, shape, real, size = 28 }: {
  scan: string; pos: [number, number, number]; shape: [number, number, number]; real: boolean; size?: number;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let on = true;
    const img = new Image();
    img.onload = () => {
      const c = cv.current?.getContext('2d'); if (!on || !c) return;
      c.imageSmoothingEnabled = false; c.fillStyle = '#000'; c.fillRect(0, 0, size, size);
      c.drawImage(img, -(Math.round(pos[0]) - size / 2), -(shape[1] - 1 - Math.round(pos[1]) - size / 2));
    };
    img.src = `/api/scan/${encodeURIComponent(scan)}/slice.png?plane=axial&index=${Math.round(pos[2])}`;
    return () => { on = false; };
  }, [scan, pos, shape, size]);
  return (
    <div className={'patch' + (real ? ' real' : '')}>
      <canvas ref={cv} width={size} height={size} role="img" aria-label={`Close-up of the ${real ? 'aneurysm' : 'false positive'} on the scan, ${size} by ${size} points`} />
      <i aria-hidden="true" />
    </div>
  );
}

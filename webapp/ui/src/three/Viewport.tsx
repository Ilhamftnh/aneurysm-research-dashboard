/* React wrapper for a WebGL scene.
 *
 * Owns the one lifecycle rule that matters: a scene is created when its host
 * mounts and destroyed when it unmounts. The previous console rendered pages
 * by replacing innerHTML, which detached each canvas but left its animation
 * loop running — contexts accumulated until the browser discarded them, and a
 * detached host measures zero width, which puts NaN into the camera aspect
 * and throws from inside three.js. React's effect cleanup makes that class of
 * bug structurally impossible here, which is most of the reason this is a
 * component rather than a hook called from a page.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export function Viewport<T>({
  create, onReady, className, badge, hint, fallback, style,
}: {
  create: (host: HTMLElement) => T;
  onReady?: (handle: T) => void;
  className?: string;
  badge?: ReactNode;
  hint?: string;
  fallback?: ReactNode;
  style?: React.CSSProperties;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [ok] = useState(webglAvailable);

  useEffect(() => {
    if (!ok || !host.current) return;
    const el = host.current;
    const handle = create(el) as T & { destroy(): void };
    onReady?.(handle);
    return () => handle.destroy();
    // `create` is intentionally not a dependency: it is a closure rebuilt on
    // every render, and depending on it would tear the scene down and rebuild
    // it on each one. The scene is created once per mount, by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok]);

  if (!ok) {
    return (
      <div className={'viewport ' + (className ?? '')} style={style}>
        <div className="vp-fallback">
          {fallback ?? (
            <>This browser has no usable WebGL context, so the 3D view
            cannot be drawn. Everything else works without it, and the scan
            slices are rendered on the server as images.</>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={'viewport ' + (className ?? '')} style={style}>
      <div ref={host} className="vp-host" />
      {badge ? <div className="vp-badge">{badge}</div> : null}
      {hint ? <div className="vp-hint">{hint}</div> : null}
    </div>
  );
}

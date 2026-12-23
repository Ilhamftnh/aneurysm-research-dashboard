import { useEffect, useId, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../ui/motion';

/* A number that travels to its value the first time it is seen, and from the
   old value to the new one after that. It always lands exactly. */
export function CountUp({ value, from = 0, dp = 0, ms = 900 }:
  { value: number; from?: number; dp?: number; ms?: number }) {
  const calm = usePrefersReducedMotion();
  const el = useRef<HTMLSpanElement>(null);
  const at = useRef(from);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } });
    io.observe(el.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const node = el.current!;
    const write = (v: number) => { at.current = v; node.textContent = v.toFixed(dp); };
    if (calm) { write(value); return; }
    if (!seen) return;
    const start = at.current, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms)), e = 1 - (1 - k) ** 3;
      write(k === 1 ? value : start + (value - start) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, seen, calm, dp, ms]);
  return <><span className="num" ref={el} aria-hidden="true">{at.current.toFixed(dp)}</span><span className="vh">{value.toFixed(dp)}</span></>;
}

/* The one large control: a radio group whose thumb slides between options. */
export function Switch<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  const name = useId();
  const at = Math.max(0, options.findIndex(o => o.value === value));
  return (
    <div className="switch" role="radiogroup" aria-label={label}
         style={{ '--of': options.length, '--at': at } as React.CSSProperties}>
      <span className="switch-thumb" aria-hidden="true" />
      {options.map(o => (
        <label key={o.value}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

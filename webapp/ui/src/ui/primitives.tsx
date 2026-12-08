/* The small shared vocabulary every page is built from.
 *
 * The brief was that the old console felt cramped, and the cause was that
 * every piece of content arrived wrapped in a bordered card. These
 * primitives are the alternative: whitespace and hairlines carry structure,
 * and the detail that used to sit permanently on screen moves behind a
 * disclosure, a popover or a drawer. Nothing is removed — it is one
 * interaction away instead of competing for attention.
 */
import {
  createContext, useContext, useEffect, useId, useRef, useState,
  type ReactNode,
} from 'react';
import { Icon } from '../shell/Icon';
import type { MetricDef } from '../api';

/* ----------------------------------------------------------- loading */

export function Loading({ what }: { what: string }) {
  return (
    <div className="loading" role="status">
      <span className="spin" aria-hidden="true" />
      <span>Loading {what}…</span>
    </div>
  );
}

/* An absence, rendered as itself: the file that is missing and the command
   that produces it. Never an empty chart. */
export function Unavailable({ reason }: { reason: string }) {
  return (
    <div className="unavail" role="status">
      <Icon name="info" size={17} />
      <div><strong>Not available.</strong> {reason}</div>
    </div>
  );
}

export function NotEvaluated({ what, why }: { what: string; why?: string }) {
  return (
    <div className="not-eval">
      <span className="tag">Not evaluated</span>
      <div><strong>{what}</strong>{why ? <> — {why}</> : null}</div>
    </div>
  );
}

/* -------------------------------------------------------------- notes */

export function Note({ kind = 'info', children }:
  { kind?: 'info' | 'warn' | 'bad'; children: ReactNode }) {
  return <div className={`note ${kind}`}>{children}</div>;
}

/* --------------------------------------------------------- disclosure */

/* Level-2 evidence. Closed by default: the finding is above it, the full
   table is behind it. */
export function Disclosure({ summary, children, count }:
  { summary: string; children: ReactNode; count?: string }) {
  return (
    <details className="disclosure">
      <summary>
        <Icon name="chevron" size={14} />
        <span>{summary}</span>
        {count ? <span className="count">{count}</span> : null}
      </summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}

/* ----------------------------------------------------------- popover */

/* Plain-language explanation beside a technical term. Opens on click, closes
   on Escape or an outside click, and returns focus to its trigger — a
   popover that strands keyboard focus is worse than no popover. */
export function Explain({ metric, label }:
  { metric: MetricDef; label?: string }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span className="explain" ref={wrap}>
      {label ?? metric.name}
      <button ref={btn} type="button" className="explain-btn"
              aria-expanded={open} aria-controls={id}
              aria-label={`What does ${metric.name} mean?`}
              onClick={() => setOpen(v => !v)}>
        <Icon name="info" size={13} />
      </button>
      {open && (
        <span className="explain-pop glass" id={id} role="dialog"
              aria-label={`${metric.name}, explained`}>
          <strong>{metric.name}</strong>
          <em>{metric.plain}</em>
          <dl>
            <dt>Formula</dt><dd className="mono">{metric.formula}</dd>
            <dt>Numerator</dt><dd>{metric.numerator}</dd>
            <dt>Denominator</dt><dd>{metric.denominator}</dd>
            <dt>In this project</dt><dd>{metric.note}</dd>
          </dl>
        </span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------- drawer */

/* Evidence drawer: the full detail, out of the way until asked for. Slides
   from the right, traps nothing, closes on Escape. */
export function Drawer({ open, title, onClose, children }:
  { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={'drawer-scrim' + (open ? ' on' : '')}
           onClick={onClose} aria-hidden="true" />
      <aside className={'drawer glass' + (open ? ' on' : '')}
             role="dialog" aria-label={title} aria-hidden={!open}>
        <header>
          <h3>{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  );
}

/* ---------------------------------------------------------- segmented */

export interface SegOption<T extends string> {
  value: T; label: string; hint?: string;
}

/* A macOS-style segmented control. The sliding indicator is a single
   absolutely-positioned element rather than a background on each button, so
   the selection appears to move rather than to blink from one place to
   another. */
export function Segmented<T extends string>({
  options, value, onChange, label, size = 'md',
}: {
  options: SegOption<T>[]; value: T; onChange: (v: T) => void;
  label: string; size?: 'sm' | 'md';
}) {
  const i = Math.max(0, options.findIndex(o => o.value === value));
  return (
    <div className={`seg seg-${size}`} role="radiogroup" aria-label={label}>
      <span className="seg-thumb" aria-hidden="true"
            style={{ width: `calc((100% - 6px) / ${options.length})`,
                     transform: `translateX(calc(${i} * 100%))` }} />
      {options.map((o, index) => (
        <button key={o.value} type="button" role="radio"
                aria-checked={value === o.value}
                tabIndex={index === i ? 0 : -1}
                className={value === o.value ? 'on' : ''}
                onClick={() => onChange(o.value)}
                onKeyDown={event => {
                  const step = {
                    ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1,
                  }[event.key];
                  if (step === undefined) return;
                  event.preventDefault();
                  const next = (index + step + options.length) % options.length;
                  event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
                  onChange(options[next].value);
                }}
                title={o.hint}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ toggle */

export function Toggle({ checked, onChange, label }:
  { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked}
             onChange={e => onChange(e.target.checked)} />
      <span className="track" aria-hidden="true"><span className="knob" /></span>
      <span className="toggle-label">{label}</span>
    </label>
  );
}

/* ------------------------------------------------------------ slider */

export function Slider({ value, min, max, step, onChange, label, suffix }: {
  value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; label: string; suffix?: string;
}) {
  const id = useId();
  return (
    <div className="slider">
      <label htmlFor={id}>
        <span>{label}</span>
        <b className="mono">{value}{suffix ?? ''}</b>
      </label>
      <input id={id} type="range" min={min} max={max} step={step}
             value={value}
             onChange={e => onChange(Number(e.target.value))} />
    </div>
  );
}

/* -------------------------------------------------------- dataset ctx */

/* The selected dataset is global: switching it on one page and finding the
   next page still on the other would be a trap. */
export const DatasetCtx = createContext<{
  dataset: 'internal' | 'external';
  setDataset: (d: 'internal' | 'external') => void;
}>({ dataset: 'internal', setDataset: () => {} });

export const useDataset = () => useContext(DatasetCtx);

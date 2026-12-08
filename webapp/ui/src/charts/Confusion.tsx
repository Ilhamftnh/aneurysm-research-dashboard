/* A confusion matrix, drawn only where all four cells are defined.
 *
 * At lesion level they are not: a "true negative lesion" is not an
 * observation, it is the absence of one, and there is no denominator to
 * count it against. That level therefore gets a detection outcome table
 * instead, with the TN cell struck out and labelled rather than filled with
 * a zero. A zero there would be a fabricated measurement.
 */
import { int, pct } from '../api';

export interface Cells {
  tp: number; fp: number; fn: number; tn: number | null;
  tn_defined: boolean;
}

export function ConfusionMatrix({ cells, unit, note, specificity }: {
  cells: Cells; unit: string; note: string;
  specificity?: number | null;
}) {
  const { tp, fp, fn, tn, tn_defined } = cells;
  const total = tp + fp + fn + (tn ?? 0);
  const sens = tp + fn ? (100 * tp) / (tp + fn) : null;
  const prec = tp + fp ? (100 * tp) / (tp + fp) : null;

  return (
    <div className="cm">
      <div className="cm-grid" role="table"
           aria-label={`Confusion matrix at ${unit} level`}>
        <span className="cm-corner" />
        <span className="cm-h">Actually positive</span>
        <span className="cm-h">Actually negative</span>

        <span className="cm-rh">Flagged</span>
        <span className="cm-cell tp">
          <b className="num">{int(tp)}</b><em>true positive</em>
        </span>
        <span className="cm-cell fp">
          <b className="num">{int(fp)}</b><em>false positive</em>
        </span>

        <span className="cm-rh">Not flagged</span>
        <span className="cm-cell fn">
          <b className="num">{int(fn)}</b><em>false negative</em>
        </span>
        {tn_defined ? (
          <span className="cm-cell tn">
            <b className="num">{int(tn)}</b><em>true negative</em>
          </span>
        ) : (
          <span className="cm-cell undef">
            <b aria-hidden="true">—</b>
            <em>undefined at this level</em>
          </span>
        )}
      </div>

      <dl className="cm-derived">
        <div><dt>Sensitivity</dt><dd className="num">{pct(sens)}</dd></div>
        <div><dt>Precision</dt><dd className="num">{pct(prec)}</dd></div>
        <div>
          <dt>Specificity</dt>
          <dd className="num">
            {tn_defined ? pct(specificity ?? null)
              : <span className="na">undefined</span>}
          </dd>
        </div>
        <div><dt>Total {unit}s</dt>
          <dd className="num">{tn_defined ? int(total)
            : int(tp + fn)}</dd></div>
      </dl>

      <p className="cm-note">{note}</p>
    </div>
  );
}

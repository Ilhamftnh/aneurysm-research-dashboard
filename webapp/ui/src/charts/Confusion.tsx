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
      {/* A real table, not a grid of spans with role="table" on the wrapper:
          a screen reader needs rows and cells to read a matrix, and a flat
          grid gives it neither. The CSS lays the table out on a grid. */}
      <table className="cm-grid">
        <caption className="vh">Confusion matrix, counting each {unit === 'lesion' ? 'aneurysm' : unit}</caption>
        <thead>
          <tr>
            <td className="cm-corner" />
            <th scope="col" className="cm-h">{unit === 'scan' || unit === 'patient' ? 'Has an aneurysm' : 'Real aneurysm'}</th>
            <th scope="col" className="cm-h">{unit === 'scan' || unit === 'patient' ? 'Healthy' : 'Not an aneurysm'}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="cm-rh">{unit === 'candidate' ? 'Kept' : 'Marked'}</th>
            <td className="cm-cell tp">
              <b className="num">{int(tp)}</b><em>true positive</em>
            </td>
            <td className="cm-cell fp">
              <b className="num">{int(fp)}</b><em>false positive</em>
            </td>
          </tr>
          <tr>
            <th scope="row" className="cm-rh">{unit === 'candidate' ? 'Removed' : 'Not marked'}</th>
            <td className="cm-cell fn">
              <b className="num">{int(fn)}</b><em>false negative</em>
            </td>
            {tn_defined ? (
              <td className="cm-cell tn">
                <b className="num">{int(tn)}</b><em>true negative</em>
              </td>
            ) : (
              <td className="cm-cell undef">
                <b aria-hidden="true">—</b>
                <em>cannot be counted</em>
              </td>
            )}
          </tr>
        </tbody>
      </table>

      <dl className="cm-derived">
        <div><dt>Sensitivity</dt><dd className="num">{pct(sens, 2)}</dd></div>
        <div><dt>Precision</dt><dd className="num">{pct(prec, 2)}</dd></div>
        <div>
          <dt>Specificity</dt>
          <dd className="num">
            {tn_defined ? pct(specificity ?? null, 2)
              : <span className="na">not available</span>}
          </dd>
        </div>
        <div><dt>Total {unit === 'lesion' ? 'aneurysms' : unit + 's'}</dt>
          <dd className="num">{tn_defined ? int(total)
            : int(tp + fn)}</dd></div>
      </dl>

      <p className="cm-note">{note}</p>
    </div>
  );
}

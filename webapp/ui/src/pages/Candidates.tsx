/* Candidate explorer: every flagged region in the cohort, filterable.
 *
 * A false negative usually has NO row here, because nothing was proposed at
 * its location. That is stated on the page rather than left to be inferred
 * from an absence, which is the kind of silence that makes a results table
 * misleading.
 */
import { useEffect, useMemo, useState } from 'react';
import { fmt, type Clf, type Setting } from '../api';
import {
  Loading, Note, Segmented, Unavailable, useDataset,
} from '../ui/primitives';
import { Icon } from '../shell/Icon';

interface Row {
  candidate_id: string; subject_id: string; label: 'TP' | 'FP';
  n_voxels: number; location_prior: number | null;
  rf_score: number | null; svm_score: number | null;
  [k: string]: unknown;
}

type Decision = 'all' | 'retained' | 'rejected';
type Kind = 'all' | 'TP' | 'FP';

export function Candidates() {
  const { dataset } = useDataset();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [clf, setClf] = useState<Clf>('rf');
  const [setting, setSetting] = useState<Setting>('aggressive');
  const [kind, setKind] = useState<Kind>('all');
  const [decision, setDecision] = useState<Decision>('all');
  const [q, setQ] = useState('');

  useEffect(() => {
    let live = true;
    setRows(null); setErr(null);
    /* The whole cohort at once: ~1,900 rows is small enough to filter in the
       browser, and paging would make "show me every discarded aneurysm" a
       multi-request operation for no benefit. */
    fetch(`/api/candidates?dataset=${dataset}&limit=5000&setting=${setting}`)
      .then(r => r.json())
      .then(d => {
        if (!live) return;
        if (!d.available) { setErr(d.reason); return; }
        setRows(d.rows as Row[]);
        setTotal(d.total as number);
      })
      .catch(e => live && setErr(String(e)));
    return () => { live = false; };
  }, [dataset, setting]);

  const view = useMemo(() => {
    if (!rows) return [];
    const n = q.trim().toLowerCase();
    return rows.filter(r => {
      if (kind !== 'all' && r.label !== kind) return false;
      const kept = Boolean(r[`${clf}_keep_${setting}`]);
      if (decision === 'retained' && !kept) return false;
      if (decision === 'rejected' && kept) return false;
      if (n && !r.candidate_id.toLowerCase().includes(n)) return false;
      return true;
    });
  }, [rows, kind, decision, clf, setting, q]);

  if (err) return <Unavailable reason={err} />;
  if (!rows) return <Loading what="the candidate records" />;

  const discardedTp = view.filter(
    r => r.label === 'TP' && !r[`${clf}_keep_${setting}`]).length;

  return (
    <>
      <section className="section tight">
        <h2>Every flagged region</h2>
        <p className="lede">
          {total.toLocaleString()} candidate regions in this dataset, each with
          its recorded score and its keep/reject decision at every locked
          threshold. Showing {view.length.toLocaleString()}.
        </p>
      </section>

      <section className="section">
        <div className="matrix-tools">
          <Segmented<Clf> label="Filter" size="sm" value={clf} onChange={setClf}
            options={[{ value: 'rf', label: 'Random Forest' },
                      { value: 'svm', label: 'SVM' }]} />
          <Segmented<Setting> label="Operating point" size="sm" value={setting}
            onChange={setSetting}
            options={[{ value: 'conservative', label: 'Conservative' },
                      { value: 'primary', label: 'Primary', hint: 'Planned' },
                      { value: 'aggressive', label: 'Aggressive' }]} />
          <Segmented<Kind> label="Kind" size="sm" value={kind} onChange={setKind}
            options={[{ value: 'all', label: 'All' },
                      { value: 'TP', label: 'Real' },
                      { value: 'FP', label: 'False' }]} />
          <Segmented<Decision> label="Decision" size="sm" value={decision}
            onChange={setDecision}
            options={[{ value: 'all', label: 'Any' },
                      { value: 'retained', label: 'Kept' },
                      { value: 'rejected', label: 'Rejected' }]} />
          <label className="search">
            <Icon name="search" size={15} />
            <input type="search" value={q} placeholder="Scan or candidate id…"
                   aria-label="Search candidates"
                   onChange={e => setQ(e.target.value)} />
          </label>
        </div>

        <p className="chart-cap" style={{ marginTop: 0, marginBottom: 14 }}>
          Operating point: Conservative → Primary → Aggressive, least to most strict.
        </p>

        {discardedTp > 0 ? (
          <Note kind="warn">
            <strong>{discardedTp} real aneurysm candidate
            {discardedTp === 1 ? '' : 's'} in this view
            {discardedTp === 1 ? ' was' : ' were'} discarded by the
            filter.</strong> These are the false negatives the second stage
            introduces, and they are the cost side of the trade-off.
          </Note>
        ) : null}

        <div className="tbl-wrap tall" tabIndex={0} style={{ marginTop: 14 }}>
          <table className="tbl">
            <thead><tr>
              <th scope="col"><span className="vh">Kind</span></th>
              <th>Candidate</th>
              <th>Scan</th>
              <th className="num">Voxels</th>
              <th className="num">Location prior</th>
              <th className="num">{clf.toUpperCase()} score</th>
              <th>Decision</th>
            </tr></thead>
            <tbody>
              {view.slice(0, 600).map(r => {
                const kept = Boolean(r[`${clf}_keep_${setting}`]);
                const tp = r.label === 'TP';
                return (
                  <tr key={r.candidate_id}
                      className={[tp ? (kept ? 'tp' : 'tpd') : '',
                                  kept ? '' : 'dropped'].filter(Boolean).join(' ')}>
                    <td className="glyph">{tp ? (kept ? '●' : '▲') : '·'}</td>
                    <td className="mono">{r.candidate_id.replace(
                      `${r.subject_id}_`, '')}</td>
                    <td className="mono">{r.subject_id}</td>
                    <td className="num">{r.n_voxels}</td>
                    <td className="num">{fmt(r.location_prior, 4)}</td>
                    <td className="num">{fmt(
                      clf === 'rf' ? r.rf_score : r.svm_score, 5)}</td>
                    <td>{tp
                      ? (kept ? 'aneurysm, kept' : 'aneurysm, discarded')
                      : (kept ? 'false alarm, kept' : 'false alarm, rejected')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {view.length > 600 ? (
          <p className="chart-cap">
            Showing the first 600 of {view.length.toLocaleString()} matching
            rows. Narrow the filters to see the rest.
          </p>
        ) : null}

        <Note kind="info">
          <strong>A missed aneurysm usually has no row here at all.</strong>{' '}
          Nothing was proposed at its location, so there is no candidate
          record to show. Those lesions are counted on the{' '}
          <a href="#performance">results matrix</a> as never-proposed, and the
          one in this test dataset is inspectable in the{' '}
          <a href="#studio">Scan review</a>.
        </Note>
      </section>
    </>
  );
}

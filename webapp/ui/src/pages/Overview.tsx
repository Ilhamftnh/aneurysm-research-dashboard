/* Results dashboard.
 *
 * One row of controls drives everything below it: the dataset, the filter
 * model and the setting. "3D U-Net only" is a setting like the others, so
 * before and after are always one click apart.
 *
 * Every tile and chart answers one question, written as its heading. All
 * figures come from /api/matrix, /api/candidates and /api/statistics.
 * "Removed" is fp_removed (false positives only), never candidates_rejected,
 * which also counts real aneurysms.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { api, fmt, int, pct, type Clf, type FieldMark, type Matrix, type MatrixRow, type Maybe, type Setting, type StatRow } from '../api';
import { MODEL_NAME, NO_FILTER, SETTING_NAME, SETTING_NOTE, systemName, systemShort } from '../naming';
import { Chart, C, edgeOf, axisText, valueAxis } from '../charts/Chart';
import { ScoreChart } from '../charts/ScoreChart';
import { CountUp, Switch } from '../live/bits';
import { Disclosure, Loading, Unavailable, useDataset } from '../ui/primitives';
import { RevealSection } from '../ui/Reveal';
import '../styles/results.css';

type Level = 'none' | Setting;
const LEVELS: { value: Level; label: string }[] = [{ value: 'none', label: NO_FILTER },
  ...(Object.keys(SETTING_NAME) as Setting[]).map(value => ({ value, label: SETTING_NAME[value] }))];
const find = (m: Matrix, clf: Clf, level: Level) => m.rows.find(r => level === 'none' ? r.family === 'baseline'
  : r.family === clf && r.setting === SETTING_NAME[level]);

export function Overview() {
  const { dataset, setDataset } = useDataset();
  const [both, setBoth] = useState<Record<string, Maybe<Matrix>>>({});
  const [marks, setMarks] = useState<Record<string, FieldMark[]>>({});
  const [stats, setStats] = useState<StatRow[]>([]);
  const [clf, setClf] = useState<Clf>('rf');
  const [level, setLevel] = useState<Level>('aggressive');
  useEffect(() => {
    let on = true;
    for (const d of ['internal', 'external'] as const) {
      api.matrix(d).then(r => on && setBoth(p => ({ ...p, [d]: r })));
      api.fieldMarks(d).then(r => on && r.available && setMarks(p => ({ ...p, [d]: r.rows })));
    }
    api.stats().then(r => { if (on && r.available) setStats((r as unknown as { rows: StatRow[] }).rows); });
    return () => { on = false; };
  }, []);

  const got = both[dataset];
  if (!got) return <Loading what="the results" />;
  if (!got.available) return <Unavailable reason={got.reason} />;
  const m = got, base = find(m, clf, 'none'), row = find(m, clf, level);
  if (!row || !base) return <Unavailable reason="Some rows are missing from the results table." />;
  const rows = marks[dataset], off = level === 'none';
  const L = row.lesion;

  return (
    <div className="results">
      <header className="page-head">
        <h1>Results dashboard</h1>
        <p>Choose a test set, a filter and a setting. Every chart updates. Point at any underlined word to see what it means.</p>
      </header>

      <div className="d-bar" role="group" aria-label="Choose what to show">
        <div><span>Test scans</span><Switch label="Test scans" value={dataset} onChange={setDataset}
          options={[{ value: 'internal', label: 'Lausanne' }, { value: 'external', label: 'Royal Brisbane' }]} /></div>
        <div><span>Filter model</span><Switch<Clf> label="Filter model" value={clf} onChange={setClf}
          options={[{ value: 'rf', label: MODEL_NAME.rf }, { value: 'svm', label: MODEL_NAME.svm }]} /></div>
        <div className="d-wide"><span>Setting</span><Switch<Level> label="Setting" value={level} onChange={setLevel} options={LEVELS} /></div>
        <p>{off ? <>Showing stage 1 by itself: the 3D U-Net with no filter.</>
          : <>Showing 3D U-Net + {MODEL_NAME[clf]} filter. <b>{SETTING_NAME[level as Setting]}:</b> {SETTING_NOTE[level as Setting].plain} The goal in training was to keep {level === 'conservative' ? '' : 'at least '}{SETTING_NOTE[level as Setting].keep} of the aneurysms.</>}</p>
      </div>

      <section className="d-kpis" aria-label="Main numbers" aria-live="polite">
        <Kpi term="fp-scan" name="False positives per scan" better="Lower is better" value={row.fp_per_scan} dp={1} before={fmt(base.fp_per_scan, 1)} share={(row.fp_per_scan ?? 0) / (base.fp_per_scan || 1)} colour={C.fp} off={off} />
        <Kpi term="fp-removed" name="False positives removed" better="Higher is better" value={row.fp_rejected_pct ?? 0} dp={1} unit="%" before="0%" share={(row.fp_rejected_pct ?? 0) / 100} colour={C.base} off={off} />
        <Kpi term="sensitivity" name="Sensitivity" better="Higher is better" value={row.sensitivity_pct} dp={1} unit="%" before={pct(base.sensitivity_pct)} share={(row.sensitivity_pct ?? 0) / 100} colour={C.tp} off={off} note={`${L.tp} of ${L.annotated} aneurysms found`} />
        <Kpi term="precision" name="Precision" better="Higher is better" value={row.precision_pct} dp={1} unit="%" before={pct(base.precision_pct)} share={(row.precision_pct ?? 0) / 100} colour={C.tp} off={off} />
      </section>

      <div className="d-grid">
        <Card span={7} title="What the filter removed and kept" sub={`All ${int(m.candidates)} candidates from the 3D U-Net`}>
          <Split total={row.candidate.fp + (row.candidate.tn ?? 0)} name="False positives" parts={[
            { n: row.candidate.tn ?? 0, t: 'removed', c: 'good' }, { n: row.candidate.fp, t: 'kept', c: 'fp' }]} />
          <Split total={row.candidate.tp + row.candidate.fn} name="Real aneurysms" parts={[
            { n: row.candidate.tp, t: 'kept', c: 'tp' }, { n: row.candidate.fn, t: 'removed by mistake', c: 'lost' }]} />
          <p className="d-say">{off ? 'Without a filter, every candidate is kept.' : !row.fp_removed ? `The ${MODEL_NAME[clf]} filter removed nothing at this setting. Its cut-off is so low that every candidate passes. Choose Primary or Aggressive to see the filter work.` : <>The filter removed <b>{int(row.fp_removed)}</b> false positives. It also removed <b>{row.candidate.fn}</b> {row.candidate.fn === 1 ? 'candidate that was' : 'candidates that were'} a real aneurysm.</>}</p>
        </Card>
        <Card span={5} title={`What happened to the ${L.annotated} aneurysms`} sub="Each aneurysm is counted once">
          <Outcomes row={row} />
        </Card>

        <Card span={12} title="Confusion matrices: before and after the filter" sub="Read each column from top to bottom. Blue cells are correct. Red and purple cells are mistakes.">
          <Matrices base={base} row={row} off={off} />
        </Card>

        <Card span={12} title="Model comparison" sub="All 8 systems on the same scans. The selected system is in colour. Select a row to change it.">
          <Models m={m} stats={stats} picked={row} onPick={r => { if (r.family === 'baseline') setLevel('none'); else if (r.family !== 'prior-art') { setClf(r.family as Clf); setLevel(r.setting.toLowerCase() as Setting); } }} />
        </Card>

        <Card span={6} title="Sensitivity against false positives" sub="The best place is the top left: many aneurysms found, few false positives.">
          <Tradeoff m={m} picked={row} />
        </Card>
        <Card span={6} title="Results at two hospitals" sub="The system was trained on Lausanne scans. Royal Brisbane was new to it.">
          {both.external?.available && both.internal?.available
            ? <Sites home={both.internal} away={both.external} clf={clf} level={off ? 'aggressive' : level} /> : <Loading what="both hospitals" />}
        </Card>

        <Card span={6} title="False positives on each scan" sub={`One bar for each of the ${m.scans} scans, from most to fewest`}>
          {rows ? <PerScan rows={rows} clf={clf} level={level} scans={m.scans} /> : <Loading what="each scan" />}
        </Card>

        <Card span={6} title="How the filter scored the candidates" sub={`${MODEL_NAME[clf]} score. Candidates to the left of the cut-off are removed.`}>
          <ul className="rx-key"><li><i className="sq fp" />False positive, kept</li><li><i className="sq tp" />Aneurysm, kept</li><li><i className="sq off" />False positive, removed</li><li><i className="sq lost" />Aneurysm, removed by mistake</li></ul>
          {rows ? <ScoreChart key={dataset + clf} rows={rows} clf={clf} setting={off ? null : level as Setting} height={300} /> : <Loading what="the scores" />}
        </Card>
      </div>

      <RevealSection className="r-exact"><Exact m={m} /></RevealSection>
    </div>
  );
}

function Card({ span, title, sub, children }: { span: number; title: string; sub: string; children: ReactNode }) {
  return <RevealSection className={`card d-card s${span}`} aria-label={title}><header><h2>{title}</h2><p>{sub}</p></header>{children}</RevealSection>;
}

function Kpi({ term, name, value, dp, unit = '', before, better, share, colour, off, note }: {
  term: string; name: string; value: number | null; dp: number; unit?: string; before: string; better: string; share: number; colour: string; off: boolean; note?: string }) {
  return (
    <div className="card d-kpi" data-term={term}>
      <h2>{name}</h2>
      <p className="d-num">{value == null ? '—' : <><CountUp value={value} dp={dp} ms={900} />{unit}</>}</p>
      <span className="d-meter" aria-hidden="true"><i style={{ width: `${Math.max(1, Math.min(1, share) * 100)}%`, background: colour, '--edge': edgeOf(colour) } as CSSProperties} /></span>
      <p>{off ? note ?? better : <>{note ? note + '. ' : ''}{NO_FILTER}: <b>{before}</b></>}</p>
      {!off && <p className="d-better">{better}</p>}
    </div>
  );
}

function Split({ name, total, parts }: { name: string; total: number; parts: { n: number; t: string; c: string }[] }) {
  return (
    <div className="d-split">
      <h3>{name} <span>{int(total)}</span></h3>
      <div>{parts.map(p => { const w = p.n / (total || 1) * 100; return <span key={p.t} className={p.c} style={{ width: `${w}%` }} title={`${int(p.n)} ${p.t}`}>
        {w > 24 && <><b>{int(p.n)}</b> {p.t}</>}</span>; })}</div>
      <p>{parts.filter(p => p.n && p.n / (total || 1) <= .24).map(p => <span key={p.t}><i className={'sq ' + (p.c === 'good' ? 'off' : p.c)} />{int(p.n)} {p.t}</span>)}</p>
    </div>
  );
}

function Outcomes({ row }: { row: MatrixRow }) {
  const L = row.lesion;
  const option = useMemo(() => {
    const data = [{ value: L.tp, name: 'Found', c: C.tp }, { value: L.lost_to_filter, name: 'Removed by the filter', c: C.lost }, { value: L.never_proposed, name: 'Missed by the 3D U-Net', c: C.off }];
    return {
      tooltip: { trigger: 'item', formatter: (p: { name: string; value: number; percent: number }) => `<b>${p.value} of ${L.annotated}</b> (${p.percent.toFixed(1)}%)<br/>${p.name}` },
      graphic: [{ id: 'n', type: 'text', left: 'center', top: '40%', silent: true, style: { text: `${L.tp} of ${L.annotated}`, font: '600 20px "Mona Sans Variable"', fill: C.ink, textAlign: 'center' } },
        { id: 't', type: 'text', left: 'center', top: '53%', silent: true, style: { text: 'found', font: '500 13px "Mona Sans Variable"', fill: C.quiet, textAlign: 'center' } }],
      series: [{ type: 'pie', radius: ['64%', '94%'], label: { show: false }, padAngle: 1.5, itemStyle: { borderRadius: 6 }, data: data.map(d => ({ value: d.value, name: d.name, itemStyle: { color: d.c, borderColor: edgeOf(d.c), borderWidth: 1 } })) }],
    };
  }, [L]);
  return <div className="d-donut"><Chart option={option} height={190} label={`${L.tp} of ${L.annotated} aneurysms found`} />
    <ul><li><i className="sq tp" /><b>{L.tp}</b> found</li><li><i className="sq lost" /><b>{L.lost_to_filter}</b> removed by the filter</li><li><i className="sq off" /><b>{L.never_proposed}</b> missed by the 3D U-Net</li></ul></div>;
}

type Unit = 'candidate' | 'scan' | 'patient';
function Matrices({ base, row, off }: { base: MatrixRow; row: MatrixRow; off: boolean }) {
  const [unit, setUnit] = useState<Unit>('candidate');
  const each = { candidate: 'candidates', scan: 'scans', patient: 'patients' }[unit];
  return (
    <>
      <Switch<Unit> label="What to count" value={unit} onChange={setUnit} options={[{ value: 'candidate', label: 'Count candidates' }, { value: 'scan', label: 'Count scans' }, { value: 'patient', label: 'Count patients' }]} />
      <div className="d-cms">
        <Confusion title={NO_FILTER} cells={base[unit]} unit={unit} />
        <Confusion title={off ? 'Choose a setting above to compare' : systemName(row)} cells={off ? null : row[unit]} unit={unit} />
      </div>
      <p className="d-say">{unit === 'candidate' ? `This counts the ${each} from the 3D U-Net. An aneurysm that the 3D U-Net never marked has no candidate, so it is not in this table.`
        : `A ${unit} counts as marked if at least one candidate is left on it. ${row[unit].control ? '' : `This test set has no healthy ${each}, so the right column is empty.`}`}</p>
    </>
  );
}

function Confusion({ title, cells, unit }: { title: string; cells: { tp: number; fp: number; fn: number; tn: number | null } | null; unit: Unit }) {
  const has = unit === 'candidate' ? ['Real aneurysm', 'Not an aneurysm'] : ['Has an aneurysm', 'Healthy'];
  const did = unit === 'candidate' ? ['Kept', 'Removed'] : ['Marked', 'Not marked'];
  const cell = (n: number, of: number, k: string, name: string, term: string) => (
    <td className={k + (n ? '' : ' zero')} data-term={term}><b>{int(n)}</b><span>{name}</span><small>{of ? `${pct(n / of * 100)} of column` : 'none in this set'}</small></td>);
  return (
    <figure className="d-cm">
      <figcaption>{title}</figcaption>
      {!cells ? <div className="d-cm-none">No filter is selected</div> :
        <table>
          <thead><tr><td /><th scope="colgroup" colSpan={2}>The truth</th></tr><tr><td /><th scope="col">{has[0]}</th><th scope="col">{has[1]}</th></tr></thead>
          <tbody>
            <tr><th scope="row"><span>System</span>{did[0]}</th>{cell(cells.tp, cells.tp + cells.fn, 'ok', 'True positive', 'tp')}{cell(cells.fp, cells.fp + (cells.tn ?? 0), 'fp', 'False positive', 'fp')}</tr>
            <tr><th scope="row"><span>System</span>{did[1]}</th>{cell(cells.fn, cells.tp + cells.fn, 'fn', 'False negative', 'fn')}{cell(cells.tn ?? 0, cells.fp + (cells.tn ?? 0), 'ok', 'True negative', 'tn')}</tr>
          </tbody>
        </table>}
    </figure>
  );
}

function Models({ m, stats, picked, onPick }: { m: Matrix; stats: StatRow[]; picked: MatrixRow; onPick: (r: MatrixRow) => void }) {
  const top = Math.max(...m.rows.map(r => r.fp_per_scan ?? 0), 1);
  const ci = (r: MatrixRow, metric: string) => {       // recorded for the reference systems and the Primary setting
    if (r.setting !== 'Primary' && r.family !== 'baseline' && r.family !== 'prior-art') return null;
    const key = { baseline: 'Baseline', 'prior-art': 'Volume threshold', rf: 'Hybrid-RF', svm: 'Hybrid-SVM' }[r.family];
    return stats.find(s => s.Test.startsWith('Bootstrap') && s.Comparison === key && s.Metric === metric && (s.Cohort === 'External') === (m.dataset === 'external')) ?? null;
  };
  const bar = (share: number, text: string, colour: string, c: StatRow | null, scale: number) => (
    <span className="d-cell"><span className="d-track"><i style={{ width: `${Math.max(.6, share * 100)}%`, background: colour, '--edge': edgeOf(colour) } as CSSProperties} />
      {c && c.CI_low != null && c.CI_high != null && <em style={{ left: `${c.CI_low / scale * 100}%`, width: `${(c.CI_high - c.CI_low) / scale * 100}%` }} title={`95% confidence interval: ${c.CI_low.toFixed(1)} to ${c.CI_high.toFixed(1)}`} />}</span><b>{text}</b></span>);
  const scaleFp = top * 1.06;
  return (
    <div className="tbl-wrap" tabIndex={0}>
      <table className="d-models">
        <thead><tr><th>System</th><th>False positives per scan</th><th>Sensitivity</th><th className="n">Precision</th><th className="n">F1</th><th className="n">Aneurysms removed by filter</th></tr></thead>
        <tbody>{m.rows.map(r => {
          const on = r.label === picked.label, can = r.family !== 'prior-art';
          return <tr key={r.label} className={(on ? 'on' : '') + (can ? ' can' : '')} onClick={() => can && onPick(r)}>
            <th scope="row">{can ? <button type="button" aria-pressed={on}>{systemShort(r)}</button> : systemShort(r)}</th>
            <td>{bar((r.fp_per_scan ?? 0) / scaleFp, fmt(r.fp_per_scan, 1), on ? C.fp : C.other, ci(r, 'FP per scan'), scaleFp)}</td>
            <td>{bar((r.sensitivity_pct ?? 0) / 100, pct(r.sensitivity_pct), on ? C.tp : C.other, ci(r, 'Sensitivity (%)'), 100)}</td>
            <td className="n">{pct(r.precision_pct)}</td><td className="n">{fmt(r.f1, 3)}</td><td className="n">{r.family === 'baseline' ? '—' : r.lesion.lost_to_filter}</td></tr>;
        })}</tbody>
      </table>
      <p className="d-say"><i className="d-ci" aria-hidden="true" />The thin black line is the 95% confidence interval. It was calculated for the 3D U-Net, the size rule and the Primary settings.</p>
    </div>
  );
}

function Tradeoff({ m, picked }: { m: Matrix; picked: MatrixRow }) {
  const option = useMemo(() => {
    /* Two systems can have the same result; they share one point and one label. */
    const at = new Map<string, MatrixRow[]>();
    m.rows.forEach(r => { const k = `${r.fp_per_scan?.toFixed(2)}|${r.sensitivity_pct?.toFixed(2)}`; at.set(k, [...(at.get(k) ?? []), r]); });
    const lo = Math.floor(Math.min(...m.rows.map(r => r.sensitivity_pct ?? 100)) / 10) * 10 - 0;
    const short = (r: MatrixRow) => r.family === 'baseline' ? NO_FILTER : r.family === 'prior-art' ? 'Size rule' : `${r.family === 'rf' ? 'RF' : 'SVM'} ${r.setting}`;
    return {
      grid: { left: 58, right: 24, top: 24, bottom: 54 },
      xAxis: valueAxis('False positives per scan (fewer is better)', { nameGap: 32, min: 0, max: Math.ceil(Math.max(...m.rows.map(r => r.fp_per_scan ?? 0)) / 5) * 5 + 3 }),
      yAxis: valueAxis('Sensitivity', { min: Math.max(0, lo - 5), max: Math.min(100, Math.ceil((Math.max(...m.rows.map(r => r.sensitivity_pct ?? 0)) + 4) / 5) * 5), nameGap: 44, axisLabel: { ...axisText, formatter: '{value}%' } }),
      tooltip: { trigger: 'item', formatter: (p: { data: { r: MatrixRow[] } }) => p.data.r.map(r => `<b>${systemShort(r)}</b>`).join('<br/>') + `<br/>${fmt(p.data.r[0].fp_per_scan, 1)} false positives per scan<br/>${pct(p.data.r[0].sensitivity_pct)} sensitivity` },
      series: [{ type: 'scatter', data: [...at.values()].map(r => {
        const on = r.some(x => x.label === picked.label), right = (r[0].fp_per_scan ?? 0) > 16;
        return { value: [r[0].fp_per_scan, r[0].sensitivity_pct], r, symbolSize: on ? 20 : 14, itemStyle: { color: on ? C.on : C.other, borderColor: on ? C.ink : 'rgba(13,26,31,.4)', borderWidth: on ? 2.5 : 1 },
          label: { show: true, position: r[0].family === 'prior-art' ? 'top' : r[0].family === 'svm' && r[0].setting === 'Conservative' ? 'top' : right && r[0].family === 'baseline' ? 'bottom' : r[0].setting === 'Aggressive' && r[0].family === 'rf' ? 'top' : 'right', distance: 7, formatter: r.map(short).join('\n'), color: C.ink, fontSize: 12, fontWeight: on ? 700 : 450, lineHeight: 17 } };
      }) }],
    };
  }, [m, picked]);
  return <Chart key={m.dataset} option={option} height={350} label="Sensitivity and false positives per scan for all 8 systems" />;
}

function Sites({ home, away, clf, level }: { home: Matrix; away: Matrix; clf: Clf; level: Level }) {
  const option = useMemo(() => {
    const rows = [home, away].map(m => [find(m, clf, 'none')!, find(m, clf, level)!]);
    const names = ['Lausanne\n(same hospital)', 'Royal Brisbane\n(new hospital)'];
    const bars = (grid: number, get: (r: MatrixRow) => number, say: (r: MatrixRow) => string, on: string) => [0, 1].map(k => ({
      name: k ? 'With the filter' : NO_FILTER, type: 'bar', xAxisIndex: grid, yAxisIndex: grid, barMaxWidth: 58, barGap: '14%',
      data: rows.map(p => ({ value: get(p[k]), say: say(p[k]), itemStyle: { color: k ? on : C.off, borderColor: edgeOf(k ? on : C.off), borderWidth: 1, borderRadius: [6, 6, 0, 0] } })),
      label: { show: true, position: 'top', color: C.ink, fontWeight: 600, fontSize: 12, formatter: (p: { data: { say: string } }) => p.data.say } }));
    const cat = (i: number) => ({ type: 'category', gridIndex: i, data: names, axisTick: { show: false }, axisLine: { lineStyle: { color: '#A9B7B9' } }, axisLabel: { ...axisText, fontSize: 12, lineHeight: 17, interval: 0 } });
    const head = (text: string, left: string) => ({ type: 'text', left, top: 6, silent: true, style: { text, font: '600 13.5px "Mona Sans Variable"', fill: C.ink } });
    return {
      grid: [{ left: 4, width: '45%', top: 62, bottom: 48 }, { right: 4, width: '45%', top: 62, bottom: 48 }],
      graphic: [head('False positives per scan', '1%'), head('Sensitivity', '55%')],
      xAxis: [cat(0), cat(1)], yAxis: [0, 1].map(i => ({ type: 'value', gridIndex: i, show: false, max: i ? 100 : undefined })),
      tooltip: { trigger: 'item', formatter: (p: { seriesName: string; name: string; data: { say: string } }) => `${p.name.replace('\n', ' ')}<br/>${p.seriesName}: <b>${p.data.say}</b>` },
      series: [...bars(0, r => r.fp_per_scan ?? 0, r => fmt(r.fp_per_scan, 1), C.fp), ...bars(1, r => r.sensitivity_pct ?? 0, r => pct(r.sensitivity_pct), C.tp)],
    };
  }, [home, away, clf, level]);
  return <><ul className="rx-key"><li><i className="sq off" />{NO_FILTER}</li><li><i className="sq fp" /><i className="sq tp" />With the filter</li></ul>
    <Chart option={option} height={300} label="False positives per scan and sensitivity at both hospitals, before and after the filter" />
    <p className="d-say">The filter still removed most false positives at the new hospital, but the 3D U-Net found fewer aneurysms there.</p></>;
}

function PerScan({ rows, clf, level, scans }: { rows: FieldMark[]; clf: Clf; level: Level; scans: number }) {
  const option = useMemo(() => {
    const by = new Map<string, { a: number; k: number }>();
    for (const r of rows) {
      const s = by.get(r.subject_id) ?? { a: 0, k: 0 }; by.set(r.subject_id, s);
      if (r.label === 'FP') { s.a++; if (level === 'none' || r[`${clf}_keep_${level}`]) s.k++; }
    }
    const list = [...by].map(([id, v]) => ({ id, ...v })).sort((x, y) => y.a - x.a);
    return {
      grid: { left: 58, right: 8, top: 16, bottom: 40 },
      xAxis: { type: 'category', data: list.map(l => l.id), axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: '#A9B7B9' } }, name: 'Scans', nameLocation: 'middle', nameGap: 16, nameTextStyle: { color: C.quiet, fontSize: 13 } },
      yAxis: valueAxis('False positives'),
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(13,26,31,.06)' } }, formatter: (p: { dataIndex: number }[]) => { const l = list[p[0].dataIndex]; return `Scan ${l.id}<br/>${NO_FILTER}: <b>${l.a}</b><br/>${level === 'none' ? '' : `Kept by the filter: <b>${l.k}</b><br/>Removed: <b>${l.a - l.k}</b>`}`; } },
      series: [{ name: 'Kept', type: 'bar', stack: 's', barCategoryGap: '22%', data: list.map(l => l.k), itemStyle: { color: C.fp, borderColor: C.edge, borderWidth: .5 } },
        { name: 'Removed', type: 'bar', stack: 's', data: list.map(l => l.a - l.k), itemStyle: { color: C.off, borderColor: C.edge, borderWidth: .5, borderRadius: [3, 3, 0, 0] } }],
    };
  }, [rows, clf, level]);
  return <><ul className="rx-key"><li><i className="sq fp" />Kept: still marked after the filter</li><li><i className="sq off" />Removed by the filter</li></ul>
    <Chart option={option} height={305} label={`False positives kept and removed on each of ${scans} scans`} /></>;
}

function Exact({ m }: { m: Matrix }) {
  return (
    <>
      <Disclosure summary="Table with the exact numbers">
        <div className="tbl-wrap" tabIndex={0}>
          <table className="tbl">
            <thead><tr><th>System</th><th className="num">False positives per scan</th><th className="num">False positives removed</th>
              <th className="num">Aneurysms found (sensitivity)</th><th className="num">Missed by the 3D U-Net</th><th className="num">Removed by the filter</th><th className="num">Healthy scans with no marks (specificity)</th></tr></thead>
            <tbody>{m.rows.map(r => <tr key={r.label}><td>{systemName(r)}</td>
              <td className="num">{fmt(r.fp_per_scan)}</td>
              <td className="num">{r.fp_removed == null ? '—' : `${int(r.fp_removed)} of ${int(m.fp_proposed)} (${pct(r.fp_rejected_pct, 2)})`}</td>
              <td className="num">{r.lesion.tp} of {r.lesion.annotated} ({pct(r.lesion.sensitivity_pct, 2)})</td>
              <td className="num">{r.lesion.never_proposed}</td><td className="num">{r.lesion.lost_to_filter}</td>
              <td className="num">{r.scan.control ? `${r.scan.tn} of ${r.scan.control}` : 'No healthy scans'}</td></tr>)}</tbody>
          </table>
        </div>
      </Disclosure>
      <p className="results-more"><a href="#comparison">Model comparison details</a><a href="#candidates">List of all candidates</a><a href="#limitations">Limits of this study</a></p>
    </>
  );
}

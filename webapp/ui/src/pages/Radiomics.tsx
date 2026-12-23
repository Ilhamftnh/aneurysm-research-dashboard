/* How the filter works.
 *
 * One real aneurysm and one real false positive from the same scan go through
 * the same four steps: cut out, measure, compare, decide. Every value is the
 * recorded one (/api/candidate/.../features); "usual" is the median of each
 * group on the test scans.
 */
import { useEffect, useMemo, useState } from 'react';
import { api, type Candidate, type FieldMark, type Geometry, type Matrix, type Setting } from '../api';
import { LEAD_SCAN } from './Start';
import { GROUPS, MEASURES, votes, type FeatureValue, type Group } from '../radiomics';
import { MODEL_NAME, SETTING_NAME, SETTING_NOTE } from '../naming';
import { MeasureChart } from '../live/MeasureChart';
import { VoxelPatch } from '../live/VoxelPatch';
import { ScoreChart } from '../charts/ScoreChart';
import { Chart, C, axisText, nameText } from '../charts/Chart';
import { Loading, Unavailable } from '../ui/primitives';
import { RevealSection } from '../ui/Reveal';
import { Icon } from '../shell/Icon';
import '../styles/radiomics.css';

const kept = (c: Candidate, s: Setting = 'aggressive') => c.keep.rf[s];
const SETTINGS = (Object.keys(SETTING_NAME) as Setting[]).map(value => ({ value, label: SETTING_NAME[value] }));

function useFeatures(id?: string) {
  const [v, setV] = useState<{ id: string; f: FeatureValue[] } | null>(null);
  useEffect(() => {
    if (!id) return; let on = true;
    api.candidateFeatures(id, 'internal').then(r => { if (on && r.available) setV({ id, f: r.features }); });
    return () => { on = false; };
  }, [id]);
  return v?.f ?? null;
}

export function Radiomics() {
  const [g, setG] = useState<Geometry | null>(null);
  const [rows, setRows] = useState<FieldMark[] | null>(null);
  const [m, setM] = useState<Matrix | null>(null);
  const [weights, setWeights] = useState<Record<string, unknown>[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pick, setPick] = useState(0);
  const [setting, setSetting] = useState<Setting>('aggressive');
  useEffect(() => {
    let on = true;
    api.geometry(LEAD_SCAN).then(r => { if (on) r.available ? setG(r) : setProblem(r.reason); });
    api.fieldMarks('internal').then(r => { if (on && r.available) setRows(r.rows); });
    api.matrix('internal').then(r => { if (on && r.available) setM(r); });
    api.features().then(r => { if (on && r.available) setWeights(r.rows); });
    return () => { on = false; };
  }, []);
  const real = g?.candidates.find(c => c.label === 'TP');
  const wrong = useMemo(() => g?.candidates.filter(c => c.label === 'FP').sort((a, b) => (a.rf_score ?? 0) - (b.rf_score ?? 0)) ?? [], [g]);
  const fp = wrong[pick % Math.max(1, wrong.length)];
  const fReal = useFeatures(real?.candidate_id), fFp = useFeatures(fp?.candidate_id);

  return (
    <div className="rx">
      <header className="page-head">
        <h1>How the radiomics filter works</h1>
        <p>The 3D U-Net marks many spots. Radiomics turns each spot into numbers. The filter uses those numbers to decide which spots to keep.</p>
      </header>

      {problem ? <Unavailable reason={problem} /> : !g || !real || !fp ? <Loading what="two candidates from a real scan" /> : <>
        <section className="rx-cut" aria-labelledby="rx1">
          <header><span>1</span><div><h2 id="rx1">Cut each candidate out of the scan</h2>
            <p>These two spots are from the same person. The 3D U-Net marked both. Each small square is one point of the scan with one brightness value.</p></div></header>
          <div className="rx-pair">
            <Specimen c={real} g={g} title="A real aneurysm" />
            <Specimen c={fp} g={g} title="A false positive">
              <button type="button" className="btn ghost sm" onClick={() => setPick(n => (n + 1) % wrong.length)}>Show another <Icon name="chevron" size={15} /></button>
            </Specimen>
          </div>
        </section>

        <RevealSection className="rx-what" aria-labelledby="rx2">
          <header><span>2</span><div><h2 id="rx2">Measure it with radiomics</h2>
            <p>110 measurements were taken of every candidate. The 11 most useful were kept: 9 are radiomics, and 2 describe the location and the 3D U-Net’s confidence.</p></div></header>
          <ul>{(['shape', 'brightness', 'texture'] as Group[]).map(k => (
            <li className="card" key={k}><Sketch kind={k} /><h3>{GROUPS[k].name}</h3><p>{GROUPS[k].say}</p></li>))}</ul>
        </RevealSection>

        <RevealSection className="rx-compare" aria-labelledby="rx3">
          <header><span>3</span><div><h2 id="rx3">Check what each measurement suggests</h2>
            <p>Each measurement is a clue. The filter compares the candidate with known aneurysms and known false positives.</p></div></header>
          <div className="card">
            <ul className="rx-how" aria-label="How to read the chart">
              <li><span className="mx-bar yes"><i style={{ width: '34%' }} /></span><span><b>Blue, to the right:</b> looks like an aneurysm</span></li>
              <li><span className="mx-bar no"><i style={{ width: '34%' }} /></span><span><b>Red, to the left:</b> looks like a false positive</span></li>
              <li><span className="mx-bar yes"><i style={{ width: '9%' }} /></span><span><b>Short bar:</b> a weak clue. A long bar is a strong clue.</span></li>
            </ul>
            <div className="rx-people">
              <button type="button" className="btn ghost sm" onClick={() => setPick(n => (n + 1) % wrong.length)}>Try another false positive</button>
              {[{ c: real, f: fReal, t: 'Real aneurysm' }, { c: fp, f: fFp, t: 'False positive' }].map(({ c, f, t }) => { const v = votes(f); return (
                <div key={t}><VoxelPatch scan={g.subject_id} pos={c.pos} shape={g.shape} real={c === real} />
                  <div><h3>{t}</h3>{v.of > 0 && <p><b>{v.yes} of {v.of}</b> clues point to an aneurysm</p>}</div></div>); })}
            </div>
            <MeasureChart series={[{ id: 'r', name: 'Real aneurysm', values: fReal }, { id: 'f', name: 'False positive', values: fFp }]} />
            <p className="rx-note">One clue alone can be wrong, so the filter uses all 11 together. Some clues count more than others, so it does not simply count them.</p>
          </div>
        </RevealSection>

        <RevealSection className="rx-decide" aria-labelledby="rx4">
          <header><span>4</span><div><h2 id="rx4">Give a score, then keep or remove</h2>
            <p>The {MODEL_NAME.rf} filter turns the 11 numbers into one score. Candidates below the cut-off are removed. The setting decides where the cut-off is.</p></div></header>
          <div className="rx-set" role="radiogroup" aria-label="Filter setting">
            {SETTINGS.map(s => {
              const r = m?.rows.find(x => x.family === 'rf' && x.setting === s.label);
              return <button key={s.value} type="button" role="radio" aria-checked={setting === s.value} className="card" onClick={() => setSetting(s.value)}>
                <h3>{s.label}</h3><p>{SETTING_NOTE[s.value].plain}</p>
                <p className="rx-goal">Goal in training: keep {s.value === 'conservative' ? '' : 'at least '}<b>{SETTING_NOTE[s.value].keep}</b> of the aneurysms</p>
                {r && !r.fp_removed && <p className="rx-goal"><b>On the test scans it removed nothing.</b></p>}
                {r && <dl><div><dt>False positives removed</dt><dd>{(r.fp_removed ?? 0).toLocaleString()}</dd></div>
                  <div><dt>Aneurysms removed by mistake</dt><dd className={r.lesion.lost_to_filter ? 'bad' : ''}>{r.lesion.lost_to_filter}</dd></div></dl>}
              </button>;
            })}
          </div>
          <div className="card">
            <h3>Filter score of every candidate in the test scans</h3>
            <ul className="rx-key"><li><i className="sq fp" />False positive, kept</li><li><i className="sq tp" />Aneurysm, kept</li><li><i className="sq off" />False positive, removed</li><li><i className="sq lost" />Aneurysm, removed by mistake</li></ul>
            {rows ? <ScoreChart rows={rows} clf="rf" setting={setting} /> : <Loading what="the scores" />}
            <div className="rx-verdicts">{[{ c: real, t: 'The aneurysm above' }, { c: fp, t: 'The false positive above' }].map(({ c, t }) =>
              <p key={t}><b>{t}</b> scored {(c.rf_score ?? 0) < .001 ? 'less than 0.001' : (c.rf_score ?? 0).toFixed(3)}: <strong className={kept(c, setting) === (c === real) ? 'yes' : 'no'}>{kept(c, setting) ? 'kept' : 'removed'}</strong> at the {SETTING_NAME[setting]} setting.</p>)}</div>
          </div>
        </RevealSection>

        {weights && <RevealSection className="rx-weights" aria-labelledby="rx5">
          <header><div><h2 id="rx5">Which measurements were the strongest clues</h2>
            <p>A method called LASSO picked these 11 from 110. A longer bar means it had more weight in telling aneurysms and false positives apart in the training data.</p></div></header>
          <div className="card"><Weights rows={weights} /></div>
        </RevealSection>}
      </>}
    </div>
  );
}

function Specimen({ c, g, title, children }: { c: Candidate; g: Geometry; title: string; children?: React.ReactNode }) {
  const real = c.label === 'TP', [X, Y] = g.shape;
  return (
    <figure className="panel-dark rx-spec">
      <figcaption><h3>{title}</h3>{children}</figcaption>
      <div className="rx-views">
        <div className="rx-whole" style={{ aspectRatio: `${X} / ${Y}` }}>
          <img src={`/api/scan/${g.subject_id}/slice.png?plane=axial&index=${Math.round(c.pos[2])}&slab=4&hi=99.8&gamma=2.4`} alt="The part of the scan the candidate comes from" />
          <i className={real ? 'real' : ''} style={{ left: `${(c.pos[0] + .5) / X * 100}%`, top: `${(Y - c.pos[1] - .5) / Y * 100}%`, width: `${28 / X * 100}%` }} />
        </div>
        <VoxelPatch scan={g.subject_id} pos={c.pos} shape={g.shape} real={real} />
      </div>
    </figure>
  );
}

/* Small drawings of what each family measures. Illustrations, not data. */
function Sketch({ kind }: { kind: Group }) {
  const cells = Array.from({ length: 24 }, (_, i) => i);
  if (kind === 'shape') return (
    <svg viewBox="0 0 240 96" className="rx-sketch" role="img" aria-label="A round shape beside a long thin shape">
      <circle cx="62" cy="48" r="30" fill={C.tp} stroke={C.tpEdge} /><rect x="128" y="34" width="100" height="24" rx="12" fill={C.fp} transform="rotate(-14 178 46)" />
    </svg>);
  if (kind === 'brightness') return (
    <svg viewBox="0 0 240 96" className="rx-sketch" role="img" aria-label="Points from dark to bright">
      {[18, 30, 52, 74, 60, 34, 20].map((h, i) => <rect key={i} x={8 + i * 33} y={92 - h} width="26" height={h} rx="5" fill={`hsl(195 14% ${20 + i * 11}%)`} />)}
    </svg>);
  return (
    <svg viewBox="0 0 240 96" className="rx-sketch" role="img" aria-label="A smooth pattern beside a mixed pattern">
      {[0, 1].map(s => cells.map(i => <rect key={s + '-' + i} x={8 + s * 124 + (i % 6) * 17} y={14 + Math.floor(i / 6) * 17} width="15" height="15" rx="3"
        fill={`hsl(195 14% ${s ? 22 + ((i * 37) % 60) : 58 + (i % 3) * 4}%)`} />))}
    </svg>);
}

function Weights({ rows }: { rows: Record<string, unknown>[] }) {
  const option = useMemo(() => {
    const data = rows.map(r => ({ v: Number(r.AbsCoefficient), down: Number(r.Coefficient) < 0, m: MEASURES.find(x => x.key === r.Feature) }))
      .filter(d => d.m).sort((a, b) => a.v - b.v);
    return {
      grid: { left: 8, right: 60, top: 8, bottom: 40, containLabel: true },
      xAxis: { type: 'value', name: 'Weak clue  →  Strong clue', nameLocation: 'middle', nameGap: 22, nameTextStyle: nameText, axisLabel: { show: false }, splitLine: { show: false } },
      yAxis: { type: 'category', data: data.map(d => d.m!.asks), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { ...axisText, fontSize: 14 } },
      tooltip: { trigger: 'item', formatter: (p: { dataIndex: number }) => { const d = data[p.dataIndex]; return `<b>${d.m!.name}</b><br/>LASSO weight: ${d.v.toFixed(3)}<br/>Technical name: ${d.m!.key}<br/>${d.down ? 'A higher value points to a false positive.' : 'A higher value points to an aneurysm.'}`; } },
      series: [{ type: 'bar', barWidth: '58%', data: data.map(d => ({ value: d.v, itemStyle: { color: GROUPS[d.m!.group].radiomics ? C.base : C.off, borderColor: C.edge, borderWidth: 1, borderRadius: [0, 5, 5, 0] } }))}],
    };
  }, [rows]);
  return <><ul className="rx-key"><li><i className="sq base" />Radiomics measurement</li><li><i className="sq off" />Location or 3D U-Net confidence</li></ul>
    <Chart option={option} height={330} label="Weight of each of the 11 measurements chosen by LASSO" /></>;
}

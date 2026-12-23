import { useMemo } from 'react';
import type { Clf, FieldMark, Setting } from '../api';
import { SETTING_NAME } from '../naming';
import { Chart, C, edgeOf, axisText, nameText } from './Chart';

/* How the filter splits the candidates. Each group is shown as a share of
   itself, because 1,862 false positives and 40 aneurysms cannot share one
   count axis. Bars left of the cut-off are removed. The bar edges are set so
   that each setting's cut-off falls exactly between two bars. */
export function ScoreChart({ rows, clf, setting, height = 340 }: { rows: FieldMark[]; clf: Clf; setting: Setting | null; height?: number }) {
  const option = useMemo(() => {
    const score = (r: FieldMark) => (clf === 'rf' ? r.rf_score : r.svm_score);
    const cut = (s: Setting) => Math.min(...rows.filter(r => r[`${clf}_keep_${s}`]).map(score));
    const [con, pri, agg] = [cut('conservative'), cut('primary'), cut('aggressive')];
    const max = Math.max(...rows.map(score)) + 1e-9, min = Math.min(...rows.map(score));
    const edges = clf === 'rf'
      ? [min, .001, .003, pri, .01, agg, .03, .06, .12, .25, max]
      : [...[-6, -5, -4, -3].filter(v => v > min && v < con), con, (con + pri) / 2, pri, agg, ...[-.8, -.3, .3, 1, 2].filter(v => v < max)];
    const all = [...new Set([min, ...edges, max])].sort((a, b) => a - b);
    const bins = all.slice(0, -1).map((lo, i) => ({ lo, hi: all[i + 1] }));
    const limit = setting ? { conservative: con, primary: pri, aggressive: agg }[setting] : -Infinity;
    const count = (label: 'TP' | 'FP') => bins.map(b => rows.filter(r => r.label === label && score(r) >= b.lo && (score(r) < b.hi)).length);
    const fp = count('FP'), tp = count('TP');
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0) || 1;
    const data = (n: number[], colour: string, gone: string) => n.map((v, i) => ({
      value: [i, v / sum(n) * 100], n: v, itemStyle: { color: bins[i].lo >= limit ? colour : gone, borderColor: edgeOf(colour), borderWidth: 1, borderRadius: [5, 5, 0, 0] } }));
    const cutAt = setting ? bins.findIndex(b => b.lo >= limit) - 0.5 : -1;
    const top = [fp, tp].map(n => 108 * Math.max(...n) / sum(n));
    const line = (show: boolean, i: number) => ({ silent: true, symbol: 'none', animation: false, lineStyle: { color: C.ink, width: 2, type: 'solid' },
      label: { show, formatter: setting ? `${SETTING_NAME[setting]} cut-off` : '', color: C.ink, fontSize: 12, fontWeight: 600, position: 'end' }, data: cutAt > 0 ? [[{ coord: [cutAt, 0] }, { coord: [cutAt, top[i]] }]] : [] });
    const axis = (i: number, show: boolean) => ({ type: 'value', gridIndex: i, min: -0.5, max: bins.length - 0.5, interval: 0.5, splitLine: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: '#A9B7B9' } }, axisLabel: { ...axisText, show, formatter: (v: number) => v === 0 ? 'Lowest' : v === bins.length - 1 ? 'Highest' : '' }, name: show ? 'Filter score' : '', nameLocation: 'middle', nameGap: 28, nameTextStyle: nameText });
    return {
      grid: [{ left: 8, right: 8, top: 62, height: (height - 190) / 2 }, { left: 8, right: 8, bottom: 52, height: (height - 190) / 2 }],
      xAxis: [axis(0, false), axis(1, true)],
      yAxis: [0, 1].map(i => ({ type: 'value', gridIndex: i, show: false, max: top[i] })),
      graphic: [
        { type: 'text', left: 8, top: 8, silent: true, style: { text: `False positives (${sum(fp).toLocaleString()})`, font: '600 13.5px "Mona Sans Variable"', fill: C.ink } },
        { type: 'text', left: 8, top: 62 + (height - 190) / 2 + 16, silent: true, style: { text: `Real aneurysms (${sum(tp)})`, font: '600 13.5px "Mona Sans Variable"', fill: C.ink } },
      ],
      tooltip: { trigger: 'item', formatter: (p: { data: { n: number }; dataIndex: number; seriesName: string }) =>
        `<b>${p.data.n.toLocaleString()}</b> ${p.seriesName} in this score range<br/>${bins[p.dataIndex].lo >= limit ? 'Kept by the filter' : 'Removed by the filter'}` },
      series: [
        { name: 'false positives', type: 'bar', barWidth: '88%', label: { show: true, position: 'top', color: C.text, fontSize: 12, formatter: (p: { data: { n: number } }) => p.data.n ? p.data.n.toLocaleString() : '' }, xAxisIndex: 0, yAxisIndex: 0, data: data(fp, C.fp, C.off), markLine: line(true, 0) },
        { name: 'real aneurysms', type: 'bar', barWidth: '88%', label: { show: true, position: 'top', color: C.text, fontSize: 12, formatter: (p: { data: { n: number } }) => p.data.n ? p.data.n.toLocaleString() : '' }, xAxisIndex: 1, yAxisIndex: 1, data: data(tp, C.tp, C.lost), markLine: line(false, 1) },
      ],
    };
  }, [rows, clf, setting, height]);
  return <Chart option={option} height={height} label={`Filter scores of all candidates. ${setting ? `The ${SETTING_NAME[setting]} cut-off removes everything to its left.` : 'No filter is applied.'}`} />;
}

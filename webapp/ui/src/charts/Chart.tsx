import { useEffect, useRef } from 'react';
import type { EChartsCoreOption, ECharts } from 'echarts/core';

/* One ECharts figure. Shared text, axis and tooltip styling lives here so
   every chart in the dashboard reads the same way. */
export const C = { ink: '#0D1A1F', text: '#3E4E55', quiet: '#58686F', line: '#DDE4E3', fp: '#E58F88', tp: '#B5D3E3', lost: '#9A86C9', edge: 'rgba(30,40,48,.34)', tpEdge: '#5F93B0', on: '#47718A', other: '#DEDEDB', off: '#ECEBE8', base: '#8795A1' };
/* The outline a fill needs: the pale blue takes a stronger one. */
export const edgeOf = (fill: string) => (fill === C.tp ? C.tpEdge : C.edge);
const FONT = '"Mona Sans Variable", system-ui, sans-serif';
export const axisText = { color: C.text, fontSize: 12.5, fontFamily: FONT };
export const nameText = { color: C.quiet, fontSize: 12.5, fontFamily: FONT };
export const valueAxis = (name: string, extra = {}) => ({ type: 'value', name, nameLocation: 'middle', nameGap: 38, nameTextStyle: nameText, axisLabel: axisText, splitLine: { lineStyle: { color: C.line } }, axisLine: { show: false }, axisTick: { show: false }, ...extra });

export function Chart({ option, height, label, onPick }: { option: EChartsCoreOption; height: number; label: string; onPick?: (p: { dataIndex: number; seriesName?: string }) => void }) {
  const host = useRef<HTMLDivElement>(null), chart = useRef<ECharts | null>(null);
  const now = useRef({ option, onPick }); now.current = { option, onPick };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const full = (o: EChartsCoreOption): EChartsCoreOption => ({
    animation: !calm, animationDuration: 900, animationDurationUpdate: 700, animationEasing: 'cubicOut',
    textStyle: { fontFamily: FONT, color: C.text, fontSize: 12.5 },
    ...o,
    tooltip: { backgroundColor: C.ink, borderWidth: 0, padding: [12, 16], textStyle: { color: '#fff', fontSize: 12.5, fontFamily: FONT }, extraCssText: 'border-radius:14px;box-shadow:0 18px 44px -12px rgba(11,23,28,.5);max-width:300px;white-space:normal', ...(o.tooltip as object) },
  });
  useEffect(() => {
    let dead = false; let ro: ResizeObserver | undefined;
    const io = new IntersectionObserver(([e]) => {     // drawn when first seen, so it animates in view
      if (!e.isIntersecting) return;
      io.disconnect();
      import('./echarts').then(({ echarts }) => {
        if (dead || !host.current) return;
        const c = echarts.init(host.current, null, { renderer: 'svg' }) as unknown as ECharts;
        chart.current = c; c.setOption(full(now.current.option));
        c.on('click', p => now.current.onPick?.(p as never));
        ro = new ResizeObserver(() => c.resize()); ro.observe(host.current);
      });
    }, { rootMargin: '-40px' });
    io.observe(host.current!);
    return () => { dead = true; io.disconnect(); ro?.disconnect(); chart.current?.dispose(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setOption(full(option), { notMerge: false }); }, [option]);
  return <div className="chart" ref={host} style={{ height }} role="img" aria-label={label} />;
}

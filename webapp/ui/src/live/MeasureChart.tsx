import { GROUPS, MEASURES, lean, type FeatureValue, type Group } from '../radiomics';

/* One bar per measurement, growing from the middle. To the right it looks more
   like an aneurysm, to the left more like a false positive, and a longer bar is
   a stronger clue. The middle is halfway between the median false positive and
   the median aneurysm of the test scans; a value equal to either median fills
   half of its side. */
export interface Series { id: string; name: string; values: FeatureValue[] | null }

export function MeasureChart({ series, groups, compact }: { series: Series[]; groups?: Group[]; compact?: boolean }) {
  const shown = groups ?? (Object.keys(GROUPS) as Group[]);
  const cell = (s: Series, key: string, name: string) => {
    const f = s.values?.find(v => v.feature === key), t = lean(f);
    if (!f) return <div className="mx-bar" key={s.id} />;
    if (t == null) return <div className="mx-bar none" key={s.id}><em>No clear clue</em></div>;
    const x = Math.max(-1, Math.min(1, t - 0.5)), yes = x > 0;
    const strong = Math.abs(x) > .45 ? 'much' : Math.abs(x) > .15 ? '' : 'slightly';
    const say = `${name}: ${strong ? strong + ' ' : ''}more like ${yes ? 'an aneurysm' : 'a false positive'}`;
    return <div className={'mx-bar ' + (yes ? 'yes' : 'no')} key={s.id} role="img" aria-label={`${s.name}. ${say}`} title={say}>
      <i style={{ width: `${Math.max(1.5, Math.abs(x) * 50)}%` }} /></div>;
  };
  return (
    <div className={'mx' + (compact ? ' compact' : '')} style={{ '--cols': series.length } as React.CSSProperties}>
      <div className="mx-row mx-head" aria-hidden="true"><span />{series.map(s =>
        <p key={s.id}><b>{compact ? 'False positive' : '← More like a false positive'}</b><b>{compact ? 'Aneurysm' : 'More like an aneurysm →'}</b></p>)}</div>
      {shown.map(g => (
        <section key={g} aria-label={GROUPS[g].name}>
          {!compact && <h4>{GROUPS[g].name}{!GROUPS[g].radiomics && <small>not radiomics</small>}</h4>}
          {MEASURES.filter(m => m.group === g).map(m => (
            <div className="mx-row" key={m.key}>
              <span>{compact ? <b>{m.name}</b> : <><b>{m.asks}</b><small>{m.name}</small></>}</span>
              {series.map(s => cell(s, m.key, m.name))}
            </div>))}
        </section>))}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Sidebar } from './shell/Sidebar';
import { DATASETS, DEFAULT_ROUTE, byId, parseHash } from './shell/routes';
import { DatasetCtx } from './ui/primitives';
import { JourneyNext } from './shell/JourneyNext';
import type { Dataset } from './api';
import { PAGES } from './pages';
import { TermTips } from './terms/TermTips';
import './terms/terms.css';

/* Pages that write their own visible <h1>. Everything else gets the route
   title as one in the bar above it. */
const OWN_H1 = new Set(['start', 'overview', 'studio', 'dataset', 'scan-guide', 'aneurysms', 'comparison', 'radiomics']);

/* Pages that place the choice of dataset among their own controls. */
const OWN_SCOPE = new Set(['studio']);

export function App() {
  const [{ route, sub }, setLocation] = useState(() => parseHash(location.hash));
  const [dataset, setDataset] = useState<Dataset>('internal');
  /* The rail: the reader's choice if there is one, else closed where the
     window is narrow. */
  const [rail, setRail] = useState<string | null>(() => { try { return localStorage.getItem('rail'); } catch { return null; } });
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 1240px)').matches);
  useEffect(() => {
    const q = matchMedia('(max-width: 1240px)'), on = () => setNarrow(q.matches);
    q.addEventListener('change', on); return () => q.removeEventListener('change', on);
  }, []);
  const closed = rail ? rail === 'closed' : narrow;
  const toggleRail = () => { const next = closed ? 'open' : 'closed'; setRail(next); try { localStorage.setItem('rail', next); } catch { /* private window */ } };
  const content = useRef<HTMLElement>(null);
  const lastRoute = useRef(route);

  /* A change of page is one movement: the old page leaves as the new one
     arrives, and the rail stays put. Browsers without view transitions, and
     readers who asked for less motion, get the new page at once. */
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const onHash = () => {
      const next = parseHash(location.hash);
      if (next.route === lastRoute.current) { setLocation(next); return; }
      lastRoute.current = next.route;
      const swap = () => {
        flushSync(() => setLocation(next));
        window.scrollTo({ top: 0, behavior: 'instant' });
        content.current?.focus({ preventScroll: true });
      };
      const doc = document as Document & { startViewTransition?: (run: () => void) => unknown };
      if (doc.startViewTransition && !calm.matches) doc.startViewTransition(swap);
      else swap();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const current = byId(route)!;
  const Page = PAGES[route] ?? PAGES[DEFAULT_ROUTE];
  const context = useMemo(() => ({ dataset, setDataset }), [dataset]);

  return (
    <DatasetCtx.Provider value={context}>
      <a className="skip shell-skip" href="#main" onClick={event => {
        event.preventDefault();
        content.current?.focus();
      }}>Skip to content</a>

      <div className={closed ? 'shell rail-closed' : 'shell'}>
        <Sidebar route={route} closed={closed} onToggle={toggleRail} />
        <div className="main">
          {((current.scoped && !OWN_SCOPE.has(route)) || !OWN_H1.has(route)) && (
            <div className="toolbar">
              {!OWN_H1.has(route) && <h1>{current.title}</h1>}
              {current.scoped && (
                <label className="toolbar-dataset">
                  <span>Scans from</span>
                  <select value={dataset} onChange={event => setDataset(event.target.value as Dataset)}>
                    {DATASETS.map(item => (
                      <option key={item.key} value={item.key}>{item.name} ({item.detail.toLowerCase()})</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          <main className="content" id="main" tabIndex={-1} ref={content}>
            <div className="page" key={route}>
              <Page sub={sub} />
              <JourneyNext route={route} />
            </div>
            <footer className="research-footer">
              Recorded research results on public, anonymised scans. For research and education only, not for diagnosis.
            </footer>
          </main>
        </div>
      </div>
      <TermTips />
    </DatasetCtx.Provider>
  );
}

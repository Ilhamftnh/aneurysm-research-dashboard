import { useEffect, useMemo, useRef, useState } from 'react';
import { Sidebar } from './shell/Sidebar';
import { DATASETS, DEFAULT_ROUTE, byId, parseHash } from './shell/routes';
import { DatasetCtx } from './ui/primitives';
import { JourneyNext } from './shell/JourneyNext';
import type { Dataset } from './api';
import { PAGES } from './pages';

/* Pages that write their own visible <h1>. Everything else gets the route
   title as a hidden one, so no page is left without a first-level heading —
   and no page ends up with two of them. */
const OWN_H1 = new Set(['research', 'overview', 'studio', 'dataset', 'scan-guide', 'aneurysms']);

export function App() {
  const [{ route, sub }, setLocation] = useState(() => parseHash(location.hash));
  const [dataset, setDataset] = useState<Dataset>('internal');
  const content = useRef<HTMLElement>(null);
  const lastRoute = useRef(route);

  useEffect(() => {
    const onHash = () => setLocation(parseHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (lastRoute.current === route) return;
    lastRoute.current = route;
    window.scrollTo({ top: 0, behavior: 'instant' });
    content.current?.focus({ preventScroll: true });
  }, [route]);

  const current = byId(route)!;
  const Page = PAGES[route] ?? PAGES[DEFAULT_ROUTE];
  const context = useMemo(() => ({ dataset, setDataset }), [dataset]);

  return (
    <DatasetCtx.Provider value={context}>
      <a className="skip shell-skip" href="#main" onClick={event => {
        event.preventDefault();
        content.current?.focus();
      }}>Skip to content</a>

      <div className="shell">
        <Sidebar route={route} />
        <div className="main">
          <div className="toolbar" role="region" aria-label="Page and dataset">
            <p className="toolbar-title">{current.title}</p>
            {current.scoped && (
              <label className="toolbar-dataset">
                <span>Dataset</span>
                <select value={dataset} onChange={event => setDataset(event.target.value as Dataset)}>
                  {DATASETS.map(item => (
                    <option key={item.key} value={item.key}>
                      {item.name} ({item.detail.toLowerCase()})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <main className="content" id="main" tabIndex={-1} ref={content}>
            <div className="page" key={route}>
              {!OWN_H1.has(route) && (
                <h1 className="vh">{current.title}</h1>
              )}
              <Page sub={sub} />
              <JourneyNext route={route} />
            </div>
            <footer className="research-footer">
              This demo shows recorded research results on previously collected scans. For research and education only.
            </footer>
          </main>
        </div>
      </div>
    </DatasetCtx.Provider>
  );
}

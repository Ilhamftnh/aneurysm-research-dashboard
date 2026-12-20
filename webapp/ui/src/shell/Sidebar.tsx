import { useEffect, useState } from 'react';
import { DATASETS, NAV_GROUPS, byId, railCurrent } from './routes';
import { Icon } from './Icon';
import { useDataset } from '../ui/primitives';

/* The primary navigation: a left rail grouped by what the reader wants
 * rather than by what the pages contain.
 *
 * The four headings — START HERE, SEE IT WORK, WHAT IT ACHIEVED, HOW WE
 * KNOW — are a reading order. The tab bar this replaced offered four equal
 * choices and said nothing about which to take first, which is the
 * complaint that started this: readers did not know where to look. The
 * headings also give the pages that were reachable only from inside
 * Methods & evidence — Model comparison, Limitations, the Artery atlas — a
 * place of their own.
 *
 * The dataset in view is pinned at the foot, so the cohort a figure belongs
 * to is on screen whatever page is open.
 *
 * The component keeps its name and props so App.tsx and the route tests do
 * not have to know the presentation changed.
 */
export function Sidebar({ route }: { route: string }) {
  const here = byId(route);
  const current = railCurrent(route);
  const { dataset, setDataset } = useDataset();
  const [open, setOpen] = useState(false);

  /* The rail is a drawer under 900px. Any navigation closes it. */
  useEffect(() => { setOpen(false); }, [route]);

  return (
    <>
      <div className="rail-bar">
        <button type="button" className="rail-toggle" aria-expanded={open}
                aria-controls="rail-nav" onClick={() => setOpen(v => !v)}>
          <Icon name="list" size={18} />
          <span>{open ? 'Close' : 'Menu'}</span>
        </button>
        <p className="rail-bar-title">{here?.title}</p>
      </div>

      <header className={'rail' + (open ? ' is-open' : '')} id="rail-nav">
        <a className="brand" href="#overview">
          <span className="brand-mark"><Icon name="scan" size={17} /></span>
          <span className="brand-text">
            <strong>FP-Reduction</strong>
            <small>Aneurysm research</small>
          </span>
        </a>

        <nav className="rail-nav" aria-label="Sections">
          {NAV_GROUPS.map(group => (
            <div className="rail-group" key={group.label}>
              <h2 className="rail-group-l">{group.label}</h2>
              <ul>
                {group.items.map(item => {
                  const on = current === item.id;
                  return (
                    <li key={item.id}>
                      <a href={`#${item.id}`} className="rail-link"
                         aria-current={on ? (route === item.id ? 'page' : 'location') : undefined}>
                        <Icon name={item.icon} size={15} />
                        <span>{item.label}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          <div className="rail-group rail-datasets">
            <h2 className="rail-group-l" id="rail-ds-l">Dataset</h2>
            <div className="rail-ds-group" role="radiogroup" aria-labelledby="rail-ds-l">
              {DATASETS.map(item => (
                <button key={item.key} type="button" role="radio" className="rail-ds"
                        aria-checked={dataset === item.key}
                        onClick={() => setDataset(item.key)}>
                  <i aria-hidden="true" />
                  <span>
                    <b>{item.name}</b>
                    <small>{item.detail} · {item.scans} scans</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </nav>

        <p className="research-status">
          <Icon name="info" size={14} />
          Research use only
        </p>
      </header>
      <button type="button" className="rail-scrim" hidden={!open} tabIndex={-1}
              aria-hidden="true" onClick={() => setOpen(false)} />
    </>
  );
}

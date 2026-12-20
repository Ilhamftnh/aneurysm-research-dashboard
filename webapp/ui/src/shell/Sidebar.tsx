import { useEffect, useRef, useState } from 'react';
import { JOURNEY_GROUPS, PRIMARY_LINKS, byId } from './routes';
import { Icon } from './Icon';

/* The journey rail.
 *
 * Six steps in reading order, under four headings that say what each group
 * of steps is for. JourneyNext walks the same list at the foot of every
 * page, so the rail and the "Next - 0n of 06" footer cannot disagree.
 *
 * Reconstructed. The original source for this file was lost; the markup
 * here is written against the class names in styles/journey.css, which
 * survived, so the presentation is the one that stylesheet describes.
 *
 * Below 900px the rail is hidden and a fixed bar opens the same list in a
 * modal drawer.
 */
function Steps({ route, onNavigate }: { route: string; onNavigate?: () => void }) {
  return (
    <nav className="journey-nav" aria-label="Research walkthrough">
      {JOURNEY_GROUPS.map(group => (
        <div key={group.label}>
          <p className="rail-caption eyebrow">{group.label}</p>
          {group.ids.map(id => {
            const link = PRIMARY_LINKS.find(item => item.id === id);
            if (!link) return null;
            const index = PRIMARY_LINKS.indexOf(link) + 1;
            return (
              <a key={id} href={`#${id}`} onClick={onNavigate}
                 aria-current={route === id ? 'page' : undefined}>
                <Icon name={link.icon} size={17} />
                <span>{link.title}<small>{String(index).padStart(2, '0')} · {link.caption}</small></span>
              </a>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

const Brand = () => (
  <a className="brand" href="#overview">
    <span className="brand-mark"><Icon name="scan" size={18} /></span>
    <span className="brand-text">
      <strong>FP-Reduction</strong>
      <small>Aneurysm research</small>
    </span>
  </a>
);

export function Sidebar({ route }: { route: string }) {
  const here = byId(route);
  const drawer = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = drawer.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  useEffect(() => { setOpen(false); }, [route]);

  return (
    <>
      <header className="journey-rail">
        <Brand />
        <Steps route={route} />
        <p className="journey-rail-footer">
          <Icon name="info" size={15} />
          Research use only
        </p>
      </header>

      <div className="journey-mobile-bar">
        <a href="#overview">{here?.title ?? 'FP-Reduction'}</a>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          <Icon name="list" size={16} /> Menu
        </button>
      </div>

      <dialog className="journey-drawer" ref={drawer}
              onClose={() => setOpen(false)}
              onClick={event => { if (event.target === drawer.current) setOpen(false); }}>
        <div className="journey-drawer-inner">
          <button type="button" className="btn drawer-close" onClick={() => setOpen(false)}>
            <Icon name="close" size={16} /> Close
          </button>
          <Brand />
          <Steps route={route} onNavigate={() => setOpen(false)} />
        </div>
      </dialog>
    </>
  );
}

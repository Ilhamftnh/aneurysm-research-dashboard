import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PRIMARY_LINKS, byId } from './routes';
import { Icon, NavIcon } from './Icon';

/* The rail: five pages for everyone, two for detail. It opens and closes; the
 * choice is remembered, and until one is made it starts closed on narrower
 * screens so the page keeps its room.
 *
 * One white pill slides between them. It is a single element moved to the current
 * link rather than a background on each, so the eye is carried from where
 * the reader was to where they are.
 *
 * Below 900px the rail is hidden and a fixed bar opens the same list in a
 * modal drawer.
 */
function Links({ route, onNavigate }: { route: string; onNavigate?: () => void }) {
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const host = nav.current!, mark = pill.current!;
    const place = () => {
      const on = host.querySelector<HTMLElement>('[aria-current]');
      mark.style.opacity = on ? '1' : '0';
      if (!on) return;
      mark.style.height = `${on.offsetHeight}px`;
      mark.style.transform = `translateY(${on.offsetTop}px)`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(host);
    return () => ro.disconnect();
  }, [route]);

  const link = (item: (typeof PRIMARY_LINKS)[number]) => (
    <a key={item.id} href={`#${item.id}`} onClick={onNavigate}
       aria-current={route === item.id ? 'page' : undefined}>
      <NavIcon name={item.icon} />
      <span>{item.title}</span>
    </a>
  );
  return (
    <nav className="rail-nav" aria-label="Pages" ref={nav}>
      <span className="rail-pill" ref={pill} aria-hidden="true" />
      {PRIMARY_LINKS.filter(item => !item.depth).map(link)}
      <p>More detail</p>
      {PRIMARY_LINKS.filter(item => item.depth).map(link)}
    </nav>
  );
}

const Brand = () => (
  <a className="brand" href="#start" aria-label="Research overview">
    <img className="brand-mark" src="/static/app/logo.png" alt="" width={44} height={44} />
    <strong>Reducing false positives in TOF-MRA aneurysm detection</strong>
  </a>
);

export function Sidebar({ route, closed, onToggle }: { route: string; closed: boolean; onToggle: () => void }) {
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
      <header className="rail">
        <div className="rail-top">
          <Brand />
          <button type="button" className="rail-toggle" onClick={onToggle} aria-expanded={!closed}
                  aria-label={closed ? 'Open the menu' : 'Close the menu'} title={closed ? 'Open the menu' : 'Close the menu'}>
            <Icon name="sidebar" size={19} /></button>
        </div>
        <Links route={route} />
        <span className="rail-space" />
        <div className="rail-note"><b>Research only</b><p><strong>Not for diagnosis</strong>Results from public, anonymised scans.</p></div>
      </header>

      <div className="mobile-bar">
        <a href="#start">{here?.title ?? 'Research overview'}</a>
        <button type="button" className="btn ghost sm" onClick={() => setOpen(true)}>
          <Icon name="list" size={16} /> Menu
        </button>
      </div>

      <dialog className="rail-drawer" ref={drawer} aria-label="Pages"
              onClose={() => setOpen(false)}
              onClick={event => { if (event.target === drawer.current) setOpen(false); }}>
        <div>
          <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>
            <Icon name="close" size={16} /> Close
          </button>
          <Brand />
          {open && <Links route={route} onNavigate={() => setOpen(false)} />}
        </div>
      </dialog>
    </>
  );
}

import { PRIMARY_LINKS, byId } from './routes';
import { Icon } from './Icon';

/* The primary navigation. It reads as a top bar: brand at the left,
 * navigation pills in the middle, utility at the right. The route list and
 * every label still come from routes.ts, so the information architecture is
 * unchanged — only its presentation moved from a left rail to this bar.
 *
 * The component keeps its original name and props so App.tsx and the route
 * tests do not have to know the presentation changed.
 */
export function Sidebar({ route }: { route: string }) {
  const section = byId(route)?.section;
  return (
    <header className="topbar-nav">
      <a className="brand" href="#overview">
        <span className="brand-mark"><Icon name="scan" size={18} /></span>
        <span className="brand-text">
          <strong>Aneurysm detection</strong>
          <small>TOF-MRA research</small>
        </span>
      </a>

      <nav className="nav-pills" aria-label="Sections">
        {PRIMARY_LINKS.map(link => (
          <a
            key={link.id}
            href={`#${link.id}`}
            className="nav-pill"
            aria-current={section === link.id ? (route === link.id ? 'page' : 'location') : undefined}
          >
            <Icon name={link.icon} size={16} />
            <span className="pill-long">{link.title}</span>
            <span className="pill-short" aria-hidden="true">{link.short}</span>
          </a>
        ))}
      </nav>

      <p className="research-status">
        <Icon name="info" size={15} />
        Research use only
      </p>
    </header>
  );
}

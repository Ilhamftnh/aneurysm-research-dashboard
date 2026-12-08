import { PRIMARY_LINKS, byId } from './routes';
import { Icon } from './Icon';

export function Sidebar({ route }: { route: string }) {
  const section = byId(route)?.section;
  return (
    <aside className="rail">
      <a className="rail-id" href="#overview">
        <span className="rail-mark"><Icon name="scan" size={21} /></span>
        <span className="rail-id-text">
          <strong>Aneurysm detection</strong>
          <small>TOF-MRA research</small>
        </span>
      </a>
      <nav className="rail-nav" aria-label="Dashboard">
        {PRIMARY_LINKS.map(link => (
          <a
            key={link.id}
            href={`#${link.id}`}
            className="rail-link"
            aria-current={section === link.id ? (route === link.id ? 'page' : 'location') : undefined}
          >
            <Icon name={link.icon} size={19} />
            <span>{link.title}</span>
          </a>
        ))}
      </nav>
    </aside>
  );
}

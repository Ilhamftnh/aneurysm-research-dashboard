import { PRIMARY_LINKS } from './routes';
import { Icon } from './Icon';
import { BloodFlow } from './BloodFlow';

/* The way on, at the foot of every page in the navigation: one large target
   rather than a paragraph with a button in it. */
export function JourneyNext({ route }: { route: string }) {
  const index = PRIMARY_LINKS.findIndex(link => link.id === route);
  const next = index < 0 ? undefined : PRIMARY_LINKS[index + 1];
  if (!next) return null;
  return (
    <a className="next" href={`#${next.id}`}>
      <span className="next-t"><span className="next-k">Next</span><strong>{next.title}</strong><span className="next-d">{next.next}</span></span>
      <BloodFlow />
      <i aria-hidden="true"><Icon name="chevron" size={20} /></i>
    </a>
  );
}

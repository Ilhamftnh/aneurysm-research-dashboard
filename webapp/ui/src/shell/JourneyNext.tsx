import { PRIMARY_LINKS } from './routes';
import { Icon } from './Icon';

export function JourneyNext({ route }: { route: string }) {
  const index = PRIMARY_LINKS.findIndex(link => link.id === route);
  if (index < 0 || index === PRIMARY_LINKS.length - 1) return null;
  const next = PRIMARY_LINKS[index + 1];
  const descriptions: Record<string, string> = {
    aneurysms: 'See how the project addresses false positives in aneurysm detection.',
    research: 'Examine false-positive reduction and the aneurysms retained after filtering.',
    overview: 'Compare the models, configurations, and confusion matrices.',
    comparison: 'Explore recorded candidates on an individual scan.',
    studio: 'Review the datasets, evaluation methods, and supporting evidence.',
  };
  return <nav className="journey-next" aria-label="Continue through the research">
    <div><p className="eyebrow">Next · {String(index + 2).padStart(2, '0')} of 06</p>
      <h2>{next.title}</h2><p>{descriptions[route]}</p></div>
    <a className="btn primary" href={`#${next.id}`}>Continue to {next.title.toLowerCase()} <Icon name="chevron" size={18} /></a>
  </nav>;
}

/* Line icons, drawn here rather than imported.
 *
 * A dependency would bring several hundred glyphs for the fourteen needed,
 * and an icon set with its own visual voice would fight the interface. These
 * share one grid, one stroke weight and one join style, so the rail reads as
 * a single set. They are decorative — every one sits beside its own text
 * label, or inside a control with an accessible name — so they are hidden
 * from assistive technology.
 */
export type IconName =
  | 'home' | 'anatomy' | 'scan' | 'compare' | 'list' | 'matrix' | 'data'
  | 'droplet' | 'feature' | 'flask' | 'pipeline' | 'ruler' | 'question' | 'warn'
  | 'export' | 'chevron' | 'sidebar' | 'info' | 'close' | 'search'
  | 'download' | 'external';

const P: Record<IconName, string> = {
  home: 'M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1Z',
  droplet: 'M10 3.2c2.6 3 4.4 5.1 4.4 7.3a4.4 4.4 0 0 1-8.8 0c0-2.2 1.8-4.3 4.4-7.3Z',
  anatomy: 'M10 3c3 0 5 2 5 4.5 0 1.6-.8 2.4-.8 3.8 0 1 .6 1.5.6 2.4 0 1.3-1.2 2.3-2.8 2.3M10 3C7 3 5 5 5 7.5c0 1.6.8 2.4.8 3.8 0 1-.6 1.5-.6 2.4 0 1.3 1.2 2.3 2.8 2.3M10 3v13',
  scan: 'M3 7V4h3M17 7V4h-3M3 13v3h3M17 13v3h-3M7 10h6M10 7v6',
  compare: 'M10 3v14M5 7h2v8H5zM13 5h2v10h-2z',
  list: 'M4 6h12M4 10h12M4 14h8',
  matrix: 'M3 3h14v14H3zM3 8h14M3 13h14M8 3v14M13 3v14',
  data: 'M10 3c3.3 0 6 1 6 2.2v9.6C16 16 13.3 17 10 17s-6-1-6-2.2V5.2C4 4 6.7 3 10 3ZM4 5.2C4 6.4 6.7 7.4 10 7.4s6-1 6-2.2M4 10c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2',
  feature: 'M4 16V9M8 16V5M12 16v-4M16 16V7',
  flask: 'M8 3v4.5L4 15a1.5 1.5 0 0 0 1.3 2h9.4A1.5 1.5 0 0 0 16 15l-4-7.5V3M7 3h6M6.6 12h6.8',
  pipeline: 'M3 10h3m0 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm4 0h2m0 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm4 0h2',
  ruler: 'M3 12 12 3l5 5-9 9zM7 8l1.5 1.5M9.5 5.5 11 7M5 10.5 6.5 12',
  question: 'M7.5 7.5a2.5 2.5 0 1 1 3.2 2.4c-.5.2-.7.6-.7 1.1v.5M10 14.6v.01M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z',
  warn: 'M10 3.5 17.5 16.5h-15zM10 8.5v3.2M10 14.2v.01',
  export: 'M10 3v9m0-9L7 6m3-3 3 3M4 13v2.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V13',
  chevron: 'm8 5 5 5-5 5',
  sidebar: 'M3 4h14v12H3zM8 4v12',
  info: 'M10 9.2v4.6M10 6.4v.01M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z',
  close: 'm5 5 10 10M15 5 5 15',
  search: 'M9 3a6 6 0 1 0 0 12A6 6 0 0 0 9 3Zm4.5 10.5L17 17',
  download: 'M10 3v9m0 0 3-3m-3 3-3-3M4 15h12',
  external: 'M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3M12 3h5v5M17 3l-7 7',
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true"
         focusable="false" fill="none" stroke="currentColor"
         strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={P[name]} />
    </svg>
  );
}

/* Filled icons for the rail, where they must read on their own when it is closed. */
const F: Partial<Record<IconName, string>> = {
  home: 'M9.1 2.7a1.5 1.5 0 0 1 1.8 0l6 4.5c.4.3.6.7.6 1.2V15a2.5 2.5 0 0 1-2.5 2.5h-2.3V14a2.7 2.7 0 0 0-5.4 0v3.5H5A2.5 2.5 0 0 1 2.500 15V8.400c0-.5.2-.9.6-1.200Z',
  anatomy: 'M9.300 2.600A2.700 2.700 0 0 0 5 4a2.900 2.900 0 0 0-2 3.900 3.200 3.200 0 0 0-.3 4.600A2.900 2.900 0 0 0 5 16.200a2.500 2.500 0 0 0 4.300 1ZM10.700 2.600A2.700 2.700 0 0 1 15 4a2.900 2.900 0 0 1 2 3.900 3.200 3.200 0 0 1 .3 4.600 2.900 2.900 0 0 1-2.300 3.700 2.500 2.500 0 0 1-4.300 1Z',
  feature: 'M3.500 3h13a1.300 1.300 0 0 1 1 2.100L12.300 11.500v4.300c0 .5-.3 1-.8 1.200l-2 .9a1.300 1.300 0 0 1-1.800-1.200v-5.200L2.500 5.100A1.300 1.300 0 0 1 3.500 3Z',
  scan: 'M4.500 3H9v14H4.500A2.500 2.500 0 0 1 2 14.500v-9A2.500 2.500 0 0 1 4.500 3ZM11 3h4.500A2.500 2.500 0 0 1 18 5.500v9a2.500 2.500 0 0 1-2.500 2.500H11v-2h4.500a.5.5 0 0 0 .5-.5v-9a.5.5 0 0 0-.5-.5H11Z',
  matrix: 'M4.500 2.500h3A1.500 1.500 0 0 1 9 4v5a1.500 1.500 0 0 1-1.500 1.500h-3A1.500 1.500 0 0 1 3 9V4a1.500 1.500 0 0 1 1.500-1.500ZM12.500 2.500h3A1.500 1.500 0 0 1 17 4v2a1.500 1.500 0 0 1-1.500 1.500h-3A1.500 1.500 0 0 1 11 6V4a1.500 1.500 0 0 1 1.500-1.500ZM12.500 9.500h3A1.500 1.500 0 0 1 17 11v5a1.500 1.500 0 0 1-1.500 1.500h-3A1.500 1.500 0 0 1 11 16v-5a1.500 1.500 0 0 1 1.500-1.500ZM4.500 12.500h3A1.500 1.500 0 0 1 9 14v2a1.500 1.500 0 0 1-1.500 1.500h-3A1.500 1.500 0 0 1 3 16v-2a1.500 1.500 0 0 1 1.500-1.500Z',
  compare: 'M4 10.500h1.500A1.500 1.500 0 0 1 7 12v4a1.500 1.500 0 0 1-1.500 1.500H4A1.500 1.500 0 0 1 2.500 16v-4A1.500 1.500 0 0 1 4 10.500ZM9.250 2.500h1.500A1.500 1.500 0 0 1 12.250 4v12a1.500 1.500 0 0 1-1.500 1.500h-1.500A1.500 1.500 0 0 1 7.750 16V4a1.500 1.500 0 0 1 1.500-1.500ZM14.500 6.500H16A1.500 1.500 0 0 1 17.500 8v8a1.500 1.500 0 0 1-1.500 1.500h-1.500A1.500 1.500 0 0 1 13 16V8a1.500 1.500 0 0 1 1.500-1.500Z',
  data: 'M10 2.500c3.900 0 7 1.200 7 2.800S13.900 8.100 10 8.100 3 6.900 3 5.300s3.100-2.800 7-2.800ZM3 7.800c1.500 1.200 4.100 1.800 7 1.800s5.500-.6 7-1.800v3c0 1.600-3.100 2.700-7 2.700s-7-1.100-7-2.700ZM3 13.200c1.500 1.200 4.100 1.800 7 1.800s5.500-.6 7-1.800v1.700c0 1.500-3.100 2.700-7 2.700s-7-1.200-7-2.700Z',
};
export function NavIcon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 20 20" width={20} height={20} aria-hidden="true" focusable="false" fill="currentColor"><path d={F[name] ?? P[name]} /></svg>;
}

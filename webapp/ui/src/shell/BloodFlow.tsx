/* Blood cells moving through an artery with an aneurysm. Most pass straight
   through; a few turn round inside the bulge. Decoration only, so it is hidden
   from screen readers, and it stays still when reduced motion is on. */
const LANES = [-19, -10, 0, 10, 19];
const lane = (y: number) => `M-20 ${108 + y * .9} C90 ${128 + y} 180 ${86 + y} 330 ${104 + y} S520 ${124 + y} 640 ${92 + y}`;
const EDDY = 'M330 96 C366 88 366 38 330 36 C294 38 294 88 330 96';
const CELLS = Array.from({ length: 24 }, (_, i) => ({
  path: lane(LANES[(i * 3) % 5]), time: 8 + Math.abs(LANES[(i * 3) % 5]) * .16, at: (i * 0.618) % 1, size: .8 + ((i * 7) % 5) * .08 }));
const EDDIES = Array.from({ length: 5 }, (_, i) => ({ path: EDDY, time: 6.5, at: i / 5, size: .82 }));

export function BloodFlow() {
  return (
    <svg className="flow" viewBox="0 0 620 150" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <g className="bulge"><path d="M298 92 C262 62 280 12 330 12 C380 12 398 62 362 94 Z" fill="#F0CFC9" stroke="#D9A39B" strokeWidth="3" /></g>
      <path d={lane(0)} fill="none" stroke="#D9A39B" strokeWidth="60" />
      <path d={lane(0)} fill="none" stroke="#F0CFC9" strokeWidth="54" />
      <path d="M303 88 C300 72 312 60 330 60 C348 60 360 72 357 90 Z" fill="#F0CFC9" />
      {[...CELLS, ...EDDIES].map((c, i) => (
        <g key={i} className="cell" style={{ offsetPath: `path("${c.path}")`, offsetDistance: `${c.at * 100}%`, '--t': `${c.time}s`, '--d': `${-c.at * c.time}s` } as React.CSSProperties}>
          <g className="tumble"><ellipse rx={8 * c.size} ry={6 * c.size} fill="#CF7F78" /><ellipse rx={4 * c.size} ry={2.6 * c.size} fill="#DE9C95" /></g>
        </g>))}
    </svg>
  );
}

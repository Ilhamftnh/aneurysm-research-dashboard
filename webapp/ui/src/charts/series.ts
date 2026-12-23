/* The colour of one system in the comparison charts: grey, unless it is the
   one selected. Every system is named in text, so colour only has to answer
   "which one am I looking at?". Values live in tokens.css. */
export const seriesColour = (on: boolean) => (on ? 'var(--k-on)' : 'var(--k-off)');

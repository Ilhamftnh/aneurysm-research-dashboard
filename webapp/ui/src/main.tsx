import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startCursorGlow } from './ui/cursorGlow';

/* Mona Sans - SIL Open Font Licence, self-hosted, with its width axis. */
import '@fontsource-variable/mona-sans/wdth.css';

import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/ui.css';
import './styles/charts.css';
import './styles/pages.css';
import './styles/journey.css';

const el = document.getElementById('root');
if (!el) throw new Error('No #root element in index.html.');
createRoot(el).render(<StrictMode><App /></StrictMode>);

/* Document-level, so it is started here rather than from a component: it
   belongs to the page rather than to any one view, and it must survive
   every route change. */
startCursorGlow();

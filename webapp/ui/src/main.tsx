import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

/* Newsreader Variable - SIL Open Font Licence, self-hosted. Loaded before
   the tokens so --serif resolves to a face that is actually present. */
import '@fontsource-variable/newsreader';

import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/ui.css';
import './styles/charts.css';
import './styles/pages.css';

const el = document.getElementById('root');
if (!el) throw new Error('No #root element in index.html.');
createRoot(el).render(<StrictMode><App /></StrictMode>);

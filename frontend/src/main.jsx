import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/bricolage-grotesque/500.css';
import '@fontsource/bricolage-grotesque/700.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles.css';
import { App } from './App.jsx';
import { api } from './lib/api.js';

createRoot(document.getElementById('root')).render(<React.StrictMode><App api={api} /></React.StrictMode>);

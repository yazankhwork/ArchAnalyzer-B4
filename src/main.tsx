import './styles/main.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import { App } from './app/app.tsx';
import { createServices } from './services/create-services.ts';

const root = document.getElementById('app');
if (!root) throw new Error('index.html has no element with the ID "app"');

const services = await createServices({ apiUrl: import.meta.env.VITE_API_URL, standIn: import.meta.env.VITE_STAND_IN });

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <App services={services} />
    </HashRouter>
  </StrictMode>,
);

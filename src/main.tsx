import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import { DataProvider } from './store/data';
import { PrefsProvider } from './store/prefs';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <DataProvider>
        <PrefsProvider>
          <App />
        </PrefsProvider>
      </DataProvider>
    </HashRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => undefined);

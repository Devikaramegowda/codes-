import React from 'react';
import ReactDOM from 'react-dom/client';
<<<<<<< HEAD
import PortalApp from './portal/PortalApp';
import './style.css';

// A lazily-loaded stylesheet that fails (e.g. offline web fonts) must not stop
// the Clinical Workbench from opening.
window.addEventListener('vite:preloadError', (e) => e.preventDefault());

// The portal (patient / doctor / admin logins) is now the entry point.
// The original simulator dashboard is still available inside it as the
// "Clinical Workbench" (src/App.tsx), opened from a patient's record.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PortalApp />
=======
import App from './App';
import './style.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
>>>>>>> origin/main
  </React.StrictMode>
);

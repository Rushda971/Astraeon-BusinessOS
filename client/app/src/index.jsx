import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/index.css';
import './styles/design-system.css';
import './styles/theme.css';
import './styles/ux-polish.css';
import './styles/typography-system.css';
import './styles/focus-hierarchy.css';
import './styles/dashboard-premium.css';

const savedTheme = localStorage.getItem('astraeon-theme');
const initialTheme = ['burgundy', 'tomato', 'dark'].includes(savedTheme) ? savedTheme : 'burgundy';
document.documentElement.dataset.theme = initialTheme;

// Cache only the static application shell. The service worker deliberately
// bypasses /api so every inventory/order value remains fresh from the server.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const baseUrl = import.meta.env.BASE_URL;
    navigator.serviceWorker.register(new URL('sw.js', window.location.origin + baseUrl), { scope: baseUrl })
      .catch((error) => console.warn('Offline app shell could not be enabled.', error));
  }, { once: true });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

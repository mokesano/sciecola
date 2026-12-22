import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import App from './App.jsx';
import './i18n/index.js';
import './styles/tailwind.css';
import './styles/animations.css';

// Tautan lama berbentuk /#/halaman (sebelum memakai BrowserRouter) → /halaman,
// supaya tautan yang sudah terlanjur dibagikan atau tersimpan tetap terbuka.
// Jangkar biasa (#cta-section) tidak disentuh.
if (window.location.hash.startsWith('#/')) {
  window.history.replaceState(null, '', window.location.hash.slice(1) || '/');
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 3000,
        style: { borderRadius: '12px', fontSize: '14px' },
        success: { style: { background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0' } },
        error:   { style: { background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca' } },
      }}
    />
  </React.StrictMode>,
);

import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import App from './App.jsx';
import './i18n/index.js';
import './styles/tailwind.css';
import './styles/animations.css';
import { applyFlagEmojiFont } from './utils/flagEmojiSupport';
import { initTheme } from './utils/theme';

// Chrome/Edge di Windows tidak punya bendera emoji bawaan → aktifkan font bendera (lihat berkas utilitasnya).
applyFlagEmojiFont();
initTheme(); // Pengaturan → Tampilan: sinkron dengan sistem (bawaan) / terang / gelap

// Tautan lama berbentuk /#/halaman (sebelum memakai BrowserRouter) → /halaman,
// supaya tautan yang sudah terlanjur dibagikan atau tersimpan tetap terbuka.
// Jangkar biasa (#cta-section) tidak disentuh.
if (window.location.hash.startsWith('#/')) {
  window.history.replaceState(null, '', window.location.hash.slice(1) || '/');
}

// Pengaman DOM: penerjemah browser (Google/Firefox Translate) dan sebagian ekstensi membungkus
// teks halaman dengan elemen sendiri. Saat React kemudian memperbarui teks itu, removeChild /
// insertBefore memakai node yang induknya sudah berubah → "NotFoundError: The node to be
// removed is not a child of this node" dan halaman jatuh ke ErrorBoundary. Pada kasus itu saja
// operasi diteruskan dengan aman (dicatat di konsol) alih-alih melempar galat. Lihat
// https://github.com/facebook/react/issues/11538
if (typeof Node === 'function' && Node.prototype) {
  const removeChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function patchedRemoveChild(child) {
    if (child.parentNode !== this) {
      console.warn('[dom-guard] removeChild dilewati: node bukan anak elemen ini (kemungkinan diubah penerjemah/ekstensi browser).');
      return child;
    }
    return removeChild.call(this, child);
  };
  const insertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function patchedInsertBefore(newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      console.warn('[dom-guard] insertBefore: node acuan bukan anak elemen ini; disisipkan di akhir.');
      return this.appendChild(newNode);
    }
    return insertBefore.call(this, newNode, referenceNode);
  };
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

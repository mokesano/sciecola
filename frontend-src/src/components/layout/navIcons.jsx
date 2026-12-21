import React from 'react';

/*
 * Ikon duotone untuk sub-menu navbar (gaya mega-menu Mintlify): bidang terisi
 * berwarna "mid"/"soft" dengan aksen garis "strong" (viewBox 16×16, tampil 20px).
 * Warna diambil dari CSS variable yang dipasang pembungkusnya:
 *   --ni-strong (aksen), --ni-mid (bidang utama), --ni-soft (bidang belakang)
 * sehingga warna hover/aktif cukup diatur di pembungkus.
 */
const S = 'var(--ni-strong)';
const M = 'var(--ni-mid)';
const O = 'var(--ni-soft)';
const line = { stroke: S, strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };

const svg = (children) => function NavIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      {children}
    </svg>
  );
};

const NAV_ICONS = {
  // ── Jelajahi
  researchers: svg(<>
    <circle cx="11" cy="5" r="2" fill={O} />
    <path d="M8.6 9.4A4 4 0 0 1 14.8 13H9.9" fill={O} />
    <circle cx="6" cy="5.3" r="2.5" fill={S} />
    <path d="M1.3 14c0-2.7 2.1-4.6 4.7-4.6s4.7 1.9 4.7 4.6z" fill={M} />
  </>),
  articles: svg(<>
    <rect x="2.7" y="1.5" width="10.6" height="13" rx="1.8" fill={M} />
    <path d="M5.4 5.3h5.2M5.4 8h5.2M5.4 10.7h3" {...line} />
  </>),
  journals: svg(<>
    <path d="M1.5 3.4C3.6 2.7 5.8 3 8 4.3v9.4c-2.2-1.3-4.4-1.6-6.5-.9z" fill={M} />
    <path d="M14.5 3.4c-2.1-.7-4.3-.4-6.5.9v9.4c2.2-1.3 4.4-1.6 6.5-.9z" fill={O} />
    <path d="M8 4.3v9.4" {...line} />
  </>),
  institutions: svg(<>
    <path d="M1.5 6 8 2l6.5 4z" fill={O} />
    <rect x="2" y="6" width="12" height="8.5" rx="1" fill={M} />
    <path d="M5 8.7v3.3M8 8.7v3.3M11 8.7v3.3" {...line} />
  </>),
  top: svg(<>
    <path d="M4.5 2h7v3.6a3.5 3.5 0 0 1-7 0z" fill={M} />
    <path d="M4.5 3.4H2.6v1a2 2 0 0 0 2 2M11.5 3.4h1.9v1a2 2 0 0 1-2 2M8 9.1v2.6" {...line} />
    <rect x="5" y="11.7" width="6" height="2.8" rx=".8" fill={O} />
  </>),
  leaderboard: svg(<>
    <rect x="1.5" y="8" width="4" height="6.5" rx=".8" fill={O} />
    <rect x="6" y="4" width="4" height="10.5" rx=".8" fill={M} />
    <rect x="10.5" y="9.5" width="4" height="5" rx=".8" fill={O} />
    <path d="M7.4 6.9 8 6.4v3.2" {...line} />
  </>),
  search: svg(<>
    <circle cx="7" cy="7" r="5" fill={M} />
    <path d="M10.7 10.7 14 14M4.9 6.2a2.2 2.2 0 0 1 1.6-1.6" {...line} />
  </>),

  // ── Analitik
  explorer: svg(<>
    <circle cx="8" cy="8" r="6.5" fill={O} />
    <circle cx="8" cy="8" r="4" fill={M} />
    <circle cx="8" cy="8" r="1.6" fill={S} />
  </>),
  impact: svg(<>
    <path d="M1.5 11.5a6.5 6.5 0 0 1 13 0z" fill={M} />
    <path d="M8 11.5l3-4.6" {...line} />
    <circle cx="8" cy="11.5" r="1.2" fill={S} />
  </>),
  distribution: svg(<>
    <circle cx="8" cy="8" r="6.5" fill={M} />
    <path d="M1.8 8h12.4M8 1.6c-2.4 2.3-2.4 10.5 0 12.8M8 1.6c2.4 2.3 2.4 10.5 0 12.8" {...line} />
  </>),
  overview: svg(<>
    <rect x="1.5" y="1.5" width="6" height="7.5" rx="1.4" fill={M} />
    <rect x="8.5" y="1.5" width="6" height="4.5" rx="1.4" fill={O} />
    <rect x="1.5" y="10" width="6" height="4.5" rx="1.4" fill={O} />
    <rect x="8.5" y="7" width="6" height="7.5" rx="1.4" fill={M} />
    <path d="M10.5 11.5h2" {...line} />
  </>),
  dashboard: svg(<>
    <rect x="1.5" y="1.5" width="13" height="13" rx="2.4" fill={M} />
    <path d="M5 11.2V8.4M8 11.2V4.8M11 11.2V6.8" {...line} />
  </>),
  trends: svg(<>
    <rect x="1.5" y="1.5" width="13" height="13" rx="2.4" fill={M} />
    <path d="M4 11 6.8 8.2l2 2L12 6.4M9.8 6.2H12v2.2" {...line} />
  </>),
  insights: svg(<>
    <path d="M7 1.8 8.4 5.6 12.2 7 8.4 8.4 7 12.2 5.6 8.4 1.8 7l3.8-1.4z" fill={M} />
    <path d="m12.4 10 .6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" fill={S} />
  </>),

  // ── Kolaborasi
  matching: svg(<>
    <circle cx="6" cy="5" r="2.6" fill={M} />
    <path d="M1.5 14c0-2.8 2-4.6 4.5-4.6 1 0 1.9.3 2.6.8L7.4 14z" fill={M} />
    <circle cx="11.2" cy="11" r="2.2" {...line} />
    <path d="m12.9 12.7 1.6 1.6" {...line} />
  </>),
  hub: svg(<>
    <path d="M8 5.4V8M8 8l-3.6 3M8 8l3.6 3" {...line} />
    <circle cx="8" cy="3.5" r="2.1" fill={M} />
    <circle cx="3.5" cy="12.4" r="2.1" fill={O} />
    <circle cx="12.5" cy="12.4" r="2.1" fill={O} />
  </>),
  projects: svg(<>
    <path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h3L7.5 4H13a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5z" fill={M} />
    <path d="M5 7.3v4M8 7.3v2.2M11 7.3v3.2" {...line} />
  </>),
  feeds: svg(<>
    <rect x="1.5" y="1.5" width="13" height="13" rx="2.4" fill={M} />
    <path d="M4.5 7.6a4 4 0 0 1 4 4M4.5 4.4a7.2 7.2 0 0 1 7.2 7.2" {...line} />
    <circle cx="5" cy="11" r="1" fill={S} />
  </>),
  marketplace: svg(<>
    <path d="M8 1.5a4.6 4.6 0 0 0-2.8 8.2c.5.4.8.9.8 1.5h4c0-.6.3-1.1.8-1.5A4.6 4.6 0 0 0 8 1.5z" fill={M} />
    <path d="M6.2 13h3.6M6.9 14.6h2.2M8 5v2.6" {...line} />
  </>),
  sponsors: svg(<>
    <path d="M5.3 9.4 3.8 14.4l2.4-1.1 1.2 1.5.8-4.4M10.7 9.4l1.5 5-2.4-1.1-1.2 1.5-.8-4.4" fill={O} />
    <circle cx="8" cy="6" r="4.6" fill={M} />
    <path d="m6.1 6.1 1.3 1.3 2.5-2.5" {...line} />
  </>),
  sponsor: svg(<>
    <path d="M8 14S1.6 10.4 1.6 6.1A3.2 3.2 0 0 1 8 4.6a3.2 3.2 0 0 1 6.4 1.5C14.4 10.4 8 14 8 14z" fill={M} />
    <path d="M8 6.4v3.8M6.1 8.3h3.8" {...line} />
  </>),
  premium: svg(<>
    <path d="M1.5 6 8 14.5 14.5 6z" fill={M} />
    <path d="M4 2h8l2.5 4h-13z" fill={O} />
    <path d="M2.5 6h11" {...line} />
  </>),

  // ── Sumber daya
  docs: svg(<>
    <rect x="2.5" y="1.5" width="11" height="13" rx="1.6" fill={M} />
    <rect x="2.5" y="1.5" width="2.6" height="13" rx="1" fill={O} />
    <path d="M7.3 5h3.7M7.3 7.6h3.7M7.3 10.2h2.2" {...line} />
  </>),
  api: svg(<>
    <rect x="1.5" y="2.2" width="13" height="11.6" rx="2.4" fill={M} />
    <path d="M5.8 5.6 3.6 8l2.2 2.4M10.2 5.6 12.4 8l-2.2 2.4M8.8 5 7.2 11" {...line} />
  </>),
  faq: svg(<>
    <circle cx="8" cy="8" r="6.5" fill={M} />
    <path d="M6.2 6.3a1.9 1.9 0 0 1 3.6.7c0 1.2-1.8 1.5-1.8 2.5" {...line} />
    <circle cx="8" cy="11.6" r=".85" fill={S} />
  </>),
  help: svg(<>
    <circle cx="8" cy="8" r="6.5" fill={M} />
    <circle cx="8" cy="8" r="2.5" {...line} />
    <path d="m3.5 3.5 2.7 2.7M12.5 3.5 9.8 6.2M3.5 12.5l2.7-2.7M12.5 12.5 9.8 9.8" {...line} />
  </>),
  orcid: svg(<>
    <rect x="1.5" y="3" width="13" height="10" rx="2" fill={M} />
    <circle cx="5.4" cy="7" r="1.3" fill={S} />
    <path d="M3.7 10.8c.4-1 1-1.4 1.7-1.4s1.3.4 1.7 1.4M9.2 6.6h3M9.2 9.2h2" {...line} />
  </>),
  doi: svg(<>
    <rect x="1.2" y="5.2" width="8" height="5.6" rx="2.8" fill={O} />
    <rect x="6.8" y="5.2" width="8" height="5.6" rx="2.8" fill={M} />
    <path d="M5.4 8h5.2" {...line} />
  </>),
  results: svg(<>
    <path d="M1.5 5V3A1.5 1.5 0 0 1 3 1.5h2M11 1.5h2A1.5 1.5 0 0 1 14.5 3v2M14.5 11v2a1.5 1.5 0 0 1-1.5 1.5h-2M5 14.5H3A1.5 1.5 0 0 1 1.5 13v-2" {...line} />
    <circle cx="7.6" cy="7.6" r="3" fill={M} />
    <path d="m9.8 9.8 1.6 1.6" {...line} />
  </>),
  export: svg(<>
    <path d="M1.5 10h13v2.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2z" fill={M} />
    <path d="M8 1.6v7M5.2 6 8 8.8 10.8 6" {...line} />
  </>),
  status: svg(<>
    <rect x="1.5" y="1.5" width="13" height="13" rx="2.4" fill={M} />
    <path d="M3.5 8.2h2l1.4-3 2.4 5.8 1.3-2.8h1.9" {...line} />
  </>),
  sitemap: svg(<>
    <path d="M1.5 3.6 5.5 2v10.6l-4 1.6z" fill={O} />
    <path d="M5.5 2l5 1.6v10.6l-5-1.6z" fill={M} />
    <path d="M10.5 3.6 14.5 2v10.6l-4 1.6z" fill={O} />
    <circle cx="8" cy="7.4" r="1.2" fill={S} />
  </>),

  // ── Tentang
  about: svg(<>
    <circle cx="8" cy="8" r="6.5" fill={M} />
    <path d="M8 7.3v3.8" {...line} />
    <circle cx="8" cy="5" r=".85" fill={S} />
  </>),
  history: svg(<>
    <circle cx="8" cy="8" r="6.5" fill={M} />
    <path d="M8 4.6V8l2.3 1.5" {...line} />
  </>),
  teams: svg(<>
    <circle cx="3.6" cy="6.2" r="1.8" fill={O} />
    <circle cx="12.4" cy="6.2" r="1.8" fill={O} />
    <path d="M.8 13.2c0-1.9 1.2-3.2 2.8-3.2.6 0 1.1.2 1.6.5M15.2 13.2c0-1.9-1.2-3.2-2.8-3.2-.6 0-1.1.2-1.6.5" fill={O} />
    <circle cx="8" cy="5.2" r="2.4" fill={S} />
    <path d="M3.8 14.2c0-2.5 1.9-4.3 4.2-4.3s4.2 1.8 4.2 4.3z" fill={M} />
  </>),
  partners: svg(<>
    <rect x="3" y="1.5" width="10" height="13" rx="1.4" fill={M} />
    <path d="M5.8 4.5h1M9.2 4.5h1M5.8 7.2h1M9.2 7.2h1M7 14.5V12h2v2.5" {...line} />
  </>),
  contact: svg(<>
    <rect x="1.5" y="3" width="13" height="10" rx="2" fill={M} />
    <path d="M2.8 4.6 8 8.4l5.2-3.8" {...line} />
  </>),

  // ── Akun
  profile: svg(<>
    <circle cx="8" cy="8" r="6.5" fill={O} />
    <circle cx="8" cy="6.3" r="2.3" fill={S} />
    <path d="M3.9 12.5a5 5 0 0 1 8.2 0A6.4 6.4 0 0 1 8 14.5a6.4 6.4 0 0 1-4.1-2z" fill={M} />
  </>),
  collections: svg(<>
    <path d="M4 1.5h8a.6.6 0 0 1 .6.6v12.4L8 11.4l-4.6 3.1V2.1a.6.6 0 0 1 .6-.6z" fill={M} />
    <path d="M6 5h4" {...line} />
  </>),
  messages: svg(<>
    <path d="M3.5 2h9A1.5 1.5 0 0 1 14 3.5V10a1.5 1.5 0 0 1-1.5 1.5H7.2l-3.7 2.7v-2.7A1.5 1.5 0 0 1 2 10V3.5A1.5 1.5 0 0 1 3.5 2z" fill={M} />
    <path d="M5 5.4h6M5 8h3.8" {...line} />
  </>),
  notifications: svg(<>
    <path d="M8 1.8A4.2 4.2 0 0 0 3.8 6v2.6L2.5 11h11l-1.3-2.4V6A4.2 4.2 0 0 0 8 1.8z" fill={M} />
    <path d="M6.4 13.2a1.7 1.7 0 0 0 3.2 0" {...line} />
  </>),
  settings: svg(<>
    <rect x="1.5" y="1.5" width="13" height="13" rx="2.4" fill={O} />
    <path d="M4 5.2h8M4 10.8h8" {...line} />
    <circle cx="6.2" cy="5.2" r="1.7" fill={M} stroke={S} strokeWidth="1.5" />
    <circle cx="9.8" cy="10.8" r="1.7" fill={M} stroke={S} strokeWidth="1.5" />
  </>),
  admin: svg(<>
    <path d="M8 1.5 13.5 3.5v4c0 3.3-2.3 5.8-5.5 7-3.2-1.2-5.5-3.7-5.5-7v-4z" fill={M} />
    <path d="m5.8 8 1.6 1.6 3-3.2" {...line} />
  </>),
  logout: svg(<>
    <path d="M2 2.5a1 1 0 0 1 1-1h5.5v13H3a1 1 0 0 1-1-1z" fill={M} />
    <path d="M7 8h7M11.6 5.6 14 8l-2.4 2.4" {...line} />
  </>),
};

// Butir yang berbagi bentuk dengan butir lain
NAV_ICONS.statistics = NAV_ICONS.dashboard;
NAV_ICONS.activity = NAV_ICONS.status;
NAV_ICONS.log = NAV_ICONS.history;

export default NAV_ICONS;

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';

/*
 * Judul tab browser (document.title) mengikuti halaman yang dibuka.
 *   Beranda          → "SCIECOLA - Research Classification & Analysis"
 *   Halaman lain     → "{judul halaman} - Sciecola", mis. "Profil peneliti - Sciecola"
 *   Halaman detail   → "{nama} - {judul halaman} - Sciecola" setelah datanya dimuat,
 *                      mis. "Susiana - Profil peneliti - Sciecola" (usePageTitleDetail)
 * Judul halaman ada di locale page_title.json (id/en) dan ikut bahasa antarmuka.
 * <title> bawaan di includes/sciecolaUI.php tetap judul beranda (sebelum JS berjalan).
 */
export const SITE_NAME = 'Sciecola';
export const HOME_TITLE = 'SCIECOLA - Research Classification & Analysis';

/** [pola alamat, kunci page_title.json] — urutan penting: yang lebih spesifik lebih dulu. */
const ROUTES = [
  [/^\/$/, 'home'],
  [/^\/researchers\/?$/, 'researchers'],
  [/^\/(orcid|sangiaid|scopus|sinta|researcherid)\/.+/, 'researcher_profile'],
  [/^\/articles\/?$/, 'articles'],
  [/^\/doi\/.+/, 'article_profile'],
  [/^\/journals\/?$/, 'journals'],
  [/^\/journals\/.+/, 'journal_profile'],
  [/^\/institutions\/?$/, 'institutions'],
  [/^\/institutions\/.+/, 'institution_profile'],
  [/^\/sdgs\/?$/, 'sdgs'],
  [/^\/analytics\/?$/, 'analytics'],
  [/^\/trends-analysis\/?$/, 'trends'],
  [/^\/article-impact\/?$/, 'impact'],
  [/^\/top-researchers\/?$/, 'top'],
  [/^\/researcher-distribution\/?$/, 'distribution'],
  [/^\/leaderboard\/?$/, 'leaderboard'],
  [/^\/insights\/?$/, 'insights'],
  [/^\/collaboration\/?$/, 'collaboration'],
  [/^\/projects\/?$/, 'projects'],
  [/^\/research-matching\/?$/, 'matching'],
  [/^\/innovation-marketplace\/?$/, 'marketplace'],
  [/^\/about\/?$/, 'about'],
  [/^\/(about\/)?history\/?$/, 'history'],
  [/^\/(about\/)?teams\/?$/, 'teams'],
  [/^\/(about\/)?teams\/.+/, 'team_member'],
  [/^\/(sponsors\/)?become-sponsor\/?$/, 'become_sponsor'],
  [/^\/sponsors\/?$/, 'sponsors'],
  [/^\/premium\/?$/, 'premium'],
  [/^\/partners\/?$/, 'partners'],
  [/^\/terms\/?$/, 'terms'],
  [/^\/privacy\/?$/, 'privacy'],
  [/^\/contact\/?$/, 'contact'],
  [/^\/sitemap\/?$/, 'sitemap'],
  [/^\/system-status\/?$/, 'status'],
  [/^\/help\/?$/, 'help'],
  [/^\/tutorial-orcid\/?$/, 'tutorial_orcid'],
  [/^\/tutorial-doi\/?$/, 'tutorial_doi'],
  [/^\/tutorial-results\/?$/, 'tutorial_results'],
  [/^\/tutorial-export\/?$/, 'tutorial_export'],
  [/^\/docs\/documentation\/?$/, 'docs'],
  [/^\/docs\/faq\/?$/, 'faq'],
  [/^\/docs\/api-reference\/?$/, 'api'],
  [/^\/feeds\/?$/, 'feeds'],
  [/^\/platform-overview\/?$/, 'overview'],
  // Halaman pengguna berada di bawah /dashboard
  [/^\/dashboard\/my-profile\/?$/, 'my_profile'],
  [/^\/dashboard\/messages\/?$/, 'messages'],
  [/^\/dashboard\/notifications\/?$/, 'notifications'],
  [/^\/dashboard\/my-articles\/?$/, 'my_articles'],
  [/^\/dashboard\/my-collections\/?$/, 'my_collections'],
  [/^\/dashboard\/collections\/.+/, 'collection'],
  [/^\/dashboard\/my-statistics\/?$/, 'my_statistics'],
  [/^\/dashboard\/settings(\/[a-z-]+)?\/?$/, 'settings'], // semua bagian Pengaturan (profile, account, security, …)
  [/^\/dashboard\/my-activity\/?$/, 'my_activity'],
  [/^\/dashboard\/log-history\/?$/, 'log_history'],
  [/^\/dashboard\/?$/, 'dashboard'],
  [/^\/admin\/monitoring\/?$/, 'admin_monitoring'],
  [/^\/admin\/data-management\/?$/, 'admin_data'],
  [/^\/admin\/landing-content\/?$/, 'admin_landing'],
  [/^\/admin\/teams\/?$/, 'admin_teams'],
  [/^\/admin(\/[^/]+)?\/?$/, 'admin'], // /admin dan tab-nya (/admin/crawl-queue); nama tab lewat usePageTitleDetail
  [/^\/login\/?$/, 'login'],
  [/^\/register\/?$/, 'register'],
  [/^\/(auth\/)?verify-email\/?$/, 'verify_email'],
  [/^\/(auth\/)?forgot-password\/?$/, 'forgot_password'],
  [/^\/reset-password\/?$/, 'reset_password'],
  [/^\/500\/?$/, 'server_error'],
  [/^\/maintenance\/?$/, 'maintenance'],
  [/^\/offline\/?$/, 'offline'],
];

export const titleKey = (pathname) => (ROUTES.find(([re]) => re.test(pathname)) ?? [null, 'not_found'])[1];

/** Teks polos untuk judul tab: tanpa tag HTML (judul artikel bisa memuat <i>…</i>), maks. 80 karakter. */
const plain = (s) => {
  let txt = String(s ?? '');
  try {
    txt = new DOMParser().parseFromString(txt, 'text/html').body.textContent ?? txt;
  } catch {
    txt = txt.replace(/<[^>]*>/g, '');
  }
  txt = txt.replace(/\s+/g, ' ').trim();
  return txt.length > 80 ? `${txt.slice(0, 79).trimEnd()}…` : txt;
};

const DetailContext = createContext(() => {});

export const PageTitleProvider = ({ children }) => {
  const { pathname } = useLocation();
  const { t, i18n } = useTranslation('page_title');
  const [detail, setDetail] = useState(null); // { path, text } — hanya berlaku di alamat yang sama

  useEffect(() => {
    const key = titleKey(pathname);
    if (key === 'home') {
      document.title = HOME_TITLE;
      return;
    }
    const name = detail && detail.path === pathname ? detail.text : '';
    document.title = [name, t(key), SITE_NAME].filter(Boolean).join(' - ');
  }, [pathname, detail, t, i18n.language]);

  return <DetailContext.Provider value={setDetail}>{children}</DetailContext.Provider>;
};

/** Halaman detail menambahkan nama entitasnya ke judul tab setelah datanya dimuat. */
export const usePageTitleDetail = (text) => {
  const setDetail = useContext(DetailContext);
  const { pathname } = useLocation();
  useEffect(() => {
    const txt = plain(text);
    setDetail(txt ? { path: pathname, text: txt } : null);
  }, [text, pathname, setDetail]);
};
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Menu, X, Bell, ArrowRight } from 'lucide-react';
import NAV_ICONS from './navIcons';
import { FEATURE_ART } from './navFeatureArt';
import useMediaQuery from '../../hooks/useMediaQuery';
import { useAuth } from '../../context/AuthContext';
import InitialsAvatar from '../shared/InitialsAvatar';

// Bahasa yang didukung — data di-drive dari locale navbar.json
const SUPPORTED_LANGS = ['id', 'en'];

/*
 * Struktur menu. Rute dan ikon ada di sini; judul, deskripsi, judul kolom, dan kartu
 * unggulan ada di locale (navbar.json → menu.groups.<grup>), jadi tidak ada teks
 * ter-hardcode. Setiap grup dibuka sebagai mega-menu: beberapa kolom berjudul, tiap
 * butir berikon + judul + deskripsi singkat, dan satu kartu unggulan di kanan.
 *
 * Pengelompokan:
 *   Jelajahi    — data riset yang bisa ditelusuri dan peringkatnya
 *   Analitik    — pemetaan SDG dan analitik platform
 *   Kolaborasi  — mencari mitra, bekerja bersama, dan dukungan/pendanaan
 *   Sumber Daya — dokumentasi, panduan langkah demi langkah, dan status layanan
 *   Tentang     — organisasi Sciecola
 * Halaman akun (profil, artikel, koleksi, pesan, aktivitas, …) ada di menu akun.
 */
const MENU = [
  { key: 'explore', feature: { to: '/' }, columns: [
    { key: 'data', items: [
      { key: 'researchers',  to: '/researchers',  icon: 'researchers' },
      { key: 'articles',     to: '/articles',     icon: 'articles' },
      { key: 'journals',     to: '/journals',     icon: 'journals' },
      { key: 'institutions', to: '/institutions', icon: 'institutions' },
    ]},
    { key: 'rankings', items: [
      { key: 'top',         to: '/top-researchers', icon: 'top' },
      { key: 'leaderboard', to: '/leaderboard',     icon: 'leaderboard' },
    ]},
  ]},
  { key: 'analytics', feature: { to: '/sdgs' }, columns: [
    { key: 'sdg', items: [
      { key: 'explorer',     to: '/sdgs',                    icon: 'explorer' },
      { key: 'impact',       to: '/article-impact',          icon: 'impact' },
      { key: 'distribution', to: '/researcher-distribution', icon: 'distribution' },
    ]},
    { key: 'platform', items: [
      { key: 'overview',  to: '/platform-overview', icon: 'overview' },
      { key: 'dashboard', to: '/analytics',       icon: 'dashboard' },
      { key: 'trends',    to: '/trends-analysis', icon: 'trends' },
      { key: 'insights',  to: '/insights',        icon: 'insights' },
    ]},
  ]},
  { key: 'collab', columns: [
    { key: 'work', items: [
      { key: 'matching', to: '/research-matching', icon: 'matching' },
      { key: 'hub',      to: '/collaboration',     icon: 'hub' },
      { key: 'projects', to: '/projects',          icon: 'projects' },
      { key: 'feeds',    to: '/feeds',             icon: 'feeds' },
    ]},
    { key: 'support', items: [
      { key: 'marketplace', to: '/innovation-marketplace',  icon: 'marketplace' },
      { key: 'sponsors',    to: '/sponsors',                icon: 'sponsors' },
      { key: 'sponsor',     to: '/sponsors/become-sponsor', icon: 'sponsor' },
      { key: 'premium',     to: '/premium',                 icon: 'premium' },
    ]},
  ]},
  { key: 'resources', columns: [
    { key: 'docs', items: [
      { key: 'docs', to: '/docs/documentation', icon: 'docs' },
      { key: 'api',  to: '/docs/api-reference', icon: 'api' },
      { key: 'faq',  to: '/docs/faq',           icon: 'faq' },
      { key: 'help', to: '/help',               icon: 'help' },
    ]},
    { key: 'guides', items: [
      { key: 'orcid',   to: '/tutorial-orcid',   icon: 'orcid' },
      { key: 'doi',     to: '/tutorial-doi',     icon: 'doi' },
      { key: 'results', to: '/tutorial-results', icon: 'results' },
      { key: 'export',  to: '/tutorial-export',  icon: 'export' },
    ]},
    { key: 'service', items: [
      { key: 'status',  to: '/system-status', icon: 'status' },
      { key: 'sitemap', to: '/sitemap',       icon: 'sitemap' },
    ]},
  ]},
  { key: 'about', columns: [
    { key: 'org', items: [
      { key: 'about',   to: '/about',   icon: 'about', exact: true },
      { key: 'history', to: '/about/history', icon: 'history' },
      { key: 'teams',   to: '/about/teams',   icon: 'teams' },
    ]},
    { key: 'connect', items: [
      { key: 'partners', to: '/partners', icon: 'partners' },
      { key: 'contact',  to: '/contact',  icon: 'contact' },
    ]},
  ]},
];

/* Menu akun: halaman pribadi yang sebelumnya tidak ada di navbar. */
const ACCOUNT = [
  { key: 'space', items: [
    { key: 'dashboard',   to: '/dashboard',      icon: 'overview', exact: true },
    { key: 'profile',     to: '/dashboard/settings/profile', icon: 'profile' },
    { key: 'articles',    to: '/dashboard/my-articles',    icon: 'articles' },
    { key: 'collections', to: '/dashboard/my-collections', icon: 'collections' },
    { key: 'statistics',  to: '/dashboard/my-statistics',  icon: 'statistics' },
  ]},
  { key: 'activity', items: [
    { key: 'messages',      to: '/dashboard/messages',      icon: 'messages' },
    { key: 'notifications', to: '/dashboard/notifications', icon: 'notifications' },
    { key: 'activity',      to: '/dashboard/my-activity',   icon: 'activity' },
    { key: 'log',           to: '/dashboard/log-history',   icon: 'log' },
  ]},
];

/* Rute di luar menu yang tetap menyalakan grupnya (halaman detail). */
const EXTRA_ACTIVE = {
  explore: ['/orcid/', '/researcherid/', '/doi/', '/journals/', '/institutions/'],
  about: ['/about/'],
};

const isOn = (pathname, to) => pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));
// Butir bertanda exact hanya aktif di alamatnya sendiri (mis. /about tidak ikut aktif di /about/history).
const itemOn = (pathname, it) => (it.exact ? pathname === it.to : isOn(pathname, it.to));

/**
 * Kotak ikon duotone (gaya Mintlify): ikon 20px di kotak 32px. Warna bidang dikendalikan
 * CSS variable: netral saat diam, cyan saat butir di-hover atau sedang aktif.
 */
const ICON_TONE = '[--ni-strong:#ffffff] [--ni-mid:#94a3b8] [--ni-soft:#475569]';
const ICON_TONE_ON = '[--ni-strong:#ffffff] [--ni-mid:#22d3ee] [--ni-soft:#0e7490]';
const NavIcon = ({ name, active, className = '' }) => {
  const Icon = NAV_ICONS[name];
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] ring-1 ring-inset ring-white/10 transition-colors ${
      active ? ICON_TONE_ON : `${ICON_TONE} group-hover/item:[--ni-mid:#22d3ee] group-hover/item:[--ni-soft:#0e7490]`} ${className}`}>
      {Icon && <Icon />}
    </span>
  );
};

/** Satu butir menu: ikon + judul + deskripsi (gaya Mintlify). */
const MenuItem = ({ to, icon, title, desc, active, onNavigate }) => (
  <Link
    to={to}
    onClick={onNavigate}
    aria-current={active ? 'page' : undefined}
    className={`group/item -mx-2 grid grid-cols-[32px_1fr] gap-x-3 rounded-lg p-2 outline-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06] ${
      desc ? 'items-start' : 'items-center'}`}
  >
    <NavIcon name={icon} active={active} className={desc ? 'row-span-2' : ''} />
    {/* Ukuran judul sama dengan tombol menu utama (15px, medium). */}
    <span className={`text-[15px] font-medium leading-5 ${active ? 'text-cyan-300' : 'text-slate-100'}`}>{title}</span>
    {desc && <span className="col-start-2 mt-0.5 text-[13px] leading-[18px] text-slate-400">{desc}</span>}
  </Link>
);

/**
 * Viewport mega-menu (gaya Mintlify): satu panel yang ukurannya menyesuaikan isi grup yang
 * terbuka. Berpindah ke grup di kanan → isi lama bergeser keluar ke kiri dan isi baru masuk
 * dari kanan (sebaliknya untuk grup di kiri), sementara lebar/tinggi panel beranimasi.
 * Pertama dibuka & saat ditutup: panel memudar.
 *
 * Hanya panel itu sendiri yang menangkap kursor (pembungkus selebar navbar memakai
 * pointer-events-none), sehingga kursor yang keluar ke kiri/kanan panel menutup menu
 * sama seperti saat keluar ke bawah.
 */
const SLIDE_MS = 260;
const MegaViewport = ({ activeKey, order, render, onEnter, onLeave }) => {
  const [layers, setLayers] = useState([]); // [{ key, motion }] — isi aktif + isi yang sedang keluar
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [size, setSize] = useState(null);
  const prev = useRef(null);
  const nodes = useRef({});

  useEffect(() => {
    const p = prev.current;
    if (activeKey) {
      prev.current = activeKey;
      setMounted(true);
      const raf = requestAnimationFrame(() => setVisible(true));
      if (!p || p === activeKey) {
        if (!p) setLayers([{ key: activeKey, motion: null }]);
        return () => cancelAnimationFrame(raf);
      }
      const toRight = order.indexOf(activeKey) > order.indexOf(p);
      setLayers((ls) => [
        ...ls.filter((l) => l.key !== activeKey).map((l) => ({ key: l.key, motion: toRight ? 'out-left' : 'out-right' })),
        { key: activeKey, motion: toRight ? 'in-right' : 'in-left' },
      ]);
      const done = setTimeout(() => setLayers((ls) => ls.filter((l) => l.key === activeKey)), SLIDE_MS);
      return () => { cancelAnimationFrame(raf); clearTimeout(done); };
    }
    if (!p) return undefined;
    prev.current = null;
    setVisible(false);
    const gone = setTimeout(() => { setMounted(false); setLayers([]); setSize(null); }, 180);
    return () => clearTimeout(gone);
  }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ukuran panel = ukuran isi aktif (diukur sebelum digambar; ikut berubah bila isi berubah).
  const current = layers.length ? layers[layers.length - 1].key : null;
  useLayoutEffect(() => {
    const el = current ? nodes.current[current] : null;
    if (!el) return undefined;
    const measure = () => setSize((s) => (s && s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [current]);

  if (!mounted) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-full flex justify-center px-6">
      <div id="nav-mega-panel" onMouseEnter={onEnter} onMouseLeave={onLeave}
        className={`max-w-full pt-2 transition-all duration-200 ${visible ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none -translate-y-1 opacity-0'}`}>
        <div className="relative max-w-full overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl shadow-black/60"
          style={size ? { width: size.w, height: size.h, transition: `width ${SLIDE_MS}ms cubic-bezier(.22,1,.36,1), height ${SLIDE_MS}ms cubic-bezier(.22,1,.36,1)` } : undefined}>
          {layers.map((l) => (
            <div key={l.key} ref={(el) => { nodes.current[l.key] = el; }} aria-hidden={l.motion?.startsWith('out') || undefined}
              className={`absolute left-0 top-0 w-max ${l.motion ? `mega-${l.motion}` : ''} ${l.motion?.startsWith('out') ? 'pointer-events-none' : ''}`}>
              {render(l.key)}
            </div>
          ))}
        </div>
      </div>
      <style>{`
        @keyframes mega-in-right { from { opacity: 0; transform: translateX(56px); } to { opacity: 1; transform: none; } }
        @keyframes mega-in-left { from { opacity: 0; transform: translateX(-56px); } to { opacity: 1; transform: none; } }
        @keyframes mega-out-left { to { opacity: 0; transform: translateX(-56px); } }
        @keyframes mega-out-right { to { opacity: 0; transform: translateX(56px); } }
        .mega-in-right, .mega-in-left, .mega-out-left, .mega-out-right { animation-duration: ${SLIDE_MS}ms; animation-timing-function: cubic-bezier(.22,1,.36,1); animation-fill-mode: both; }
        .mega-in-right { animation-name: mega-in-right; } .mega-in-left { animation-name: mega-in-left; }
        .mega-out-left { animation-name: mega-out-left; } .mega-out-right { animation-name: mega-out-right; }
        @media (prefers-reduced-motion: reduce) { .mega-in-right, .mega-in-left, .mega-out-left, .mega-out-right { animation: none; } .mega-out-left, .mega-out-right { opacity: 0; } }
      `}</style>
    </div>
  );
};

const Navbar = () => {
  const location = useLocation();
  const { t, i18n } = useTranslation('navbar');
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  /* Elemen responsif dirender hanya pada ukuran layar yang sesuai (bukan disembunyikan
     dengan kelas CSS), mengikuti breakpoint Tailwind sm 640 / md 768 / lg 1024. */
  const isSm = useMediaQuery('(min-width: 640px)');
  const isMd = useMediaQuery('(min-width: 768px)');
  const isLg = useMediaQuery('(min-width: 1024px)');

  // Jumlah notifikasi belum dibaca (data nyata dari /api/notifications.php).
  const [unreadNotif, setUnreadNotif] = useState(0);
  useEffect(() => {
    if (!user) { setUnreadNotif(0); return undefined; }
    let cancelled = false;
    fetch('/api/notifications.php?count=1', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d && d.status === 'success') setUnreadNotif(d.unread_count || 0); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user, location.pathname]);

  const [langOpen, setLangOpen]       = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen]       = useState(false);
  const [openGroup, setOpenGroup]     = useState(null);
  const [mobileGroup, setMobileGroup] = useState(null);
  const langRef    = useRef(null);
  const accountRef = useRef(null);
  const navRef     = useRef(null);
  const closeTimer = useRef(null);

  const currentLang = SUPPORTED_LANGS.includes(i18n.language) ? i18n.language : 'id';

  const switchLang = useCallback((lang) => {
    i18n.changeLanguage(lang);
    localStorage.setItem('sciecola_lang', lang);
    setLangOpen(false);
  }, [i18n]);

  /* Mega-menu terbuka saat kursor singgah (dengan jeda tutup kecil agar bisa berpindah
     dari tombol ke panel), dan bisa dibuka/ditutup dengan klik untuk layar sentuh. */
  const openNow = (key) => { clearTimeout(closeTimer.current); setOpenGroup(key); };
  const closeSoon = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpenGroup(null), 160);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  /* Satu pengait untuk menutup apa pun yang terbuka saat klik jatuh di luar wilayahnya,
     plus Escape. */
  useEffect(() => {
    const onDown = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) setLangOpen(false);
      if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false);
      if (navRef.current && !navRef.current.contains(e.target)) setOpenGroup(null);
    };
    const onEsc = (e) => {
      if (e.key !== 'Escape') return;
      setLangOpen(false); setAccountOpen(false); setOpenGroup(null); setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  // Berpindah antara tampilan desktop dan ponsel: tutup menu milik tampilan sebelumnya.
  useEffect(() => {
    if (isLg) { setMenuOpen(false); setMobileGroup(null); } else { setOpenGroup(null); }
  }, [isLg]);

  // Tutup semua yang terbuka saat navigasi.
  useEffect(() => {
    setMenuOpen(false); setOpenGroup(null); setMobileGroup(null); setAccountOpen(false);
  }, [location]);

  const groupIsActive = (group) =>
    group.columns.some((c) => c.items.some((it) => itemOn(location.pathname, it)))
    || (EXTRA_ACTIVE[group.key] || []).some((p) => location.pathname.startsWith(p));

  const g = (group, path) => t(`menu.groups.${group}.${path}`);

  const langData = {
    id: t('lang.id', { returnObjects: true }),
    en: t('lang.en', { returnObjects: true }),
  };
  const activeLang = langData[currentLang]
    || { flag: '🌐', code: currentLang.toUpperCase(), country: currentLang };

  const topBtn = (on) => `flex items-center gap-1 rounded-lg px-3 py-2 text-[15px] font-medium transition-colors ${
    on ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`;
  const iconBtn = 'rounded-lg p-2 text-slate-300 transition-colors hover:bg-white/5 hover:text-white';

  return (
    <nav className={`fixed top-0 z-50 w-full border-b border-white/10 text-white backdrop-blur-xl ${
      menuOpen ? 'bg-slate-950' : 'bg-slate-950/85 supports-[backdrop-filter]:bg-slate-950/70'}`}>
      {/* Garis aksen tipis, sama dengan tepi atas kartu di halaman yang sudah di-rebranding. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-indigo-500/40 to-transparent" />

      <div className="relative mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28">
        <div className="flex h-[60px] items-center justify-between gap-4">

          <NavLink to="/" className="group flex shrink-0 items-center gap-2" aria-label="Sciecola — Beranda">
            <span className="text-2xl font-black tracking-tight text-orange-500 transition-colors group-hover:text-orange-400">
              SCIECOLA
            </span>
          </NavLink>

          {/* ── Navigasi desktop ── */}
          {isLg && (
          <div ref={navRef} className="flex items-center gap-0.5" onMouseLeave={closeSoon}>
            {MENU.map((group) => {
              const open = openGroup === group.key;
              return (
                <button key={group.key} type="button"
                  onMouseEnter={() => openNow(group.key)}
                  onClick={() => setOpenGroup(open ? null : group.key)}
                  aria-expanded={open}
                  aria-haspopup="true"
                  aria-controls="nav-mega-panel"
                  className={topBtn(open || groupIsActive(group))}>
                  {g(group.key, 'label')}
                  <ChevronDown className={`h-3.5 w-3.5 opacity-70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                </button>
              );
            })}

            {/* ── Panel mega-menu: satu viewport; isinya bergeser (slide) saat berpindah grup ── */}
            <MegaViewport activeKey={openGroup} order={MENU.map((m) => m.key)}
              onEnter={() => clearTimeout(closeTimer.current)} onLeave={closeSoon}
              render={(key) => {
                const grp = MENU.find((m) => m.key === key);
                return (
                <div className="flex w-max">
                  <div className="grid content-start gap-x-8 gap-y-6 p-6"
                    style={{ gridTemplateColumns: `repeat(${grp.columns.length}, 15rem)` }}>
                    {grp.columns.map((col) => (
                      <div key={col.key} className="min-w-0">
                        <p className="mb-2 text-[13px] font-medium text-slate-500">{g(grp.key, `columns.${col.key}`)}</p>
                        <div className="space-y-0.5">
                          {col.items.map((it) => (
                            <MenuItem key={it.to} to={it.to} icon={it.icon}
                              title={g(grp.key, `items.${it.key}.title`)}
                              desc={g(grp.key, `items.${it.key}.desc`)}
                              active={itemOn(location.pathname, it)}
                              onNavigate={() => setOpenGroup(null)} />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Kartu unggulan: hanya untuk grup yang punya `feature` (Jelajahi, Analitik). */}
                  {grp.feature && (() => {
                    const Art = FEATURE_ART[grp.key];
                    return (
                      <div className="w-80 shrink-0 border-l border-white/10 p-6">
                        <p className="mb-2 text-[13px] font-medium text-slate-500">{g(grp.key, 'feature.eyebrow')}</p>
                        <Link to={grp.feature.to} onClick={() => setOpenGroup(null)} className="group/feat block">
                          <div className="h-40 overflow-hidden rounded-xl border border-white/10">
                            <Art className="h-full w-full transition-transform duration-300 group-hover/feat:scale-[1.03]" />
                          </div>
                          <p className="mt-4 text-[15px] leading-snug text-slate-300">
                            <span className="font-semibold text-white">{g(grp.key, 'feature.title')}</span>{' '}
                            {g(grp.key, 'feature.desc')}
                          </p>
                          <span className="mt-3 inline-flex items-center gap-1 text-[14px] font-semibold text-white">
                            {g(grp.key, 'feature.cta')}
                            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover/feat:translate-x-0.5" />
                          </span>
                        </Link>
                      </div>
                    );
                  })()}
                </div>
                );
              }} />
          </div>
          )}

          {/* ── Kanan: bahasa + akun ── */}
          <div className="flex items-center gap-1.5">

            {isSm && (
            <div ref={langRef} className="relative">
              <button
                type="button"
                onClick={() => setLangOpen((prev) => !prev)}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[14px] font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                aria-label={t('lang_label')}
                aria-expanded={langOpen}
              >
                <span className="text-base leading-none">{activeLang.flag}</span>
                <span className="font-bold tracking-wide">{activeLang.code}</span>
                <ChevronDown className={`h-3 w-3 opacity-60 transition-transform duration-200 ${langOpen ? 'rotate-180' : ''}`} />
              </button>

              {langOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-white/10 bg-slate-950 p-1.5 shadow-2xl shadow-black/60">
                  {SUPPORTED_LANGS.map((lang) => {
                    const ld = langData[lang] || { flag: '🌐', code: lang.toUpperCase(), country: lang };
                    const on = currentLang === lang;
                    return (
                      <button key={lang} type="button" onClick={() => switchLang(lang)}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] transition-colors ${
                          on ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}>
                        <span className="text-lg leading-none">{ld.flag}</span>
                        <span><span className="font-bold">{ld.code}</span><span className="text-slate-400"> — {ld.country}</span></span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            )}

            {user ? (
              <>
                <Link to="/dashboard/notifications" className={`relative ${iconBtn}`} aria-label={t('account.items.notifications.title')}>
                  <Bell className="h-5 w-5" />
                  {unreadNotif > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-rose-500 px-1 text-center text-[11px] font-bold leading-[18px] text-white">
                      {unreadNotif > 99 ? '99+' : unreadNotif}
                    </span>
                  )}
                </Link>

                <div ref={accountRef} className="relative">
                  <button type="button" onClick={() => setAccountOpen((v) => !v)} aria-expanded={accountOpen} aria-haspopup="true"
                    className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-white/5">
                    <InitialsAvatar src={user.avatar} name={user.name || 'U'} alt={user.name || t('auth.profile')}
                      className="h-8 w-8 rounded-full ring-1 ring-white/20" textClassName="text-xs" />
                    {isMd && (
                      <>
                        <span className="max-w-[120px] truncate text-[14px] font-medium text-slate-200">
                          {user.name || t('auth.profile')}
                        </span>
                        <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${accountOpen ? 'rotate-180' : ''}`} />
                      </>
                    )}
                  </button>

                  {accountOpen && (
                    <div className="absolute right-0 top-full z-50 mt-2 w-[560px] max-w-[92vw] overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl shadow-black/50 backdrop-blur-xl">
                      <div className="flex items-center gap-3 border-b border-white/10 px-6 py-4">
                        <InitialsAvatar src={user.avatar} name={user.name || 'U'} className="h-10 w-10 rounded-full ring-1 ring-white/20" textClassName="text-sm" />
                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold text-white">{user.name || t('auth.profile')}</p>
                          <p className="truncate font-mono text-[12px] text-slate-400">{user.orcid || user.email}</p>
                        </div>
                      </div>
                      <div className="grid gap-x-8 gap-y-5 p-6 sm:grid-cols-2">
                        {ACCOUNT.map((col) => (
                          <div key={col.key}>
                            <p className="mb-3 text-[13px] font-medium text-slate-500">{t(`account.columns.${col.key}`)}</p>
                            <div className="space-y-1">
                              {col.items.map((it) => (
                                <MenuItem key={it.to} to={it.to} icon={it.icon}
                                  title={t(`account.items.${it.key}.title`)}
                                  desc={t(`account.items.${it.key}.desc`)}
                                  active={itemOn(location.pathname, it)}
                                  onNavigate={() => setAccountOpen(false)} />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 border-t border-white/10 bg-white/[0.02] px-4 py-3">
                        <Link to="/dashboard/settings" className="group/item inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[14px] text-slate-300 hover:bg-white/5 hover:text-white">
                          <NavIcon name="settings" /> {t('auth.settings')}
                        </Link>
                        {user.role === 'admin' && (
                          <Link to="/admin" className="group/item inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[14px] text-slate-300 hover:bg-white/5 hover:text-white">
                            <NavIcon name="admin" /> {t('auth.admin')}
                          </Link>
                        )}
                        <button type="button" onClick={async () => { setAccountOpen(false); await logout(); navigate('/'); }}
                          className="group/item ml-auto inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[14px] text-slate-300 hover:bg-white/5 hover:text-rose-300">
                          <NavIcon name="logout" /> {t('auth.logout')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {isSm && (
                  <Link to="/login"
                    className="rounded-lg border border-white/15 px-4 py-2 text-[14px] font-semibold text-slate-100 transition-colors hover:bg-white/5">
                    {t('auth.login')}
                  </Link>
                )}
                <Link to="/register"
                  className="rounded-lg bg-white px-4 py-2 text-[14px] font-semibold text-slate-900 transition-colors hover:bg-cyan-50">
                  {t('auth.register')}
                </Link>
              </>
            )}

            {!isLg && (
              <button type="button" className={iconBtn}
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label={t('menu_toggle')}
                aria-expanded={menuOpen}
              >
                {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            )}
          </div>
        </div>

        {/* ── Menu mobile: grup yang sama, dilipat; butir berikon ── */}
        {!isLg && menuOpen && (
          <div className="max-h-[calc(100vh-60px)] overflow-y-auto border-t border-white/10 py-3">
            {MENU.map((group) => {
              const open = mobileGroup === group.key;
              return (
                <div key={group.key} className="border-b border-white/5 last:border-0">
                  <button type="button"
                    onClick={() => setMobileGroup(open ? null : group.key)}
                    aria-expanded={open}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-3 text-[15px] font-semibold ${
                      groupIsActive(group) ? 'text-cyan-300' : 'text-slate-100'}`}>
                    {g(group.key, 'label')}
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && (
                    <div className="space-y-4 px-2 pb-4">
                      {group.columns.map((col) => (
                        <div key={col.key}>
                          <p className="mb-1.5 text-[12px] font-medium uppercase tracking-wide text-slate-500">{g(group.key, `columns.${col.key}`)}</p>
                          <div className="space-y-0.5">
                            {col.items.map((it) => (
                              <MenuItem key={it.to} to={it.to} icon={it.icon}
                                title={g(group.key, `items.${it.key}.title`)}
                                active={itemOn(location.pathname, it)}
                                onNavigate={() => setMenuOpen(false)} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {user && (
              <div className="border-b border-white/5">
                <button type="button" onClick={() => setMobileGroup(mobileGroup === 'account' ? null : 'account')}
                  aria-expanded={mobileGroup === 'account'}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-3 text-[15px] font-semibold text-slate-100">
                  {t('account.label')}
                  <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${mobileGroup === 'account' ? 'rotate-180' : ''}`} />
                </button>
                {mobileGroup === 'account' && (
                  <div className="space-y-0.5 px-2 pb-4">
                    {ACCOUNT.flatMap((c) => c.items).map((it) => (
                      <MenuItem key={it.to} to={it.to} icon={it.icon} title={t(`account.items.${it.key}.title`)}
                        active={itemOn(location.pathname, it)} onNavigate={() => setMenuOpen(false)} />
                    ))}
                    <MenuItem to="/dashboard/settings" icon="settings" title={t('auth.settings')}
                      active={isOn(location.pathname, '/dashboard/settings')} onNavigate={() => setMenuOpen(false)} />
                    {user.role === 'admin' && (
                      <MenuItem to="/admin" icon="admin" title={t('auth.admin')}
                        active={isOn(location.pathname, '/admin')} onNavigate={() => setMenuOpen(false)} />
                    )}
                    <button type="button" onClick={async () => { setMenuOpen(false); await logout(); navigate('/'); }}
                      className="group/item -mx-2 flex w-full items-center gap-2.5 rounded-lg p-2 text-left text-sm font-medium text-slate-100 hover:bg-white/[0.04] hover:text-rose-300">
                      <NavIcon name="logout" /> {t('auth.logout')}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-3 flex gap-2 px-2">
              {SUPPORTED_LANGS.map((lang) => {
                const ld = langData[lang] || { flag: '🌐', code: lang.toUpperCase() };
                return (
                  <button key={lang} type="button" onClick={() => switchLang(lang)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${
                      currentLang === lang ? 'bg-white text-slate-900' : 'bg-white/5 text-slate-300 hover:bg-white/10'}`}>
                    <span>{ld.flag}</span>
                    <span>{ld.code}</span>
                  </button>
                );
              })}
              {!user && !isSm && (
                <Link to="/login" className="ml-auto rounded-lg border border-white/15 px-4 py-2 text-[14px] font-semibold text-slate-100">
                  {t('auth.login')}
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;

import React, { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import InitialsAvatar from '../shared/InitialsAvatar';

/*
 * Tata letak bersama semua halaman pengguna /dashboard/* (kecuali beranda /dashboard yang
 * bergaya dasbor GitHub). Meniru GitHub Settings: kepala akun (foto, nama, "Akun pribadi Anda",
 * tombol ke dasbor) · menu samping berkelompok berisi SEMUA menu pengguna · isi halaman (Outlet).
 * Halaman di dalamnya tidak lagi memakai <main>, breadcrumb, atau navigasi sendiri; cukup
 * dibungkus <WorkspaceMain>. Tab Kelola Profil (profil publik, ID eksternal, dampak) adalah
 * butir menu di sini.
 */

// Lebar sama dengan navbar/footer (components/layout/Navbar.jsx & Footer.jsx) dan beranda /dashboard. Sidebar
// 256px (≥ lg; 220px md) dengan jarak 24px, item menu 14px/20px · padding 6px 8px · ikon 16px.
const CONTAINER = 'mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28';

const I = {
  user: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  pencil: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z',
  id: 'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2',
  impact: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  doc: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  bookmark: 'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z',
  chart: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  clock: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  log: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  mail: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  bell: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9',
  gear: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z',
  lock: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  shield: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  swatch: 'M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01',
  a11y: 'M12 6a1.5 1.5 0 100-3 1.5 1.5 0 000 3z M5 8l7 1.5L19 8 M12 9.5V14m0 0l-3 7m3-7l3 7',
  key: 'M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z',
  desktop: 'M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  chat: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
  inbox: 'M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4',
};

/**
 * Menu pengguna berkelompok (satu sumber untuk menu samping). Pengaturan mengikuti pola GitHub
 * Settings: /dashboard/settings/<bagian>. Panel admin (khusus admin) ditambahkan paling atas.
 */
export const WORKSPACE_GROUPS = [
  { key: 'settings', items: [ // kelompok pertama tanpa judul, seperti GitHub
    { key: 'profile', to: '/dashboard/settings/profile', icon: I.user },
    { key: 'account', to: '/dashboard/settings/account', icon: I.gear },
    { key: 'appearance', to: '/dashboard/settings/appearance', icon: I.swatch },
    { key: 'accessibility', to: '/dashboard/settings/accessibility', icon: I.a11y },
    { key: 'notification_settings', to: '/dashboard/settings/notifications', icon: I.bell },
  ] },
  { key: 'access', items: [
    { key: 'emails', to: '/dashboard/settings/emails', icon: I.mail },
    { key: 'security', to: '/dashboard/settings/security', icon: I.key },
    { key: 'sessions', to: '/dashboard/settings/sessions', icon: I.desktop },
  ] },
  { key: 'research_profile', items: [
    { key: 'external_ids', to: '/dashboard/settings/external-ids', icon: I.id },
    { key: 'impact', to: '/dashboard/settings/impact', icon: I.impact },
  ] },
  { key: 'research', items: [
    { key: 'my_articles', to: '/dashboard/my-articles', icon: I.doc },
    { key: 'collections', to: '/dashboard/my-collections', icon: I.bookmark, also: ['/dashboard/collections'] },
    { key: 'statistics', to: '/dashboard/my-statistics', icon: I.chart },
  ] },
  { key: 'communication', items: [
    { key: 'inbox', to: '/dashboard/messages', icon: I.chat, badge: 'msg' },
    { key: 'notifications', to: '/dashboard/notifications', icon: I.inbox, badge: 'notif' },
  ] },
  { key: 'activity', items: [
    { key: 'my_activity', to: '/dashboard/my-activity', icon: I.clock },
    { key: 'log_history', to: '/dashboard/log-history', icon: I.log },
  ] },
];
const ADMIN_GROUP = { key: 'admin', items: [{ key: 'admin', to: '/admin', icon: I.shield, admin: true }] };

export const isWorkspaceItemActive = (item, pathname) => {
  const on = (p) => pathname === p || (!item.exact && pathname.startsWith(`${p}/`));
  return on(item.to) || (item.also ?? []).some(on);
};

const Icon = ({ d, className = 'h-5 w-5' }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d={d} />
  </svg>
);

/** Pembungkus isi halaman di dalam tata letak (pengganti <main> lama tiap halaman). */
export const WorkspaceMain = ({ children, className = '' }) => <div className={`min-w-0 ${className}`}>{children}</div>;

/** Hitung belum dibaca untuk lencana menu (gagal = tanpa lencana). */
const useUnread = () => {
  const [n, setN] = useState({ msg: 0, notif: 0 });
  useEffect(() => {
    let alive = true;
    const get = (u) => fetch(u, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([get('/api/notifications.php?count=1'), get('/api/messages.php?action=conversations')]).then(([a, b]) => {
      if (!alive) return;
      setN({
        notif: Number(a?.unread_count) || 0,
        msg: (b?.conversations || []).reduce((s, c) => s + (Number(c.unread) || 0), 0),
      });
    });
    return () => { alive = false; };
  }, []);
  return n;
};

const WorkspaceLayout = () => {
  const { t } = useTranslation('dashboard_page');
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const unread = useUnread();
  const [open, setOpen] = useState(false); // menu di layar sempit
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname, search]);

  const isAdmin = user?.role === 'admin';
  const groups = isAdmin ? [ADMIN_GROUP, ...WORKSPACE_GROUPS] : WORKSPACE_GROUPS;
  const current = groups.flatMap((g) => g.items).find((it) => isWorkspaceItemActive(it, pathname));
  const titled = (g) => !['admin', 'settings'].includes(g.key); // kelompok tanpa judul

  const nav = (
    <nav aria-label={t('sidebar.aria')}>
      {groups.map((g, gi) => (
        <div key={g.key} className={gi ? 'mt-2 border-t border-[#d1d9e0] pt-2' : ''}>
          {titled(g) && <p className="px-2 py-1.5 text-[12px] font-semibold leading-[18px] text-[#59636e]">{t(`ws.groups.${g.key}`)}</p>}
          <ul className="space-y-px">
            {g.items.map((it) => {
              const on = isWorkspaceItemActive(it, pathname);
              const badge = it.badge ? unread[it.badge] : 0;
              return (
                <li key={it.key}>
                  <Link to={it.to} aria-current={on ? 'page' : undefined}
                    className={`relative flex min-h-9 items-center gap-2.5 rounded-md px-2 py-1.5 text-[14px] leading-5 ${it.admin
                      ? 'border border-rose-200 bg-rose-50 font-semibold text-rose-800 hover:bg-rose-100'
                      : `text-[#1f2328] ${on ? 'bg-[#818b981f] font-semibold' : 'hover:bg-[#818b981a]'}`}`}>
                    {on && !it.admin && <span className="absolute -left-2 top-1/2 h-6 w-1 -translate-y-1/2 rounded-md bg-[#0969da]" aria-hidden="true" />}
                    <span className={it.admin ? 'text-rose-600' : 'text-[#59636e]'}><Icon d={it.icon} /></span>
                    <span className="flex-1 truncate">{t(`ws.items.${it.key}`)}</span>
                    {it.admin && <span className="rounded bg-rose-600 px-1.5 py-px font-mono text-[10px] font-bold uppercase tracking-wide text-white">{t('sidebar.admin_badge')}</span>}
                    {badge > 0 && <span className="rounded-full bg-[#818b981f] px-1.5 text-[12px] font-medium leading-[18px] text-[#1f2328]">{badge}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <main className="w-full bg-white pb-16 pt-[60px]">
      <div className={`${CONTAINER} pt-6`}>
        {/* Kepala akun — seperti GitHub "Name (handle) · Your personal account" */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <InitialsAvatar name={user?.name} seed={user?.orcid || user?.email} className="h-12 w-12 rounded-full ring-1 ring-[#d1d9e0]" textClassName="text-base" />
            <div className="min-w-0">
              <p className="truncate text-[20px] font-semibold leading-[30px] text-[#1f2328]">
                {user?.name} {user?.orcid && <span className="font-normal text-[#59636e]">({user.orcid})</span>}
              </p>
              <p className="text-[14px] leading-5 text-[#59636e]">{t('ws.personal_account')}</p>
            </div>
          </div>
          <div className="flex gap-2">
            {user?.orcid && (
              <Link to={`/orcid/${user.orcid}`} className="rounded-md border border-slate-300 bg-slate-50 px-3 py-[5px] text-[14px] font-medium text-slate-800 hover:bg-slate-100">{t('ws.public_profile')}</Link>
            )}
            <Link to="/dashboard" className="rounded-md border border-slate-300 bg-slate-50 px-3 py-[5px] text-[14px] font-medium text-slate-800 hover:bg-slate-100">{t('ws.go_dashboard')}</Link>
          </div>
        </div>

        <div className="flex flex-col gap-4 md:flex-row md:gap-6">
          {/* Layar lebar: menu samping tetap · layar sempit: tombol menu */}
          <aside className="hidden md:block md:w-[220px] md:shrink-0 lg:w-64">
            <div className="sticky top-[84px] max-h-[calc(100vh-100px)] overflow-y-auto pl-2">{nav}</div>
          </aside>
          <div className="md:hidden">
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
              className="flex w-full items-center justify-between rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-[14px] font-medium text-slate-800">
              <span className="flex items-center gap-2"><Icon d={current?.icon || I.menu} />{current ? t(`ws.items.${current.key}`) : t('ws.menu')}</span>
              <Icon d={I.menu} />
            </button>
            {open && <div className="mt-2 rounded-md border border-slate-200 bg-white p-2 pl-4">{nav}</div>}
          </div>

          <section className="min-w-0 flex-1">
            <Suspense fallback={<div className="space-y-3" aria-busy="true"><div className="h-7 w-48 animate-pulse rounded bg-slate-200" /><div className="h-40 animate-pulse rounded-md bg-slate-100" /></div>}>
              <Outlet />
            </Suspense>
          </section>
        </div>
      </div>
    </main>
  );
};

export default WorkspaceLayout;

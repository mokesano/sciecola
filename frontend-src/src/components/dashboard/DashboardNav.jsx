import React from 'react';
import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';

/**
 * Navigasi bersama halaman pengguna di bawah /dashboard (Dashboard, Profil Saya, Artikel, …),
 * setara navigasi samping /admin. Butir aktif dibaca dari alamat; "Admin" hanya untuk admin.
 */
export const DASHBOARD_ITEMS = [
  { to: '/dashboard',                i18n: 'dashboard',     exact: true, icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
  { to: '/dashboard/my-profile',     i18n: 'my_profile',    icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z' },
  { to: '/dashboard/manage-profile', i18n: 'manage_profile', icon: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' },
  { to: '/dashboard/my-articles',    i18n: 'my_articles',   icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
  { to: '/dashboard/my-collections', i18n: 'collections',   icon: 'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z', also: ['/dashboard/collections'] },
  { to: '/dashboard/my-statistics',  i18n: 'statistics',    icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
  { to: '/dashboard/my-activity',    i18n: 'my_activity',   icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
  { to: '/dashboard/log-history',    i18n: 'log_history',   icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2' },
  { to: '/dashboard/messages',       i18n: 'inbox',         icon: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z' },
  { to: '/dashboard/notifications',  i18n: 'notifications', icon: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9' },
  { to: '/dashboard/settings',       i18n: 'settings',      icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' },
];
const ADMIN_ICON = 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z';

const isActive = (pathname, item) => {
  const on = (p) => pathname === p || pathname.startsWith(`${p}/`);
  return item.exact ? pathname === item.to || pathname === `${item.to}/` : on(item.to) || (item.also ?? []).some(on);
};

const Icon = ({ d }) => (
  <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={d} />
  </svg>
);

/** compact: baris tab yang bisa digeser (layar kecil); selain itu daftar samping. */
const DashboardNav = ({ className = '', compact = false }) => {
  const { t } = useTranslation('dashboard_page');
  const { pathname } = useLocation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  if (compact) {
    const items = isAdmin ? [...DASHBOARD_ITEMS, { to: '/admin', i18n: 'admin', icon: ADMIN_ICON }] : DASHBOARD_ITEMS;
    return (
      <nav aria-label={t('sidebar.aria')} className={`-mx-1 overflow-x-auto ${className}`}>
        <ul className="flex w-max gap-1.5 px-1 pb-1">
          {items.map((item) => {
            const on = isActive(pathname, item);
            return (
              <li key={item.to}>
                <Link to={item.to} aria-current={on ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-medium ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>
                  <Icon d={item.icon} /> {t(`sidebar.${item.i18n}`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label={t('sidebar.aria')} className={`rounded-2xl border border-slate-200 bg-white p-3 shadow-sm ${className}`}>
      <p className="px-3 pb-2 pt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">{t('sidebar.section')}</p>
      <ul className="space-y-0.5">
        {DASHBOARD_ITEMS.map((item) => {
          const on = isActive(pathname, item);
          return (
            <li key={item.to}>
              <Link to={item.to} aria-current={on ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium transition-colors ${on ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
                <Icon d={item.icon} />
                <span className="truncate">{t(`sidebar.${item.i18n}`)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {isAdmin && (
        <Link to="/admin" className="mt-3 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[14px] font-medium text-rose-700 hover:bg-rose-100">
          <Icon d={ADMIN_ICON} />
          <span className="flex-1 truncate">{t('sidebar.admin')}</span>
          <span className="rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-white">{t('sidebar.admin_badge')}</span>
        </Link>
      )}
    </nav>
  );
};

export default DashboardNav;
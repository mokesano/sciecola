import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import RichText from '../components/shared/RichText';
import DashboardNav from '../components/dashboard/DashboardNav';
import useMediaQuery from '../hooks/useMediaQuery';
import { doiPath } from '../utils/doi';

/*
 * Dasbor pengguna (/dashboard) — halaman kerja pribadi, bukan halaman metrik publik:
 * kepala halaman ringkas (tanpa hero), lalu
 *   · Perlu perhatian : notifikasi & pesan belum dibaca, analisis karya yang masih berjalan,
 *                       ORCID/biografi/ID eksternal yang belum diisi
 *   · Ringkasan       : karya, sitasi, indeks-h, i10, Sangia Wizdam Score, SDG tersentuh
 *   · Karya per tahun · Fokus SDG · Karya terbaru · Aktivitas 30 hari
 * Sumber: my_profile.php (ResearcherProfileService + ID eksternal pemilik), notifications.php?count=1,
 * messages.php?action=conversations, my_activity.php?range=30days. Bagian tanpa data tidak dirender.
 * Versi lama menampilkan "dibaca/diunduh", performa jurnal, peta, dan pemilih tanggal yang tidak
 * berisi data atau tidak berfungsi.
 */

const CONTAINER = 'mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28';
const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};

const getJson = async (url) => {
  const r = await fetch(url, { credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status !== 'success') throw new Error(j.message || `HTTP ${r.status}`);
  return j;
};

const Card = ({ title, action, children, className = '' }) => (
  <section className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 ${className}`}>
    <div className="mb-4 flex items-baseline justify-between gap-3">
      <h2 className="text-[16px] font-semibold text-slate-900">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

const More = ({ to, children }) => (
  <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-[14px] font-medium text-indigo-700 hover:underline">
    {children} <ArrowUpRight className="h-4 w-4" />
  </Link>
);

const SdgDot = ({ n }) => (
  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded px-1 font-mono text-[10px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[n] }}>{n}</span>
);

/** Kolom karya per tahun (maks. 15 tahun terakhir). */
const YearColumns = ({ rows, t }) => {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...rows.map((r) => r.count));
  const h = hover !== null ? rows[hover] : null;
  return (
    <div>
      <div className="flex h-52 items-end gap-1.5" onMouseLeave={() => setHover(null)} role="img" aria-label={t('years.aria')}>
        {rows.map((r, i) => (
          <div key={r.year} className="flex h-full min-w-0 flex-1 flex-col justify-end" onMouseEnter={() => setHover(i)}>
            <div className={`rounded-t-md ${hover === i ? 'bg-indigo-600' : 'bg-indigo-400'}`} style={{ height: `${(r.count / max) * 100}%`, minHeight: r.count ? 3 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5 font-mono text-[10px] text-slate-400">
        {rows.map((r, i) => (
          <span key={r.year} className="min-w-0 flex-1 text-center">{rows.length <= 8 || i % 2 === rows.length % 2 || i === rows.length - 1 ? String(r.year).slice(-2) : ''}</span>
        ))}
      </div>
      <p className="mt-2 min-h-[20px] text-[13px] text-slate-500">
        {h ? t('years.hover', { y: h.year, n: h.count }) : t('years.range', { from: rows[0].year, to: rows[rows.length - 1].year })}
      </p>
    </div>
  );
};

const greetingKey = () => {
  const h = new Date().getHours();
  return h < 11 ? 'morning' : h < 15 ? 'day' : h < 18 ? 'afternoon' : 'evening';
};

const Dashboard = () => {
  const { t, i18n } = useTranslation('dashboard_page');
  const { user } = useAuth();
  const locale = String(i18n?.language || 'id').startsWith('en') ? 'en-US' : 'id-ID';
  const fmt = (n) => Number(n ?? 0).toLocaleString(locale);
  const fmt2 = (n) => Number(n ?? 0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const wide = useMediaQuery('(min-width: 1024px)');
  const xl = useMediaQuery('(min-width: 1280px)');

  const [data, setData] = useState(null);       // my_profile.php
  const [profileState, setProfileState] = useState('loading'); // loading | ok | error | no-orcid
  const [unreadNotif, setUnreadNotif] = useState(0);
  const [unreadMsg, setUnreadMsg] = useState(0);
  const [activity, setActivity] = useState([]);

  useEffect(() => {
    let alive = true;
    getJson('/api/notifications.php?count=1').then((j) => alive && setUnreadNotif(Number(j.unread_count) || 0)).catch(() => {});
    getJson('/api/messages.php?action=conversations')
      .then((j) => alive && setUnreadMsg((j.conversations || []).reduce((a, c) => a + (Number(c.unread) || 0), 0))).catch(() => {});
    getJson('/api/my_activity.php?range=30days&limit=6&sort=newest')
      .then((j) => alive && setActivity((j.data || j.activities || []).slice(0, 6))).catch(() => {});
    if (!user?.orcid) { setProfileState('no-orcid'); return () => { alive = false; }; }
    setProfileState('loading');
    getJson(`/api/my_profile.php?orcid=${encodeURIComponent(user.orcid)}`)
      .then((j) => { if (alive) { setData(j); setProfileState(j.profile ? 'ok' : 'error'); } })
      .catch(() => alive && setProfileState('error'));
    return () => { alive = false; };
  }, [user?.orcid]);

  const p = data?.profile;
  const analysis = data?.analysis;
  const ids = data?.externalIds;
  const years = useMemo(() => (p?.publicationTrend || []).map((r) => ({ year: Number(r.year), count: Number(r.count) || 0 })).slice(-15), [p]);
  const sdgs = (p?.sdgFocus || []).slice(0, 6);
  const recent = (p?.recentPublications || []).slice(0, 5);
  const wizdam = p?.sangiaWizdamScore?.composite;

  const tiles = p ? [
    { k: 'works', v: p.publications, to: '/dashboard/my-articles' },
    { k: 'citations', v: p.citations },
    { k: 'h_index', v: p.hIndex },
    { k: 'i10', v: p.i10Index },
    { k: 'wizdam', v: typeof wizdam === 'number' ? fmt2(wizdam) : null, raw: true, to: '/dashboard/my-profile' },
    { k: 'sdgs', v: p.sdgsInvolved ? `${p.sdgsInvolved}/17` : null, raw: true },
  ].filter((x) => x.v !== null && x.v !== undefined) : [];

  const hasExternal = ids && Object.values(ids).some((v) => (typeof v === 'object' && v !== null ? v.value : v));
  const todo = [
    unreadNotif > 0 && { k: 'notif', to: '/dashboard/notifications', text: t('todo.notif', { n: fmt(unreadNotif) }) },
    unreadMsg > 0 && { k: 'msg', to: '/dashboard/messages', text: t('todo.msg', { n: fmt(unreadMsg) }) },
    profileState === 'no-orcid' && { k: 'orcid', to: '/dashboard/settings', text: t('todo.orcid') },
    analysis && analysis.complete === false && { k: 'analysis', to: '/dashboard/my-profile', text: t('todo.analysis', { a: fmt(analysis.analyzed), n: fmt(analysis.total) }) },
    p && !p.bio && { k: 'bio', to: '/dashboard/my-profile', text: t('todo.bio') },
    p && ids && !hasExternal && !p.scopusId && { k: 'ids', to: '/dashboard/my-profile', text: t('todo.ids') },
  ].filter(Boolean);

  const firstName = String(user?.name || p?.name || '').split(/\s+/)[0];
  const today = new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const when = (ts) => {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  const body = (
    <div className="min-w-0 space-y-6">
      {/* Kepala halaman ringkas */}
      <header>
        <nav className="mb-3 flex items-center gap-2 text-[14px] text-slate-500">
          <Link to="/" className="hover:text-indigo-700">{t('breadcrumb.home')}</Link>
          <span aria-hidden="true">/</span>
          <span className="text-slate-800">{t('breadcrumb.current')}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl">{firstName ? t(`greeting.${greetingKey()}`, { name: firstName }) : t('title')}</h1>
            <p className="mt-1 text-[15px] text-slate-500">
              {today}
              {user?.orcid && <> · <a href={`https://orcid.org/${user.orcid}`} target="_blank" rel="noopener noreferrer" className="font-mono text-[13px] text-slate-600 hover:text-indigo-700">ORCID {user.orcid}</a></>}
            </p>
          </div>
          {user?.orcid && (
            <div className="flex gap-2">
              <Link to={`/orcid/${user.orcid}`} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[14px] font-medium text-slate-700 hover:border-slate-300">{t('actions.public')}</Link>
              <Link to="/dashboard/my-profile" className="rounded-xl bg-slate-900 px-4 py-2 text-[14px] font-medium text-white hover:bg-slate-800">{t('actions.manage')}</Link>
            </div>
          )}
        </div>
      </header>

      {/* Perlu perhatian */}
      {todo.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
          <h2 className="mb-3 text-[14px] font-semibold text-amber-900">{t('todo.title')}</h2>
          <ul className="flex flex-wrap gap-2">
            {todo.map((x) => (
              <li key={x.k}>
                <Link to={x.to} className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1.5 text-[14px] text-amber-900 hover:border-amber-400">
                  {x.text} <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {profileState === 'loading' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-[15px] text-slate-500">{t('loading')}</div>
      )}
      {profileState === 'error' && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-[15px] text-rose-700">{t('error')}</div>
      )}

      {/* Ringkasan */}
      {tiles.length > 0 && (
        <section aria-label={t('tiles.label')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {tiles.map((x) => {
            const inner = (
              <>
                <p className="text-[13px] text-slate-500" title={t(`tiles_desc.${x.k}`)}>{t(`tiles.${x.k}`)}</p>
                <p className="mt-1 font-mono text-[22px] font-semibold text-slate-900">{x.raw ? x.v : fmt(x.v)}</p>
              </>
            );
            return x.to
              ? <Link key={x.k} to={x.to} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-300">{inner}</Link>
              : <div key={x.k} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">{inner}</div>;
          })}
        </section>
      )}

      {/* Karya per tahun + fokus SDG */}
      {(years.length > 0 || sdgs.length > 0) && (
        <div className={`grid grid-cols-1 gap-6 ${years.length > 0 && sdgs.length > 0 ? 'lg:grid-cols-2' : ''}`}>
          {years.length > 0 && (
            <Card title={t('years.title')} action={<More to="/dashboard/my-statistics">{t('years.more')}</More>}>
              <YearColumns rows={years} t={t} />
            </Card>
          )}
          {sdgs.length > 0 && (
            <Card title={t('sdgs.title')} action={<More to="/dashboard/my-profile">{t('sdgs.more')}</More>}>
              <ul className="space-y-3">
                {sdgs.map((s) => (
                  <li key={s.sdg}>
                    <div className="mb-1 flex items-center justify-between gap-3 text-[14px]">
                      <span className="flex min-w-0 items-center gap-2"><SdgDot n={s.sdg} /><span className="truncate text-slate-800">{t(`sdg_names.${s.sdg}`, { defaultValue: s.name })}</span></span>
                      <span className="shrink-0 font-mono text-[12px] text-slate-500">{t('sdgs.line', { n: fmt(s.count), p: s.percentage })}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, s.percentage)}%`, backgroundColor: SDG_COLORS[s.sdg] }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[12px] text-slate-500">{t('sdgs.note')}</p>
            </Card>
          )}
        </div>
      )}

      {/* Karya terbaru + aktivitas */}
      {(recent.length > 0 || activity.length > 0) && (
        <div className="grid grid-cols-1 gap-6" style={xl && recent.length > 0 && activity.length > 0 ? { gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)' } : undefined}>
          {recent.length > 0 && (
            <Card title={t('recent.title')} action={<More to="/dashboard/my-articles">{t('recent.more')}</More>}>
              <ul className="divide-y divide-slate-100">
                {recent.map((w, i) => (
                  <li key={w.doi || i} className="py-3 first:pt-0 last:pb-0">
                    {w.doi
                      ? <Link to={doiPath(w.doi)} className="line-clamp-2 text-[15px] font-medium text-slate-900 hover:text-indigo-700"><RichText text={w.title} /></Link>
                      : <p className="line-clamp-2 text-[15px] font-medium text-slate-900"><RichText text={w.title} /></p>}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-500">
                      {[w.journal, w.year || null].filter(Boolean).length > 0 && <span className="min-w-0 truncate">{[w.journal, w.year || null].filter(Boolean).join(' · ')}</span>}
                      <span>{t('recent.citations', { n: fmt(w.citations) })}</span>
                      {(w.sdgs || []).length > 0 && <span className="flex gap-1">{w.sdgs.slice(0, 4).map((n) => <SdgDot key={n} n={n} />)}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {activity.length > 0 && (
            <Card title={t('activity.title')} action={<More to="/dashboard/my-activity">{t('activity.more')}</More>}>
              <ul className="space-y-3">
                {activity.map((a, i) => (
                  <li key={a.id || i} className="flex gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[14px] text-slate-800">
                        <span className="font-medium">{t(`activity.types.${a.type}`, { defaultValue: a.type })}</span>
                        {a.title && <> · <span className="text-slate-600">{a.title}</span></>}
                      </p>
                      <p className="text-[12px] text-slate-400">{when(a.timestamp)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );

  return (
    <main className="w-full bg-slate-50/50 pb-16 pt-[68px]">
      <div className={`${CONTAINER} pt-8`}>
        {wide ? (
          <div className="grid items-start gap-8" style={{ gridTemplateColumns: '250px minmax(0, 1fr)' }}>
            <aside><DashboardNav className="sticky top-24" /></aside>
            {body}
          </div>
        ) : (
          <div className="space-y-6">
            <DashboardNav compact />
            {body}
          </div>
        )}
      </div>
    </main>
  );
};

export default Dashboard;
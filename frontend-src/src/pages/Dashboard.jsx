import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { HirschValue } from '../components/researchers/HirschDrawer';
import { useAuth } from '../context/AuthContext';
import RichText from '../components/shared/RichText';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import ChartState from '../components/shared/ChartState';
import { DASHBOARD_ITEMS } from '../components/dashboard/DashboardNav';
import useMediaQuery from '../hooks/useMediaQuery';
import { doiPath } from '../utils/doi';

/*
 * Dasbor pengguna (/dashboard) — tata letak meniru dasbor GitHub (beranda setelah masuk):
 *   kiri   · pemilih akun · "Publikasi teratas" (seperti Top repositories: tombol hijau, kotak
 *            saring, daftar ringkas, "Tampilkan lebih banyak") · tautan ruang kerja
 *   tengah · judul "Beranda" · perlu perhatian · ringkasan riset · karya per tahun ·
 *            umpan aktivitas (seperti feed GitHub, dengan penyaring)
 *   kanan  · "Kabar terbaru" (notifikasi, linimasa seperti Latest changes) · Fokus SDG ·
 *            Kolaborator (seperti Explore)
 * Mengubah profil TIDAK ada di sini: semua tombol/pengingat profil menuju /dashboard/settings/profile.
 * Sumber: my_profile.php, my_articles.php?sort=citations, my_activity.php, notifications.php,
 * messages.php. Setiap bagian punya keadaan loading / empty (grafik hantu buram) / error (+ coba lagi).
 */

const CONTAINER = 'mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28'; // sama dengan navbar/footer dan WorkspaceLayout
const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
const FEED_TYPES = ['all', 'viewed', 'saved', 'searched', 'analyzed', 'downloaded', 'shared'];
const TOP_SHOWN = 7;

/** Ambil JSON; HTTP gagal / bukan JSON / status error → Error. */
const getJson = async (url, signal) => {
  const r = await fetch(url, { credentials: 'same-origin', signal });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || (j.status && j.status !== 'success')) throw new Error((j && j.message) || `HTTP ${r.status}`);
  return j;
};

/** Satu sumber data dengan status loading/ready/error + coba lagi. */
const useSource = (url, enabled = true) => {
  const [st, setSt] = useState({ status: enabled ? 'loading' : 'idle', data: null, error: '' });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled || !url) { setSt({ status: 'idle', data: null, error: '' }); return undefined; }
    const ac = new AbortController();
    setSt({ status: 'loading', data: null, error: '' });
    getJson(url, ac.signal)
      .then((data) => setSt({ status: 'ready', data, error: '' }))
      .catch((e) => { if (e.name !== 'AbortError') setSt({ status: 'error', data: null, error: e.message }); });
    return () => ac.abort();
  }, [url, enabled, n]);
  return [st, useCallback(() => setN((x) => x + 1), [])];
};

const Octicon = ({ d, className = 'h-4 w-4' }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={d} />
  </svg>
);
const IC = {
  book: 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  eye: 'M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z',
  bookmark: 'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z',
  search: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z',
  spark: 'M13 10V3L4 14h7v7l9-11h-7z',
  download: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4',
  share: 'M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z',
  dot: 'M12 12h.01',
  chevron: 'M19 9l-7 7-7-7',
  star: 'M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z',
  alert: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
};
const FEED_ICON = { viewed: IC.eye, saved: IC.bookmark, searched: IC.search, analyzed: IC.spark, downloaded: IC.download, shared: IC.share };

/** Kotak bergaya GitHub (Box): kepala tipis + isi. */
const Box = ({ title, action, children, className = '', bodyClass = 'p-4' }) => (
  <section className={`min-w-0 rounded-md border border-slate-200 bg-white ${className}`}>
    {(title || action) && (
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
        <h2 className="text-[14px] font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
    )}
    <div className={bodyClass}>{children}</div>
  </section>
);
const SideHeading = ({ children, action }) => (
  <div className="mb-2 flex items-center justify-between gap-2">
    <h2 className="text-[14px] font-semibold text-slate-900">{children}</h2>
    {action}
  </div>
);
const SeeAll = ({ to, children }) => <Link to={to} className="text-[12px] font-medium text-blue-600 hover:underline">{children}</Link>;
const RowSkeleton = ({ rows = 5 }) => (
  <ul className="space-y-2.5" role="status" aria-live="polite">
    {Array.from({ length: rows }, (_, i) => (
      <li key={i} className="flex items-center gap-2"><span className="h-4 w-4 animate-pulse rounded bg-slate-200" /><span className="h-3 animate-pulse rounded bg-slate-200" style={{ width: `${55 + ((i * 17) % 40)}%` }} /></li>
    ))}
  </ul>
);

const Dashboard = () => {
  const { t, i18n } = useTranslation('dashboard_page');
  const { user } = useAuth();
  const lang = String(i18n?.language || 'id').startsWith('en') ? 'en' : 'id';
  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  const fmt = (n) => Number(n ?? 0).toLocaleString(locale);
  const fmt2 = (n) => Number(n ?? 0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const xl = useMediaQuery('(min-width: 1280px)');
  const lg = useMediaQuery('(min-width: 1024px)');
  const orcid = user?.orcid || '';

  const [profileSrc, retryProfile] = useSource(orcid ? `/api/my_profile.php?orcid=${encodeURIComponent(orcid)}` : null, !!orcid);
  const [topSrc, retryTop] = useSource(orcid ? `/api/my_articles.php?orcid=${encodeURIComponent(orcid)}&limit=30&sort=citations&dir=desc` : null, !!orcid);
  const [feedSrc, retryFeed] = useSource('/api/my_activity.php?range=30days&limit=50&sort=newest');
  const [notifSrc, retryNotif] = useSource('/api/notifications.php?filter=all&limit=5');
  const [msgSrc] = useSource('/api/messages.php?action=conversations');

  const [topFilter, setTopFilter] = useState('');
  const [topAll, setTopAll] = useState(false);
  const [feedType, setFeedType] = useState('all');
  const [feedMore, setFeedMore] = useState(false);

  const p = profileSrc.data?.profile;
  const analysis = profileSrc.data?.analysis;
  const ids = profileSrc.data?.externalIds;
  const profileStatus = !orcid ? 'no-orcid' : profileSrc.status === 'ready' && !p ? 'error' : profileSrc.status;

  const years = useMemo(() => (p?.publicationTrend || []).map((r) => ({ year: String(r.year), count: Number(r.count) || 0 })).slice(-12), [p]);
  const sdgs = useMemo(() => (p?.sdgFocus || []).slice(0, 5).map((x) => ({ ...x, label: `${x.sdg}. ${t(`sdg_names.${x.sdg}`, { defaultValue: x.name })}` })), [p, t]);
  const collaborators = (p?.collaborators || []).slice(0, 4);
  const top = topSrc.data?.articles || [];
  const topFiltered = top.filter((a) => !topFilter || String(a.title || '').toLowerCase().includes(topFilter.toLowerCase()));
  const feedAll = feedSrc.data?.data || feedSrc.data?.activities || [];
  const feed = feedAll.filter((a) => feedType === 'all' || a.type === feedType);
  const notifs = notifSrc.data?.notifications || [];
  const unreadNotif = Number(notifSrc.data?.unread_count) || notifs.filter((n) => !n.is_read).length;
  const unreadMsg = (msgSrc.data?.conversations || []).reduce((a, c) => a + (Number(c.unread) || 0), 0);

  const hasExternal = ids && Object.values(ids).some((v) => (typeof v === 'object' && v !== null ? v.value : v));
  const todo = [
    unreadNotif > 0 && { k: 'notif', to: '/dashboard/notifications', text: t('todo.notif', { n: fmt(unreadNotif) }) },
    unreadMsg > 0 && { k: 'msg', to: '/dashboard/messages', text: t('todo.msg', { n: fmt(unreadMsg) }) },
    !orcid && { k: 'orcid', to: '/dashboard/settings', text: t('todo.orcid') },
    analysis && analysis.complete === false && { k: 'analysis', to: orcid ? `/orcid/${orcid}` : '/dashboard/settings/profile', text: t('todo.analysis', { a: fmt(analysis.analyzed), n: fmt(analysis.total) }) },
    p && !p.bio && { k: 'bio', to: '/dashboard/settings/profile', text: t('todo.bio') },
    p && ids && !hasExternal && !p.scopusId && { k: 'ids', to: '/dashboard/settings/external-ids', text: t('todo.ids') },
  ].filter(Boolean);

  const wizdam = p?.sangiaWizdamScore?.composite;
  const tiles = [
    { k: 'works', v: p?.publications, to: '/dashboard/my-articles' },
    { k: 'citations', v: p?.citations },
    { k: 'h_index', v: p?.hIndex },
    { k: 'i10', v: p?.i10Index },
    { k: 'wizdam', v: typeof wizdam === 'number' ? fmt2(wizdam) : null, raw: true, to: orcid ? `/orcid/${orcid}` : '/dashboard/settings/profile' },
    { k: 'sdgs', v: p?.sdgsInvolved ? `${p.sdgsInvolved}/17` : null, raw: true },
  ];

  const rtf = useMemo(() => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }), [locale]);
  const ago = (ts) => {
    const d = new Date(ts); if (Number.isNaN(d.getTime())) return '';
    const s = Math.round((d.getTime() - Date.now()) / 1000);
    const steps = [[60, 'second'], [3600, 'minute'], [86400, 'hour'], [604800, 'day'], [2629800, 'week'], [31557600, 'month'], [Infinity, 'year']];
    const div = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 };
    const [, unit] = steps.find(([lim]) => Math.abs(s) < lim);
    return rtf.format(Math.round(s / div[unit]), unit);
  };
  const targetLink = (a) => {
    if (!a.target_id) return null;
    if (a.category === 'article') return doiPath(a.target_id);
    if (a.category === 'researcher') return `/orcid/${a.target_id}`;
    return null;
  };

  /* ── Grafik (data asli & grafik hantu untuk empty state) ─────────────────── */
  const ghostYears = Array.from({ length: 8 }, (_, i) => ({ year: String(new Date().getFullYear() - 7 + i), count: 0 }));
  const yearsChart = (rows, ghost = false) => (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={rows} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
        <XAxis dataKey="year" stroke="#6b7280" fontSize={11} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} domain={ghost ? [0, 4] : [0, 'auto']} stroke="#6b7280" fontSize={11} axisLine={false} tickLine={false} />
        {!ghost && <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} formatter={(v) => [t('years.hover_value', { n: fmt(v) }), '']} labelFormatter={(l) => l} />}
        <Bar dataKey="count" fill="#2da44e" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={!ghost} />
      </BarChart>
    </ResponsiveContainer>
  );
  const ghostSdgs = [1, 4, 13, 14, 15].map((n) => ({ sdg: n, label: `${n}. ${t(`sdg_names.${n}`)}`, percentage: 0 }));
  const sdgChart = (rows, ghost = false) => (
    <ResponsiveContainer width="100%" height={Math.max(150, rows.length * 34)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
        <XAxis type="number" domain={ghost ? [0, 100] : [0, 'auto']} unit="%" stroke="#6b7280" fontSize={10} axisLine={false} tickLine={false} />
        {/* label satu baris (dipotong); nama lengkap SDG ada di tooltip */}
        <YAxis type="category" dataKey="label" width={128} interval={0} axisLine={false} tickLine={false}
          tick={({ x, y, payload }) => (
            <text x={x} y={y} dy={4} textAnchor="end" fontSize={11} fill="#6b7280">
              {payload.value.length > 19 ? `${payload.value.slice(0, 18)}…` : payload.value}
            </text>
          )} />
        {!ghost && <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} formatter={(v, _n, item) => [t('sdgs.line', { n: fmt(item.payload.count), p: v }), '']} labelFormatter={(l) => l} />}
        <Bar dataKey="percentage" radius={[0, 3, 3, 0]} barSize={14} isAnimationActive={!ghost}>
          {rows.map((r) => <Cell key={r.sdg} fill={SDG_COLORS[r.sdg]} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
  const chartState = (st, hasData) => (st.status === 'ready' ? (hasData ? 'ready' : 'empty') : st.status === 'idle' ? 'empty' : st.status);

  /* ── Kolom kiri ─────────────────────────────────────────────────────────── */
  const left = (
    <div className="space-y-6">
      <Link to={orcid ? `/orcid/${orcid}` : '/dashboard/settings/profile'} className="flex items-center gap-2 rounded-md px-1 py-1 text-[14px] font-semibold text-slate-900 hover:bg-slate-100">
        <InitialsAvatar src={p?.avatar} name={user?.name} seed={orcid} className="h-5 w-5 rounded-full" textClassName="text-[9px]" />
        <span className="truncate">{user?.name}</span>
        <Octicon d={IC.chevron} className="h-3.5 w-3.5 text-slate-500" />
      </Link>

      <section>
        <SideHeading action={(
          <Link to="/dashboard/my-articles" className="inline-flex items-center gap-1 rounded-md bg-[#1f883d] px-2.5 py-[3px] text-[12px] font-semibold text-white hover:bg-[#1a7f37]">
            <Octicon d={IC.book} className="h-3.5 w-3.5" /> {t('gh.top_manage')}
          </Link>
        )}>{t('gh.top_title')}</SideHeading>
        <input type="search" value={topFilter} onChange={(e) => setTopFilter(e.target.value)} placeholder={t('gh.top_filter')}
          disabled={topSrc.status !== 'ready' || top.length === 0}
          className="mb-3 w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-[5px] text-[14px] placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-60" />
        {!orcid ? <p className="text-[13px] text-slate-500">{t('todo.orcid')}</p>
          : topSrc.status === 'loading' ? <RowSkeleton rows={6} />
          : topSrc.status === 'error' ? <ChartState status="error" compact message={topSrc.error} onRetry={retryTop} />
          : top.length === 0 ? (
            <ChartState status="empty" height={140} title={t('gh.top_empty')} hint={t('gh.top_empty_hint')}>
              <RowSkeleton rows={5} />
            </ChartState>
          ) : (
            <>
              <ul className="space-y-1">
                {(topAll ? topFiltered : topFiltered.slice(0, TOP_SHOWN)).map((a, i) => (
                  <li key={a.doi || i} className="flex items-start gap-2 rounded px-1 py-1 hover:bg-slate-50">
                    <span className="mt-[3px] text-slate-400"><Octicon d={IC.book} /></span>
                    <div className="min-w-0 flex-1">
                      {a.doi
                        ? <Link to={doiPath(a.doi)} className="line-clamp-2 text-[14px] font-semibold leading-snug text-slate-800 hover:text-blue-600 hover:underline"><RichText text={a.title} /></Link>
                        : <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-slate-800"><RichText text={a.title} /></p>}
                      <p className="mt-0.5 flex items-center gap-2 text-[12px] text-slate-500">
                        {a.year ? <span>{a.year}</span> : null}
                        <span className="inline-flex items-center gap-0.5"><Octicon d={IC.star} className="h-3 w-3" />{fmt(a.citations)}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              {topFiltered.length === 0 && <p className="px-1 text-[13px] text-slate-500">{t('gh.top_no_match')}</p>}
              {topFiltered.length > TOP_SHOWN && (
                <button type="button" onClick={() => setTopAll((v) => !v)} className="mt-2 px-1 text-[12px] font-medium text-slate-500 hover:text-blue-600">
                  {topAll ? t('gh.show_less') : t('gh.show_more')}
                </button>
              )}
            </>
          )}
      </section>

      <section className="border-t border-slate-200 pt-4">
        <SideHeading>{t('gh.workspace')}</SideHeading>
        <ul className="space-y-0.5">
          {DASHBOARD_ITEMS.filter((it) => it.to !== '/dashboard').map((it) => {
            const badge = it.i18n === 'inbox' ? unreadMsg : it.i18n === 'notifications' ? unreadNotif : 0;
            return (
              <li key={it.to}>
                <Link to={it.to} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[14px] text-slate-700 hover:bg-slate-100">
                  <span className="text-slate-500"><Octicon d={it.icon} /></span>
                  <span className="flex-1 truncate">{t(`sidebar.${it.i18n}`)}</span>
                  {badge > 0 && <span className="rounded-full bg-slate-200 px-1.5 text-[11px] font-semibold text-slate-700">{fmt(badge)}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );

  /* ── Kolom tengah ───────────────────────────────────────────────────────── */
  // Sapaan sesuai waktu setempat pengguna: <11 pagi · <15 siang · <18 sore · selain itu malam.
  const hour = new Date().getHours();
  const greetKey = hour < 11 ? 'morning' : hour < 15 ? 'day' : hour < 18 ? 'afternoon' : 'evening';
  const firstName = String(user?.name || '').trim().split(/\s+/)[0] || '';
  const center = (
    <div className="min-w-0 space-y-5">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">{t(`greeting.${greetKey}`, { name: firstName })}</h1>
        <p className="mt-0.5 text-[13px] text-slate-500">{new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </div>

      {todo.length > 0 && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3">
          <p className="mb-2 flex items-center gap-1.5 text-[14px] font-semibold text-blue-900"><Octicon d={IC.alert} /> {t('todo.title')}</p>
          <ul className="flex flex-wrap gap-2">
            {todo.map((x) => (
              <li key={x.k}><Link to={x.to} className="inline-flex rounded-full border border-blue-200 bg-white px-3 py-1 text-[13px] text-blue-800 hover:border-blue-400">{x.text}</Link></li>
            ))}
          </ul>
        </div>
      )}

      {/* Ringkasan riset */}
      <Box title={t('tiles.label')} bodyClass="p-0"
        action={orcid && <SeeAll to={`/orcid/${orcid}`}>{t('gh.view_profile')}</SeeAll>}>
        {profileStatus === 'error' ? (
          <div className="p-4"><ChartState status="error" compact message={profileSrc.error || t('error')} onRetry={retryProfile} /></div>
        ) : (
          <dl className="grid grid-cols-2 divide-slate-200 sm:grid-cols-3 xl:grid-cols-6 [&>div]:border-slate-200">
            {tiles.map((x, i) => {
              const val = profileStatus === 'loading' ? <span className="inline-block h-6 w-12 animate-pulse rounded bg-slate-200" />
                : x.v === null || x.v === undefined ? <span className="text-slate-300">—</span>
                : (x.k === 'h_index' || x.k === 'i10') && orcid
                  ? <HirschValue orcid={orcid} name={p?.name} focus={x.k === 'i10' ? 'i10' : 'h'} shown={x.v}>{fmt(x.v)}</HirschValue>
                  : x.raw ? x.v : fmt(x.v);
              const inner = (
                <>
                  <dt className="text-[12px] text-slate-500" title={t(`tiles_desc.${x.k}`)}>{t(`tiles.${x.k}`)}</dt>
                  <dd className="mt-0.5 font-mono text-[20px] font-semibold text-slate-900">{val}</dd>
                </>
              );
              const cls = `px-4 py-3 ${i % 2 ? 'border-l' : ''} ${i >= 2 ? 'border-t sm:border-t-0' : ''} sm:border-l sm:first:border-l-0`;
              return x.to && profileStatus === 'ready'
                ? <div key={x.k} className={cls}><Link to={x.to} className="block hover:text-blue-600">{inner}</Link></div>
                : <div key={x.k} className={cls}>{inner}</div>;
            })}
          </dl>
        )}
      </Box>

      {/* Karya per tahun */}
      <Box title={t('years.title')} action={<SeeAll to="/dashboard/my-statistics">{t('years.more')}</SeeAll>}>
        {(() => {
          const s = profileStatus === 'no-orcid' ? 'empty' : chartState(profileSrc, years.length > 0);
          return s === 'ready' ? (
            <div role="img" aria-label={t('years.aria')}>{yearsChart(years)}</div>
          ) : (
            <ChartState status={s} height={200} title={s === 'empty' ? t('gh.years_empty') : undefined} hint={t('gh.years_empty_hint')}
              message={profileSrc.error} onRetry={retryProfile}>{s === 'empty' ? yearsChart(ghostYears, true) : undefined}</ChartState>
          );
        })()}
      </Box>

      {/* Umpan aktivitas (seperti feed GitHub) */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-slate-900">{t('gh.feed_title')}</h2>
          <label className="inline-flex items-center gap-2 text-[13px] text-slate-600">
            <span>{t('gh.feed_filter')}</span>
            <select value={feedType} onChange={(e) => setFeedType(e.target.value)}
              className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-[13px] font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30">
              {FEED_TYPES.map((k) => <option key={k} value={k}>{k === 'all' ? t('gh.feed_all') : t(`activity.types.${k}`)}</option>)}
            </select>
          </label>
        </div>
        {feedSrc.status === 'loading' ? (
          <div className="space-y-3" role="status" aria-live="polite">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex gap-3 rounded-md border border-slate-200 bg-white p-4">
                <span className="h-8 w-8 animate-pulse rounded-full bg-slate-200" />
                <div className="flex-1 space-y-2"><div className="h-3 w-2/3 animate-pulse rounded bg-slate-200" /><div className="h-3 w-1/3 animate-pulse rounded bg-slate-100" /></div>
              </div>
            ))}
          </div>
        ) : feedSrc.status === 'error' ? (
          <ChartState status="error" height={180} message={feedSrc.error} onRetry={retryFeed} />
        ) : feed.length === 0 ? (
          <ChartState status="empty" height={190} title={feedType === 'all' ? t('gh.feed_empty') : t('gh.feed_empty_type')} hint={t('gh.feed_empty_hint')}>
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex gap-3 rounded-md border border-slate-200 bg-white p-4">
                  <span className="h-8 w-8 rounded-full bg-slate-200" />
                  <div className="flex-1 space-y-2"><div className="h-3 w-2/3 rounded bg-slate-200" /><div className="h-3 w-1/3 rounded bg-slate-100" /></div>
                </div>
              ))}
            </div>
          </ChartState>
        ) : (
          <>
            <ol className="space-y-3">
              {(feedMore ? feed : feed.slice(0, 8)).map((a, i) => {
                const to = targetLink(a);
                const title = a.title || a.target_id || '';
                return (
                  <li key={a.id || i} className="flex gap-3 rounded-md border border-slate-200 bg-white p-4">
                    <InitialsAvatar src={p?.avatar} name={user?.name} seed={orcid} className="h-8 w-8 shrink-0 rounded-full" textClassName="text-[11px]" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] text-slate-700">
                        <span className="font-semibold text-slate-900">{t('gh.you')}</span>{' '}
                        <span className="inline-flex items-center gap-1 align-middle text-slate-500"><Octicon d={FEED_ICON[a.type] || IC.dot} className="h-3.5 w-3.5" /></span>{' '}
                        {t(`gh.verb.${a.type}`, { defaultValue: t(`activity.types.${a.type}`, { defaultValue: a.type }) })}{' '}
                        {title && (to
                          ? <Link to={to} className="font-semibold text-slate-900 hover:text-blue-600 hover:underline"><RichText text={title} /></Link>
                          : <span className="font-semibold text-slate-900">{title}</span>)}
                      </p>
                      <p className="mt-0.5 text-[12px] text-slate-500" title={new Date(a.timestamp).toLocaleString(locale)}>{ago(a.timestamp)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="mt-3 flex items-center justify-between">
              {feed.length > 8
                ? <button type="button" onClick={() => setFeedMore((v) => !v)} className="text-[13px] font-medium text-blue-600 hover:underline">{feedMore ? t('gh.show_less') : t('gh.show_more')}</button>
                : <span />}
              <SeeAll to="/dashboard/my-activity">{t('activity.more')}</SeeAll>
            </div>
          </>
        )}
      </section>
    </div>
  );

  /* ── Kolom kanan ────────────────────────────────────────────────────────── */
  const right = (
    <div className="space-y-5">
      <Box title={t('gh.latest_title')} action={<SeeAll to="/dashboard/notifications">{t('gh.latest_all')}</SeeAll>}>
        {notifSrc.status === 'loading' ? <RowSkeleton rows={4} />
          : notifSrc.status === 'error' ? <ChartState status="error" compact message={notifSrc.error} onRetry={retryNotif} />
          : notifs.length === 0 ? (
            <ChartState status="empty" height={150} title={t('gh.latest_empty')} hint={t('gh.latest_empty_hint')}>
              <ol className="relative ml-1.5 space-y-4 border-l border-slate-200 pl-4">
                {[1, 2, 3].map((i) => <li key={i} className="relative"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-300" /><div className="h-2.5 w-16 rounded bg-slate-200" /><div className="mt-1.5 h-3 w-40 rounded bg-slate-200" /></li>)}
              </ol>
            </ChartState>
          ) : (
            <ol className="relative ml-1.5 space-y-4 border-l border-slate-200 pl-4">
              {notifs.slice(0, 5).map((n) => (
                <li key={n.id} className="relative">
                  <span className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white ${n.is_read ? 'bg-slate-300' : 'bg-blue-600'}`} aria-hidden="true" />
                  <p className="text-[12px] text-slate-500">{ago(n.created_at)}</p>
                  {n.link
                    ? <Link to={n.link} className="line-clamp-2 text-[14px] font-semibold leading-snug text-slate-900 hover:text-blue-600 hover:underline">{n.title}</Link>
                    : <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-slate-900">{n.title}</p>}
                </li>
              ))}
            </ol>
          )}
      </Box>

      <Box title={t('sdgs.title')} action={<SeeAll to="/sdgs">{t('gh.sdg_explore')}</SeeAll>}>
        {(() => {
          const s = profileStatus === 'no-orcid' ? 'empty' : chartState(profileSrc, sdgs.length > 0);
          return s === 'ready' ? (
            <>{sdgChart(sdgs)}<p className="mt-2 text-[12px] text-slate-500">{t('sdgs.note')}</p></>
          ) : (
            <ChartState status={s} height={170} title={s === 'empty' ? t('gh.sdg_empty') : undefined} hint={t('gh.sdg_empty_hint')}
              message={profileSrc.error} onRetry={retryProfile}>{s === 'empty' ? sdgChart(ghostSdgs, true) : undefined}</ChartState>
          );
        })()}
      </Box>

      <Box title={t('gh.collab_title')} action={<SeeAll to="/collaboration">{t('gh.collab_explore')}</SeeAll>}>
        {profileStatus === 'loading' ? <RowSkeleton rows={3} />
          : profileStatus === 'error' ? <ChartState status="error" compact message={profileSrc.error || t('error')} onRetry={retryProfile} />
          : collaborators.length === 0 ? (
            <ChartState status="empty" height={130} title={t('gh.collab_empty')} hint={t('gh.collab_empty_hint')}>
              <ul className="space-y-3">{[1, 2, 3].map((i) => <li key={i} className="flex items-center gap-2"><span className="h-7 w-7 rounded-full bg-slate-200" /><span className="h-3 w-32 rounded bg-slate-200" /></li>)}</ul>
            </ChartState>
          ) : (
            <ul className="space-y-3">
              {collaborators.map((c) => (
                <li key={c.orcid || c.name} className="flex items-center gap-2.5">
                  <InitialsAvatar name={c.name} seed={c.orcid || c.name} className="h-7 w-7 shrink-0 rounded-full" textClassName="text-[10px]" />
                  <div className="min-w-0 flex-1">
                    {c.orcid
                      ? <Link to={`/orcid/${c.orcid}`} className="block truncate text-[14px] font-semibold text-slate-900 hover:text-blue-600 hover:underline">{c.name}</Link>
                      : <p className="truncate text-[14px] font-semibold text-slate-900">{c.name}</p>}
                    {c.collaborations ? <p className="text-[12px] text-slate-500">{t('gh.collab_shared', { n: fmt(c.collaborations) })}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </Box>
    </div>
  );

  return (
    <main className="w-full bg-white pb-16 pt-[60px]">
      <div className={`${CONTAINER} pt-6`}>
        {xl ? (
          <div className="grid items-start gap-6" style={{ gridTemplateColumns: '300px minmax(0, 1fr) 320px' }}>
            <aside className="sticky top-[84px] max-h-[calc(100vh-100px)] overflow-y-auto border-r border-slate-200 pr-6">{left}</aside>
            {center}
            <aside>{right}</aside>
          </div>
        ) : lg ? (
          <div className="grid items-start gap-6" style={{ gridTemplateColumns: '280px minmax(0, 1fr)' }}>
            <aside className="border-r border-slate-200 pr-6">{left}</aside>
            <div className="min-w-0 space-y-6">{center}{right}</div>
          </div>
        ) : (
          <div className="space-y-6">{center}{right}<div className="border-t border-slate-200 pt-6">{left}</div></div>
        )}
      </div>
    </main>
  );
};

export default Dashboard;

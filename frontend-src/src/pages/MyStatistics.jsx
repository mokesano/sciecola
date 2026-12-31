import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HirschValue } from '../components/researchers/HirschDrawer';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { downloadCsv } from '../hooks/usePremium';
import PremiumAction from '../components/premium/PremiumAction';
import RichText from '../components/shared/RichText';
import ChartState from '../components/shared/ChartState';
import { countryName } from '../utils/countryName';

/*
 * /dashboard/my-statistics — semua angka dari /api/my_statistics.php (data nyata; lihat berkas API).
 * Dua permintaan terpisah:
 *   main   → ringkasan, profil SDG, negara pembaca, sumber sitasi, artikel teratas (membangun profil)
 *   trends → tren kunjungan profil per rentang (ringan; diulang saat rentang diganti)
 * Setiap grafik/tabel punya tiga keadaan: loading, empty (data belum ada), error (+ coba lagi).
 */

const Chevron = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
  </svg>
);

/** Ambil JSON dengan penanganan galat yang jelas (HTTP gagal, bukan JSON, status error). */
async function fetchJson(url, signal, fallbackMsg) {
  let resp;
  try {
    resp = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error(fallbackMsg);
  }
  let body = null;
  try { body = await resp.json(); } catch { /* bukan JSON (mis. halaman galat server) */ }
  if (!resp.ok || !body || body.status !== 'success') {
    throw new Error((body && body.message) || `${fallbackMsg} (HTTP ${resp.status})`);
  }
  return body;
}

/** Status grafik dari status permintaan + ada/tidaknya data. */
const viewState = (req, hasData) => (req.status === 'ready' ? (hasData ? 'ready' : 'empty') : req.status);

const Card = ({ title, right, children, footer }) => (
  <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
    <div className="flex justify-between items-center gap-3 mb-4">
      <h3 className="text-lg font-bold text-gray-900">{title}</h3>
      {right}
    </div>
    {children}
    {footer}
  </div>
);

const MyStatistics = () => {
  const { t, i18n } = useTranslation('my_statistics');
  const { user } = useAuth();
  const orcid = user?.orcid || '';
  const lang = String(i18n.language || 'id').toLowerCase().startsWith('en') ? 'en-GB' : 'id-ID';
  const [timeRange, setTimeRange] = useState('12');

  const [main, setMain] = useState({ status: 'loading', data: null, error: '' });
  const [trend, setTrend] = useState({ status: 'loading', data: null, error: '' });
  const [mainTry, setMainTry] = useState(0);
  const [trendTry, setTrendTry] = useState(0);
  const retryMain = useCallback(() => setMainTry((n) => n + 1), []);
  const retryTrend = useCallback(() => setTrendTry((n) => n + 1), []);

  useEffect(() => {
    if (!orcid) return undefined;
    const ac = new AbortController();
    setMain({ status: 'loading', data: null, error: '' });
    fetchJson(`/api/my_statistics.php?orcid=${encodeURIComponent(orcid)}`, ac.signal, t('load_failed'))
      .then((d) => setMain({ status: 'ready', data: d, error: '' }))
      .catch((e) => { if (e.name !== 'AbortError') setMain({ status: 'error', data: null, error: e.message }); });
    return () => ac.abort();
  }, [orcid, mainTry, t]);

  useEffect(() => {
    if (!orcid) return undefined;
    const ac = new AbortController();
    setTrend({ status: 'loading', data: null, error: '' });
    fetchJson(`/api/my_statistics.php?orcid=${encodeURIComponent(orcid)}&part=trends&range=${timeRange}`, ac.signal, t('load_failed'))
      .then((d) => setTrend({ status: 'ready', data: d.impactTrends || null, error: '' }))
      .catch((e) => { if (e.name !== 'AbortError') setTrend({ status: 'error', data: null, error: e.message }); });
    return () => ac.abort();
  }, [orcid, timeRange, trendTry, t]);

  if (!orcid) {
    return (
      <main className="pt-[68px] pb-12 mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28">
        <div className="text-center py-20">
          <h2 className="text-xl font-bold text-gray-900 mb-4">{t('no_orcid.title')}</h2>
          <Link to="/dashboard/settings" className="px-6 py-3 bg-indigo-600 text-white rounded-xl font-semibold">{t('no_orcid.cta')}</Link>
        </div>
      </main>
    );
  }

  const data = main.data;
  const summary = data?.summary || {};
  const series = trend.data?.series || [];
  const sdgData = data?.sdgRadar || [];
  const demographics = (data?.demographics || []).map((d) => ({ ...d, label: countryName(d.country) }));
  const sources = data?.citationSources || [];
  const topArticles = data?.topArticles || [];
  const fmt = (n) => Number(n || 0).toLocaleString(lang);

  const periodLabel = (p) => {
    if (!p) return '';
    const d = new Date(trend.data?.unit === 'day' ? `${p}T00:00:00` : `${p}-01T00:00:00`);
    return trend.data?.unit === 'day'
      ? d.toLocaleDateString(lang, { day: 'numeric', month: 'short' })
      : d.toLocaleDateString(lang, { month: 'short', year: '2-digit' });
  };

  const CustomTooltip = ({ active, payload, label, labelFormatter }) => {
    if (!active || !payload || !payload.length) return null;
    return (
      <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
        <p className="text-[15px] font-semibold text-gray-900">{labelFormatter ? labelFormatter(label, payload) : label}</p>
        {payload.map((entry, index) => (
          <p key={index} className="text-[15px]" style={{ color: entry.color }}>
            {entry.name}: {Number(entry.value || 0).toLocaleString(lang)}{entry.unit || ''}
          </p>
        ))}
      </div>
    );
  };

  // Unduh statistik (CSV). Menjadi layanan premium bila fitur "Ekspor data" berlaku.
  const flat = (list) => {
    const arr = (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object');
    const keys = [...new Set(arr.flatMap((o) => Object.keys(o).filter((k) => ['string', 'number', 'boolean'].includes(typeof o[k]))))];
    return keys.length ? [keys, ...arr.map((o) => keys.map((k) => o[k] ?? ''))] : [];
  };
  const exportStats = () => {
    downloadCsv(`sciecola-statistik-${orcid}-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Sciecola — Statistik', user.name || user.email || '', orcid], ['Rentang', timeRange], ['Dibuat', new Date().toISOString()], [],
      ['Ringkasan'], ...Object.entries(summary).filter(([, v]) => v === null || ['string', 'number'].includes(typeof v)).map(([k, v]) => [k, v ?? '']), [],
      ['Tren kunjungan profil'], ...flat(series), [],
      ['SDG'], ...flat(sdgData), [],
      ['Negara pembaca'], ...flat(data?.demographics), [],
      ['Sumber sitasi'], ...flat(sources), [],
      ['Artikel teratas'], ...flat(topArticles),
    ]);
  };

  const cards = [
    { key: 'views',        value: fmt(summary.views),        icon: 'M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z', color: 'bg-indigo-50 text-indigo-600' },
    { key: 'citations',    value: fmt(summary.citations),    icon: 'M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z', color: 'bg-purple-50 text-purple-600' },
    { key: 'hindex',       value: fmt(summary.hIndex),       icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6', color: 'bg-amber-50 text-amber-600' },
    { key: 'publications', value: fmt(summary.publications), icon: 'M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z', color: 'bg-green-50 text-green-600' },
  ];

  const trendState = viewState(trend, (trend.data?.total || 0) > 0);
  const sdgState = viewState(main, sdgData.length > 0);
  const countryState = viewState(main, demographics.length > 0);
  const sourceState = viewState(main, sources.length > 0);
  const articleState = viewState(main, topArticles.length > 0);
  const mainErr = { message: main.error, onRetry: retryMain };

  /* ── Grafik sebagai fungsi data → dipakai untuk data asli dan untuk "grafik hantu" empty state
        (data kosong/nol: sumbu X/Y & kisi tetap tampil, dibuat buram oleh ChartState). ── */
  const GHOST_Y = [0, 4]; // rentang sumbu Y saat semua nilai 0 agar garis kisi & angka sumbu tetap terlihat
  const ghostMonths = () => Array.from({ length: 12 }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11 + i);
    return { period: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, views: 0 };
  });

  const trendChart = (rows, ghost = false) => (
    <ResponsiveContainer width="100%" height={350}>
      <AreaChart data={rows} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="msColorViews" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} />
            <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
        <XAxis dataKey="period" tickFormatter={periodLabel} stroke="#6b7280" fontSize={12} axisLine={false} tickLine={false} minTickGap={16} />
        <YAxis allowDecimals={false} domain={ghost ? GHOST_Y : [0, 'auto']} stroke="#6b7280" fontSize={12} axisLine={false} tickLine={false} width={36} />
        {!ghost && <Tooltip content={<CustomTooltip labelFormatter={periodLabel} />} />}
        <Area type="monotone" dataKey="views" name={t('chart.views')} stroke="#6366f1" strokeWidth={ghost ? 2 : 3} fillOpacity={1} fill="url(#msColorViews)" isAnimationActive={!ghost} />
      </AreaChart>
    </ResponsiveContainer>
  );

  const sdgRadarChart = (rows, ghost = false) => (
    <ResponsiveContainer width="100%" height={300}>
      <RadarChart cx="50%" cy="50%" outerRadius="78%" data={rows}>
        <PolarGrid stroke="#e5e7eb" />
        <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: '#4b5563' }} />
        <PolarRadiusAxis angle={30} domain={ghost ? [0, 100] : [0, 'dataMax']} tick={false} axisLine={false} />
        <Radar name={t('chart_sdg_share')} dataKey="value" unit="%" stroke="#6366f1" fill="#6366f1" fillOpacity={0.4} strokeWidth={2} isAnimationActive={!ghost} />
        {!ghost && <Tooltip content={<CustomTooltip labelFormatter={(l, p) => p?.[0]?.payload ? `${p[0].payload.subject} · ${p[0].payload.name} (${p[0].payload.articles} ${t('articles_unit')})` : l} />} />}
      </RadarChart>
    </ResponsiveContainer>
  );
  // < 3 SDG: radar tidak bermakna → batang mendatar dengan data yang sama
  const sdgBarChart = (rows) => (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={rows} layout="vertical" margin={{ top: 5, right: 30, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
        <XAxis type="number" domain={[0, 100]} unit="%" stroke="#6b7280" fontSize={12} axisLine={false} tickLine={false} />
        <YAxis dataKey="subject" type="category" stroke="#6b7280" fontSize={12} width={64} axisLine={false} tickLine={false} />
        <Tooltip content={<CustomTooltip labelFormatter={(l, p) => p?.[0]?.payload ? `${p[0].payload.subject} · ${p[0].payload.name}` : l} />} />
        <Bar dataKey="value" unit="%" name={t('chart_sdg_share')} fill="#6366f1" radius={[0, 4, 4, 0]} barSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
  const ghostSdg = [1, 3, 6, 9, 13, 14].map((n) => ({ subject: `SDG ${n}`, value: 0 }));

  const countryChart = (rows, ghost = false) => (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={rows} layout="vertical" margin={{ top: 5, right: 30, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
        <XAxis type="number" allowDecimals={false} domain={ghost ? GHOST_Y : [0, 'auto']} stroke="#6b7280" fontSize={12} axisLine={false} tickLine={false} />
        <YAxis dataKey="label" type="category" stroke="#6b7280" fontSize={12} width={110} axisLine={false} tickLine={false} />
        {!ghost && <Tooltip content={<CustomTooltip />} />}
        <Bar dataKey="views" name={t('chart.views')} fill="#10b981" radius={[0, 4, 4, 0]} barSize={20} isAnimationActive={!ghost} />
      </BarChart>
    </ResponsiveContainer>
  );
  const ghostCountries = Array.from({ length: 5 }, (_, i) => ({ label: `${t('ghost_country')} ${i + 1}`, views: 0 }));

  const sourceChart = (rows, ghost = false) => (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={rows} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
        <XAxis dataKey="source" stroke="#6b7280" fontSize={11} axisLine={false} tickLine={false} interval={0} />
        <YAxis allowDecimals={false} domain={ghost ? GHOST_Y : [0, 'auto']} stroke="#6b7280" fontSize={12} axisLine={false} tickLine={false} width={40} />
        {!ghost && <Tooltip content={<CustomTooltip />} />}
        <Bar dataKey="count" name={t('chart.citation')} fill="#f59e0b" radius={[4, 4, 0, 0]} barSize={36} isAnimationActive={!ghost} />
      </BarChart>
    </ResponsiveContainer>
  );
  const ghostSources = ['OpenAlex', 'OpenCitations', 'Crossref', 'PubMed', 'Semantic Scholar'].map((s) => ({ source: s, count: 0 }));

  const articleTable = (rows, ghost = false) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[15px]">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            <th className="px-4 py-3 font-medium rounded-tl-lg">{t('table.title')}</th>
            <th className="px-4 py-3 font-medium text-center">{t('table_year')}</th>
            <th className="px-4 py-3 font-medium text-center">{t('table.views')}</th>
            <th className="px-4 py-3 font-medium text-center rounded-tr-lg">{t('table.citations')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {ghost ? [72, 58, 66, 48, 60].map((w, i) => (
            <tr key={i}>
              <td className="px-4 py-3.5"><span className="block h-3 rounded bg-slate-200" style={{ width: `${w}%` }} /></td>
              <td className="px-4 py-3.5"><span className="mx-auto block h-3 w-10 rounded bg-slate-200" /></td>
              <td className="px-4 py-3.5"><span className="mx-auto block h-3 w-6 rounded bg-slate-200" /></td>
              <td className="px-4 py-3.5"><span className="mx-auto block h-3 w-6 rounded bg-slate-200" /></td>
            </tr>
          )) : rows.map((a, idx) => (
            <tr key={a.doi || idx} className="hover:bg-gray-50">
              <td className="px-4 py-3 font-medium text-gray-900 max-w-[260px] truncate">
                {a.doi
                  ? <Link to={`/doi/${a.doi}`} className="hover:text-indigo-600"><RichText text={a.title} /></Link>
                  : <RichText text={a.title} />}
              </td>
              <td className="px-4 py-3 text-center text-gray-600">{a.year || '—'}</td>
              <td className="px-4 py-3 text-center text-gray-600">{fmt(a.views)}</td>
              <td className="px-4 py-3 text-center font-semibold text-gray-900">{fmt(a.citations)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  /** Grafik data / loading / error / empty (dengan grafik hantu) dalam satu pemanggilan. */
  const section = (state, height, render, ghost, empty, err) => (state === 'ready' ? render() : (
    <ChartState status={state} height={height} title={state === 'empty' ? empty.title : undefined} hint={empty.hint} {...err}>
      {state === 'empty' ? ghost() : undefined}
    </ChartState>
  ));
  const emptyOf = (k) => ({ title: t(`empty.${k}.title`), hint: t(`empty.${k}.hint`) });

  return (
    <main className="pt-[68px] pb-12 mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-[15px] text-gray-600 mb-6">
        <Link to="/" className="hover:text-indigo-600 transition-colors">{t('breadcrumb.home')}</Link>
        <span className="text-gray-400"><Chevron /></span>
        <Link to="/dashboard" className="hover:text-indigo-600 transition-colors">{t('breadcrumb.dashboard')}</Link>
        <span className="text-gray-400"><Chevron /></span>
        <span className="text-gray-900 font-medium">{t('breadcrumb.current')}</span>
      </nav>

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-gray-600 mt-1">{t('subtitle')}</p>
        </div>
        <div className="flex gap-3">
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-[15px] font-medium text-gray-700 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-sm"
          >
            <option value="12">{t('range.12')}</option>
            <option value="6">{t('range.6')}</option>
            <option value="1">{t('range.1')}</option>
            <option value="all">{t('range.all')}</option>
          </select>
          <PremiumAction feature="data_export" onClick={exportStats}
            className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-medium hover:bg-indigo-700 transition-colors flex items-center gap-2 shadow-sm">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            {t('download')}
          </PremiumAction>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {cards.map((stat) => (
          <div key={stat.key} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-3 mb-3">
              <div className={`w-10 h-10 ${stat.color} rounded-lg flex items-center justify-center`}>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={stat.icon} />
                </svg>
              </div>
              <span className="text-[15px] text-gray-600 font-medium">{t(`cards.${stat.key}`)}</span>
            </div>
            {main.status === 'loading' ? (
              <div className="h-8 w-20 animate-pulse rounded bg-slate-200" aria-label={t('loading')} />
            ) : main.status === 'error' ? (
              <p className="text-2xl font-bold text-gray-300" title={main.error}>—</p>
            ) : (
              <p className="text-2xl font-bold text-gray-900">
                {stat.key === 'hindex'
                  ? <HirschValue orcid={orcid} name={user?.name} shown={summary.hIndex}>{stat.value}</HirschValue>
                  : stat.value}
              </p>
            )}
          </div>
        ))}
      </div>
      {main.status === 'error' && (
        <div className="-mt-4 mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          <span>{t('error_prefix')} {main.error}</span>
          <button type="button" onClick={retryMain} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold hover:bg-red-50">{t('retry')}</button>
        </div>
      )}
      <p className="text-sm text-gray-500 -mt-4 mb-8">{t('views_note')}</p>

      {/* Main Chart: tren kunjungan profil */}
      <div className="mb-8">
        <Card
          title={t('sections.impact_trend')}
          right={(trendState === 'ready' || trendState === 'empty') && (
            <span className={`flex items-center gap-1.5 text-sm text-gray-600 ${trendState === 'empty' ? 'opacity-40' : ''}`}>
              <span className="w-3 h-3 rounded-full bg-indigo-500"></span> {t('chart.views')}
            </span>
          )}
          footer={<p className="mt-3 text-sm text-gray-500">{t('trend_note')}</p>}
        >
          {section(trendState, 350, () => trendChart(series), () => trendChart(series.length ? series : ghostMonths(), true),
            emptyOf('trend'), { message: trend.error, onRetry: retryTrend })}
        </Card>
      </div>

      {/* Secondary Row: SDG & negara pembaca */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <Card title={t('sections.sdg_profile')}
          footer={sdgState === 'ready' && <p className="text-center text-sm text-gray-500 mt-2">{t('sections.sdg_footnote')}</p>}>
          {section(sdgState, 300, () => (sdgData.length >= 3 ? sdgRadarChart(sdgData) : sdgBarChart(sdgData)),
            () => sdgRadarChart(ghostSdg, true), emptyOf('sdg'), mainErr)}
        </Card>

        <Card title={t('sections.top_countries')}>
          {section(countryState, 300, () => countryChart(demographics), () => countryChart(ghostCountries, true), emptyOf('countries'), mainErr)}
        </Card>
      </div>

      {/* Tertiary Row: sumber sitasi & artikel teratas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title={t('sections.citation_sources')}
          footer={sourceState === 'ready' && <p className="mt-2 text-sm text-gray-500">{t('sources_note', { n: fmt(data?.citationSourcesChecked) })}</p>}>
          {section(sourceState, 300, () => sourceChart(sources), () => sourceChart(ghostSources, true), emptyOf('sources'), mainErr)}
        </Card>

        <Card title={t('sections.top_articles')}
          footer={(
            <Link to="/dashboard/my-articles" className="block text-center text-[15px] text-indigo-600 font-medium hover:text-indigo-700 mt-4">
              {t('sections.see_all_articles')}
            </Link>
          )}>
          {section(articleState, 260, () => articleTable(topArticles), () => articleTable([], true), emptyOf('articles'), mainErr)}
        </Card>
      </div>
    </main>
  );
};

export default MyStatistics;

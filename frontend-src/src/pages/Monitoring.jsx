import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as ChartTooltip, ResponsiveContainer } from 'recharts';
import { adminFetch } from '../utils/adminFetch';
import { countryName } from '../utils/countryName';
import { Info } from 'lucide-react';
import LeafletPointMap from '../components/shared/LeafletPointMap';

// kolom daftar halaman: alamat | tampilan (rentang) | semua waktu | rata-rata lama tampil
const PAGE_COLS = { gridTemplateColumns: 'minmax(0, 1fr) 64px 72px 64px' };

/**
 * Admin → Monitoring: kunjungan nyata.
 * Data dari /api/monitoring.php, yang menghitung baris kunjungan halaman yang dikirim
 * frontend (hooks/usePageTracking.js → /api/track.php). Tidak ada angka contoh:
 * bila belum ada kunjungan, setiap bagian menampilkan keadaan kosong.
 */

const EMPTY = {
  summary: {},
  timeline: [],
  geoData: [],
  trafficSources: { sources: [], utm: [], referrers: [] },
  pagesData: { topPages: [], pageTypes: [], entryPages: [], exitPages: [] },
  systemData: { browsers: [], platforms: [], os: [] },
  activity: [],
  security: { summary: { byType: {} }, geoData: [], topIps: [], recent: [] },
};

const fmtDuration = (seconds) => {
  if (seconds === null || seconds === undefined) return '—';
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
};

// Warna titik peta: biru = kunjungan, merah = bahaya, kuning = peringatan.
const MARKER_COLOR = { visit: '#3b82f6', danger: '#ef4444', warning: '#f59e0b' };
// Sama dengan AccessLogger::EVENTS di server.
const SEVERITY_OF = {
  brute_force: 'danger', scanner_probe: 'danger', blocked_request: 'danger', admin_token_invalid: 'danger',
  login_failed: 'warning', direct_access: 'warning', api_probe: 'warning', bot_visit: 'warning',
};

const ProgressBar = ({ percentage, color }) => (
  <div className="w-full bg-gray-200 rounded-full h-2">
    <div className={`${color} h-2 rounded-full transition-all duration-500`} style={{ width: `${percentage}%` }} />
  </div>
);

/** change: angka atau null. invert: kenaikan itu buruk (bounce rate). unit: '%' atau ' poin'. */
const StatCard = ({ title, value, change, invert = false, unit = '%', icon, color, t }) => {
  const has = change !== null && change !== undefined;
  const good = has && (invert ? change <= 0 : change >= 0);
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[15px] text-gray-600 mb-1">{title}</p>
          <p className="text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
          <p className={`text-sm mt-1 ${has ? (good ? 'text-green-600' : 'text-red-600') : 'text-gray-400'}`}>
            {has
              ? `${change >= 0 ? '↑' : '↓'} ${Math.abs(change)}${unit} ${t('stats.vs_prev')}`
              : t('stats.no_prev')}
          </p>
        </div>
        <div className={`w-12 h-12 ${color} rounded-lg flex items-center justify-center text-white`}>{icon}</div>
      </div>
    </div>
  );
};

const MONITOR_TABS = ['overview', 'geo', 'traffic', 'system', 'security', 'activity'];

const MonitorTabs = ({ tab, setTab, t, counts }) => (
  <div className="border-b border-gray-200">
    <nav className="-mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label={t('tabs.label')}>
      {MONITOR_TABS.map((k) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-[15px] font-medium transition-colors ${tab === k
            ? 'border-indigo-600 text-indigo-700'
            : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-900'}`}>
          {t(`tabs.${k}`)}
          {counts[k] > 0 && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${tab === k ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'}`}>{counts[k]}</span>
          )}
        </button>
      ))}
    </nav>
  </div>
);

const EmptyRow = ({ text }) => <p className="text-[15px] text-gray-400">{text}</p>;

const Monitoring = () => {
  const { t, i18n } = useTranslation('monitoring');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const [range, setRange] = useState('24h');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [layers, setLayers] = useState({ visits: true, danger: true, warning: true });
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = MONITOR_TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'overview';
  const setTab = (k) => setSearchParams((prev) => {
    const next = new URLSearchParams(prev);
    if (k === 'overview') next.delete('tab'); else next.set('tab', k);
    return next;
  }, { replace: true });

  const load = useCallback(async (r, fresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch(`/api/monitoring.php?range=${r}${fresh ? '&fresh=1' : ''}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.status !== 'ok' || !json.data) throw new Error(json.message || `HTTP ${res.status}`);
      setData(json.data);
    } catch (err) {
      setError(err.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(range); }, [range, load]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await adminFetch(`/api/monitoring.php?range=${range}&format=csv`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kunjungan-${range}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const d = data || EMPTY;
  const s = d.summary || {};
  const ch = s.changes || {};
  const geo = d.geoData || [];
  const sec = d.security || { summary: { byType: {} }, geoData: [], topIps: [], recent: [] };
  const typeLabel = (type) => t(`security.types.${type}`, { defaultValue: type });
  const sourceName = (key) => t(`source.${key}`, { defaultValue: key });
  const noVisits = data && !s.totalPageViews;

  return (
    <div className="min-h-screen bg-gray-50 pb-16">
      <div className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28 py-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
              <p className="text-[15px] text-gray-600 mt-1">{t('header.subtitle')}</p>
            </div>
            <div className="flex items-center gap-3">
              <select
                value={range}
                onChange={(e) => setRange(e.target.value)}
                className="px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-[15px] focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                {['1h', '24h', '7d', '30d'].map((r) => <option key={r} value={r}>{t(`range.${r}`)}</option>)}
              </select>
              <button
                type="button"
                onClick={() => load(range, true)}
                disabled={loading}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-[15px] font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors flex items-center gap-2"
              >
                <svg className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                {t('action.refresh')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28 py-8 space-y-6">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700">{t('error_prefix')} {error}. {t('error_suffix')}</p>
          </div>
        )}

        {data && (
          <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-4 text-[15px] text-indigo-900">
            {t('source_note')}{' '}
            {data.trackingSince
              ? t('tracking_since', { date: new Date(data.trackingSince).toLocaleString(locale) })
              : t('tracking_none')}
            {data.generatedAt && (
              <span className="text-indigo-700/70"> · {t('updated', { time: new Date(data.generatedAt).toLocaleTimeString(locale) })}</span>
            )}
          </div>
        )}

        {/* Tab: setiap bagian tampil sebagai halaman tab tersendiri (?tab=…) agar tidak perlu menggulir jauh */}
        <MonitorTabs tab={tab} setTab={setTab} t={t} counts={{ geo: geo.length + sec.geoData.length, security: sec.recent.length, activity: d.activity.length }} />

        {tab === 'overview' && (
          <div className="space-y-6">
          {/* Ringkasan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard t={t} title={t('stats.page_views')}
              value={data ? (s.totalPageViews ?? 0).toLocaleString(locale) : '—'} change={ch.totalPageViews}
              color="bg-indigo-500"
              icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>} />
            <StatCard t={t} title={t('stats.visitors')}
              value={data ? (s.uniqueVisitors ?? 0).toLocaleString(locale) : '—'} change={ch.uniqueVisitors}
              color="bg-purple-500"
              icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>} />
            <StatCard t={t} title={t('stats.session')}
              value={fmtDuration(s.avgSessionDuration)} change={ch.avgSessionDuration}
              color="bg-green-500"
              icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>} />
            <StatCard t={t} title={t('stats.bounce')}
              value={s.bounceRate != null ? `${s.bounceRate.toFixed(1)}%` : '—'} change={ch.bounceRate} invert unit={t('stats.points')}
              color="bg-amber-500"
              icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>} />
          </div>
          {data && (
            <p className="text-sm text-gray-500 -mt-3">
              {t('stats.sessions_line', { sessions: (s.sessions ?? 0).toLocaleString(locale), pps: s.pagesPerSession ?? '—' })}
            </p>
          )}

          {/* Tren kunjungan */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
            <h3 className="font-bold text-gray-900 mb-4">{t('timeline.title')}</h3>
            {noVisits || !d.timeline.length ? (
              <EmptyRow text={loading ? t('loading') : t('empty')} />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={d.timeline} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="monViews" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={16} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} axisLine={false} />
                    <ChartTooltip />
                    <Area type="monotone" dataKey="views" name={t('timeline.views')} stroke="#6366f1" strokeWidth={2} fill="url(#monViews)" />
                    <Area type="monotone" dataKey="visitors" name={t('timeline.visitors')} stroke="#a855f7" strokeWidth={2} fillOpacity={0} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          </div>
        )}

        {tab === 'geo' && (
          <div className="space-y-6">
          {/* Peta — kartu setinggi satu layar (di bawah navbar + header halaman): judul (+ ikon info
              bertooltip) lalu peta mengisi sisa tinggi. Di layar sempit/tegak tingginya mengikuti
              rasio peta (800:500) agar tidak ada ruang kosong besar di atas/bawah dunia. */}
          <div className="flex flex-col bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden"
            style={{ height: 'min(calc(100dvh - 11rem), calc((100vw - 3rem) * 0.625 + 3.75rem))', minHeight: '18rem' }}>
            <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100">
              <h2 className="text-lg font-bold text-gray-900">{t('geo.title')}</h2>
              <span className="group relative inline-flex">
                <button type="button" aria-label={t('geo.subtitle')} aria-describedby="geo-info-tip"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                  <Info className="h-4 w-4" />
                </button>
                <span id="geo-info-tip" role="tooltip"
                  className="pointer-events-none absolute left-1/2 top-full z-[1100] mt-2 w-max max-w-xs -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-[13px] font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  {t('geo.subtitle')}
                </span>
              </span>
            </div>
            {/* Peta Leaflet dengan peta dunia SVG lokal (LeafletPointMap) — geser & zoom, tanpa ubin eksternal. */}
            <div className="relative min-h-0 flex-1">
              {/* Legenda / pengatur lapisan — mengambang di pojok kanan atas peta */}
              <div className="absolute right-3 top-3 z-[1000] flex flex-col gap-1.5 rounded-xl border border-gray-200 bg-white/90 px-3 py-2.5 text-sm shadow-md backdrop-blur-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input type="checkbox" checked={layers.visits} onChange={() => setLayers((l) => ({ ...l, visits: !l.visits }))} />
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: MARKER_COLOR.visit }} /> {t('legend.visits')}
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input type="checkbox" checked={layers.danger} onChange={() => setLayers((l) => ({ ...l, danger: !l.danger }))} />
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: MARKER_COLOR.danger }} /> {t('legend.danger')}
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input type="checkbox" checked={layers.warning} onChange={() => setLayers((l) => ({ ...l, warning: !l.warning }))} />
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: MARKER_COLOR.warning }} /> {t('legend.warning')}
                </label>
              </div>
              {!geo.length && !sec.geoData.length && (
                <div className="pointer-events-none absolute inset-x-0 bottom-6 z-[1000] flex justify-center px-4">
                  <p className="rounded-lg bg-white/90 px-4 py-2 text-[15px] text-gray-600 shadow-sm">{t('geo.empty')}</p>
                </div>
              )}
              <LeafletPointMap ariaLabel={t('geo.title')} points={[
                ...(layers.visits ? geo.map((g) => ({
                  id: `v-${g.id}`, lat: g.lat, lng: g.lng, count: g.visitors, color: MARKER_COLOR.visit,
                  content: (<>
                    <p className="font-bold text-gray-900 text-[15px] mb-0.5">{[g.city, countryName(g.country)].filter(Boolean).join(', ')}</p>
                    <p className="text-sm text-gray-700">{t('geo.visitors', { count: g.visitors })}</p>
                    <p className="text-sm text-gray-500">{t('geo.views', { count: g.views })}</p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: MARKER_COLOR.visit }} />
                      <p className="text-xs font-medium text-gray-700">{t('legend.normal_visit')}</p>
                    </div>
                  </>),
                })) : []),
                ...sec.geoData.filter((g) => layers[g.severity]).map((g) => ({
                  id: `s-${g.id}`, lat: g.lat, lng: g.lng, count: g.hits, color: MARKER_COLOR[g.severity],
                  content: (<>
                    <p className="font-bold text-gray-900 text-[15px] mb-0.5">
                      {g.city || t('security.unknown_city')}{g.country ? `, ${g.country}` : ''}
                    </p>
                    {Object.entries(g.types).map(([type, n]) => (
                      <div key={type} className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: MARKER_COLOR[SEVERITY_OF[type] || 'warning'] }} />
                        <p className="text-xs font-medium text-gray-700">{typeLabel(type)} · {n}×</p>
                      </div>
                    ))}
                    <p className="text-xs text-gray-500 mt-1">{t('security.ips', { count: g.ips })}</p>
                  </>),
                })),
              ]} />
            </div>
          </div>
          </div>
        )}

        {tab === 'traffic' && (
          <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Sumber trafik */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <h3 className="font-bold text-gray-900 mb-4">{t('panel.by_source')}</h3>
              <div className="space-y-4">
                <div>
                  <h4 className="text-[15px] font-semibold text-gray-700 mb-2">{t('sections.sources')}</h4>
                  <div className="space-y-2">
                    {d.trafficSources.sources.length === 0 && <EmptyRow text={t('empty')} />}
                    {d.trafficSources.sources.map((src) => (
                      <div key={src.key} className="flex items-center gap-3">
                        <div className={`w-3 h-3 rounded-full ${src.color}`} />
                        <div className="flex-1">
                          <div className="flex justify-between text-[15px] mb-1">
                            <span className="text-gray-700">{sourceName(src.key)}</span>
                            <span className="text-gray-900 font-medium">{src.value.toLocaleString(locale)} ({src.percentage}%)</span>
                          </div>
                          <ProgressBar percentage={src.percentage} color={src.color} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="pt-4 border-t border-gray-100">
                  <h4 className="text-[15px] font-semibold text-gray-700 mb-2">{t('panel.referrers')}</h4>
                  <div className="space-y-2">
                    {d.trafficSources.referrers.length === 0 && <EmptyRow text={t('empty')} />}
                    {d.trafficSources.referrers.map((r) => (
                      <div key={r.domain} className="flex justify-between items-center text-[15px]">
                        <span className="text-gray-700 truncate">{r.domain}</span>
                        <span className="text-gray-900 font-medium">{r.value} ({r.percentage}%)</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="pt-4 border-t border-gray-100">
                  <h4 className="text-[15px] font-semibold text-gray-700 mb-2">{t('panel.campaigns')}</h4>
                  <div className="space-y-2">
                    {d.trafficSources.utm.length === 0 && <EmptyRow text={t('empty_utm')} />}
                    {d.trafficSources.utm.map((u) => (
                      <div key={u.campaign} className="flex justify-between items-center text-[15px]">
                        <span className="text-gray-700">{u.campaign}</span>
                        <span className="text-gray-900 font-medium">{u.value} ({u.percentage}%)</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Halaman */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <h3 className="font-bold text-gray-900 mb-4">{t('panel.by_pages')}</h3>
              <div className="space-y-4">
                <div>
                  <h4 className="text-[15px] font-semibold text-gray-700 mb-2">{t('sections.top_pages')}</h4>
                  {/* Alamat lengkap (/orcid/0000-…, /doi/10.…): setiap profil & artikel terhitung sendiri */}
                  <div className="grid gap-x-3 px-2 pb-1 text-xs text-gray-500" style={PAGE_COLS}>
                    <span>{t('pages.path')}</span>
                    <span className="text-right">{t('pages.views_range')}</span>
                    <span className="text-right">{t('pages.all_time')}</span>
                    <span className="text-right">{t('pages.avg_short')}</span>
                  </div>
                  <div className="space-y-1.5">
                    {d.pagesData.topPages.length === 0 && <EmptyRow text={t('empty')} />}
                    {d.pagesData.topPages.slice(0, 10).map((p) => (
                      <div key={p.path} style={PAGE_COLS} className="grid gap-x-3 items-center text-[15px] p-2 bg-gray-50 rounded">
                        <a href={p.path} target="_blank" rel="noopener noreferrer" title={p.path}
                          className="text-gray-700 hover:text-indigo-600 truncate font-mono text-sm">{p.path}</a>
                        <span className="text-gray-900 font-medium text-right tabular-nums">{p.views.toLocaleString(locale)}</span>
                        <span className="text-gray-600 text-right tabular-nums">{(p.allTime ?? p.views).toLocaleString(locale)}</span>
                        <span className="text-gray-500 text-sm text-right">{fmtDuration(p.avgTime)}</span>
                      </div>
                    ))}
                  </div>
                  {(d.pagesData.pageTypes ?? []).length > 0 && (
                    <div className="mt-4">
                      <h4 className="text-[15px] font-semibold text-gray-700 mb-2">{t('sections.page_types')}</h4>
                      <div className="flex flex-wrap gap-2">
                        {d.pagesData.pageTypes.map((g) => (
                          <span key={g.pattern} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-2.5 py-1 text-sm">
                            <span className="font-mono text-gray-700">{g.pattern}</span>
                            <span className="font-medium text-gray-900 tabular-nums">{g.views.toLocaleString(locale)}</span>
                            {g.pattern.includes(':') && <span className="text-xs text-gray-500">{t('pages.distinct', { count: g.pages })}</span>}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="pt-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <h4 className="text-[15px] font-semibold text-gray-700 mb-2">{t('sections.entry_pages')}</h4>
                    <div className="space-y-2">
                      {d.pagesData.entryPages.length === 0 && <EmptyRow text={t('empty')} />}
                      {d.pagesData.entryPages.map((p) => (
                        <div key={p.path} className="text-[15px]">
                          <div className="flex justify-between">
                            <span className="text-gray-700 truncate font-mono text-sm">{p.path}</span>
                            <span className="text-gray-900 font-medium ml-2">{p.views}</span>
                          </div>
                          <p className="text-xs text-gray-500">{t('pages.bounce', { value: p.bounceRate })}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-[15px] font-semibold text-gray-700 mb-2">{t('sections.exit_pages')}</h4>
                    <div className="space-y-2">
                      {d.pagesData.exitPages.length === 0 && <EmptyRow text={t('empty')} />}
                      {d.pagesData.exitPages.map((p) => (
                        <div key={p.path} className="flex justify-between text-[15px]">
                          <span className="text-gray-700 truncate font-mono text-sm">{p.path}</span>
                          <span className="text-gray-900 font-medium ml-2">{p.views} ({p.percentage}%)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </div>
        )}

        {tab === 'system' && (
          <div className="space-y-6">
          {/* Sistem */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[['browsers', d.systemData.browsers], ['platforms', d.systemData.platforms], ['os', d.systemData.os]].map(([key, list]) => (
              <div key={key} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
                <h3 className="font-bold text-gray-900 mb-4">{t(`sections.${key}`)}</h3>
                <div className="space-y-3">
                  {list.length === 0 && <EmptyRow text={t('empty')} />}
                  {list.map((it) => (
                    <div key={it.name}>
                      <div className="flex items-center justify-between text-[15px] mb-1">
                        <span className="text-gray-700">{key === 'platforms' ? t(`device.${it.name}`, { defaultValue: it.name }) : it.name}</span>
                        <span className="font-medium text-gray-900">{it.percentage}%</span>
                      </div>
                      <ProgressBar percentage={it.percentage} color="bg-indigo-500" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          </div>
        )}

        {tab === 'security' && (
          <div className="space-y-6">
          {/* Keamanan */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-gray-100">
              <h2 className="text-lg font-bold text-gray-900">{t('security.title')}</h2>
              <p className="text-[15px] text-gray-600 mt-1">{t('security.subtitle')}</p>
            </div>
            <div className="p-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Object.keys(SEVERITY_OF).map((type) => (
                <div key={type} className={`rounded-lg border p-3 ${SEVERITY_OF[type] === 'danger' ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}>
                  <p className={`text-xs font-semibold uppercase tracking-wide ${SEVERITY_OF[type] === 'danger' ? 'text-red-700' : 'text-amber-700'}`}>
                    {typeLabel(type)}
                  </p>
                  <p className="text-2xl font-bold text-gray-900 tabular-nums">{(sec.summary.byType?.[type] ?? 0).toLocaleString(locale)}</p>
                </div>
              ))}
            </div>
            <div className="border-t border-gray-100">
              <div className="overflow-x-auto">
                <table className="w-full text-[15px]">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      {['time', 'event', 'ip', 'target', 'location', 'hits'].map((c) => (
                        <th key={c} className="px-4 py-3 text-left font-medium">{t(`security.table.${c}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {sec.recent.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">{t('security.empty')}</td></tr>
                    )}
                    {sec.recent.map((e) => (
                      <tr key={e.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 whitespace-nowrap text-gray-900">{new Date(e.lastSeen).toLocaleString(locale)}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-sm font-medium ${e.severity === 'danger' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                            {typeLabel(e.type)}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-sm text-gray-700">{e.ip}</td>
                        <td className="px-4 py-3 text-sm text-gray-700 max-w-[260px]">
                          <span className="font-mono break-all">{e.method ? `${e.method} ` : ''}{e.path}</span>
                          {e.identifier && <span className="block text-xs text-gray-500">{e.identifier}</span>}
                        </td>
                        <td className="px-4 py-3 text-gray-700">{e.location || '—'}</td>
                        <td className="px-4 py-3 text-gray-900 font-medium">{e.hits}×</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* IP teraktif — bagian tersendiri agar tabel kejadian keamanan tampil selebar halaman */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-gray-100">
              <h2 className="text-lg font-bold text-gray-900">{t('security.top_ips')}</h2>
              <p className="text-[15px] text-gray-600 mt-1">{t('security.top_ips_subtitle')}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[15px]">
                <thead className="bg-gray-50 text-gray-600">
                  <tr>
                    {['ip', 'hits', 'events', 'location', 'last_seen'].map((c) => (
                      <th key={c} className={`px-4 py-3 font-medium ${c === 'hits' ? 'text-right' : 'text-left'}`}>{t(`security.ip_table.${c}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sec.topIps.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">{t('security.empty')}</td></tr>
                  )}
                  {sec.topIps.map((x) => (
                    <tr key={x.ip} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2 font-mono text-sm text-gray-900">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: MARKER_COLOR[x.severity] }} />
                          {x.ip}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-gray-900 font-medium tabular-nums">{x.hits.toLocaleString(locale)}×</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(x.types).map(([type, n]) => (
                            <span key={type} className={`px-2 py-0.5 rounded text-xs font-medium ${SEVERITY_OF[type] === 'danger' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                              {typeLabel(type)} · {n}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{x.location || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">{x.last_seen ? new Date(x.last_seen).toLocaleString(locale) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        )}

        {tab === 'activity' && (
          <div className="space-y-6">
          {/* Aktivitas terbaru */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center gap-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">{t('activity.title')}</h2>
                <p className="text-[15px] text-gray-600 mt-1">{t('activity.subtitle')}</p>
              </div>
              <button
                type="button"
                onClick={exportCsv}
                disabled={exporting || !s.totalPageViews}
                className="px-3 py-1.5 text-[15px] border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-lg disabled:opacity-50 transition-colors"
              >
                {exporting ? t('loading') : t('action.export')}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[15px]">
                <thead className="bg-gray-50 text-gray-600">
                  <tr>
                    {['timestamp', 'page', 'source', 'location', 'device', 'duration'].map((c) => (
                      <th key={c} className="px-4 py-3 text-left font-medium">{t(`table.${c}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {d.activity.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">{loading ? t('loading') : t('empty')}</td></tr>
                  )}
                  {d.activity.map((a) => (
                    <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 text-gray-900 whitespace-nowrap">{new Date(a.timestamp).toLocaleString(locale)}</td>
                      <td className="px-4 py-3"><span className="text-indigo-600 font-medium font-mono text-sm">{a.page}</span></td>
                      <td className="px-4 py-3 text-gray-600">{sourceName(a.source)}</td>
                      <td className="px-4 py-3 text-gray-700">{a.location || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{a.device}</td>
                      <td className="px-4 py-3">
                        {a.duration === null
                          ? <span className="text-gray-400 text-sm">{t('table.ongoing')}</span>
                          : <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-sm font-medium">{fmtDuration(a.duration)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default Monitoring;
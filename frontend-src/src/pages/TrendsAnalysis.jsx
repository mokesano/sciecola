import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Activity, BookOpen, Crosshair, Globe2, MapPin, Orbit } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line, AreaChart, Area, ComposedChart, Cell,
} from 'recharts';
import DataHero from '../components/layout/DataHero';
import { countryName } from '../utils/countryName';

/**
 * Analisis tren (/trends-analysis) — semua angka dari /api/trends_analysis.php (database).
 *   Hero  : DataHero (filter SDG & periode, angka kunci, sebaran SDG).
 *   Isi   : publikasi & sitasi per tahun · proyeksi | pertumbuhan per SDG · kartu SDG teratas
 *           (ikon SVG /assets/sdgs/icons) · tren per SDG · tren kolaborasi | negara mitra.
 *   ?sdg=N membuka halaman dengan filter SDG N (tautan dari kartu /insights).
 *   Saat filter diganti, data sebelumnya tetap tampil sampai data baru tiba; permintaan lama
 *   dibatalkan. Bagian tanpa data menampilkan keterangan kosong.
 */
const PERIOD_OPTIONS = [
  { value: 3,  key: 'years_3'  },
  { value: 5,  key: 'years_5'  },
  { value: 7,  key: 'years_7'  },
  { value: 10, key: 'years_10' },
  { value: 0,  key: 'all'      },
];
const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
/** Lebar konten = lebar navbar/footer. */
const WIDTH = 'mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28';

const ChartTooltip = ({ active, payload, label, fmt }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg max-w-xs">
      <p className="text-[15px] font-semibold text-gray-900 mb-1">{label}</p>
      {payload.filter(p => p.value !== null && p.value !== undefined).map((p, i) => (
        <p key={i} className="text-sm leading-snug" style={{ color: p.color || p.stroke || p.fill }}>
          {p.name}: <span className="font-semibold">{fmt ? fmt(p.value) : Number(p.value).toLocaleString()}</span>
        </p>
      ))}
    </div>
  );
};

const EmptySection = ({ title, subtitle, compact = false }) => (
  <div className={`flex flex-col items-center justify-center px-6 text-center ${compact ? 'py-8' : 'py-14'}`}>
    <svg className="w-12 h-12 text-gray-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5"
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
    <p className="font-semibold text-gray-700 text-[15px]">{title}</p>
    {subtitle && <p className="text-sm text-gray-500 mt-1 max-w-sm">{subtitle}</p>}
  </div>
);

const CheckIcon = () => (
  <svg className="w-4 h-4 text-green-600 mt-0.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
  </svg>
);

/** Ikon SDG resmi (SVG yang sudah ada); nomor berwarna sebagai cadangan bila berkas tidak termuat. */
const SdgIcon = ({ n, className = 'h-12 w-12' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg font-mono text-sm font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] }}>
    {n}
    <img src={`/assets/sdgs/icons/sdg-${n}.svg`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </span>
);

const Card = ({ title, children, className = '' }) => (
  <div className={`bg-white p-5 rounded-xl border border-gray-200 shadow-sm ${className}`}>
    {title && <h3 className="font-bold text-gray-900 mb-4">{title}</h3>}
    {children}
  </div>
);

const TrendsAnalysis = () => {
  const { t, i18n } = useTranslation('trends_analysis');
  const lang = (i18n.language || 'id').slice(0, 2);
  const locale = lang === 'id' ? 'id-ID' : 'en-US';
  const fmt = useCallback((v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale)), [locale]);
  const signed = useCallback((v) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${Number(v).toLocaleString(locale)}%`), [locale]);
  const sdgName = useCallback((n) => t(`sdg_names.${n}`), [t]);

  // ?sdg=N (mis. dari kartu /insights) membuka halaman dengan filter SDG itu
  const [searchParams] = useSearchParams();
  const initialSdg = Number(searchParams.get('sdg'));
  const [years,        setYears]        = useState(5);
  const [sdgFilter,    setSdgFilter]    = useState(Number.isInteger(initialSdg) && initialSdg >= 1 && initialSdg <= 17 ? initialSdg : 0);
  const [showInsights, setShowInsights] = useState(true);
  const [data,         setData]         = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);
  const [updatedAt,    setUpdatedAt]    = useState(null);
  const abortRef = useRef(null);

  const fetchData = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ years: String(years) });
      if (sdgFilter > 0) params.set('sdg', String(sdgFilter));
      const r = await fetch(`/api/trends_analysis.php?${params}`, { signal: ctrl.signal });
      const json = await r.json();
      if (json.status === 'success') { setData(json.data); setUpdatedAt(json.timestamp ?? null); }
      else setError(json.message || t('error'));
    } catch (e) {
      if (e?.name === 'AbortError') return;
      setError(t('error'));
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }, [years, sdgFilter, t]);

  useEffect(() => { fetchData(); return () => abortRef.current?.abort(); }, [fetchData]);

  const yearly        = data?.yearly ?? [];
  const deltas        = data?.deltas ?? {};
  const projection    = data?.projection ?? [];
  const projMeta      = data?.projection_meta ?? null;
  const topicsGrowth  = (data?.topics_growth ?? []).map(x => ({ ...x, label: `SDG ${x.sdg} · ${sdgName(x.sdg)}` }));
  const sdgSummary    = data?.sdg_summary ?? [];
  const fieldTrends   = data?.field_trends ?? [];
  const topSdgs       = data?.top_sdgs ?? [];
  const collabTrend   = data?.collab_trend ?? [];
  const collabSum     = data?.collab_summary ?? {};
  const topCountries  = (data?.top_countries ?? []).map(c => ({ ...c, label: countryName(c.country, lang) }));
  const hasPartial    = yearly.some(y => y.partial);
  const intlShare     = collabSum.known ? Math.round((collabSum.international / collabSum.known) * 1000) / 10 : null;
  const best          = data?.best_citation_year ?? null;

  // Temuan yang dihitung langsung dari angka di atas (bukan teks tetap).
  const findings = useMemo(() => {
    const out = [];
    if (deltas.pub_count !== null && deltas.pub_count !== undefined) {
      out.push(t('insights.f_publications', { delta: signed(deltas.pub_count), from: deltas.from_year, to: deltas.to_year, a: fmt(deltas.from_pubs), b: fmt(deltas.to_pubs) }));
    }
    if (deltas.from_year && deltas.from_avg !== null && deltas.from_avg !== undefined) {
      out.push(t('insights.f_citations', { from: deltas.from_year, to: deltas.to_year, a: fmt(deltas.from_avg), b: fmt(deltas.to_avg) })
        + (best ? ` ${t('insights.f_best_citation', { year: best.year, avg: fmt(best.avg) })}` : ''));
    }
    if (sdgSummary.length) {
      out.push(t('insights.f_top_sdgs', { list: sdgSummary.slice(0, 3).map(s => `SDG ${s.sdg} ${sdgName(s.sdg)} (${fmt(s.current_count)}; ${fmt(s.share)}%)`).join(', ') }));
    }
    if (topicsGrowth.length) {
      const g = topicsGrowth[0];
      out.push(t('insights.f_fastest', { sdg: g.sdg, name: sdgName(g.sdg), delta: signed(g.growth), a: fmt(g.from_count), b: fmt(g.to_count), from: deltas.from_year, to: deltas.to_year }));
    }
    const lastCollab = [...collabTrend].reverse().find(c => !c.partial && c.intl_percent !== null);
    if (lastCollab) {
      out.push(t('insights.f_collab', { pct: fmt(lastCollab.intl_percent), year: lastCollab.year, n: fmt(lastCollab.international), known: fmt(lastCollab.known), total: fmt(lastCollab.total) }));
    }
    if (topCountries.length) {
      out.push(t('insights.f_partners', { list: topCountries.slice(0, 3).map(c => `${c.label} (${fmt(c.collaborations)})`).join(', ') }));
    }
    if (projMeta) {
      out.push(t(projMeta.slope > 0 ? 'insights.f_projection_up' : projMeta.slope < 0 ? 'insights.f_projection_down' : 'insights.f_projection_flat', {
        from: projMeta.fit_from, to: projMeta.fit_to, year: projMeta.next_year, value: fmt(projMeta.next_value),
        end: projMeta.end_year, endValue: fmt(projMeta.end_value), slope: fmt(Math.abs(projMeta.slope)),
      }) + (projMeta.partial_year === projMeta.next_year && projMeta.partial_actual !== null
        ? ` ${t('insights.f_partial_so_far', { year: projMeta.partial_year, value: fmt(projMeta.partial_actual) })}` : ''));
    }
    return out;
  }, [deltas, best, sdgSummary, topicsGrowth, collabTrend, topCountries, projMeta, t, fmt, signed, sdgName]);

  /* ── Hero ── */
  const completeSeries = yearly.filter(y => !y.partial).map(y => y.pub_count);
  const heroStatus = loading && !data
    ? { state: 'loading', label: t('status.loading') }
    : error && !data
      ? { state: 'unavailable', label: t('status.unavailable') }
      : {
          state: 'live', label: loading ? t('status.loading') : t('status.live'), source: t('status.source'),
          updated: updatedAt ? t('status.updated', { at: new Date(updatedAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : null,
        };
  const heroKpis = data ? [
    { key: 'pubs', Icon: BookOpen, label: t('kpi.publications'), value: fmt(data.total_publications), raw: data.total_publications, format: fmt,
      ...(completeSeries.length >= 2 ? { series: completeSeries } : {}) },
    { key: 'growth', Icon: Activity, label: t('kpi.growth', { from: deltas.from_year ?? '—', to: deltas.to_year ?? '—' }), value: signed(deltas.pub_count) },
    { key: 'proj', Icon: Crosshair, label: t('kpi.projection', { year: projMeta?.next_year ?? '—' }), value: projMeta ? fmt(projMeta.next_value) : '—' },
    { key: 'sdg', Icon: Orbit, label: t('kpi.top_sdg'), value: sdgSummary[0] ? `SDG ${sdgSummary[0].sdg}` : '—' },
    { key: 'intl', Icon: Globe2, label: t('kpi.intl'), value: intlShare === null ? '—' : `${fmt(intlShare)}%` },
    { key: 'countries', Icon: MapPin, label: t('kpi.countries'), value: fmt(collabSum.countries ?? null) },
  ] : [];
  const spectrum = sdgSummary.length ? {
    title: t('spectrum.title'),
    items: [...sdgSummary].sort((a, b) => a.sdg - b.sdg).map(s => ({ key: s.sdg, label: `SDG ${s.sdg}`, value: s.current_count, color: s.color })),
  } : null;
  const selectCls = 'h-10 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[13px] font-semibold text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-400/50';
  const actions = (
    <>
      <select value={sdgFilter} onChange={e => setSdgFilter(Number(e.target.value))} className={selectCls} aria-label={t('filter.sdg_all')}>
        <option value={0} className="text-slate-900">{t('filter.sdg_all')}</option>
        {Array.from({ length: 17 }, (_, i) => i + 1).map(n => (
          <option key={n} value={n} className="text-slate-900">{t('filter.sdg_label', { number: n })} · {sdgName(n)}</option>
        ))}
      </select>
      <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-white/[0.04] p-1" role="radiogroup" aria-label={t('filter.period_label')}>
        {PERIOD_OPTIONS.map(opt => (
          <button key={opt.value} type="button" role="radio" aria-checked={years === opt.value} onClick={() => setYears(opt.value)}
            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors ${years === opt.value ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>
            {t(`filter.period.${opt.key}`)}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setShowInsights(s => !s)}
        className="h-10 rounded-xl border border-white/10 px-4 text-[13px] font-semibold text-slate-200 hover:border-cyan-400/50 hover:text-white">
        {showInsights ? t('filter.hide_insights') : t('filter.show_insights')}
      </button>
    </>
  );

  const tip = <Tooltip content={<ChartTooltip fmt={fmt} />} />;

  return (
    <main className="w-full bg-slate-50/50 pb-12">
      <DataHero
        homeLabel={t('breadcrumb.home')}
        trail={[{ to: '/analytics', label: t('breadcrumb.analytics') }]}
        breadcrumb={t('breadcrumb.current')}
        title={t('header.title')}
        subtitle={t('header.subtitle')}
        status={heroStatus}
        kpis={heroKpis}
        spectrum={spectrum}
        actions={actions}
        containerClass={WIDTH}
      />

      <div className={`${WIDTH} pt-8`}>
        {loading && !data && (
          <div className="flex items-center justify-center gap-3 py-16 text-gray-500">
            <svg className="w-6 h-6 animate-spin text-indigo-500" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
            <span>{t('loading')}</span>
          </div>
        )}

        {!loading && error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-4">
            <p className="text-red-700 text-[15px]">{error}</p>
            <button type="button" onClick={fetchData} className="text-[15px] text-red-600 underline shrink-0">{t('retry')}</button>
          </div>
        )}

        {data && (
          <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
            {showInsights && (
              <div className="mb-6 bg-indigo-50 border border-indigo-200 p-5 rounded-xl">
                <h3 className="font-bold text-indigo-900 mb-3">{t('insights.title')}</h3>
                {findings.length ? (
                  <ul className="space-y-2 text-[15px] text-gray-700">
                    {findings.map((f, i) => <li key={i} className="flex items-start gap-2"><CheckIcon /><span>{f}</span></li>)}
                  </ul>
                ) : (
                  <p className="text-[15px] text-gray-600">{t('insights.not_enough')}</p>
                )}
                <p className="text-xs text-gray-500 mt-3">
                  {t('insights.source_note', { total: fmt(data.total_publications ?? 0) })}
                  {data.sdg_filter ? ` ${t('insights.filter_note', { sdg: data.sdg_filter, name: sdgName(data.sdg_filter) })}` : ''}
                  {hasPartial && ` ${t('insights.partial_note', { year: data.current_year })}`}
                </p>
              </div>
            )}

            {/* Publikasi & sitasi per tahun */}
            <Card title={t('yearly.title')} className="mb-6">
              {data.total_publications > 0 ? (
                <>
                  <ResponsiveContainer width="100%" height={320}>
                    <ComposedChart data={yearly.map(y => ({ ...y, year: y.partial ? `${y.year}*` : y.year }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="year" stroke="#6b7280" fontSize={11} minTickGap={8} />
                      <YAxis yAxisId="left" stroke="#6366f1" fontSize={11} allowDecimals={false} tickFormatter={fmt} />
                      <YAxis yAxisId="right" orientation="right" stroke="#f59e0b" fontSize={11} />
                      {tip}
                      <Legend />
                      <Bar yAxisId="left" dataKey="pub_count" name={t('yearly.publications')} fill="#6366f1" radius={[4, 4, 0, 0]} />
                      <Line yAxisId="right" type="monotone" dataKey="avg_citations" name={t('yearly.avg_citations')} stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                  <div className="grid grid-cols-1 gap-3 mt-4 sm:grid-cols-2">
                    <div className="p-3 rounded-lg bg-indigo-50">
                      <p className="text-xl font-bold text-indigo-700">{signed(deltas.pub_count)}</p>
                      <p className="text-xs text-indigo-600">
                        {t('yearly.delta_pubs', { from: deltas.from_year ?? '—', to: deltas.to_year ?? '—' })}
                        {deltas.from_pubs !== null && deltas.from_pubs !== undefined && ` (${fmt(deltas.from_pubs)} → ${fmt(deltas.to_pubs)})`}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-amber-50">
                      <p className="text-xl font-bold text-amber-700">
                        {deltas.from_avg !== null && deltas.from_avg !== undefined ? `${fmt(deltas.from_avg)} → ${fmt(deltas.to_avg)}` : '—'}
                      </p>
                      <p className="text-xs text-amber-600">{t('yearly.avg_cites_pair', { from: deltas.from_year ?? '—', to: deltas.to_year ?? '—' })}</p>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 mt-2">{t('yearly.citation_note')}</p>
                  {hasPartial && <p className="text-xs text-gray-500 mt-1">* {t('insights.partial_note', { year: data.current_year })}</p>}
                </>
              ) : (
                <EmptySection title={t('yearly.no_data.title')} subtitle={t('yearly.no_data.subtitle')} />
              )}
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
              {/* Proyeksi */}
              <Card title={t('projection.title')}>
                {projection.length ? (
                  <>
                    <ResponsiveContainer width="100%" height={260}>
                      <LineChart data={projection}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="year" stroke="#6b7280" fontSize={11} />
                        <YAxis stroke="#6b7280" fontSize={11} allowDecimals={false} tickFormatter={fmt} />
                        {tip}
                        <Legend />
                        <Line type="monotone" dataKey="actual" name={t('projection.actual')} stroke="#6366f1" strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} />
                        <Line type="linear" dataKey="projected" name={t('projection.projected')} stroke="#10b981" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3 }} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                    <p className="text-xs text-gray-500 mt-2">
                      {t('projection.method', { from: projMeta?.fit_from ?? '—', to: projMeta?.fit_to ?? '—' })}
                      {projMeta?.r2 !== null && projMeta?.r2 !== undefined && ` ${t('projection.r2', { r2: projMeta.r2.toLocaleString(locale) })}`}
                    </p>
                  </>
                ) : (
                  <EmptySection title={t('projection.no_data.title')} subtitle={t('projection.no_data.subtitle')} />
                )}
              </Card>

              {/* Pertumbuhan per SDG */}
              <Card title={t('topics_growth.title')}>
                {topicsGrowth.length ? (
                  <>
                    <ResponsiveContainer width="100%" height={Math.max(260, topicsGrowth.length * 30)}>
                      <BarChart data={topicsGrowth} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis type="number" stroke="#6b7280" fontSize={11} unit="%" />
                        <YAxis type="category" dataKey="label" stroke="#6b7280" fontSize={11} width={150}
                          tickFormatter={(v) => (v.length > 24 ? `${v.slice(0, 23)}…` : v)} />
                        {tip}
                        <Bar dataKey="growth" name={t('topics_growth.growth_pct')} radius={[0, 4, 4, 0]}>
                          {topicsGrowth.map((e) => <Cell key={e.sdg} fill={e.color} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <p className="text-xs text-gray-500 mt-2">{t('topics_growth.method', { from: deltas.from_year ?? '—', to: deltas.to_year ?? '—' })}</p>
                  </>
                ) : (
                  <EmptySection title={t('topics_growth.no_data.title')} subtitle={t('topics_growth.no_data.subtitle')} />
                )}
              </Card>
            </div>

            {/* Kartu SDG teratas (publikasi terbanyak) */}
            {sdgSummary.length > 0 && (
              <div className="mb-6">
                <h3 className="text-lg font-semibold mb-1 text-gray-800">{t('topic_cards.title')}</h3>
                <p className="text-[15px] text-gray-500 mb-4">{t('topic_cards.subtitle')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {sdgSummary.slice(0, 4).map(topic => (
                    <div key={topic.sdg} className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm" style={{ borderTop: `3px solid ${topic.color}` }}>
                      <div className="flex items-start gap-3 mb-3">
                        <SdgIcon n={topic.sdg} />
                        <div className="min-w-0">
                          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-gray-500">SDG {topic.sdg}</p>
                          <p className="line-clamp-2 font-semibold leading-snug text-gray-900 text-[15px]">{sdgName(topic.sdg)}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-sm">
                        <div><p className="text-xs text-gray-500">{t('topic_cards.publications')}</p><p className="font-bold text-gray-900">{fmt(topic.current_count)}</p></div>
                        <div><p className="text-xs text-gray-500">{t('topic_cards.share')}</p><p className="font-bold text-gray-900">{topic.share === null ? '—' : `${fmt(topic.share)}%`}</p></div>
                        <div className="text-right"><p className="text-xs text-gray-500">{t('topic_cards.growth_label')}</p>
                          <p className={`font-bold ${topic.growth > 0 ? 'text-emerald-600' : topic.growth < 0 ? 'text-rose-600' : 'text-gray-900'}`}>{signed(topic.growth)}</p></div>
                      </div>
                      {topic.from_count !== undefined && deltas.from_year && (
                        <p className="mt-2 text-xs text-gray-500">{t('topic_cards.from_to', { from: deltas.from_year, to: deltas.to_year, a: fmt(topic.from_count), b: fmt(topic.to_count) })}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tren per SDG */}
            <Card title={t('field_trends.title')} className="mb-6">
              {fieldTrends.length && topSdgs.length ? (
                <ResponsiveContainer width="100%" height={320}>
                  <AreaChart data={fieldTrends.map(r => ({ ...r, year: r.partial ? `${r.year}*` : r.year }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="year" stroke="#6b7280" fontSize={11} minTickGap={8} />
                    <YAxis stroke="#6b7280" fontSize={11} allowDecimals={false} tickFormatter={fmt} />
                    {tip}
                    <Legend />
                    {topSdgs.map(s => (
                      <Area key={s.sdg} type="monotone" dataKey={`sdg${s.sdg}`} name={`SDG ${s.sdg} ${sdgName(s.sdg)}`} stroke={s.color} fill={s.color} fillOpacity={0.15} strokeWidth={2} />
                    ))}
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <EmptySection title={t('field_trends.no_data.title')} subtitle={t('field_trends.no_data.subtitle')} />
              )}
            </Card>

            {/* Kolaborasi | Negara mitra */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card title={t('collab_trend.title')}>
                {collabTrend.length ? (
                  <>
                    <ResponsiveContainer width="100%" height={280}>
                      <AreaChart data={collabTrend.map(r => ({ ...r, year: r.partial ? `${r.year}*` : r.year }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="year" stroke="#6b7280" fontSize={11} minTickGap={8} />
                        <YAxis stroke="#6b7280" fontSize={11} allowDecimals={false} tickFormatter={fmt} />
                        {tip}
                        <Legend />
                        <Area type="monotone" dataKey="national" name={t('collab_trend.national')} stackId="1" stroke="#6366f1" fill="#6366f1" fillOpacity={0.5} />
                        <Area type="monotone" dataKey="international" name={t('collab_trend.international')} stackId="1" stroke="#10b981" fill="#10b981" fillOpacity={0.5} />
                      </AreaChart>
                    </ResponsiveContainer>
                    <p className="text-xs text-gray-500 mt-2">
                      {t('collab_trend.method', { known: fmt(collabSum.known), total: fmt(data.total_publications) })}
                      {' '}{t('collab_trend.sources', { a: fmt(collabSum.from_articles ?? 0), b: fmt(collabSum.from_profiles ?? 0) })}
                    </p>
                  </>
                ) : (
                  <EmptySection title={t('collab_trend.no_data.title')} subtitle={t('collab_trend.no_data.subtitle')} />
                )}
              </Card>

              <Card title={t('top_countries.title')}>
                {topCountries.length ? (
                  <>
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart data={topCountries} layout="vertical">
                        <XAxis type="number" stroke="#6b7280" fontSize={11} allowDecimals={false} tickFormatter={fmt} />
                        <YAxis type="category" dataKey="label" stroke="#6b7280" fontSize={11} width={110} />
                        {tip}
                        <Bar dataKey="collaborations" name={t('top_countries.collaborations')} fill="#10b981" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                    <p className="text-xs text-gray-500 mt-2">{t('top_countries.method', { n: fmt(collabSum.international) })}</p>
                  </>
                ) : (
                  <EmptySection title={t('top_countries.no_data.title')} subtitle={t('top_countries.no_data.subtitle')} />
                )}
              </Card>
            </div>
          </div>
        )}
      </div>
    </main>
  );
};

export default TrendsAnalysis;

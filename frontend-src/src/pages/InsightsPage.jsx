import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BookOpen, Crosshair, LayoutGrid, List, Orbit, Sparkles } from 'lucide-react';
import DataHero from '../components/layout/DataHero';
import { Sparkline } from '../components/shared/Viz';
import { useInsightTexts } from '../utils/insightText';

/**
 * Wawasan riset SDG (/insights) — semua angka dari /api/insights.php (database).
 *   API mengirim jenis wawasan (kind) + angka mentah (params); kalimatnya disusun di sini lewat
 *   i18n sehingga mengikuti bahasa pilihan pengguna, dengan format angka sesuai bahasa itu.
 *   Hero  : DataHero (angka kunci + sebaran SDG). Kartu: ikon SDG (SVG), deret 5 tahun
 *   (Sparkline, Recharts), tombol Kartu/Daftar di baris jumlah. Tautan kartu → analisis tren SDG itu.
 */
const SDG_COLORS = {
  1: '#E5243B', 2: '#DDA63A', 3: '#4C9F38', 4: '#C5192D',
  5: '#FF3A21', 6: '#26BDE2', 7: '#FCC30B', 8: '#A21942',
  9: '#FD6925', 10: '#DD1367', 11: '#FD9D24', 12: '#BF8B2E',
  13: '#3F7E44', 14: '#0A97D9', 15: '#56C02B', 16: '#00689D',
  17: '#19486A',
};
const WIDTH = 'mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28';

const CATEGORY_STYLES = {
  trend:          'bg-emerald-500/20 text-emerald-300',
  comparison:     'bg-blue-500/20 text-blue-300',
  recommendation: 'bg-purple-500/20 text-purple-300',
  warning:        'bg-red-500/20 text-red-300',
};
const CATEGORIES = ['all', 'trend', 'comparison', 'recommendation', 'warning'];

const ICON_PATHS = {
  trend_up: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  trend_down: 'M13 17h8m0 0v-8m0 8l-8-8-4 4-6-6',
  users: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  alert: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
  star: 'M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z',
  interconnect: 'M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1',
  globe: 'M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  building: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  chart: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
};

function InsightIcon({ icon, sdg }) {
  const color = SDG_COLORS[sdg] || '#6366f1';
  return (
    <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${color}30`, color }}>
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={ICON_PATHS[icon] || ICON_PATHS.chart} />
      </svg>
    </div>
  );
}

/** Ikon SDG resmi (SVG yang sudah ada); nomor berwarna bila berkas tidak termuat. */
const SdgIcon = ({ n, className = 'h-7 w-7' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded font-mono text-[10px] font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] || '#6366f1' }}>
    {n}
    <img src={`/assets/sdgs/icons/sdg-${n}.svg`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </span>
);

function InsightCard({ insight, t, list }) {
  const badgeClass = CATEGORY_STYLES[insight.category] || 'bg-gray-500/20 text-gray-300';
  const sdgs = insight.kind === 'cross' ? [insight.params.p1, insight.params.p2] : insight.sdg ? [insight.sdg] : [];
  const color = SDG_COLORS[insight.sdg] || '#818cf8';
  return (
    <Link to={insight.link}
      className={`group bg-[#1e1b4b] rounded-2xl p-5 border border-white/10 hover:border-white/20 hover:bg-[#252060] transition-all duration-200 shadow-lg ${list ? 'flex flex-col gap-4 md:flex-row md:items-center' : 'flex flex-col gap-4'}`}>
      <div className={`flex items-start justify-between gap-3 ${list ? 'md:w-56 md:shrink-0 md:flex-col' : ''}`}>
        <InsightIcon icon={insight.icon} sdg={insight.sdg} />
        <span className={`text-sm font-semibold px-2.5 py-1 rounded-full shrink-0 ${badgeClass}`}>{t(`filter.${insight.category}`)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-white font-bold text-base leading-snug group-hover:text-indigo-300 transition-colors">{insight.title}</h3>
        <p className="mt-2 text-gray-300 text-[15px] leading-relaxed">{insight.text}</p>
      </div>
      <div className={`flex items-center justify-between gap-3 pt-2 border-t border-white/10 ${list ? 'md:w-64 md:shrink-0 md:border-t-0 md:border-l md:pl-4 md:pt-0' : 'mt-auto'}`}>
        <div className="flex items-center gap-1.5">
          {sdgs.map(n => <span key={n} title={t('sdg_label', { n })}><SdgIcon n={n} /></span>)}
        </div>
        {Array.isArray(insight.series) && insight.series.length > 1 && (
          <div className="flex-1 min-w-0 px-2" title={t('series_hint', { from: insight.series_start, to: insight.series_start + insight.series.length - 1 })}>
            <Sparkline values={insight.series} color={color} height={28} />
          </div>
        )}
        <span className="text-sm font-bold text-indigo-300 whitespace-nowrap">{insight.metricLabel}</span>
      </div>
    </Link>
  );
}

const InsightsPage = () => {
  const { t, i18n } = useTranslation('insights_page');
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const nf = useCallback((v, d = 1) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: d })), [locale]);

  const [raw, setRaw] = useState([]);
  const [summary, setSummary] = useState(null);
  const [generatedAt, setGeneratedAt] = useState(null);
  const [settings, setSettings] = useState(null);
  const [activeCategory, setActiveCategory] = useState('all');
  const [view, setView] = useState('grid');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/insights.php', { signal: ctrl.signal })
      .then((res) => res.json())
      .then((json) => {
        if (json.status === 'ok') {
          setRaw(Array.isArray(json.insights) ? json.insights : []);
          setSummary(json.summary ?? null);
          setGeneratedAt(json.generated_at ?? null);
          setSettings(json.settings ?? null);
        } else setFailed(true);
      })
      .catch((e) => { if (e?.name !== 'AbortError') setFailed(true); })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, []);

  // Kalimat disusun dari kind + params, dalam bahasa pengguna (utils/insightText.js).
  const insights = useInsightTexts(raw);

  const filtered = activeCategory === 'all' ? insights : insights.filter((i) => i.category === activeCategory);

  const heroStatus = loading
    ? { state: 'loading', label: t('status.loading') }
    : failed
      ? { state: 'unavailable', label: t('status.unavailable') }
      : {
          state: 'live', label: t('status.live'), source: t('status.source'),
          updated: generatedAt ? t('status.updated', { at: new Date(generatedAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : null,
        };
  const s = summary || {};
  const heroKpis = summary ? [
    { key: 'mapped', Icon: BookOpen, label: t('kpi.mapped'), value: nf(s.mapped, 0), raw: s.mapped, format: (n) => nf(n, 0) },
    { key: 'covered', Icon: Orbit, label: t('kpi.covered'), value: `${nf(s.sdgs_covered, 0)}/17` },
    { key: 'top', Icon: Crosshair, label: t('kpi.top_sdg'), value: s.top_sdg ? `SDG ${s.top_sdg}` : '—' },
    { key: 'cross', Icon: Sparkles, label: t('kpi.cross'), value: s.cross_share === null || s.cross_share === undefined ? '—' : `${nf(s.cross_share)}%` },
    { key: 'count', Icon: LayoutGrid, label: t('kpi.insights'), value: nf(insights.length, 0) },
    { key: 'period', Icon: List, label: t('kpi.period'), value: s.from_year ? `${s.from_year}–${s.to_year}` : '—' },
  ] : [];
  const spectrum = s.per_sdg ? {
    title: t('spectrum.title'),
    items: Object.entries(s.per_sdg).filter(([, n]) => n > 0).map(([k, n]) => ({ key: Number(k), label: `SDG ${k}`, value: n, color: SDG_COLORS[k] })),
  } : null;

  return (
    <main className="min-h-screen w-full bg-gray-50 pb-12">
      <DataHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        title={t('title')}
        subtitle={t('subtitle')}
        status={heroStatus}
        kpis={heroKpis}
        spectrum={spectrum}
        containerClass={WIDTH}
      />

      <div className={`${WIDTH} pt-8`}>
        <div className="flex flex-wrap gap-2 mb-6" role="radiogroup" aria-label={t('filter.label')}>
          {CATEGORIES.map((cat) => (
            <button key={cat} type="button" role="radio" aria-checked={activeCategory === cat} onClick={() => setActiveCategory(cat)}
              className={`px-4 py-2 rounded-full text-[15px] font-semibold transition-all duration-200 border ${activeCategory === cat
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                : 'bg-white text-gray-600 border-gray-200 hover:border-indigo-300 hover:text-indigo-600'}`}>
              {t(`filter.${cat}`)}
            </button>
          ))}
        </div>

        {!loading && insights.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-gray-500">{t('count', { n: filtered.length, total: insights.length })}</p>
            <div className="inline-flex shrink-0 rounded-xl border border-gray-200 bg-white p-0.5" role="radiogroup" aria-label={t('view.label')}>
              {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${view === v ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}>
                  <Icon className="h-4 w-4" /> {t(`view.${v}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="bg-[#1e1b4b] rounded-2xl p-5 h-52 animate-pulse opacity-60" />)}
          </div>
        )}

        {!loading && (filtered.length === 0 ? (
          <div className="text-center py-20 text-gray-500">
            <p className="font-medium">{failed ? t('error') : t('empty')}</p>
          </div>
        ) : (
          <div className={view === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6' : 'flex flex-col gap-4'}>
            {filtered.map((insight) => <InsightCard key={insight.id} insight={insight} t={t} list={view === 'list'} />)}
          </div>
        ))}

        {!loading && insights.length > 0 && (
          <div className="mt-6 space-y-1 text-xs text-gray-500">
            <p>{t('method', { from: s.from_year, to: s.to_year })}</p>
            <p>{t('method_sig', { alpha: nf(settings?.alpha ?? 0.05, 2) })}</p>
          </div>
        )}
      </div>
    </main>
  );
};

export default InsightsPage;

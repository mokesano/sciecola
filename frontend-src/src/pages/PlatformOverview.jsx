import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, ArrowUpRight, BarChart3, BookOpen, Building2, FileText, Gauge, Globe2,
  LayoutDashboard, Quote, Target, TrendingDown, TrendingUp, Trophy, Users,
} from 'lucide-react';
import MetricHero, { Eyebrow, Panel } from '../components/layout/MetricHero';

/*
 * Ringkasan Platform (/platform-overview). Semua angka dari API:
 *   platform_stats.php        → ringkasan (summary)
 *   trends_analysis.php       → publikasi & rata-rata sitasi per tahun (yearly, deltas)
 *   sdg_distribution.php      → jumlah artikel per SDG
 *   top_researchers.php       → 5 peneliti dengan impact_score tertinggi (skala 0–100)
 *   article_impact.php        → 5 artikel dengan total_impact tertinggi (skala 0–100)
 *   researcher_distribution   → peneliti & institusi per negara
 */

/** Muat satu endpoint; kembalikan { data, loading, failed }. */
const useApi = (url, pick) => {
  const [state, setState] = useState({ data: null, loading: true, failed: false });
  useEffect(() => {
    let alive = true;
    fetch(url)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(j => {
        if (!alive) return;
        if (j?.status !== 'success') throw new Error(j?.message || 'error');
        setState({ data: pick(j), loading: false, failed: false });
      })
      .catch(() => alive && setState({ data: null, loading: false, failed: true }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return state;
};

const KPI = [
  { key: 'articles',     Icon: FileText,  to: '/articles' },
  { key: 'researchers',  Icon: Users,     to: '/researchers' },
  { key: 'journals',     Icon: BookOpen,  to: '/journals' },
  { key: 'institutions', Icon: Building2, to: '/institutions' },
  { key: 'sdgs',         Icon: Target,    to: '/sdgs' },
  { key: 'citations',    Icon: Quote,     to: '/article-impact' },
];

const EXPLORE = [
  { key: 'article_impact', Icon: Gauge,     to: '/article-impact' },
  { key: 'top_researchers', Icon: Trophy,   to: '/top-researchers' },
  { key: 'distribution',   Icon: Globe2,    to: '/researcher-distribution' },
  { key: 'trends',         Icon: TrendingUp, to: '/trends-analysis' },
  { key: 'analytics',      Icon: BarChart3, to: '/analytics' },
];

/* ─── potongan UI ────────────────────────────────────────────────────────── */

const SectionHead = ({ code, eyebrow, title, to, linkLabel }) => (
  <div className="mb-5 flex items-end justify-between gap-4">
    <div>
      <Eyebrow code={code}>{eyebrow}</Eyebrow>
      <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
    </div>
    {to && (
      <Link to={to} className="group inline-flex shrink-0 items-center gap-1 text-[14px] font-semibold text-indigo-700 hover:text-indigo-900">
        {linkLabel} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </Link>
    )}
  </div>
);

/** Keadaan muat / gagal / kosong yang seragam untuk tiap panel. */
const PanelState = ({ state, empty, t, children }) => {
  if (state.loading) {
    return (
      <div className="flex items-center gap-3 py-10 text-[15px] text-slate-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
        {t('state.loading')}
      </div>
    );
  }
  if (state.failed) {
    return <p className="rounded-xl border border-dashed border-rose-200 bg-rose-50/50 py-8 text-center text-[15px] text-rose-700">{t('state.failed')}</p>;
  }
  if (empty) {
    return <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-[15px] text-slate-500">{t('state.empty')}</p>;
  }
  return children;
};

const ScoreBar = ({ value }) => (
  <div className="flex items-center gap-2">
    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
    <span className="w-10 text-right font-mono text-[13px] font-semibold text-slate-900">{Number(value).toFixed(1)}</span>
  </div>
);

/* ─── halaman ────────────────────────────────────────────────────────────── */

const PlatformOverview = () => {
  const { t, i18n } = useTranslation('platform_overview');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(locale) : '—');

  const stats   = useApi('/api/platform_stats.php', j => j.summary ?? {});
  const trends  = useApi('/api/trends_analysis.php', j => ({ yearly: j.data?.yearly ?? [], deltas: j.data?.deltas ?? {} }));
  const sdgs    = useApi('/api/sdg_distribution.php', j => j.data ?? []);
  const people  = useApi('/api/top_researchers.php?limit=5&sort=impact', j => j.data?.researchers ?? []);
  const papers  = useApi('/api/article_impact.php?limit=5&sort=impact', j => j.data?.articles ?? []);
  const nations = useApi('/api/researcher_distribution.php?groupBy=country', j =>
    [...(j.data ?? [])].sort((a, b) => (b.researchers ?? 0) - (a.researchers ?? 0)));

  const s = stats.data ?? {};
  const heroMetrics = stats.loading
    ? [{ label: t('panel.loading'), value: '…', wide: true }]
    : stats.failed
      ? [{ label: t('panel.status'), value: t('panel.unavailable'), wide: true }]
      : [
          { label: t('kpi.articles'),     value: fmt(s.articles) },
          { label: t('kpi.researchers'),  value: fmt(s.researchers) },
          { label: t('kpi.journals'),     value: fmt(s.journals) },
          { label: t('kpi.institutions'), value: fmt(s.institutions) },
        ];

  const yearly = trends.data?.yearly ?? [];
  const deltas = trends.data?.deltas ?? {};
  const maxPubs = Math.max(1, ...yearly.map(y => y.pub_count ?? 0));

  const sdgRows = sdgs.data ?? [];
  const maxSdg = Math.max(1, ...sdgRows.map(r => r.count ?? 0));

  const countries = (nations.data ?? []).slice(0, 8);
  const maxCountry = Math.max(1, ...countries.map(c => c.researchers ?? 0));

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: LayoutDashboard, text: t('hero.kicker') }}
        title={t('hero.title')}
        accent={t('hero.accent')}
        subtitle={t('hero.subtitle')}
        panelTitle={t('panel.title')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">

        {/* O-01 Indikator utama */}
        <Panel className="p-6 sm:p-8">
          <SectionHead code="O-01" eyebrow={t('eyebrow.kpi')} title={t('kpi.title')} />
          <PanelState state={stats} t={t}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {KPI.map(({ key, Icon, to }) => (
                <Link key={key} to={to}
                  className="group rounded-xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md">
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-cyan-300">
                      <Icon className="h-4 w-4" />
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition-colors group-hover:text-indigo-600" />
                  </div>
                  <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{t(`kpi.${key}`)}</p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{fmt(s[key])}</p>
                </Link>
              ))}
            </div>
          </PanelState>
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-3">
          {/* O-02 Pertumbuhan publikasi */}
          <Panel className="p-6 sm:p-8 lg:col-span-2">
            <SectionHead code="O-02" eyebrow={t('eyebrow.growth')} title={t('growth.title')} to="/trends-analysis" linkLabel={t('action.details')} />
            <PanelState state={trends} empty={yearly.length === 0} t={t}>
              {deltas.pub_count != null && (
                <p className={`mb-5 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[14px] font-medium ring-1 ${
                  deltas.pub_count >= 0 ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-rose-200'}`}>
                  {deltas.pub_count >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                  {t('growth.delta', { pct: `${deltas.pub_count > 0 ? '+' : ''}${deltas.pub_count}%`, from: deltas.from_year, to: deltas.to_year })}
                </p>
              )}
              <div className="flex h-60 items-end gap-2 sm:gap-3">
                {yearly.map(y => (
                  <div key={y.year} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                    <span className="font-mono text-[12px] font-semibold text-slate-900">{fmt(y.pub_count)}</span>
                    <div
                      className={`w-full max-w-[56px] rounded-t-md ${y.partial
                        ? 'bg-[repeating-linear-gradient(135deg,#a5b4fc_0_6px,#e0e7ff_6px_12px)] ring-1 ring-inset ring-indigo-300'
                        : 'bg-gradient-to-t from-indigo-600 to-cyan-400'}`}
                      style={{ height: `${Math.max(2, ((y.pub_count ?? 0) / maxPubs) * 100)}%` }}
                      title={t('growth.bar_title', { year: y.year, n: fmt(y.pub_count), avg: y.avg_citations ?? '—' })}
                    />
                    <span className="text-center font-mono text-[11px] leading-tight text-slate-500">
                      {y.year}
                      <span className="block text-slate-400" title={t('growth.avg_citations')}>
                        ⌀ {y.avg_citations != null ? Number(y.avg_citations).toLocaleString(locale, { maximumFractionDigits: 1 }) : '—'}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-5 grid gap-2 border-t border-slate-100 pt-4 sm:grid-cols-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
                  ⌀ = {t('growth.avg_citations')}
                </p>
                {yearly.some(y => y.partial) && (
                  <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400 sm:justify-end">
                    <span className="h-3 w-3 rounded-sm bg-[repeating-linear-gradient(135deg,#a5b4fc_0_3px,#e0e7ff_3px_6px)] ring-1 ring-indigo-300" />
                    {t('growth.partial')}
                  </p>
                )}
              </div>
            </PanelState>
          </Panel>

          {/* O-03 Sebaran SDG */}
          <Panel className="p-6 sm:p-8">
            <SectionHead code="O-03" eyebrow={t('eyebrow.sdg')} title={t('sdg.title')} to="/sdgs" linkLabel={t('action.details')} />
            <PanelState state={sdgs} empty={sdgRows.length === 0} t={t}>
              <ul className="space-y-3">
                {sdgRows.slice(0, 8).map(r => (
                  <li key={r.sdg}>
                    <div className="mb-1 flex items-center justify-between gap-3 text-[14px]">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[11px] font-bold text-white" style={{ backgroundColor: r.color }}>
                          {r.sdg}
                        </span>
                        <span className="truncate text-slate-700">{r.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-slate-500">
                        <span className="font-semibold text-slate-900">{fmt(r.count)}</span> · {r.percentage}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${(r.count / maxSdg) * 100}%`, backgroundColor: r.color }} />
                    </div>
                  </li>
                ))}
              </ul>
              {sdgRows.length > 8 && <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('sdg.more', { n: sdgRows.length - 8 })}</p>}
            </PanelState>
          </Panel>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* O-04 Peneliti teratas */}
          <Panel className="p-6 sm:p-8">
            <SectionHead code="O-04" eyebrow={t('eyebrow.researchers')} title={t('researchers.title')} to="/top-researchers" linkLabel={t('action.view_all')} />
            <PanelState state={people} empty={(people.data ?? []).length === 0} t={t}>
              <ol className="divide-y divide-slate-100">
                {(people.data ?? []).map((r, i) => (
                  <li key={r.orcid ?? i} className="flex items-center gap-4 py-3">
                    <span className="w-6 shrink-0 font-mono text-[13px] font-semibold text-slate-400">{String(i + 1).padStart(2, '0')}</span>
                    <div className="min-w-0 flex-1">
                      {r.orcid
                        ? <Link to={`/orcid/${r.orcid}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{r.name}</Link>
                        : <p className="truncate font-semibold text-slate-900">{r.name}</p>}
                      <p className="truncate text-[13px] text-slate-500">
                        {[r.affiliation, r.country].filter(Boolean).join(' · ')}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">
                        h {fmt(r.h_index)} · {t('researchers.citations')} {fmt(r.citations)}
                      </p>
                    </div>
                    <ScoreBar value={r.impact_score ?? 0} />
                  </li>
                ))}
              </ol>
              <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('researchers.note')}</p>
            </PanelState>
          </Panel>

          {/* O-05 Artikel berdampak tertinggi */}
          <Panel className="p-6 sm:p-8">
            <SectionHead code="O-05" eyebrow={t('eyebrow.articles')} title={t('articles.title')} to="/article-impact" linkLabel={t('action.view_all')} />
            <PanelState state={papers} empty={(papers.data ?? []).length === 0} t={t}>
              <ol className="divide-y divide-slate-100">
                {(papers.data ?? []).map((a, i) => (
                  <li key={a.doi ?? i} className="flex items-center gap-4 py-3">
                    <span className="w-6 shrink-0 font-mono text-[13px] font-semibold text-slate-400">{String(i + 1).padStart(2, '0')}</span>
                    <div className="min-w-0 flex-1">
                      {a.doi
                        ? <Link to={`/doi/${a.doi}`} className="line-clamp-2 font-semibold leading-snug text-slate-900 hover:text-indigo-700">{a.title}</Link>
                        : <p className="line-clamp-2 font-semibold leading-snug text-slate-900">{a.title}</p>}
                      <p className="mt-0.5 truncate text-[13px] text-slate-500">
                        {[a.journal, a.year].filter(Boolean).join(' · ')}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">
                        {t('articles.citations')} {fmt(a.citations)}
                      </p>
                    </div>
                    <ScoreBar value={a.total_impact ?? 0} />
                  </li>
                ))}
              </ol>
              <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('articles.note')}</p>
            </PanelState>
          </Panel>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-3">
          {/* O-06 Sebaran negara */}
          <Panel className="p-6 sm:p-8 lg:col-span-2">
            <SectionHead code="O-06" eyebrow={t('eyebrow.countries')} title={t('countries.title')} to="/researcher-distribution" linkLabel={t('action.view_map')} />
            <PanelState state={nations} empty={countries.length === 0} t={t}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead>
                    <tr className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">
                      <th className="pb-2 font-medium">{t('countries.country')}</th>
                      <th className="w-1/2 pb-2 font-medium">{t('countries.researchers')}</th>
                      <th className="pb-2 text-right font-medium">{t('countries.institutions')}</th>
                      <th className="pb-2 text-right font-medium">{t('countries.top_sdg')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {countries.map(c => (
                      <tr key={c.name}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{c.name}</td>
                        <td className="py-2.5 pr-4">
                          <div className="flex items-center gap-3">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400" style={{ width: `${((c.researchers ?? 0) / maxCountry) * 100}%` }} />
                            </div>
                            <span className="w-12 text-right font-mono text-[13px] font-semibold text-slate-900">{fmt(c.researchers)}</span>
                          </div>
                        </td>
                        <td className="py-2.5 text-right font-mono text-[13px] text-slate-700">{fmt(c.institutions)}</td>
                        <td className="py-2.5 text-right">
                          {c.top_sdg?.number
                            ? <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded px-1 text-[11px] font-bold text-white" style={{ backgroundColor: c.top_sdg.color }} title={c.top_sdg.name}>{c.top_sdg.number}</span>
                            : <span className="text-slate-400">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PanelState>
          </Panel>

          {/* NAV Jelajahi lebih dalam */}
          <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-500/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-indigo-600/25 blur-3xl" />
            <div className="relative">
              <p className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-cyan-300">NAV</span>
                {t('eyebrow.explore')}
              </p>
              <h2 className="text-xl font-semibold">{t('explore.title')}</h2>
              <ul className="mt-5 space-y-2">
                {EXPLORE.map(({ key, Icon, to }) => (
                  <li key={key}>
                    <Link to={to} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 transition-colors hover:border-cyan-400/40 hover:bg-white/10">
                      <Icon className="h-4 w-4 shrink-0 text-cyan-300" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold">{t(`explore.${key}.title`)}</span>
                        <span className="block text-[13px] text-slate-400">{t(`explore.${key}.desc`)}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-300" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
};

export default PlatformOverview;

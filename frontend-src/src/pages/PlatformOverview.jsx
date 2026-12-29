import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, BarChart3, BookOpen, Building2, FileText, Gauge, Globe2,
  Quote, Target, TrendingUp, Trophy, Users,
} from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import DataHero from '../components/layout/DataHero';
import { Lollipop, Reveal, Segmented, StackedColumns, Donut } from '../components/shared/Viz';
import { doiPath } from '../utils/doi';
import { countryName } from '../utils/countryName';
import RichText from '../components/shared/RichText';

/*
 * Ringkasan Platform (/platform-overview). Semua angka dari API:
 *   platform_stats.php        → ringkasan (summary)
 *   trends_analysis.php       → semua publikasi per tahun (yearly.pub_count, deltas)
 *   platform_stats.yearly     → publikasi terpetakan SDG per tahun (JOIN work_sdgs; bagian dari yang di atas)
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

/* ─── halaman ────────────────────────────────────────────────────────────── */

const PlatformOverview = () => {
  const { t, i18n } = useTranslation('platform_overview');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(locale) : '—');

  const stats   = useApi('/api/platform_stats.php', j => ({ summary: j.summary ?? {}, yearly: j.yearly ?? [], timestamp: j.timestamp }));
  const trends  = useApi('/api/trends_analysis.php?years=8', j => ({ yearly: j.data?.yearly ?? [], deltas: j.data?.deltas ?? {} }));
  const sdgs    = useApi('/api/sdg_distribution.php', j => j.data ?? []);
  const people  = useApi('/api/top_researchers.php?limit=5&sort=impact', j => j.data?.researchers ?? []);
  const papers  = useApi('/api/article_impact.php?limit=5&sort=impact', j => j.data?.articles ?? []);
  const nations = useApi('/api/researcher_distribution.php?groupBy=country', j =>
    [...(j.data ?? [])].sort((a, b) => (b.researchers ?? 0) - (a.researchers ?? 0)));

  const s = stats.data?.summary ?? {};

  /* Baris status hero: waktu dari timestamp respons platform_stats (waktu server menghitung). */
  const updatedAt = stats.data?.timestamp ? new Date(stats.data.timestamp) : null;
  const heroStatus = stats.loading
    ? { state: 'loading', label: t('status.loading') }
    : stats.failed
      ? { state: 'unavailable', label: t('status.unavailable') }
      : {
          state: 'live',
          label: t('status.live'),
          updated: updatedAt && !Number.isNaN(updatedAt.getTime())
            ? t('status.updated', { at: updatedAt.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })
            : null,
          source: t('status.source'),
        };

  /* Sparkline artikel: artikel terklasifikasi per tahun, tanpa tahun berjalan (belum lengkap). */
  const articleSeries = (stats.data?.yearly ?? []).filter(y => !y.partial).map(y => y.count ?? 0);
  const seriesYears = (stats.data?.yearly ?? []).filter(y => !y.partial).map(y => y.year);
  const heroKpis = KPI.map(({ key, Icon, to }) => ({
    key, Icon, to,
    label: t(`kpi.${key}`),
    value: stats.loading ? '…' : fmt(s[key]),
    ...(typeof s[key] === 'number' ? { raw: s[key], format: fmt } : {}),
    ...(key === 'articles' && articleSeries.length >= 2
      ? { series: articleSeries, seriesLabel: t('kpi.series', { from: seriesYears[0], to: seriesYears[seriesYears.length - 1] }) }
      : {}),
  }));

  const sdgSpectrum = (sdgs.data ?? []).length > 0 ? {
    title: t('spectrum.title'),
    items: [...sdgs.data].sort((a, b) => a.sdg - b.sdg).map(r => ({ key: r.sdg, label: `SDG ${r.sdg}`, value: r.count ?? 0, color: r.color })),
  } : null;

  /* ── O-01: publikasi per tahun = terpetakan SDG + belum terpetakan ─────────── */
  const [mode, setMode] = useState('pct');
  const growth = { loading: trends.loading || stats.loading, failed: trends.failed || stats.failed };
  const mappedByYear = useMemo(() => {
    const m = {};
    (stats.data?.yearly ?? []).forEach(y => { m[String(y.year)] = y.count ?? 0; });
    return m;
  }, [stats.data]);
  const yearly = trends.data?.yearly ?? [];
  const deltas = trends.data?.deltas ?? {};
  const cols = yearly.map(y => {
    const total = y.pub_count ?? 0;
    const mapped = Math.min(total, mappedByYear[String(y.year)] ?? 0);
    return { key: String(y.year), label: String(y.year), a: mapped, b: total - mapped, partial: !!y.partial };
  });
  const sumTotal = cols.reduce((a, c) => a + c.a + c.b, 0);
  const sumMapped = cols.reduce((a, c) => a + c.a, 0);
  const pct = (a, b) => (b > 0 ? `${(Math.round((a / b) * 1000) / 10).toLocaleString(locale)}%` : '—');
  const period = cols.length ? `${cols[0].label}–${cols[cols.length - 1].label}` : '';

  /* ── O-02: pangsa SDG ───────────────────────────────────────────────────── */
  const sdgItems = [...(sdgs.data ?? [])].sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .map(r => ({ key: r.sdg, label: `SDG ${r.sdg} · ${r.name}`, short: `SDG ${r.sdg}`, name: r.name, value: r.count ?? 0, color: r.color }));

  const countries = (nations.data ?? []).slice(0, 8);

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <DataHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        title={t('hero.title')}
        subtitle={t('hero.subtitle')}
        status={heroStatus}
        kpis={heroKpis}
        spectrum={sdgSpectrum}
      />

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-8 sm:px-6 lg:px-8">

        {/* O-01 Publikasi per tahun */}
        <Panel className="p-6 sm:p-8">
          <SectionHead code="O-01" eyebrow={t('eyebrow.growth')} title={t('growth.title')} to="/trends-analysis" linkLabel={t('action.details')} />
          <PanelState state={growth} empty={cols.length === 0} t={t}>
            <Reveal className="mb-8 grid gap-4 sm:grid-cols-3">
              {[
                { k: 'share', v: pct(sumMapped, sumTotal) },
                { k: 'mapped', v: fmt(sumMapped) },
                { k: 'total', v: fmt(sumTotal) },
              ].map((m, i) => (
                <div key={m.k} className="viz-fade rounded-xl border border-slate-200 bg-slate-50/60 px-5 py-4" style={{ '--viz-at': `${i * 90}ms` }}>
                  <p className="font-mono text-[28px] font-semibold leading-none tracking-tight text-slate-900">{m.v}</p>
                  <p className="mt-2 text-[14px] text-slate-500">{t(`growth.stat_${m.k}`, { period })}</p>
                </div>
              ))}
            </Reveal>

            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[12px] uppercase tracking-[0.08em] text-slate-600">
                <span className="flex items-center gap-2"><span className="h-3 w-3 bg-cyan-500" /> {t('growth.mapped')}</span>
                <span className="flex items-center gap-2"><span className="h-3 w-3 bg-slate-200" /> {t('growth.unmapped')}</span>
              </div>
              <Segmented label={t('growth.mode_label')} value={mode} onChange={setMode}
                options={[{ value: 'pct', label: t('growth.mode_pct') }, { value: 'total', label: t('growth.mode_total') }]} />
            </div>

            <StackedColumns
              cols={cols}
              mode={mode}
              height={300}
              colors={{ a: '#06b6d4', track: '#e2e8f0' }}
              hatchLabel={t('growth.partial')}
              renderTip={(c) => (
                <>
                  <p className="font-semibold text-white">{c.label}{c.partial ? ` · ${t('growth.partial_short')}` : ''}</p>
                  <p className="mt-0.5"><span className="text-cyan-300">{pct(c.a, c.a + c.b)}</span> {t('growth.tip_share')}</p>
                  <div className="mt-2 space-y-1 font-mono text-[12px]">
                    <p className="flex items-center justify-between gap-6"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-cyan-400" />{t('growth.mapped')}</span>{fmt(c.a)}</p>
                    <p className="flex items-center justify-between gap-6"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-500" />{t('growth.unmapped')}</span>{fmt(c.b)}</p>
                  </div>
                </>
              )}
            />
            <p className="mt-5 text-[14px] leading-relaxed text-slate-500">
              {t('growth.note')}
              {deltas.pub_count != null && ` ${t('growth.delta', { pct: `${deltas.pub_count > 0 ? '+' : ''}${deltas.pub_count}%`, from: deltas.from_year, to: deltas.to_year })}`}
            </p>
          </PanelState>
        </Panel>

        {/* O-02 Pangsa SDG */}
        <Panel className="p-6 sm:p-8">
          <SectionHead code="O-02" eyebrow={t('eyebrow.sdg')} title={t('sdg.title')} to="/sdgs" linkLabel={t('action.details')} />
          <PanelState state={sdgs} empty={sdgItems.length === 0} t={t}>
            <Donut
              items={sdgItems}
              formatValue={fmt}
              renderTip={(it, share) => (
                <>
                  <p className="font-semibold text-white">{it.short}</p>
                  <p className="text-slate-300">{it.name}</p>
                  <p className="mt-1"><span className="text-cyan-300">{pct(share, 1)}</span> · {t('sdg.tip', { n: fmt(it.value) })}</p>
                </>
              )}
            />
            <p className="mt-5 text-[14px] leading-relaxed text-slate-500">{t('sdg.note')}</p>
          </PanelState>
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* O-03 Peneliti dengan dampak tertinggi */}
          <Panel className="p-6 sm:p-8">
            <SectionHead code="O-03" eyebrow={t('eyebrow.researchers')} title={t('researchers.title')} to="/top-researchers" linkLabel={t('action.view_all')} />
            <PanelState state={people} empty={(people.data ?? []).length === 0} t={t}>
              <Lollipop
                max={100}
                color="#6366f1"
                rows={(people.data ?? []).map((r, i) => ({
                  key: r.orcid ?? i,
                  value: r.impact_score ?? 0,
                  display: Number(r.impact_score ?? 0).toFixed(1),
                  label: r.orcid ? <Link to={`/orcid/${r.orcid}`} className="hover:text-indigo-700">{r.name}</Link> : r.name,
                  sub: [r.affiliation, countryName(r.country)].filter(Boolean).join(' · '),
                  raw: r,
                }))}
                renderTip={(row) => (
                  <div className="space-y-1 font-mono text-[12px]">
                    <p className="flex justify-between gap-6"><span>h-index</span>{fmt(row.raw.h_index)}</p>
                    <p className="flex justify-between gap-6"><span>{t('researchers.citations')}</span>{fmt(row.raw.citations)}</p>
                    <p className="flex justify-between gap-6"><span>{t('researchers.publications')}</span>{fmt(row.raw.publications)}</p>
                  </div>
                )}
              />
              <p className="mt-6 text-[13px] text-slate-500">{t('researchers.note')}</p>
            </PanelState>
          </Panel>

          {/* O-04 Artikel dengan dampak tertinggi */}
          <Panel className="p-6 sm:p-8">
            <SectionHead code="O-04" eyebrow={t('eyebrow.articles')} title={t('articles.title')} to="/article-impact" linkLabel={t('action.view_all')} />
            <PanelState state={papers} empty={(papers.data ?? []).length === 0} t={t}>
              <Lollipop
                max={100}
                color="#06b6d4"
                rows={(papers.data ?? []).map((a, i) => ({
                  key: a.doi ?? i,
                  value: a.total_impact ?? 0,
                  display: Number(a.total_impact ?? 0).toFixed(1),
                  label: a.doi ? <Link to={doiPath(a.doi)} className="hover:text-indigo-700"><RichText text={a.title} /></Link> : <RichText text={a.title} />,
                  sub: [a.journal, a.year].filter(Boolean).join(' · '),
                  raw: a,
                }))}
                renderTip={(row) => (
                  <div className="space-y-1 font-mono text-[12px]">
                    <p className="flex justify-between gap-6"><span>{t('articles.citations')}</span>{fmt(row.raw.citations)}</p>
                    {row.raw.year && <p className="flex justify-between gap-6"><span>{t('articles.year')}</span>{row.raw.year}</p>}
                  </div>
                )}
              />
              <p className="mt-6 text-[13px] text-slate-500">{t('articles.note')}</p>
            </PanelState>
          </Panel>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-3">
          {/* O-05 Peneliti per negara */}
          <Panel className="p-6 sm:p-8 lg:col-span-2">
            <SectionHead code="O-05" eyebrow={t('eyebrow.countries')} title={t('countries.title')} to="/researcher-distribution" linkLabel={t('action.view_map')} />
            <PanelState state={nations} empty={countries.length === 0} t={t}>
              <Lollipop
                color="#6366f1"
                rows={countries.map(c => ({
                  key: c.name,
                  value: c.researchers ?? 0,
                  display: fmt(c.researchers),
                  label: c.name,
                  sub: [t('countries.inst', { n: fmt(c.institutions) }), c.top_sdg?.number ? `${t('countries.top_sdg')} ${c.top_sdg.number}` : null].filter(Boolean).join(' · '),
                  raw: c,
                }))}
                renderTip={(row) => (
                  <div className="space-y-1 font-mono text-[12px]">
                    <p className="flex justify-between gap-6"><span>{t('countries.researchers')}</span>{fmt(row.raw.researchers)}</p>
                    <p className="flex justify-between gap-6"><span>{t('countries.institutions')}</span>{fmt(row.raw.institutions)}</p>
                    {row.raw.top_sdg?.name && <p className="flex justify-between gap-6"><span>{t('countries.top_sdg')}</span>{row.raw.top_sdg.name}</p>}
                  </div>
                )}
              />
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
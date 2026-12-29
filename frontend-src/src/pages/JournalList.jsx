import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ArrowUpRight, BookOpen, Crosshair, LayoutGrid, List, Loader2, Orbit, Search, Trophy } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import JournalOrbit from '../components/journals/JournalOrbit';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, Donut, at } from '../components/shared/Viz';
import Pagination from '../components/shared/Pagination';
import usePaginationParams from '../hooks/usePaginationParams';
import useMediaQuery from '../hooks/useMediaQuery';
import { countryName } from '../utils/countryName';

/*
 * Data Jurnal (/journals). Data dari api/wrapper/journals.php:
 *   ?page&limit&sort&search&sdg → direktori berhalaman
 *   ?limit=200&sort=articles    → ringkasan untuk orbit hero, statistik, dan grafik
 *
 * URL detail = /journals/{ISSN} (id dari API = ISSN cetak, atau ISSN elektronik). Jurnal yang
 * ISSN-nya belum ada di database (id null) tidak ditautkan; ISSN dilengkapi dari Crossref
 * oleh src/Journal/IssnResolver.php (Admin → Cache & DB).
 */

const QUARTILE_TONE = {
  Q1: { tile: 'from-emerald-400 to-teal-600', text: 'text-emerald-700', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  Q2: { tile: 'from-cyan-400 to-sky-600', text: 'text-sky-700', chip: 'bg-sky-50 text-sky-700 ring-sky-200' },
  Q3: { tile: 'from-amber-300 to-orange-500', text: 'text-amber-700', chip: 'bg-amber-50 text-amber-700 ring-amber-200' },
  Q4: { tile: 'from-rose-400 to-pink-600', text: 'text-rose-700', chip: 'bg-rose-50 text-rose-700 ring-rose-200' },
  none: { tile: 'from-slate-600 to-slate-800', text: 'text-slate-500', chip: 'bg-slate-50 text-slate-500 ring-slate-200' },
};
const isQ = (q) => /^Q[1-4]$/.test(q ?? '');

const toJournal = (row) => ({
  id:        row.id || null,
  name:      row.name || '',
  issn:      row.issn || null,
  publisher: row.publisher || null,
  country:   row.country || null,
  // Kuartil Scopus berbasis subjek: kuartil terbaik jurnal + subjek dan tahunnya
  quartile:  isQ(row.quartile) ? row.quartile : null,
  quartileSubject: row.quartile_subject || null,
  quartileYear:    row.quartile_year || null,
  subjectCount:    Array.isArray(row.subject_quartiles) ? row.subject_quartiles.length : 0,
  sjr:       typeof row.sjr === 'number' ? row.sjr : null,
  citescore: typeof row.citescore === 'number' ? row.citescore : null,
  articles:  Number(row.total_articles ?? 0),
  sdgFocus:  Array.isArray(row.focus_sdgs) ? row.focus_sdgs : [],
});

/** Keterangan kuartil: Scopus menetapkan kuartil per subjek; yang tampil adalah yang terbaik. */
const quartileTitle = (j, t) => (j.quartile
  ? t('card.quartile_title', { q: j.quartile, subject: j.quartileSubject ?? '—', year: j.quartileYear ?? '—' })
  : undefined);

const SdgChip = ({ n }) => (
  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white"
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

/** Ubin sampul: warna menurut kuartil, isi = kuartil (atau ikon buku). */
const CoverTile = ({ quartile, title, className = 'h-14 w-11' }) => {
  const tone = QUARTILE_TONE[quartile ?? 'none'];
  return (
    <div title={title} className={`relative flex shrink-0 flex-col items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br ${tone.tile} text-white shadow-sm ${className}`}>
      <div className="pointer-events-none absolute inset-y-0 left-1 w-px bg-white/30" />
      {quartile
        ? <span className="font-mono text-[15px] font-bold leading-none">{quartile}</span>
        : <BookOpen className="h-4 w-4 opacity-80" />}
    </div>
  );
};

/** Nama jurnal: tautan /journals/{ISSN} bila ISSN ada, selain itu teks biasa. */
const JournalName = ({ j, className = '' }) => (j.id
  ? <Link to={`/journals/${j.id}`} className={`${className} hover:text-indigo-700`}>{j.name}</Link>
  : <span className={className}>{j.name}</span>);

const JournalCard = ({ j, t, fmt, fmt2, i, maxArticles }) => {
  const rel = maxArticles > 0 ? Math.round((j.articles / maxArticles) * 100) : 0;
  return (
    <article className="viz-fade group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
      style={at(Math.min(i, 12) * 45, 450)}>
      <div className="flex items-start gap-3">
        <CoverTile quartile={j.quartile} title={quartileTitle(j, t)} />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-[16px] font-semibold leading-snug text-slate-900">
            <JournalName j={j} />
          </h3>
          <p className="mt-1 truncate font-mono text-[12px] text-slate-500">
            {j.issn ? `ISSN ${j.issn}` : t('card.no_issn')}
          </p>
          <p className="truncate text-[13px] text-slate-500">{[j.publisher, countryName(j.country)].filter(Boolean).join(' · ') || t('card.publisher_unknown')}</p>
          {j.quartile && j.quartileSubject && (
            <p className="mt-1 truncate text-[12px] text-slate-500" title={quartileTitle(j, t)}>
              {t('card.best_quartile', { q: j.quartile, subject: j.quartileSubject })}
              {j.subjectCount > 1 ? ` ${t('card.more_subjects', { n: j.subjectCount - 1 })}` : ''}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex min-h-[24px] flex-wrap gap-1">
        {j.sdgFocus.length > 0
          ? j.sdgFocus.map((n) => <SdgChip key={n} n={n} />)
          : <span className="text-[12px] text-slate-400">{t('card.no_sdg')}</span>}
      </div>

      <div className="mt-3 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-inset ring-slate-100">
        <div className="grid grid-cols-3 divide-x divide-slate-200/70">
          {[
            { k: 'articles', v: fmt(j.articles) },
            { k: 'citescore', v: fmt2(j.citescore) },
            { k: 'sjr', v: fmt2(j.sjr) },
          ].map((m) => (
            <div key={m.k} className="px-2 py-2.5 text-center">
              <p className="font-mono text-[17px] font-semibold leading-none text-slate-900">{m.v}</p>
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${m.k}`)}</p>
            </div>
          ))}
        </div>
        <div className="h-1 bg-slate-200/60" title={t('card.rel_title', { pct: rel })}>
          <div className="viz-grow-x h-full bg-gradient-to-r from-indigo-500 to-cyan-400" style={{ width: `${rel}%`, ...at(250 + Math.min(i, 12) * 45, 800) }} />
        </div>
      </div>

      <div className="mt-4">
        {j.id ? (
          <Link to={`/journals/${j.id}`}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-indigo-700">
            {t('card.open')} <ArrowUpRight className="h-4 w-4" />
          </Link>
        ) : (
          <span title={t('card.no_issn_title')}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 py-2.5 text-[14px] font-medium text-slate-400">
            <Loader2 className="h-4 w-4" /> {t('card.no_issn')}
          </span>
        )}
      </div>
    </article>
  );
};

/**
 * Baris daftar. `wide` (≥1024 px, dari useMediaQuery) menentukan susunan yang dirender:
 * kolom sejajar di layar lebar, bertumpuk di layar sempit — hanya satu versi yang masuk DOM.
 */
const JournalRow = ({ j, t, fmt, fmt2, i, wide }) => (
  <li className={`viz-fade grid items-center gap-x-4 gap-y-2 py-3.5 ${wide ? 'grid-cols-[2.4fr_1fr_80px_80px_70px_auto]' : 'grid-cols-[1fr_auto]'}`}
    style={at(Math.min(i, 12) * 35, 400)}>
    <div className="flex min-w-0 items-center gap-3">
      <CoverTile quartile={j.quartile} title={quartileTitle(j, t)} className="h-11 w-9" />
      <div className="min-w-0">
        <JournalName j={j} className="block truncate font-semibold text-slate-900" />
        <p className="truncate text-[13px] text-slate-500">
          <span className="font-mono">{j.issn ?? t('card.no_issn')}</span>
          {j.publisher ? ` · ${j.publisher}` : ''}
        </p>
      </div>
    </div>
    {wide ? (
      <>
        <div className="flex min-w-0 flex-wrap gap-1">{j.sdgFocus.map((n) => <SdgChip key={n} n={n} />)}</div>
        {[{ k: 'articles', v: fmt(j.articles) }, { k: 'citescore', v: fmt2(j.citescore) }, { k: 'sjr', v: fmt2(j.sjr) }].map((m) => (
          <div key={m.k} className="text-right">
            <p className="font-mono text-[14px] font-semibold text-slate-900">{m.v}</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${m.k}`)}</p>
          </div>
        ))}
      </>
    ) : (
      <p className="col-span-2 pl-12 font-mono text-[12px] text-slate-500">
        {fmt(j.articles)} {t('card.articles').toLowerCase()} · CS {fmt2(j.citescore)} · SJR {fmt2(j.sjr)}
      </p>
    )}
    <div className={wide ? 'justify-self-end' : 'col-start-2 row-start-1 justify-self-end'}>
      {j.id ? (
        <Link to={`/journals/${j.id}`} aria-label={t('card.open')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-indigo-700">
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      ) : (
        <span title={t('card.no_issn_title')} className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-dashed border-slate-300 text-slate-400">
          <Loader2 className="h-4 w-4" />
        </span>
      )}
    </div>
  </li>
);

/* ─── halaman ────────────────────────────────────────────────────────────── */

const JournalList = () => {
  const { t, i18n } = useTranslation('journals');
  const navigate = useNavigate();
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const wide = useMediaQuery('(min-width: 1024px)');
  const dirRef = useRef(null);

  // Ringkasan (orbit, statistik, grafik)
  const [overview, setOverview] = useState([]);
  const [overviewTotal, setOverviewTotal] = useState(0);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewFailed, setOverviewFailed] = useState(false);

  // Direktori berhalaman
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('citescore');
  const [sdg, setSdg] = useState(0);
  const [view, setView] = useState('grid');
  const { page, pageSize, setPage, setPageSize, resetPage, clampPage } = usePaginationParams();
  const [journals, setJournals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/journals.php?page=1&limit=200&sort=articles&sdg=0')
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.status !== 'success') { setOverviewFailed(true); return; }
        setOverview((Array.isArray(d.data) ? d.data : []).map(toJournal));
        setOverviewTotal(d.total || 0);
      })
      .catch(() => alive && setOverviewFailed(true))
      .finally(() => alive && setOverviewLoading(false));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ page, limit: pageSize, sort: sortBy, search: searchQuery, sdg });
    fetch(`/api/journals.php?${params}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        if (cancelled) return;
        if (d.status !== 'success') throw new Error(d.message || 'Unexpected response');
        setJournals((Array.isArray(d.data) ? d.data : []).map(toJournal));
        setTotalPages(d.total_pages || 1);
        setTotalResults(d.total || 0);
        setFailed(false);
        clampPage(d.total_pages || 1);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[JournalList] fetch failed:', err);
        setJournals([]); setTotalPages(1); setTotalResults(0); setFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, pageSize, clampPage, sortBy, searchQuery, sdg]);

  // Lingkar orbit: kuartil Scopus bila ada di data; selain itu kuartil jumlah artikel.
  const hasQuartile = useMemo(() => overview.some((j) => j.quartile), [overview]);
  const orbitJournals = useMemo(() => {
    if (hasQuartile) {
      return overview.map((j) => ({ ...j, tier: j.quartile ? Number(j.quartile[1]) - 1 : 4, sdg: j.sdgFocus[0] }));
    }
    const n = overview.length;
    return [...overview].sort((a, b) => b.articles - a.articles)
      .map((j, idx) => ({ ...j, tier: Math.min(3, Math.floor((idx / Math.max(1, n)) * 4)), sdg: j.sdgFocus[0] }));
  }, [overview, hasQuartile]);
  const ringLabels = useMemo(() => (hasQuartile
    ? ['Q1', 'Q2', 'Q3', 'Q4', t('rings.none')]
    : [t('rings.a1'), t('rings.a2'), t('rings.a3'), t('rings.a4'), t('rings.none')]), [hasQuartile, t]);
  const ringCounts = useMemo(() => {
    const c = [0, 0, 0, 0, 0]; orbitJournals.forEach((j) => { c[j.tier] += 1; }); return c;
  }, [orbitJournals]);

  const sdgCounts = useMemo(() => {
    const m = {};
    overview.forEach((j) => { const n = j.sdgFocus[0]; if (n) m[n] = (m[n] ?? 0) + 1; });
    return Object.entries(m).map(([n, c]) => ({ n: Number(n), c })).sort((a, b) => b.c - a.c || a.n - b.n);
  }, [overview]);
  const sdgOptions = useMemo(() => {
    const m = {};
    overview.forEach((j) => j.sdgFocus.forEach((n) => { m[n] = (m[n] ?? 0) + 1; }));
    return Object.entries(m).map(([n, c]) => ({ n: Number(n), c })).sort((a, b) => a.n - b.n);
  }, [overview]);
  const topByArticles = useMemo(() => [...overview].sort((a, b) => b.articles - a.articles).slice(0, 8), [overview]);
  const maxArticles = topByArticles[0]?.articles ?? 0;

  const readout = [
    { k: 'journals', v: overviewTotal },
    { k: 'articles', v: overview.reduce((a, j) => a + j.articles, 0), partial: overviewTotal > overview.length },
    { k: 'with_issn', v: overview.filter((j) => j.id).length },
    { k: 'ranked', v: overview.filter((j) => j.quartile).length },
    { k: 'top_sdg', v: sdgCounts[0] ? `SDG ${sdgCounts[0].n}` : null, text: true },
  ];

  const scrollToDir = () => dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const hasActiveFilters = searchQuery.trim() !== '' || sdg > 0;
  const resetAll = () => { setSearchQuery(''); setSdg(0); resetPage(); };
  const openJournal = (j) => { if (j.id) navigate(`/journals/${j.id}`); };
  const orbitMeta = (j) => [j.quartile ?? null, j.issn ?? t('card.no_issn'), t('hero.meta_articles', { n: fmt(j.articles) })].filter(Boolean).join(' · ');

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: orbit jurnal ── */}
      <section className="relative overflow-hidden bg-[#050b1a] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(circle at 74% 48%, rgba(34,211,238,0.10), transparent 42%), radial-gradient(circle at 74% 48%, rgba(99,102,241,0.14), transparent 62%), linear-gradient(180deg, rgba(5,11,26,0) 60%, rgba(5,11,26,1) 100%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{ backgroundImage: 'radial-gradient(rgba(148,163,184,0.5) 1px, transparent 1px)', backgroundSize: '22px 22px', maskImage: 'linear-gradient(90deg, black, transparent 70%)', WebkitMaskImage: 'linear-gradient(90deg, black, transparent 70%)' }} />

        <div className="relative mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:px-8 lg:py-14">
          <div>
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-400/10 px-3 py-1 text-[13px] font-medium text-indigo-200">
              <Orbit className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>

            {/* Legenda lingkar: jumlah jurnal per lingkar */}
            <div className="mt-8 max-w-md rounded-xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-sm">
              <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">
                {hasQuartile ? t('hero.legend_ring') : t('hero.legend_ring_articles')}
              </p>
              <ul className="space-y-2">
                {ringLabels.map((label, r) => (ringCounts[r] > 0 ? (
                  <li key={label} className="flex items-center gap-3 text-[13px]">
                    <span className="w-28 shrink-0 whitespace-nowrap font-mono text-slate-300">{label}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <span className="block h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-400"
                        style={{ width: `${Math.round((ringCounts[r] / Math.max(1, orbitJournals.length)) * 100)}%` }} />
                    </span>
                    <span className="w-10 shrink-0 text-right font-mono text-slate-400">{ringCounts[r]}</span>
                  </li>
                ) : null))}
                {orbitJournals.length === 0 && <li className="text-[13px] text-slate-500">{overviewLoading ? t('hero.loading') : t('hero.empty')}</li>}
              </ul>
              <p className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3 text-[12px] text-slate-400">
                <Crosshair className="h-3.5 w-3.5 shrink-0 text-cyan-300" /> {t('hero.legend_click')}
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={scrollToDir}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-indigo-500/10 transition-colors hover:bg-cyan-50">
                <Search className="h-5 w-5" /> {t('hero.cta_browse')}
              </button>
              <Link to="/leaderboard"
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">
                <Trophy className="h-4 w-4" /> {t('hero.cta_leaderboard')} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[560px]">
            <div className="pointer-events-none absolute left-0 top-0 z-10 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              {overviewLoading ? t('hero.loading') : t('hero.orbit_label', { n: fmt(orbitJournals.length) })}
            </div>
            {!overviewLoading && orbitJournals.length > 0 && (
              <JournalOrbit journals={orbitJournals} ringLabels={ringLabels} onSelect={openJournal} renderMeta={orbitMeta}
                ariaLabel={t('hero.canvas_label')} className="h-full w-full" />
            )}
            {!overviewLoading && orbitJournals.length === 0 && (
              <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-slate-400">{overviewFailed ? t('empty.failed') : t('hero.empty')}</p>
            )}
          </div>
        </div>

        {/* Pembacaan katalog */}
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-5 lg:px-8">
            {readout.map((s, i) => (
              <div key={s.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {s.v === null || s.v === undefined || overviewLoading
                    ? '—'
                    : s.text ? s.v : <CountUp value={s.v} format={fmt} />}
                  {s.partial && <span className="ml-1 align-top text-[13px] text-slate-500">+</span>}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${s.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* J-01 Direktori jurnal */}
        <Panel className="p-6 sm:p-8">
          <div ref={dirRef} className="scroll-mt-24" />
          <div className="mb-6">
            <Eyebrow code="J-01">{t('eyebrow.directory')}</Eyebrow>
            <h2 className="text-2xl font-semibold text-slate-900">{t('directory.title')}</h2>
            <p className="mt-1 text-[15px] text-slate-500">{t('directory.lead')}</p>
          </div>

          <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); resetPage(); }}
                placeholder={t('filters.search_placeholder')}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-11 pr-4 text-[15px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
            </div>
            <select value={sdg} onChange={(e) => { setSdg(Number(e.target.value)); resetPage(); }} aria-label={t('filters.sdg_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              <option value={0}>{t('filters.sdg_all')}</option>
              {sdgOptions.map(({ n, c }) => <option key={n} value={n}>{`SDG ${n} · ${c}`}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => { setSortBy(e.target.value); resetPage(); }} aria-label={t('filters.sort_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              {['citescore', 'quartile', 'articles', 'name'].map((s) => <option key={s} value={s}>{t(`filters.sort.${s}`)}</option>)}
            </select>
          </div>

          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
              {t('directory.showing', { n: fmt(journals.length), total: fmt(totalResults) })}
            </p>
            {/* Pilihan tampilan: kartu (grid) atau daftar */}
            <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('directory.view_label')}>
              {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${
                    view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
                  <Icon className="h-4 w-4" /> {t(`directory.view_${v}`)}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-3 py-16 text-slate-500">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /> {t('directory.loading')}
            </div>
          ) : failed ? (
            <p className="rounded-xl border border-dashed border-rose-200 bg-rose-50/50 py-10 text-center text-rose-700">{t('empty.failed')}</p>
          ) : journals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
              <h3 className="text-lg font-semibold text-slate-900">{t(hasActiveFilters ? 'empty.no_match.title' : 'empty.no_data.title')}</h3>
              <p className="mx-auto mt-2 max-w-md text-[15px] text-slate-500">{t(hasActiveFilters ? 'empty.no_match.subtitle' : 'empty.no_data.subtitle')}</p>
              {hasActiveFilters && (
                <button type="button" onClick={resetAll}
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-indigo-700">
                  {t('empty.no_match.reset')}
                </button>
              )}
            </div>
          ) : view === 'grid' ? (
            <Reveal key={`grid-${page}`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {journals.map((j, i) => <JournalCard key={j.id ?? `${j.name}-${i}`} j={j} t={t} fmt={fmt} fmt2={fmt2} i={i} maxArticles={maxArticles} />)}
            </Reveal>
          ) : (
            <Reveal key={`list-${page}`} as="ul" className="divide-y divide-slate-100">
              {journals.map((j, i) => <JournalRow key={j.id ?? `${j.name}-${i}`} j={j} t={t} fmt={fmt} fmt2={fmt2} i={i} wide={wide} />)}
            </Reveal>
          )}

          {!loading && journals.length > 0 && (
            <Pagination className="mt-8" page={page} totalPages={totalPages} total={totalResults} pageSize={pageSize}
              onPageChange={setPage} onPageSizeChange={setPageSize} />
          )}
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* J-02 Sebaran SDG dominan */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="J-02">{t('eyebrow.composition')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('composition.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('composition.lead', { n: fmt(overview.length) })}</p>
            {sdgCounts.length === 0
              ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{overviewLoading ? t('directory.loading') : t('composition.empty')}</p>
              : (
                <Donut
                  items={sdgCounts.slice(0, 8).map(({ n, c }) => ({ key: n, label: `SDG ${n}`, value: c, color: SDG_COLORS[n] }))
                    .concat(sdgCounts.length > 8 ? [{ key: 'other', label: t('composition.other'), value: sdgCounts.slice(8).reduce((a, b) => a + b.c, 0), color: '#cbd5e1' }] : [])}
                  formatValue={fmt}
                  renderTip={(it, share) => <>{it.label} · {t('composition.tip', { n: fmt(it.value) })} · {Math.round(share * 100)}%</>}
                />
              )}
          </Panel>

          {/* J-03 Volume artikel */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="J-03">{t('eyebrow.top')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('top.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('top.lead')}</p>
            {topByArticles.length === 0
              ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{overviewLoading ? t('directory.loading') : t('composition.empty')}</p>
              : (
                <Lollipop
                  rows={topByArticles.map((j, idx) => ({
                    key: j.id ?? `top-${idx}`, value: j.articles, display: fmt(j.articles), color: SDG_COLORS[j.sdgFocus[0]],
                    label: <JournalName j={j} />,
                    sub: [j.issn ?? t('card.no_issn'), j.quartile].filter(Boolean).join(' · '),
                  }))}
                />
              )}
          </Panel>
        </div>
      </div>
    </main>
  );
};

export default JournalList;
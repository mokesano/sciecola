import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, FileText, Grid3x3, LayoutGrid, List, Quote, Search, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import SdgYearMatrix from '../components/articles/SdgYearMatrix';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, Segmented, StackedColumns, at } from '../components/shared/Viz';
import Pagination from '../components/shared/Pagination';
import usePaginationParams from '../hooks/usePaginationParams';
import useMediaQuery from '../hooks/useMediaQuery';
import { doiPath } from '../utils/doi';
import RichText from '../components/shared/RichText';

/*
 * Data Artikel (/articles). Data dari api/wrapper/articles.php:
 *   ?facets=1                               → ringkasan katalog (hero, saringan, grafik)
 *   ?page&limit&sort&search&sdg&year        → direktori berhalaman
 *
 * Alamat detail artikel = doiPath(doi) → /doi/10.xxxx/… (garis miring apa adanya, bukan %2F).
 */

const SdgChip = ({ n }) => (
  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white"
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

const Authors = ({ a }) => (
  <>
    {a.authors.slice(0, 3).map((p, k) => (
      <React.Fragment key={`${p.name}-${k}`}>
        {k > 0 && ', '}
        {p.orcid ? <Link to={`/orcid/${p.orcid}`} className="hover:text-indigo-700">{p.name}</Link> : p.name}
      </React.Fragment>
    ))}
    {a.authorsTotal > 3 && <span className="text-slate-400"> +{a.authorsTotal - 3}</span>}
  </>
);

const JournalRef = ({ a }) => {
  if (!a.journal) return null;
  return a.journalIssn
    ? <Link to={`/journals/${a.journalIssn}`} className="font-medium text-slate-700 hover:text-indigo-700">{a.journal}</Link>
    : <span className="font-medium text-slate-700">{a.journal}</span>;
};

const biblio = (a) => [a.volume && `Vol. ${a.volume}`, a.issue && `(${a.issue})`, a.pages && `pp. ${a.pages}`].filter(Boolean).join(' ');

const toArticle = (r) => ({
  doi: r.doi,
  title: r.title || '',
  authors: Array.isArray(r.authors) ? r.authors.map((p) => (typeof p === 'string' ? { name: p, orcid: null } : p)) : [],
  authorsTotal: r.authors_total ?? (Array.isArray(r.authors) ? r.authors.length : 0),
  journal: r.journal || null,
  journalIssn: r.journal_issn || null,
  year: r.year || null,
  citations: Number(r.citations ?? 0),
  type: r.type || null,
  volume: r.volume || null,
  issue: r.issue || null,
  pages: r.pages || null,
  sdgs: Array.isArray(r.sdgs) ? r.sdgs : [],
});

const ArticleCard = ({ a, t, fmt, i }) => (
  <article className="viz-fade group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
    style={at(Math.min(i, 12) * 45, 450)}>
    <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">
      <span>{[a.year, a.type && t(`types.${a.type}`, { defaultValue: a.type })].filter(Boolean).join(' · ') || '—'}</span>
      <span className="inline-flex items-center gap-1 text-[13px] font-semibold normal-case tracking-normal text-slate-900">
        <Quote className="h-3.5 w-3.5 text-slate-400" />{fmt(a.citations)}
      </span>
    </div>
    <h3 className="mt-2 line-clamp-3 text-[16px] font-semibold leading-snug text-slate-900">
      <Link to={doiPath(a.doi)} className="hover:text-indigo-700"><RichText text={a.title} /></Link>
    </h3>
    {a.authors.length > 0 && <p className="mt-2 line-clamp-2 text-[13px] text-slate-500"><Authors a={a} /></p>}
    <p className="mt-1 line-clamp-2 text-[13px] text-slate-500"><JournalRef a={a} />{a.journal && biblio(a) ? ` · ${biblio(a)}` : ''}</p>
    <div className="mt-auto flex items-center justify-between gap-2 pt-4">
      <div className="flex min-h-[24px] flex-wrap gap-1">
        {a.sdgs.length > 0 ? a.sdgs.map((n) => <SdgChip key={n} n={n} />) : <span className="text-[12px] text-slate-400">{t('card.no_sdg')}</span>}
      </div>
      <Link to={doiPath(a.doi)} aria-label={t('card.open')}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-indigo-700">
        <ArrowUpRight className="h-4 w-4" />
      </Link>
    </div>
  </article>
);

/** Baris daftar; `wide` dari useMediaQuery menentukan susunan yang dirender (satu versi di DOM). */
const ArticleRow = ({ a, t, fmt, i, wide }) => (
  <li className={`viz-fade grid items-center gap-x-4 gap-y-2 py-4 ${wide ? 'grid-cols-[56px_1fr_auto_80px_auto]' : 'grid-cols-[1fr_auto]'}`}
    style={at(Math.min(i, 12) * 35, 400)}>
    {wide && <span className="font-mono text-[13px] text-slate-400">{a.year ?? '—'}</span>}
    <div className="min-w-0">
      <Link to={doiPath(a.doi)} className="line-clamp-2 font-semibold leading-snug text-slate-900 hover:text-indigo-700"><RichText text={a.title} /></Link>
      <p className="mt-1 truncate text-[13px] text-slate-500">
        {!wide && a.year ? `${a.year} · ` : ''}{a.authors.length > 0 && <Authors a={a} />}{a.journal && <> · <JournalRef a={a} /></>}
      </p>
      {!wide && a.sdgs.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{a.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>}
    </div>
    {wide && <div className="flex flex-wrap justify-end gap-1">{a.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>}
    <div className="text-right">
      <p className="font-mono text-[15px] font-semibold text-slate-900">{fmt(a.citations)}</p>
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t('card.citations')}</p>
    </div>
    {wide && (
      <Link to={doiPath(a.doi)} aria-label={t('card.open')}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-700">
        <ArrowUpRight className="h-4 w-4" />
      </Link>
    )}
  </li>
);

/* ─── halaman ────────────────────────────────────────────────────────────── */

const ArticleList = () => {
  const { t, i18n } = useTranslation('articles');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const wide = useMediaQuery('(min-width: 1024px)');
  const dirRef = useRef(null);

  const [facets, setFacets] = useState(null);
  const [facetsFailed, setFacetsFailed] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sdg, setSdg] = useState(0);
  const [year, setYear] = useState(0);
  const [sortBy, setSortBy] = useState('recent');
  const [view, setView] = useState('list');
  const [trendMode, setTrendMode] = useState('total');
  const { page, pageSize, setPage, setPageSize, resetPage, clampPage } = usePaginationParams();
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/articles.php?facets=1')
      .then((r) => r.json())
      .then((d) => { if (alive) (d.status === 'success' ? setFacets(d) : setFacetsFailed(true)); })
      .catch(() => alive && setFacetsFailed(true));
    return () => { alive = false; };
  }, []);

  // Pencarian ditunda sebentar agar tidak memanggil API di setiap ketukan.
  useEffect(() => { const id = setTimeout(() => setDebounced(searchQuery.trim()), 300); return () => clearTimeout(id); }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ page, limit: pageSize, sort: sortBy, search: debounced, sdg, year });
    fetch(`/api/articles.php?${params}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        if (cancelled) return;
        if (d.status !== 'success') throw new Error(d.message || 'Unexpected response');
        setArticles((Array.isArray(d.data) ? d.data : []).map(toArticle));
        setTotalPages(d.total_pages || 1);
        setTotalResults(d.total || 0);
        setFailed(false);
        clampPage(d.total_pages || 1);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[ArticleList] fetch failed:', err);
        setArticles([]); setTotalPages(1); setTotalResults(0); setFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, pageSize, clampPage, sortBy, debounced, sdg, year]);

  const yearsAll = useMemo(() => (facets?.years ?? []).map((y) => y.year).sort((a, b) => b - a), [facets]);
  const matrixYears = useMemo(() => {
    const ys = (facets?.years ?? []).map((y) => y.year).sort((a, b) => a - b);
    return ys.slice(-(wide ? 12 : 8));
  }, [facets, wide]);
  const sdgTotals = useMemo(() => Object.fromEntries((facets?.sdgs ?? []).map((s) => [s.sdg, s.articles])), [facets]);
  const yearTotals = useMemo(() => Object.fromEntries((facets?.years ?? []).map((y) => [y.year, y.articles])), [facets]);
  const thisYear = new Date().getFullYear();
  const trend = useMemo(() => (facets?.years ?? []).slice(-12), [facets]);

  const readout = facets ? [
    { k: 'articles', v: facets.total },
    { k: 'with_sdg', v: facets.with_sdg, sub: facets.total > 0 ? `${Math.round((facets.with_sdg / facets.total) * 100)}%` : null },
    { k: 'citations', v: facets.citations },
    { k: 'journals', v: facets.journals },
    { k: 'authors', v: facets.authors },
  ] : ['articles', 'with_sdg', 'citations', 'journals', 'authors'].map((k) => ({ k, v: null }));

  const applyMatrix = ({ sdg: s, year: y }) => {
    setSdg(s ?? 0); setYear(y ?? 0); resetPage();
    dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const hasActiveFilters = debounced !== '' || sdg > 0 || year > 0;
  const resetAll = () => { setSearchQuery(''); setDebounced(''); setSdg(0); setYear(0); resetPage(); };

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: matriks SDG × tahun ── */}
      <section className="relative overflow-hidden bg-[#070a16] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 72% 40%, rgba(99,102,241,0.16), transparent 55%), radial-gradient(ellipse at 0% 100%, rgba(34,211,238,0.10), transparent 50%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-30"
          style={{ backgroundImage: 'linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px)', backgroundSize: '48px 48px', maskImage: 'radial-gradient(ellipse at 30% 40%, black, transparent 70%)', WebkitMaskImage: 'radial-gradient(ellipse at 30% 40%, black, transparent 70%)' }} />

        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:px-8 lg:py-14">
          <div>
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-400/10 px-3 py-1 text-[13px] font-medium text-indigo-200">
              <Grid3x3 className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>

            <form className="mt-8 flex max-w-xl items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-1.5 backdrop-blur-sm"
              onSubmit={(e) => { e.preventDefault(); setDebounced(searchQuery.trim()); resetPage(); dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
              <Search className="ml-3 h-5 w-5 shrink-0 text-slate-400" />
              <input type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); resetPage(); }}
                placeholder={t('filters.search_placeholder')}
                className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] text-white placeholder:text-slate-500 outline-none" />
              <button type="submit" className="shrink-0 rounded-xl bg-white px-5 py-2.5 text-[15px] font-semibold text-slate-900 hover:bg-cyan-50">{t('hero.search')}</button>
            </form>
            <p className="mt-3 text-[13px] text-slate-500">{t('hero.search_hint')}</p>
          </div>

          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('matrix.title')}</p>
              {matrixYears.length > 0 && <p className="font-mono text-[11px] text-slate-500">{matrixYears[0]}–{matrixYears[matrixYears.length - 1]}</p>}
            </div>
            {facets && matrixYears.length > 0 ? (
              <SdgYearMatrix matrix={facets.matrix ?? []} years={matrixYears} sdgTotals={sdgTotals} yearTotals={yearTotals}
                selected={sdg || year ? { sdg: sdg || undefined, year: year || undefined } : null} onSelect={applyMatrix} fmt={fmt}
                labels={{ aria: t('matrix.aria'), hint: t('matrix.hint'), cell: (n) => t('matrix.cell', { n }) }} />
            ) : (
              <p className="py-16 text-center text-slate-500">{facetsFailed ? t('empty.failed') : facets ? t('matrix.empty') : t('matrix.loading')}</p>
            )}
          </div>
        </div>

        {/* Pembacaan katalog */}
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-5 lg:px-8">
            {readout.map((s, i) => (
              <div key={s.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {s.v === null ? '—' : <CountUp value={s.v} format={fmt} />}
                  {s.sub && <span className="ml-2 text-[13px] text-cyan-300">{s.sub}</span>}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${s.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* A-01 Direktori artikel */}
        <Panel className="p-6 sm:p-8">
          <div ref={dirRef} className="scroll-mt-24" />
          <div className="mb-6">
            <Eyebrow code="A-01">{t('eyebrow.directory')}</Eyebrow>
            <h2 className="text-2xl font-semibold text-slate-900">{t('directory.title')}</h2>
            <p className="mt-1 text-[15px] text-slate-500">{t('directory.lead')}</p>
          </div>

          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); resetPage(); }}
                placeholder={t('filters.search_placeholder')}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-11 pr-4 text-[15px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
            </div>
            <select value={sdg} onChange={(e) => { setSdg(Number(e.target.value)); resetPage(); }} aria-label={t('filters.sdg_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              <option value={0}>{t('filters.sdg_all')}</option>
              {Array.from({ length: 17 }, (_, k) => k + 1).map((n) => (
                <option key={n} value={n}>{`SDG ${n}${sdgTotals[n] ? ` · ${fmt(sdgTotals[n])}` : ''}`}</option>
              ))}
            </select>
            <select value={year} onChange={(e) => { setYear(Number(e.target.value)); resetPage(); }} aria-label={t('filters.year_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              <option value={0}>{t('filters.year_all')}</option>
              {yearsAll.map((y) => <option key={y} value={y}>{`${y} · ${fmt(yearTotals[y])}`}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => { setSortBy(e.target.value); resetPage(); }} aria-label={t('filters.sort_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              {['recent', 'citations', 'title'].map((s) => <option key={s} value={s}>{t(`filters.sort.${s}`)}</option>)}
            </select>
          </div>

          {hasActiveFilters && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {sdg > 0 && (
                <button type="button" onClick={() => { setSdg(0); resetPage(); }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-1 pr-3 text-[13px] font-medium text-slate-700 hover:bg-slate-200">
                  <SdgChip n={sdg} /> SDG {sdg} <X className="h-3.5 w-3.5" />
                </button>
              )}
              {year > 0 && (
                <button type="button" onClick={() => { setYear(0); resetPage(); }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] font-medium text-slate-700 hover:bg-slate-200">
                  {year} <X className="h-3.5 w-3.5" />
                </button>
              )}
              {debounced && (
                <button type="button" onClick={() => { setSearchQuery(''); setDebounced(''); resetPage(); }}
                  className="inline-flex max-w-[260px] items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] font-medium text-slate-700 hover:bg-slate-200">
                  <span className="truncate">“{debounced}”</span> <X className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
              <button type="button" onClick={resetAll} className="text-[13px] font-medium text-indigo-600 hover:underline">{t('filters.reset_all')}</button>
            </div>
          )}

          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
              {t('directory.showing', { n: fmt(articles.length), total: fmt(totalResults) })}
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
          ) : articles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
              <FileText className="mx-auto mb-3 h-8 w-8 text-slate-300" />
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
              {articles.map((a, i) => <ArticleCard key={a.doi} a={a} t={t} fmt={fmt} i={i} />)}
            </Reveal>
          ) : (
            <Reveal key={`list-${page}`} as="ul" className="divide-y divide-slate-100">
              {articles.map((a, i) => <ArticleRow key={a.doi} a={a} t={t} fmt={fmt} i={i} wide={wide} />)}
            </Reveal>
          )}

          {!loading && articles.length > 0 && (
            <Pagination className="mt-8" page={page} totalPages={totalPages} total={totalResults} pageSize={pageSize}
              onPageChange={setPage} onPageSizeChange={setPageSize} />
          )}
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
          {/* A-02 Artikel per tahun */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-02">{t('eyebrow.trend')}</Eyebrow>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">{t('trend.title')}</h2>
                <p className="mt-1 text-[14px] text-slate-500">{t('trend.lead')}</p>
              </div>
              <Segmented label={t('trend.mode_label')} value={trendMode} onChange={setTrendMode}
                options={[{ value: 'total', label: t('trend.total') }, { value: 'pct', label: t('trend.pct') }]} />
            </div>
            {trend.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{facets ? t('trend.empty') : t('matrix.loading')}</p>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap gap-5 text-[13px] text-slate-600">
                  <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-[3px] bg-indigo-500" />{t('trend.legend_sdg')}</span>
                  <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-[3px] bg-slate-200" />{t('trend.legend_other')}</span>
                </div>
                <StackedColumns mode={trendMode} height={260} colors={{ a: '#6366f1', track: '#e2e8f0' }} hatchLabel={t('trend.partial')}
                  cols={trend.map((r) => ({ key: r.year, label: trend.length > 10 ? `'${String(r.year).slice(2)}` : String(r.year), a: r.with_sdg, b: Math.max(0, r.articles - r.with_sdg), partial: r.year === thisYear, row: r }))}
                  renderTip={(c) => (
                    <>
                      <p className="font-mono text-[12px] text-slate-400">{c.row.year}</p>
                      <p className="mt-1"><span className="font-semibold text-white">{fmt(c.row.articles)}</span> {t('trend.tip_articles')}</p>
                      <p><span className="font-semibold text-indigo-300">{fmt(c.row.with_sdg)}</span> {t('trend.tip_sdg')}{c.row.articles > 0 ? ` (${Math.round((c.row.with_sdg / c.row.articles) * 100)}%)` : ''}</p>
                      <p><span className="font-semibold text-white">{fmt(c.row.citations)}</span> {t('trend.tip_citations')}</p>
                    </>
                  )} />
              </>
            )}
          </Panel>

          {/* A-03 Artikel per SDG */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-03">{t('eyebrow.sdg')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('sdg.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('sdg.lead')}</p>
            {(facets?.sdgs ?? []).length === 0
              ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{facets ? t('trend.empty') : t('matrix.loading')}</p>
              : (
                <Lollipop
                  max={facets.total || undefined}
                  rows={[...facets.sdgs].sort((x, y) => y.articles - x.articles).slice(0, 10).map((s) => ({
                    key: s.sdg, value: s.articles, color: SDG_COLORS[s.sdg],
                    display: `${fmt(s.articles)} · ${facets.total ? Math.round((s.articles / facets.total) * 1000) / 10 : 0}%`,
                    label: (
                      <button type="button" onClick={() => applyMatrix({ sdg: s.sdg })} className="max-w-full truncate text-left hover:text-indigo-700">
                        SDG {s.sdg} <span className="font-normal text-slate-500">· {t(`sdg_names.${s.sdg}`)}</span>
                      </button>
                    ),
                  }))}
                />
              )}
          </Panel>
        </div>
      </div>
    </main>
  );
};

export default ArticleList;
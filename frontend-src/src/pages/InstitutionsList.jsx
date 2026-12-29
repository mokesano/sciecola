import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Building2, LayoutGrid, List, MapPin, Search, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import InstitutionTreemap from '../components/institutions/InstitutionTreemap';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, Segmented, at } from '../components/shared/Viz';
import Pagination from '../components/shared/Pagination';
import usePaginationParams from '../hooks/usePaginationParams';
import useMediaQuery from '../hooks/useMediaQuery';
import { countryName } from '../utils/countryName';

/*
 * Data Institusi (/institutions). Data dari api/wrapper/institutions.php:
 *   ?facets=1                                   → ringkasan (hero treemap, negara, jenis)
 *   ?page&limit&sort&search&country&type         → direktori berhalaman
 *
 * id institusi = kode publik 11 digit (mis. /institutions/48213097561), bukan id urut.
 * Angka peneliti/publikasi/sitasi/SDG dihitung dari data Sciecola (peneliti berafiliasi).
 */

const SdgChip = ({ n }) => (
  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white"
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

/** Monogram bila institusi tidak punya logo. */
const Mark = ({ inst, className = 'h-12 w-12 text-[13px]' }) => {
  const [broken, setBroken] = useState(false);
  if (inst.logo && !broken) {
    return <img src={inst.logo} alt="" onError={() => setBroken(true)} className={`${className} shrink-0 rounded-xl bg-white object-contain p-1 ring-1 ring-slate-200`} />;
  }
  const txt = (inst.acronym || inst.name.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join('') || inst.name).slice(0, 5).toUpperCase();
  return (
    <span className={`${className} inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-indigo-900 font-mono font-bold tracking-tight text-white`}>{txt}</span>
  );
};

const place = (i) => [i.city, countryName(i.country)].filter(Boolean).join(', ');

const InstitutionCard = ({ inst, t, fmt, fmt2, i, maxPubs }) => {
  const rel = maxPubs > 0 ? Math.round((inst.publications / maxPubs) * 100) : 0;
  return (
    <article className="viz-fade flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
      style={at(Math.min(i, 12) * 45, 450)}>
      <div className="flex items-start gap-3">
        <Mark inst={inst} />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-[16px] font-semibold leading-snug text-slate-900">
            <Link to={`/institutions/${inst.id}`} className="hover:text-indigo-700">{inst.name}</Link>
          </h3>
          <p className="mt-1 flex items-center gap-1 truncate text-[13px] text-slate-500">
            {place(inst) ? <><MapPin className="h-3.5 w-3.5 shrink-0" />{place(inst)}</> : t('card.no_place')}
          </p>
        </div>
      </div>
      <div className="mt-4 flex min-h-[24px] flex-wrap gap-1">
        {inst.sdgs.length > 0 ? inst.sdgs.map((s) => <SdgChip key={s.sdg} n={s.sdg} />) : <span className="text-[12px] text-slate-400">{t('card.no_sdg')}</span>}
        {inst.sdgCount > inst.sdgs.length && <span className="self-center font-mono text-[11px] text-slate-400">+{inst.sdgCount - inst.sdgs.length}</span>}
      </div>
      <div className="mt-3 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-inset ring-slate-100">
        <div className="grid grid-cols-3 divide-x divide-slate-200/70">
          {[{ k: 'researchers', v: fmt(inst.researchers) }, { k: 'publications', v: fmt(inst.publications) }, { k: 'citations', v: fmt(inst.citations) }].map((m) => (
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
      <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-slate-400">
        <span>{inst.cpp != null ? t('card.cpp', { v: fmt2(inst.cpp) }) : '—'}</span>
        <span>{inst.lastYear ? t('card.last_year', { y: inst.lastYear }) : ''}</span>
      </div>
      <Link to={`/institutions/${inst.id}`}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-indigo-700">
        {t('card.open')} <ArrowUpRight className="h-4 w-4" />
      </Link>
    </article>
  );
};

/** Baris daftar; `wide` dari useMediaQuery menentukan susunan yang dirender (satu versi di DOM). */
const InstitutionRow = ({ inst, t, fmt, i, wide }) => (
  <li className={`viz-fade grid items-center gap-x-4 gap-y-2 py-3.5 ${wide ? 'grid-cols-[2.4fr_1fr_80px_80px_80px_auto]' : 'grid-cols-[1fr_auto]'}`}
    style={at(Math.min(i, 12) * 35, 400)}>
    <div className="flex min-w-0 items-center gap-3">
      <Mark inst={inst} className="h-10 w-10 text-[11px]" />
      <div className="min-w-0">
        <Link to={`/institutions/${inst.id}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{inst.name}</Link>
        <p className="truncate text-[13px] text-slate-500">{place(inst) || t('card.no_place')}</p>
      </div>
    </div>
    {wide ? (
      <>
        <div className="flex min-w-0 flex-wrap gap-1">{inst.sdgs.map((s) => <SdgChip key={s.sdg} n={s.sdg} />)}</div>
        {[{ k: 'researchers', v: inst.researchers }, { k: 'publications', v: inst.publications }, { k: 'citations', v: inst.citations }].map((m) => (
          <div key={m.k} className="text-right">
            <p className="font-mono text-[14px] font-semibold text-slate-900">{fmt(m.v)}</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${m.k}`)}</p>
          </div>
        ))}
      </>
    ) : (
      <p className="col-span-2 pl-[52px] font-mono text-[12px] text-slate-500">
        {fmt(inst.researchers)} {t('card.researchers').toLowerCase()} · {fmt(inst.publications)} {t('card.publications').toLowerCase()} · {fmt(inst.citations)} {t('card.citations').toLowerCase()}
      </p>
    )}
    <div className={wide ? 'justify-self-end' : 'col-start-2 row-start-1 justify-self-end'}>
      <Link to={`/institutions/${inst.id}`} aria-label={t('card.open')}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-indigo-700">
        <ArrowUpRight className="h-4 w-4" />
      </Link>
    </div>
  </li>
);

const toInst = (r) => ({
  id: r.id, name: r.name || '', acronym: r.acronym || null, country: r.country || null, city: r.city || null,
  type: r.type || null, logo: r.logo || null, researchers: Number(r.researchers ?? 0), publications: Number(r.publications ?? 0),
  citations: Number(r.citations ?? 0), cpp: r.cpp ?? null, lastYear: r.lastYear ?? null, sdgCount: r.sdgCount ?? 0,
  sdgs: Array.isArray(r.sdgs) ? r.sdgs : [],
});

/* ─── halaman ────────────────────────────────────────────────────────────── */

const InstitutionsList = () => {
  const { t, i18n } = useTranslation('institutions');
  const navigate = useNavigate();
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const wide = useMediaQuery('(min-width: 1024px)');
  const dirRef = useRef(null);

  const [facets, setFacets] = useState(null);
  const [facetsFailed, setFacetsFailed] = useState(false);
  const [metric, setMetric] = useState('publications');

  const [searchQuery, setSearchQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [country, setCountry] = useState('');
  const [type, setType] = useState('');
  const [sortBy, setSortBy] = useState('publications');
  const [view, setView] = useState('grid');
  const { page, pageSize, setPage, setPageSize, resetPage, clampPage } = usePaginationParams();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/institutions.php?facets=1')
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.status !== 'success') { setFacetsFailed(true); return; }
        setFacets(d);
        if (!d.top?.some((x) => x.publications > 0)) setMetric('researchers');
      })
      .catch(() => alive && setFacetsFailed(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => { const id = setTimeout(() => setDebounced(searchQuery.trim()), 300); return () => clearTimeout(id); }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ page, limit: pageSize, sort: sortBy, search: debounced, country, type });
    fetch(`/api/institutions.php?${params}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        if (cancelled) return;
        if (d.status !== 'success') throw new Error(d.message || 'Unexpected response');
        setItems((Array.isArray(d.institutions) ? d.institutions : []).map(toInst));
        setTotalPages(d.total_pages || 1);
        setTotalResults(d.total || 0);
        setFailed(false);
        clampPage(d.total_pages || 1);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[InstitutionsList] fetch failed:', err);
        setItems([]); setTotalPages(1); setTotalResults(0); setFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, pageSize, clampPage, sortBy, debounced, country, type]);

  const countries = facets?.countries ?? [];
  const maxPubs = Math.max(0, ...(facets?.top ?? []).map((x) => x.publications));
  const readout = facets ? [
    { k: 'institutions', v: facets.institutions },
    { k: 'active', v: facets.active, sub: facets.institutions ? `${Math.round((facets.active / facets.institutions) * 100)}%` : null },
    { k: 'researchers', v: facets.researchers },
    { k: 'publications', v: facets.publications },
    { k: 'countries', v: countries.length },
  ] : ['institutions', 'active', 'researchers', 'publications', 'countries'].map((k) => ({ k, v: null }));

  const hasActiveFilters = debounced !== '' || country !== '' || type !== '';
  const resetAll = () => { setSearchQuery(''); setDebounced(''); setCountry(''); setType(''); resetPage(); };
  const pickCountry = (c) => { setCountry(c); resetPage(); dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: peta petak negara → institusi ── */}
      <section className="relative overflow-hidden bg-[#061016] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 75% 30%, rgba(16,185,129,0.13), transparent 55%), radial-gradient(ellipse at 10% 90%, rgba(99,102,241,0.14), transparent 55%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-30"
          style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgba(148,163,184,0.07) 0 1px, transparent 1px 64px), repeating-linear-gradient(0deg, rgba(148,163,184,0.07) 0 1px, transparent 1px 64px)', maskImage: 'linear-gradient(180deg, black, transparent 85%)', WebkitMaskImage: 'linear-gradient(180deg, black, transparent 85%)' }} />

        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-8 lg:py-14">
          <div>
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-emerald-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[13px] font-medium text-emerald-200">
              <Building2 className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>

            {countries.length > 0 && (
              <div className="mt-8">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{t('hero.countries')}</p>
                <div className="flex flex-wrap gap-2">
                  {countries.slice(0, 8).map((c) => (
                    <button key={c.country} type="button" onClick={() => pickCountry(c.country)}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[13px] text-slate-200 transition-colors hover:border-emerald-300/40 hover:text-white">
                      {countryName(c.country)} <span className="font-mono text-[11px] text-slate-400">{fmt(c.institutions)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('treemap.title')}</p>
              <div className="[&_button]:text-[13px]">
                <Segmented label={t('treemap.metric_label')} value={metric} onChange={setMetric}
                  options={[{ value: 'publications', label: t('treemap.publications') }, { value: 'researchers', label: t('treemap.researchers') }]} />
              </div>
            </div>
            {facets ? (
              <InstitutionTreemap items={facets.top ?? []} metric={metric} fmt={fmt} height={wide ? 400 : 300}
                onSelect={(c) => navigate(`/institutions/${c.id}`)}
                labels={{
                  aria: t('treemap.aria'), hint: t('treemap.hint'), empty: t('treemap.empty'), unknown_country: t('treemap.unknown_country'),
                  readout: (c) => t('treemap.readout', { p: fmt(c.publications), r: fmt(c.researchers) }),
                }} />
            ) : (
              <p className="py-24 text-center text-slate-500">{facetsFailed ? t('empty.failed') : t('treemap.loading')}</p>
            )}
          </div>
        </div>

        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-5 lg:px-8">
            {readout.map((s, i) => (
              <div key={s.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {s.v === null ? '—' : <CountUp value={s.v} format={fmt} />}
                  {s.sub && <span className="ml-2 text-[13px] text-emerald-300">{s.sub}</span>}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${s.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* N-01 Direktori institusi */}
        <Panel className="p-6 sm:p-8">
          <div ref={dirRef} className="scroll-mt-24" />
          <div className="mb-6">
            <Eyebrow code="N-01">{t('eyebrow.directory')}</Eyebrow>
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
            <select value={country} onChange={(e) => { setCountry(e.target.value); resetPage(); }} aria-label={t('filters.country_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              <option value="">{t('filters.country_all')}</option>
              {countries.map((c) => <option key={c.country} value={c.country}>{`${countryName(c.country)} · ${fmt(c.institutions)}`}</option>)}
            </select>
            {(facets?.types ?? []).length > 0 && (
              <select value={type} onChange={(e) => { setType(e.target.value); resetPage(); }} aria-label={t('filters.type_label')}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
                <option value="">{t('filters.type_all')}</option>
                {facets.types.map((x) => <option key={x.type} value={x.type}>{`${t(`types.${x.type}`, { defaultValue: x.type })} · ${fmt(x.institutions)}`}</option>)}
              </select>
            )}
            <select value={sortBy} onChange={(e) => { setSortBy(e.target.value); resetPage(); }} aria-label={t('filters.sort_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              {['publications', 'citations', 'researchers', 'name'].map((s) => <option key={s} value={s}>{t(`filters.sort.${s}`)}</option>)}
            </select>
          </div>

          {hasActiveFilters && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {country && (
                <button type="button" onClick={() => { setCountry(''); resetPage(); }} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] font-medium text-slate-700 hover:bg-slate-200">
                  <MapPin className="h-3.5 w-3.5" /> {countryName(country)} <X className="h-3.5 w-3.5" />
                </button>
              )}
              {type && (
                <button type="button" onClick={() => { setType(''); resetPage(); }} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] font-medium text-slate-700 hover:bg-slate-200">
                  {t(`types.${type}`, { defaultValue: type })} <X className="h-3.5 w-3.5" />
                </button>
              )}
              {debounced && (
                <button type="button" onClick={() => { setSearchQuery(''); setDebounced(''); resetPage(); }} className="inline-flex max-w-[260px] items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] font-medium text-slate-700 hover:bg-slate-200">
                  <span className="truncate">“{debounced}”</span> <X className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
              <button type="button" onClick={resetAll} className="text-[13px] font-medium text-indigo-600 hover:underline">{t('filters.reset_all')}</button>
            </div>
          )}

          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('directory.showing', { n: fmt(items.length), total: fmt(totalResults) })}</p>
            {/* Pilihan tampilan: kartu (grid) atau daftar */}
            <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('directory.view_label')}>
              {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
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
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
              <h3 className="text-lg font-semibold text-slate-900">{t(hasActiveFilters ? 'empty.no_match.title' : 'empty.no_data.title')}</h3>
              <p className="mx-auto mt-2 max-w-md text-[15px] text-slate-500">{t(hasActiveFilters ? 'empty.no_match.subtitle' : 'empty.no_data.subtitle')}</p>
              {hasActiveFilters && (
                <button type="button" onClick={resetAll} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-indigo-700">{t('empty.no_match.reset')}</button>
              )}
            </div>
          ) : view === 'grid' ? (
            <Reveal key={`grid-${page}`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((x, i) => <InstitutionCard key={x.id} inst={x} t={t} fmt={fmt} fmt2={fmt2} i={i} maxPubs={maxPubs} />)}
            </Reveal>
          ) : (
            <Reveal key={`list-${page}`} as="ul" className="divide-y divide-slate-100">
              {items.map((x, i) => <InstitutionRow key={x.id} inst={x} t={t} fmt={fmt} i={i} wide={wide} />)}
            </Reveal>
          )}

          {!loading && items.length > 0 && (
            <Pagination className="mt-8" page={page} totalPages={totalPages} total={totalResults} pageSize={pageSize}
              onPageChange={setPage} onPageSizeChange={setPageSize} />
          )}
        </Panel>

        {/* N-02 Negara */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="N-02">{t('eyebrow.countries')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('countries.title')}</h2>
          <p className="mb-6 text-[14px] text-slate-500">{t('countries.lead')}</p>
          {countries.length === 0
            ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{facets ? t('countries.empty') : t('treemap.loading')}</p>
            : (
              <Lollipop color="#10b981"
                rows={[...countries].sort((a, b) => b.publications - a.publications || b.institutions - a.institutions).slice(0, 10).map((c) => ({
                  key: c.country, value: c.publications, display: fmt(c.publications),
                  label: (
                    <button type="button" onClick={() => pickCountry(c.country)} className="max-w-full truncate text-left hover:text-indigo-700">
                      {countryName(c.country)} <span className="font-normal text-slate-500">· {t('countries.meta', { i: fmt(c.institutions), r: fmt(c.researchers) })}</span>
                    </button>
                  ),
                }))} />
            )}
        </Panel>
      </div>
    </main>
  );
};

export default InstitutionsList;
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HirschValue } from '../components/researchers/HirschDrawer';
import { ArrowUpRight, Building2, LayoutGrid, List, Search, UserRound, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import ResearcherConstellation from '../components/researchers/ResearcherConstellation';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import VerifiedBadge from '../components/researchers/VerifiedBadge';
import { CountUp, Lollipop, Reveal, at } from '../components/shared/Viz';
import Pagination from '../components/shared/Pagination';
import usePaginationParams from '../hooks/usePaginationParams';
import useMediaQuery from '../hooks/useMediaQuery';
import { countryName } from '../utils/countryName';

/*
 * Direktori peneliti (/researchers). Data dari api/wrapper/researchers.php:
 *   ?facets=1                                                → hero (konstelasi), negara, SDG, sebaran h-index
 *   ?page&limit&sort&search&country&sdg&kind&active          → direktori berhalaman
 *
 * Setiap peneliti punya sangiaid (angka acak unik 8–11 digit). Peneliti ber-ORCID dibuka di
 * /orcid/{orcid}; akun terdaftar yang belum menautkan ORCID dibuka di /sangiaid/{sangiaid}.
 * Metrik dihitung dari publikasi tercatat di Sciecola (satu DOI dihitung sekali per peneliti).
 */

export const researcherUrl = (r) => (r.orcid ? `/orcid/${r.orcid}` : `/sangiaid/${r.id}`);

const SdgChip = ({ n }) => (
  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white"
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

const initials = (name) => (name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

const Avatar = ({ r, className = 'h-12 w-12 text-[14px]' }) => (
  <span className={`${className} inline-flex shrink-0 items-center justify-center rounded-full font-mono font-bold text-white ${
    r.kind === 'account' ? 'bg-gradient-to-br from-slate-500 to-slate-700' : 'bg-gradient-to-br from-violet-500 to-indigo-700'}`}>
    {r.name ? initials(r.name) : <UserRound className="h-1/2 w-1/2" />}
  </span>
);

/** Baris ID: ORCID (atau keterangan tanpa ORCID) + sangiaid. */
const Ids = ({ r, t }) => (
  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-400">
    {r.orcid
      ? <span className="inline-flex items-center gap-1"><span className="rounded bg-lime-600 px-1 text-[9px] font-bold text-white">iD</span>{r.orcid}</span>
      : <span className="rounded bg-slate-100 px-1.5 text-slate-500">{t('card.no_orcid')}</span>}
    <span title={t('card.sangiaid_title')}>SID {r.id}</span>
  </p>
);

const Affil = ({ r, t, className = '' }) => (
  <p className={`flex min-w-0 items-center gap-1 text-[13px] text-slate-500 ${className}`}>
    <Building2 className="h-3.5 w-3.5 shrink-0" />
    {r.institution
      ? (r.institution.code
        ? <Link to={`/institutions/${r.institution.code}`} className="truncate hover:text-indigo-700">{r.institution.name}</Link>
        : <span className="truncate">{r.institution.name}</span>)
      : <span className="truncate">{r.kind === 'account' ? t('card.account_member', { d: r.memberSince ?? '—' }) : t('card.no_affil')}</span>}
  </p>
);

const ResearcherCard = ({ r, t, fmt, fmt2, i, maxH }) => {
  const rel = maxH > 0 ? Math.round((r.hIndex / maxH) * 100) : 0;
  const years = r.firstYear && r.lastYear ? (r.firstYear === r.lastYear ? `${r.firstYear}` : `${r.firstYear}–${r.lastYear}`) : null;
  return (
    <article className="viz-fade flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
      style={at(Math.min(i, 12) * 45, 450)}>
      <div className="flex items-start gap-3">
        <Avatar r={r} />
        <div className="min-w-0 flex-1">
          <h3 className="flex min-w-0 items-center gap-1.5 text-[16px] font-semibold leading-snug text-slate-900">
            <Link to={researcherUrl(r)} className="truncate hover:text-indigo-700">{r.name ?? t('card.unnamed')}</Link>
            <VerifiedBadge verified={r.verified} title={t('card.verified')} />
          </h3>
          <Ids r={r} t={t} />
        </div>
      </div>
      <Affil r={r} t={t} className="mt-3" />
      <div className="mt-3 flex min-h-[24px] flex-wrap gap-1">
        {r.sdgs.length > 0 ? r.sdgs.map((s) => <SdgChip key={s.sdg} n={s.sdg} />)
          : <span className="text-[12px] text-slate-400">{r.kind === 'account' ? t('card.no_orcid_pubs') : t('card.no_sdg')}</span>}
        {r.sdgCount > r.sdgs.length && <span className="self-center font-mono text-[11px] text-slate-400">+{r.sdgCount - r.sdgs.length}</span>}
      </div>
      <div className="mt-3 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-inset ring-slate-100">
        <div className="grid grid-cols-3 divide-x divide-slate-200/70">
          {[{ k: 'hindex', v: <HirschValue orcid={r.orcid} name={r.name} shown={r.hIndex}>{fmt(r.hIndex)}</HirschValue> }, { k: 'publications', v: fmt(r.publications) }, { k: 'citations', v: fmt(r.citations) }].map((m) => (
            <div key={m.k} className="px-2 py-2.5 text-center">
              <p className="font-mono text-[17px] font-semibold leading-none text-slate-900">{m.v}</p>
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${m.k}`)}</p>
            </div>
          ))}
        </div>
        <div className="h-1 bg-slate-200/60" title={t('card.rel_title', { pct: rel })}>
          <div className="viz-grow-x h-full bg-gradient-to-r from-violet-500 to-cyan-400" style={{ width: `${rel}%`, ...at(250 + Math.min(i, 12) * 45, 800) }} />
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-slate-400">
        <span>{r.cpp != null ? t('card.cpp', { v: fmt2(r.cpp) }) : '—'}</span>
        <span>{years ? t('card.years', { y: years }) : ''}</span>
      </div>
      <Link to={researcherUrl(r)}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-indigo-700">
        {t('card.open')} <ArrowUpRight className="h-4 w-4" />
      </Link>
    </article>
  );
};

/** Baris daftar; `wide` dari useMediaQuery menentukan susunan yang dirender. */
const ResearcherRow = ({ r, t, fmt, i, rank, wide }) => (
  <li className={`viz-fade grid items-center gap-x-4 gap-y-2 py-3.5 ${wide ? 'grid-cols-[32px_2.2fr_1.4fr_1fr_64px_64px_80px_auto]' : 'grid-cols-[1fr_auto]'}`}
    style={at(Math.min(i, 12) * 35, 400)}>
    {wide && <span className="font-mono text-[12px] text-slate-400">{rank}</span>}
    <div className="flex min-w-0 items-center gap-3">
      <Avatar r={r} className="h-10 w-10 text-[12px]" />
      <div className="min-w-0">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link to={researcherUrl(r)} className="truncate font-semibold text-slate-900 hover:text-indigo-700">{r.name ?? t('card.unnamed')}</Link>
          <VerifiedBadge verified={r.verified} title={t('card.verified')} />
        </span>
        <Ids r={r} t={t} />
      </div>
    </div>
    {wide ? (
      <>
        <Affil r={r} t={t} />
        <div className="flex min-w-0 flex-wrap gap-1">{r.sdgs.slice(0, 3).map((s) => <SdgChip key={s.sdg} n={s.sdg} />)}</div>
        {[{ k: 'hindex', v: r.hIndex }, { k: 'publications', v: r.publications }, { k: 'citations', v: r.citations }].map((m) => (
          <div key={m.k} className="text-right">
            <p className="font-mono text-[14px] font-semibold text-slate-900">{m.k === 'hindex' ? <HirschValue orcid={r.orcid} name={r.name} shown={m.v}>{fmt(m.v)}</HirschValue> : fmt(m.v)}</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${m.k}`)}</p>
          </div>
        ))}
      </>
    ) : (
      <p className="col-span-2 pl-[52px] font-mono text-[12px] text-slate-500">
        h <HirschValue orcid={r.orcid} name={r.name} shown={r.hIndex}>{fmt(r.hIndex)}</HirschValue> · {fmt(r.publications)} {t('card.publications').toLowerCase()} · {fmt(r.citations)} {t('card.citations').toLowerCase()}
      </p>
    )}
    <div className={wide ? 'justify-self-end' : 'col-start-2 row-start-1 justify-self-end'}>
      <Link to={researcherUrl(r)} aria-label={t('card.open')}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-indigo-700">
        <ArrowUpRight className="h-4 w-4" />
      </Link>
    </div>
  </li>
);

const toResearcher = (r) => ({
  id: String(r.id), orcid: r.orcid || null, kind: r.kind === 'account' ? 'account' : 'orcid', name: r.name || null, verified: !!r.verified,
  institution: r.institution?.name ? r.institution : null, country: r.country || null, memberSince: r.memberSince || null,
  publications: Number(r.publications ?? 0), citations: Number(r.citations ?? 0), hIndex: Number(r.hIndex ?? 0), i10: Number(r.i10 ?? 0),
  cpp: r.cpp ?? null, firstYear: r.firstYear ?? null, lastYear: r.lastYear ?? null, sdgCount: r.sdgCount ?? 0,
  sdgs: Array.isArray(r.sdgs) ? r.sdgs : [],
});

/* ─── halaman ────────────────────────────────────────────────────────────── */

const ResearchersList = () => {
  const { t, i18n } = useTranslation('researchers');
  const navigate = useNavigate();
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const wide = useMediaQuery('(min-width: 1024px)');
  const dirRef = useRef(null);

  const [facets, setFacets] = useState(null);
  const [facetsFailed, setFacetsFailed] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [country, setCountry] = useState('');
  const [sdg, setSdg] = useState('');
  const [kind, setKind] = useState('');
  const [active, setActive] = useState(false);
  const [sortBy, setSortBy] = useState('hindex');
  const [view, setView] = useState('grid');
  const { page, pageSize, setPage, setPageSize, resetPage, clampPage } = usePaginationParams();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/researchers.php?facets=1')
      .then((r) => r.json())
      .then((d) => { if (alive) (d.status === 'success' ? setFacets(d) : setFacetsFailed(true)); })
      .catch(() => alive && setFacetsFailed(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => { const id = setTimeout(() => setDebounced(searchQuery.trim()), 300); return () => clearTimeout(id); }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ page, limit: pageSize, sort: sortBy, search: debounced, country, sdg, kind, ...(active ? { active: '1' } : {}) });
    fetch(`/api/researchers.php?${params}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        if (cancelled) return;
        if (d.status !== 'success') throw new Error(d.message || 'Unexpected response');
        setItems((Array.isArray(d.researchers) ? d.researchers : []).map(toResearcher));
        setTotalPages(d.total_pages || 1);
        setTotalResults(d.total || 0);
        setFailed(false);
        clampPage(d.total_pages || 1);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[ResearchersList] fetch failed:', err);
        setItems([]); setTotalPages(1); setTotalResults(0); setFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, pageSize, clampPage, sortBy, debounced, country, sdg, kind, active]);

  const countries = facets?.countries ?? [];
  const sdgFacet = facets?.sdgs ?? [];
  const maxH = Math.max(0, ...(facets?.top ?? []).map((x) => x.hIndex));
  const readout = facets ? [
    { k: 'researchers', v: facets.researchers },
    { k: 'with_orcid', v: facets.withOrcid, sub: facets.researchers ? `${Math.round((facets.withOrcid / facets.researchers) * 100)}%` : null },
    { k: 'accounts', v: facets.accounts },
    { k: 'active', v: facets.active },
    { k: 'publications', v: facets.publications },
    { k: 'median_h', v: facets.medianH, dec: true },
  ] : ['researchers', 'with_orcid', 'accounts', 'active', 'publications', 'median_h'].map((k) => ({ k, v: null }));

  const hasActiveFilters = debounced !== '' || country !== '' || sdg !== '' || kind !== '' || active;
  const resetAll = () => { setSearchQuery(''); setDebounced(''); setCountry(''); setSdg(''); setKind(''); setActive(false); resetPage(); };
  const jump = () => dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const pickSdg = (n) => { setSdg(String(n)); resetPage(); jump(); };
  const pickCountry = (c) => { setCountry(c); resetPage(); jump(); };
  const fmtMedian = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 1 }));
  const chip = 'inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] font-medium text-slate-700 hover:bg-slate-200';
  const sel = 'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400';

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: konstelasi peneliti ── */}
      <section className="relative overflow-hidden bg-[#0a0716] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 72% 40%, rgba(139,92,246,0.18), transparent 55%), radial-gradient(ellipse at 8% 100%, rgba(34,211,238,0.10), transparent 50%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-60"
          style={{ backgroundImage: 'radial-gradient(rgba(226,232,240,0.35) 0.6px, transparent 0.6px)', backgroundSize: '22px 22px', maskImage: 'radial-gradient(ellipse at 70% 40%, black, transparent 70%)', WebkitMaskImage: 'radial-gradient(ellipse at 70% 40%, black, transparent 70%)' }} />

        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-8 lg:py-14">
          <div>
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-violet-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[13px] font-medium text-violet-200">
              <UserRound className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>

            {sdgFacet.length > 0 && (
              <div className="mt-8">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{t('hero.sdgs')}</p>
                <div className="flex flex-wrap gap-2">
                  {sdgFacet.slice(0, 8).map((s) => (
                    <button key={s.sdg} type="button" onClick={() => pickSdg(s.sdg)} title={t(`sdg_names.${s.sdg}`)}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1 pr-3 text-[13px] text-slate-200 transition-colors hover:border-violet-300/40 hover:text-white">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[s.sdg] }}>{s.sdg}</span>
                      <span className="font-mono text-[11px] text-slate-400">{fmt(s.researchers)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('constellation.title')}</p>
              {facets && <p className="font-mono text-[11px] text-slate-500">{t('constellation.count', { n: fmt(facets.top?.length ?? 0), total: fmt(facets.withPubs) })}</p>}
            </div>
            {facets ? (
              <ResearcherConstellation items={facets.top ?? []} fmt={fmt} height={wide ? 380 : 300}
                onSelect={(p) => navigate(researcherUrl(p))}
                labels={{
                  aria: t('constellation.aria'), hint: t('constellation.hint'), empty: t('constellation.empty'),
                  x_axis: t('constellation.x_axis'), y_axis: t('constellation.y_axis'), quadrant_top: t('constellation.quadrant_top'),
                  legend_size: t('constellation.legend_size'), legend_median: t('constellation.legend_median'), legend_color: t('constellation.legend_color'),
                  readout: (p) => t('constellation.readout', { p: fmt(p.publications), c: fmt(p.citations), h: fmt(p.hIndex) }),
                }} />
            ) : (
              <p className="py-24 text-center text-slate-500">{facetsFailed ? t('empty.failed') : t('constellation.loading')}</p>
            )}
          </div>
        </div>

        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((s, i) => (
              <div key={s.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {s.v === null || s.v === undefined ? '—' : s.dec ? fmtMedian(s.v) : <CountUp value={s.v} format={fmt} />}
                  {s.sub && <span className="ml-2 text-[13px] text-violet-300">{s.sub}</span>}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${s.k}`, { y: facets?.activeFrom ?? '' })}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* R-01 Direktori */}
        <Panel className="p-6 sm:p-8">
          <div ref={dirRef} className="scroll-mt-24" />
          <div className="mb-6">
            <Eyebrow code="R-01">{t('eyebrow.directory')}</Eyebrow>
            <h2 className="text-2xl font-semibold text-slate-900">{t('directory.title')}</h2>
            <p className="mt-1 text-[15px] text-slate-500">{t('directory.lead')}</p>
          </div>

          <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); resetPage(); }}
                placeholder={t('filters.search_placeholder')}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-11 pr-4 text-[15px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
            </div>
            <select value={sortBy} onChange={(e) => { setSortBy(e.target.value); resetPage(); }} aria-label={t('filters.sort_label')} className={`${sel} lg:w-auto`}>
              {['hindex', 'citations', 'publications', 'recent', 'name'].map((s) => <option key={s} value={s}>{t(`filters.sort.${s}`)}</option>)}
            </select>
          </div>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select value={country} onChange={(e) => { setCountry(e.target.value); resetPage(); }} aria-label={t('filters.country_label')} className={sel}>
              <option value="">{t('filters.country_all')}</option>
              {countries.map((c) => <option key={c.country} value={c.country}>{`${countryName(c.country)} · ${fmt(c.researchers)}`}</option>)}
            </select>
            <select value={sdg} onChange={(e) => { setSdg(e.target.value); resetPage(); }} aria-label={t('filters.sdg_label')} className={sel}>
              <option value="">{t('filters.sdg_all')}</option>
              {[...sdgFacet].sort((a, b) => a.sdg - b.sdg).map((s) => <option key={s.sdg} value={s.sdg}>{`SDG ${s.sdg} · ${t(`sdg_names.${s.sdg}`)} · ${fmt(s.researchers)}`}</option>)}
            </select>
            <select value={kind} onChange={(e) => { setKind(e.target.value); resetPage(); }} aria-label={t('filters.kind_label')} className={sel}>
              <option value="">{t('filters.kind_all')}</option>
              <option value="orcid">{t('filters.kind_orcid')}</option>
              <option value="account">{t('filters.kind_account')}</option>
            </select>
            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700">
              <input type="checkbox" checked={active} onChange={(e) => { setActive(e.target.checked); resetPage(); }} className="h-4 w-4 accent-indigo-600" />
              {t('filters.active', { y: facets?.activeFrom ?? '' })}
            </label>
          </div>

          {hasActiveFilters && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {country && <button type="button" onClick={() => { setCountry(''); resetPage(); }} className={chip}>{countryName(country)} <X className="h-3.5 w-3.5" /></button>}
              {sdg && <button type="button" onClick={() => { setSdg(''); resetPage(); }} className={chip}>SDG {sdg} <X className="h-3.5 w-3.5" /></button>}
              {kind && <button type="button" onClick={() => { setKind(''); resetPage(); }} className={chip}>{t(`filters.kind_${kind}`)} <X className="h-3.5 w-3.5" /></button>}
              {active && <button type="button" onClick={() => { setActive(false); resetPage(); }} className={chip}>{t('filters.active', { y: facets?.activeFrom ?? '' })} <X className="h-3.5 w-3.5" /></button>}
              {debounced && (
                <button type="button" onClick={() => { setSearchQuery(''); setDebounced(''); resetPage(); }} className={`${chip} max-w-[260px]`}>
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
              {items.map((x, i) => <ResearcherCard key={x.id} r={x} t={t} fmt={fmt} fmt2={fmt2} i={i} maxH={maxH} />)}
            </Reveal>
          ) : (
            <Reveal key={`list-${page}`} as="ol" className="divide-y divide-slate-100">
              {items.map((x, i) => <ResearcherRow key={x.id} r={x} t={t} fmt={fmt} i={i} rank={(page - 1) * pageSize + i + 1} wide={wide} />)}
            </Reveal>
          )}

          {!loading && items.length > 0 && (
            <Pagination className="mt-8" page={page} totalPages={totalPages} total={totalResults} pageSize={pageSize}
              onPageChange={setPage} onPageSizeChange={setPageSize} />
          )}
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* R-02 Sebaran h-index */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="R-02">{t('eyebrow.hdist')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('hdist.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('hdist.lead', { m: fmtMedian(facets?.medianH), c: fmtMedian(facets?.medianCites) })} {t('hdist.zero_note')}</p>
            {!facets ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{facetsFailed ? t('empty.failed') : t('constellation.loading')}</p> : (
              <Lollipop color="#8b5cf6" max={facets.researchers || undefined}
                rows={facets.hBuckets.map((b) => ({
                  key: b.range, value: b.researchers,
                  display: `${fmt(b.researchers)} · ${facets.researchers ? Math.round((b.researchers / facets.researchers) * 100) : 0}%`,
                  label: <span>h-index {b.range}</span>,
                }))} />
            )}
          </Panel>

          {/* R-03 Negara */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="R-03">{t('eyebrow.countries')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('countries.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('countries.lead')}</p>
            {countries.length === 0
              ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{facets ? t('countries.empty') : t('constellation.loading')}</p>
              : (
                <Lollipop color="#22d3ee"
                  rows={countries.slice(0, 8).map((c) => ({
                    key: c.country, value: c.researchers, display: fmt(c.researchers),
                    label: <button type="button" onClick={() => pickCountry(c.country)} className="max-w-full truncate text-left hover:text-indigo-700">{countryName(c.country)}</button>,
                  }))} />
              )}
          </Panel>
        </div>
      </div>
    </main>
  );
};

export default ResearchersList;
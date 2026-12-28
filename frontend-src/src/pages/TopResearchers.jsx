import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HirschValue } from '../components/researchers/HirschDrawer';
import { ChevronDown, LayoutGrid, List, Search, Trophy, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import ImpactDecomposition, { PARTS } from '../components/rankings/ImpactDecomposition';
import GroupFilter from '../components/rankings/GroupFilter';
import Podium from '../components/rankings/Podium';
import { countryFlag } from '../components/rankings/countryFlag';
import VerifiedBadge from '../components/researchers/VerifiedBadge';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Reveal, at } from '../components/shared/Viz';
import RichText from '../components/shared/RichText';
import Pagination from '../components/shared/Pagination';
import usePaginationParams from '../hooks/usePaginationParams';
import useMediaQuery from '../hooks/useMediaQuery';
import { countryName } from '../utils/countryName';
import { doiPath } from '../utils/doi';

/*
 * Peneliti teratas menurut Sangia Wizdam Score (api/wrapper/top_researchers.php).
 *   skor (0–100) = Akademik · Sosial · Ekonomi · SDG, dengan bobot dari Admin;
 *   hasil sangia-apis yang tersimpan, atau perkiraan dengan rumus yang sama ("≈").
 * Filter kelompok: Global, G7, G20, OECD, EU, BRICS, ASEAN, APEC, dan lima benua.
 * Setiap kartu menampilkan Sangia Wizdam Score dan sangiaid peneliti.
 * Peringkat 1–3 tampil sebagai podium tersendiri; tabel dimulai dari peringkat 4.
 */

const ScoreBar = ({ score, className = 'h-2' }) => (
  <span className={`relative block overflow-hidden rounded-full bg-slate-100 ${className}`}>
    <span className="absolute inset-y-0 left-0 flex" style={{ width: `${Math.min(100, score.total)}%` }}>
      {PARTS.map((p) => <span key={p.k} className="h-full" style={{ width: `${score.total > 0 ? (score[p.k] / score.total) * 100 : 0}%`, backgroundColor: p.color }} />)}
    </span>
  </span>
);

const Works = ({ works, t, fmt }) => (works.length === 0 ? <p className="text-[13px] text-slate-400">{t('works.empty')}</p> : (
  <ul className="space-y-2">
    {works.map((w) => (
      <li key={w.doi} className="text-[13px] leading-snug">
        <Link to={doiPath(w.doi)} className="font-medium text-slate-800 hover:text-indigo-700"><RichText text={w.title} /></Link>
        <span className="block font-mono text-[11px] text-slate-400">{[w.year, w.journal].filter(Boolean).join(' · ')} · {t('works.cites', { n: fmt(w.citations) })}</span>
      </li>
    ))}
  </ul>
));

const TopResearchers = () => {
  const { t, i18n } = useTranslation('top_researchers');
  const navigate = useNavigate();
  const lang = i18n.language === 'id' ? 'id' : 'en';
  const locale = lang === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt1 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const wide = useMediaQuery('(min-width: 1024px)');
  const listRef = useRef(null);

  const [group, setGroup] = useState('');
  const [country, setCountry] = useState('');
  const [sdg, setSdg] = useState('');
  const [sort, setSort] = useState('wizdam');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [view, setView] = useState('list');
  const [open, setOpen] = useState(null);
  const { page, pageSize, setPage, setPageSize, resetPage, clampPage } = usePaginationParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => { const id = setTimeout(() => setDebounced(query.trim()), 300); return () => clearTimeout(id); }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const p = new URLSearchParams({ page, limit: pageSize, sort, group, country, sdg, search: debounced });
    fetch(`/api/top_researchers.php?${p}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.status !== 'success') throw new Error(d.message);
        setData(d); setFailed(false); clampPage(d.total_pages || 1);
      })
      .catch((e) => { if (!cancelled) { console.error('[TopResearchers]', e); setFailed(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, pageSize, clampPage, sort, group, country, sdg, debounced]);

  const groupName = (g) => t(`groups.${g}`);
  const scopeLabel = group ? groupName(group) : t('groups.global');
  const s = data?.summary;
  const readout = [
    { k: 'ranked', v: s?.researchers },
    { k: 'median_score', v: s?.medianScore, dec: true },
    { k: 'top_score', v: s?.topScore, dec: true },
    { k: 'scored_api', v: s?.scoredApi },
    { k: 'verified', v: s?.verified },
    { k: 'countries', v: s?.countries },
  ];
  const sortLabel = t(`sort.${sort}`);
  const est = (x) => (x.wizdam?.source === 'estimate' ? '≈' : '');
  const sws = (x) => `${est(x)}${fmt1(x.score.total)}`;
  const hv = (x) => <HirschValue orcid={x.orcid} name={x.name} shown={x.hIndex}>{fmt(x.hIndex)}</HirschValue>;
  const metricOf = (x) => (sort === 'hindex' ? hv(x) : sort === 'citations' ? fmt(x.citations) : sort === 'publications' ? fmt(x.publications) : sws(x));
  const subOf = (x) => [x.institution?.name, x.country ? `${countryFlag(x.country)} ${countryName(x.country, lang)}` : null].filter(Boolean).join(' · ');
  const sourceOf = (x) => (x.wizdam?.source === 'api'
    ? t('source.api', { d: x.wizdam.calculatedAt ? new Date(x.wizdam.calculatedAt.replace(' ', 'T')).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—' })
    : t('source.estimate'));
  const href = (x) => `/orcid/${x.orcid}`;
  const pick = (setter) => (v) => { setter(v); resetPage(); setOpen(null); };
  const chooseGroup = (g) => { setGroup(g); setCountry(''); resetPage(); setOpen(null); };
  const hasFilters = group || country || sdg || debounced;

  const podium = useMemo(() => (data?.podium ?? []).map((x) => ({
    key: x.orcid, rank: x.rank, title: x.name ?? x.orcid, href: href(x), verified: x.verified,
    sub: subOf(x),
    meta: [x.id ? `SID ${x.id}` : x.orcid, group || country || sdg ? t('podium.global', { n: fmt(x.globalRank) }) : null].filter(Boolean).join(' · '),
    value: metricOf(x), valueLabel: sortLabel,
    badge: (
      <span className="w-32 text-right" title={sourceOf(x)}>
        {sort !== 'wizdam' && <span className="mb-1 block font-mono text-[13px] font-semibold text-slate-900">{sws(x)} <span className="text-[9px] font-normal uppercase tracking-[0.1em] text-slate-400">{t('cols.sws')}</span></span>}
        <ScoreBar score={x.score} />
      </span>
    ),
    stats: [
      { label: t('cols.hindex'), value: hv(x) },
      { label: t('cols.citations'), value: fmt(x.citations) },
      { label: t('cols.publications'), value: fmt(x.publications) },
    ],
    note: x.topWorks?.[0] ? (
      <><span className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t('podium.top_work')}</span>
        <Link to={doiPath(x.topWorks[0].doi)} className="mt-0.5 line-clamp-2 block hover:text-indigo-700"><RichText text={x.topWorks[0].title} /></Link></>
    ) : null,
  })), [data, sort, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = 'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400';
  const rows = data?.rows ?? [];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: komposisi skor dampak ── */}
      <section className="relative overflow-hidden bg-[#0b0a14] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 78% 35%, rgba(139,92,246,0.18), transparent 55%), radial-gradient(ellipse at 10% 90%, rgba(251,191,36,0.10), transparent 50%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-50"
          style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgba(148,163,184,0.06) 0 1px, transparent 1px 64px)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:px-8 lg:py-14">
          <div>
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-amber-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[13px] font-medium text-amber-200">
              <Trophy className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>
            <div className="mt-8 flex flex-wrap gap-2">
              {PARTS.map((p) => (
                <span key={p.k} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[13px] text-slate-200">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
                  {t(`parts.${p.k}`)} <span className="font-mono text-[11px] text-slate-400">{data?.weights?.[p.k] != null ? `${data.weights[p.k]}%` : ''}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('decomp.title')}</p>
              <p className="font-mono text-[11px] text-slate-500">{scopeLabel}{country ? ` · ${countryName(country, lang)}` : ''}</p>
            </div>
            {data ? (
              <ImpactDecomposition rows={data.decomposition ?? []} fmt1={fmt1} verifiedTitle={t('verified')}
                onSelect={(r) => navigate(`/orcid/${r.orcid}`)}
                labels={{
                  empty: t('empty.title'), researcher: t('cols.researcher'), score: t('cols.sws'), estimate: t('source.estimate'),
                  part: (k) => t(`parts.${k}`), legend: (k) => t('decomp.legend', { part: t(`parts.${k}`), w: data.weights?.[k] }),
                }} />
            ) : <p className="py-24 text-center text-slate-500">{failed ? t('error') : t('loading')}</p>}
          </div>
        </div>
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((r, i) => (
              <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {r.v === null || r.v === undefined ? '—' : r.dec ? fmt1(r.v) : r.pct ? `${fmt1(r.v)}%` : <CountUp value={r.v} format={fmt} />}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* Filter kelompok negara */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="T-00">{t('eyebrow.scope')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('scope.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('scope.lead')}</p>
          {data && (
            <GroupFilter groups={data.groups} value={group} onChange={chooseGroup} allCount={data.summary.all} fmt={fmt}
              labels={{ all: t('groups.global'), blocs: t('scope.blocs'), continents: t('scope.continents'), name: groupName, desc: (g) => t(`groups_desc.${g}`) }} />
          )}
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select value={country} onChange={(e) => pick(setCountry)(e.target.value)} aria-label={t('filters.country')} className={sel}>
              <option value="">{group ? t('filters.country_all_in', { g: groupName(group) }) : t('filters.country_all')}</option>
              {(data?.countries ?? []).map((c) => <option key={c.iso} value={c.iso}>{`${countryFlag(c.iso)} ${countryName(c.iso, lang)} · ${fmt(c.researchers)}`}</option>)}
            </select>
            <select value={sdg} onChange={(e) => pick(setSdg)(e.target.value)} aria-label={t('filters.sdg')} className={sel}>
              <option value="">{t('filters.sdg_all')}</option>
              {[...(data?.sdgs ?? [])].sort((a, b) => a.sdg - b.sdg).map((x) => <option key={x.sdg} value={x.sdg}>{`SDG ${x.sdg} · ${t(`sdg_names.${x.sdg}`)} · ${fmt(x.researchers)}`}</option>)}
            </select>
            <select value={sort} onChange={(e) => pick(setSort)(e.target.value)} aria-label={t('filters.sort')} className={sel}>
              {['wizdam', 'hindex', 'citations', 'publications'].map((k) => <option key={k} value={k}>{t(`sort.${k}`)}</option>)}
            </select>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); resetPage(); }} placeholder={t('filters.search')}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-[14px] outline-none focus:border-indigo-400" />
            </div>
          </div>
          {hasFilters && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {group && <button type="button" onClick={() => chooseGroup('')} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200">{groupName(group)} <X className="h-3.5 w-3.5" /></button>}
              {country && <button type="button" onClick={() => pick(setCountry)('')} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200">{countryName(country, lang)} <X className="h-3.5 w-3.5" /></button>}
              {sdg && <button type="button" onClick={() => pick(setSdg)('')} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200">SDG {sdg} <X className="h-3.5 w-3.5" /></button>}
              {debounced && <button type="button" onClick={() => { setQuery(''); setDebounced(''); resetPage(); }} className="inline-flex max-w-[240px] items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200"><span className="truncate">“{debounced}”</span> <X className="h-3.5 w-3.5 shrink-0" /></button>}
            </div>
          )}
        </Panel>

        {/* T-01 Podium */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="T-01">{t('eyebrow.podium')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('podium.title', { scope: scopeLabel })}</h2>
          <p className="mb-8 text-[14px] text-slate-500">{t('podium.lead', { sort: sort === 'wizdam' ? sortLabel : sortLabel.toLowerCase() })}</p>
          {loading && !data ? <p className="py-10 text-center text-slate-500">{t('loading')}</p>
            : <Podium items={podium} wide={wide} verifiedTitle={t('verified')} emptyText={failed ? t('error') : t('empty.subtitle')} />}
        </Panel>

        {/* T-02 Peringkat 4 dst. */}
        <Panel className="p-6 sm:p-8">
          <div ref={listRef} className="scroll-mt-24" />
          <Eyebrow code="T-02">{t('eyebrow.table')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('table.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('table.lead')}</p>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
              {t('table.showing', { from: fmt(rows.length ? rows[0].rank : 0), to: fmt(rows.length ? rows[rows.length - 1].rank : 0), total: fmt(data?.total ?? 0) })}
            </p>
            <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('view.label')}>
              {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
                  <Icon className="h-4 w-4" /> {t(`view.${v}`)}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-3 py-16 text-slate-500"><div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /> {t('loading')}</div>
          ) : failed ? (
            <p className="rounded-xl border border-dashed border-rose-200 bg-rose-50/50 py-10 text-center text-rose-700">{t('error')}</p>
          ) : rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{(data?.total ?? 0) > 0 ? t('table.only_podium') : t('empty.subtitle')}</p>
          ) : view === 'grid' ? (
            <Reveal key={`g${page}`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((x, i) => (
                <article key={x.orcid} className="viz-fade flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-indigo-300 hover:shadow-lg" style={at(Math.min(i, 12) * 40, 450)}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-mono text-[22px] font-semibold text-slate-900">#{x.rank}</span>
                    {(group || country || sdg) && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-500">{t('podium.global', { n: fmt(x.globalRank) })}</span>}
                  </div>
                  <h3 className="mt-2 flex min-w-0 items-center gap-1.5 text-[16px] font-semibold text-slate-900">
                    <Link to={href(x)} className="truncate hover:text-indigo-700">{x.name ?? x.orcid}</Link>
                    <VerifiedBadge verified={x.verified} title={t('verified')} />
                  </h3>
                  {x.id && <p className="truncate font-mono text-[11px] text-slate-400">SID {x.id}</p>}
                  <p className="truncate text-[13px] text-slate-500">{subOf(x) || '—'}</p>
                  <div className="mt-4 rounded-xl border border-slate-200 p-3" title={sourceOf(x)}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t('cols.sws_full')}</span>
                      <span className="font-mono text-[20px] font-semibold leading-none text-slate-900">{sws(x)}</span>
                    </div>
                    <ScoreBar score={x.score} className="mt-2 h-2.5" />
                  </div>
                  <dl className="mt-4 grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-100">
                    {[['hindex', hv(x)], ['citations', fmt(x.citations)], ['publications', fmt(x.publications)], ['intl', x.intlShare != null ? `${Math.round(x.intlShare)}%` : '—']].map(([k, v]) => (
                      <div key={k} className="text-center"><dd className="font-mono text-[14px] font-semibold text-slate-900">{v}</dd><dt className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</dt></div>
                    ))}
                  </dl>
                  <div className="mt-4 flex-1 border-t border-slate-100 pt-3"><Works works={x.topWorks ?? []} t={t} fmt={fmt} /></div>
                </article>
              ))}
            </Reveal>
          ) : (
            <Reveal key={`l${page}`} as="ol" className="divide-y divide-slate-100">
              {rows.map((x, i) => {
                const isOpen = open === x.orcid;
                return (
                  <li key={x.orcid} className="viz-fade py-1" style={at(Math.min(i, 12) * 30, 400)}>
                    <button type="button" onClick={() => setOpen(isOpen ? null : x.orcid)} aria-expanded={isOpen}
                      className={`grid w-full items-center gap-x-4 gap-y-2 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 ${wide ? 'grid-cols-[48px_2fr_1.2fr_64px_72px_64px_28px]' : 'grid-cols-[40px_1fr_28px]'}`}>
                      <span className="font-mono text-[15px] font-semibold text-slate-900">{x.rank}{(group || country || sdg) && <span className="block font-mono text-[10px] font-normal text-slate-400">{t('podium.global_short', { n: x.globalRank })}</span>}</span>
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-900">
                          <span className="truncate">{x.name ?? x.orcid}</span>
                          <VerifiedBadge verified={x.verified} title={t('verified')} />
                        </span>
                        <span className="block truncate text-[13px] text-slate-500">{[x.id ? `SID ${x.id}` : null, subOf(x)].filter(Boolean).join(' · ') || '—'}</span>
                        {!wide && <span className="mt-2 flex items-center gap-2"><ScoreBar score={x.score} className="h-2 flex-1" /><span className="font-mono text-[13px] font-semibold">{sws(x)}</span></span>}
                      </span>
                      {wide && (
                        <>
                          <span className="flex items-center gap-2"><ScoreBar score={x.score} className="h-2 flex-1" /><span className="w-12 text-right font-mono text-[14px] font-semibold text-slate-900">{sws(x)}</span></span>
                          {[['hindex', hv(x)], ['citations', fmt(x.citations)], ['publications', fmt(x.publications)]].map(([k, v]) => (
                            <span key={k} className="text-right"><span className="block font-mono text-[14px] font-semibold text-slate-900">{v}</span><span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t(`cols.${k}`)}</span></span>
                          ))}
                        </>
                      )}
                      <ChevronDown className={`h-4 w-4 justify-self-end text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {isOpen && (
                      <div className="mb-3 grid gap-6 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_1.4fr]">
                        <div>
                          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t('detail.breakdown')}</p>
                          <dl className="space-y-1.5">
                            {PARTS.map((p) => (
                              <div key={p.k} className="flex items-center justify-between gap-3 text-[13px]">
                                <dt className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: p.color }} />{t(`parts.${p.k}`)}</dt>
                                <dd className="font-mono text-slate-900" title={t('detail.pillar_title')}>{fmt1(x.wizdam?.pillars?.[p.k])} × {data.weights[p.k]}% = <b>{fmt1(x.score[p.k])}</b></dd>
                              </div>
                            ))}
                          </dl>
                          <p className="mt-3 text-[12px] text-slate-500">{sourceOf(x)}{x.wizdam?.missing?.length ? ` · ${t('detail.missing', { p: x.wizdam.missing.map((k) => t(`parts.${k}`)).join(', ') })}` : ''}</p>
                          <p className="mt-3 text-[13px] text-slate-500">{t('detail.network', { co: fmt(x.coauthors), intl: x.intlShare != null ? `${fmt1(x.intlShare)}%` : '—' })}</p>
                          <div className="mt-2 flex flex-wrap gap-1">{(x.sdgs ?? []).map((g) => <span key={g.sdg} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[g.sdg] }} title={`SDG ${g.sdg}`}>{g.sdg}</span>)}</div>
                          <Link to={href(x)} className="mt-4 inline-flex items-center gap-1 text-[14px] font-semibold text-indigo-700 hover:underline">{t('detail.open')} →</Link>
                        </div>
                        <div>
                          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t('detail.top_works')}</p>
                          <Works works={x.topWorks ?? []} t={t} fmt={fmt} />
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </Reveal>
          )}
          {!loading && rows.length > 0 && (
            <Pagination className="mt-8" page={page} totalPages={data.total_pages} total={Math.max(0, data.total - 3)} pageSize={pageSize}
              onPageChange={(n) => { setPage(n); listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} onPageSizeChange={setPageSize} />
          )}
        </Panel>

        {/* T-03 Metode */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="T-03">{t('eyebrow.method')}</Eyebrow>
          <h2 className="mb-4 text-xl font-semibold text-slate-900">{t('method.title')}</h2>
          <div className="grid gap-6 text-[15px] leading-relaxed text-slate-600 lg:grid-cols-2">
            <div className="space-y-3">
              <p>{t('method.formula')}</p>
              <ul className="space-y-1.5">{PARTS.map((p) => <li key={p.k} className="flex gap-2"><span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: p.color }} /><span>{t(`method.${p.k}`, { w: data?.weights?.[p.k] ?? '' })}</span></li>)}</ul>
            </div>
            <div className="space-y-3">
              <p>{t('method.sources')}</p>
              <p>{t('method.groups')}</p>
              {data?.unplaced > 0 && <p className="text-[14px] text-amber-700">{t('method.unplaced', { n: fmt(data.unplaced) })}</p>}
              <p className="text-[14px] text-slate-500">{t('method.verified')}</p>
            </div>
          </div>
        </Panel>
      </div>
    </main>
  );
};

export default TopResearchers;
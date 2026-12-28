import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HirschValue } from '../components/researchers/HirschDrawer';
import { BookOpen, Building2, LayoutGrid, List, Medal, UserRound, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import GroupArena from '../components/rankings/GroupArena';
import GroupFilter from '../components/rankings/GroupFilter';
import Podium from '../components/rankings/Podium';
import { countryFlag } from '../components/rankings/countryFlag';
import VerifiedBadge from '../components/researchers/VerifiedBadge';
import { CountUp, Reveal, at } from '../components/shared/Viz';
import useMediaQuery from '../hooks/useMediaQuery';
import { countryName } from '../utils/countryName';

/*
 * Papan peringkat per metrik tunggal (api/wrapper/leaderboard.php): peneliti, institusi, jurnal.
 * Hero "arena benua": sebaran metrik di lima benua (Asia, Eropa, Afrika, Amerika, Oseania);
 * klik lajur untuk memilih benua. Blok negara (G7, G20, OECD, EU, BRICS, ASEAN, APEC) menjadi
 * filter data dan bisa digabung dengan benua, negara, dan SDG.
 * Peneliti diperingkat menurut Sangia Wizdam Score secara bawaan ("≈" = perkiraan).
 * Peringkat 1–3 tampil sebagai podium tersendiri; tabel dimulai dari peringkat 4.
 */

const TYPES = [
  { v: 'researchers', Icon: UserRound },
  { v: 'institutions', Icon: Building2 },
  { v: 'journals', Icon: BookOpen },
];
const DECIMAL = new Set(['wizdam', 'cpp', 'citescore', 'sjr']);
const DEFAULT_METRIC = { researchers: 'wizdam', institutions: 'citations', journals: 'citations' };

const Leaderboard = () => {
  const { t, i18n } = useTranslation('leaderboard');
  const lang = i18n.language === 'id' ? 'id' : 'en';
  const locale = lang === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 2 }));
  const wide = useMediaQuery('(min-width: 1024px)');

  const [type, setType] = useState('researchers');
  const [metric, setMetric] = useState(DEFAULT_METRIC.researchers);
  const [group, setGroup] = useState('');
  const [continent, setContinent] = useState('');
  const [country, setCountry] = useState('');
  const [sdg, setSdg] = useState('');
  const [view, setView] = useState('list');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/leaderboard.php?${new URLSearchParams({ type, metric, group, continent, country, sdg, limit: 50 })}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.status !== 'success') throw new Error(d.message);
        setData(d); setFailed(false);
        if (d.metric !== metric) setMetric(d.metric);
      })
      .catch((e) => { if (!cancelled) { console.error('[Leaderboard]', e); setFailed(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [type, metric, group, continent, country, sdg]);

  const fmtV = (v) => (DECIMAL.has(metric) ? fmt2(v) : fmt(v));
  const groupName = (g) => t(`groups.${g}`);
  const scopeLabel = [group, continent].filter(Boolean).map(groupName).join(' · ') || t('groups.global');
  const metricLabel = t(`metrics.${type}.${metric}`);
  const filtered = group || continent || country || sdg;
  const isWizdam = type === 'researchers' && metric === 'wizdam';
  const metricLower = isWizdam ? metricLabel : metricLabel.toLowerCase(); // nama skor ditulis apa adanya
  const est = (x) => (type === 'researchers' && x.wizdam?.source === 'estimate' ? '≈' : '');
  const valueOf = (x) => `${isWizdam ? est(x) : ''}${fmtV(x.value)}`;
  /** h-index / i10-index yang bisa diklik → panel kurva Hirsch (peneliti: ORCID, institusi: kode publik). */
  const hirschable = type === 'researchers' || type === 'institutions';
  const hv = (x, focus, node, shown) => (hirschable
    ? <HirschValue orcid={type === 'researchers' ? x.orcid : undefined} institution={type === 'institutions' ? x.id : undefined} name={x.name} focus={focus} shown={shown}>{node}</HirschValue>
    : node);
  const valueEl = (x) => (metric === 'hindex' || metric === 'i10' ? hv(x, metric === 'i10' ? 'i10' : 'h', valueOf(x), x.value) : valueOf(x));
  const chooseType = (v) => { setType(v); setMetric(DEFAULT_METRIC[v]); };
  const chooseGroup = (g) => { setGroup(g); setCountry(''); };
  const chooseContinent = (c) => { setContinent(c); setCountry(''); };
  const sidOf = (x) => (type === 'researchers' && x.id ? `SID ${x.id}` : null);

  const hrefOf = (x) => (type === 'researchers' ? `/orcid/${x.orcid}` : type === 'institutions' ? (x.id ? `/institutions/${x.id}` : null) : (x.id ? `/journals/${x.id}` : null));
  const titleOf = (x) => x.name ?? x.orcid ?? '—';
  const subOf = (x) => {
    const place = x.country ? `${countryFlag(x.country)} ${countryName(x.country, lang)}` : (x.countryRaw || null);
    if (type === 'researchers') return [x.institution?.name, place].filter(Boolean).join(' · ');
    if (type === 'journals') return [x.publisher, place].filter(Boolean).join(' · ');
    return [x.acronym, place].filter(Boolean).join(' · ');
  };
  const statsOf = (x) => {
    const base = [
      ...(type === 'researchers' ? [['wizdam', `${est(x)}${fmt2(x.score?.total)}`]] : []),
      ['citations', fmt(x.citations)], ['hindex', hv(x, 'h', fmt(x.hIndex), x.hIndex)], ['publications', fmt(x.publications)],
      ...(type === 'institutions' ? [['researchers', fmt(x.researchers)]] : []),
      ...(type === 'journals' ? [['citescore', fmt2(x.citescore)], ['sjr', fmt2(x.sjr)]] : []),
      ...(type === 'researchers' ? [['i10', hv(x, 'i10', fmt(x.i10), x.i10)], ['cpp', fmt2(x.cpp)]] : []),
    ];
    return base.filter(([k]) => k !== metric).slice(0, 3).map(([k, v]) => ({ label: t(`metrics.${type}.${k}`), value: v }));
  };
  const extraBadge = (x) => (type === 'journals' && (x.quartile || x.sinta) ? (
    <span className="flex gap-1">
      {x.quartile && <span title={t('common_ui:scopus_quartile.hint')} className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700">Q{x.quartile}</span>}
      {x.sinta && <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">{x.sinta}</span>}
    </span>
  ) : null);

  const podium = useMemo(() => (data?.podium ?? []).map((x) => ({
    key: `${x.rank}-${x.orcid ?? x.id ?? x.name}`, rank: x.rank, title: titleOf(x), href: hrefOf(x), verified: !!x.verified,
    sub: subOf(x) || null,
    meta: [type === 'journals' && x.id ? `ISSN ${x.id}` : sidOf(x), filtered ? t('global_rank', { n: fmt(x.globalRank) }) : null].filter(Boolean).join(' · ') || null,
    value: valueEl(x), valueLabel: metricLabel, badge: extraBadge(x), stats: statsOf(x),
  })), [data, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = data?.summary;
  const readout = [
    { k: 'entities', v: s?.entities }, { k: 'ranked', v: s?.ranked },
    { k: 'median', v: s?.median, metric: true }, { k: 'top', v: s?.top, metric: true },
    { k: 'countries', v: s?.countries }, { k: 'citations', v: s?.citations },
  ];
  const rows = data?.rows ?? [];
  const sel = 'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400';
  const maxV = Math.max(0, ...(data?.podium ?? []).map((x) => Number(x.value) || 0));

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: arena kelompok ── */}
      <section className="relative overflow-hidden bg-[#070d14] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 75% 45%, rgba(167,139,250,0.16), transparent 55%), radial-gradient(ellipse at 5% 0%, rgba(34,211,238,0.12), transparent 45%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-50"
          style={{ backgroundImage: 'repeating-linear-gradient(0deg, rgba(148,163,184,0.05) 0 1px, transparent 1px 36px)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-8 lg:py-14">
          <div>
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-violet-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[13px] font-medium text-violet-200">
              <Medal className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>
            <div className="mt-8 inline-flex flex-wrap rounded-xl border border-white/10 bg-white/[0.04] p-1" role="tablist" aria-label={t('type.label')}>
              {TYPES.map(({ v, Icon }) => (
                <button key={v} type="button" role="tab" aria-selected={type === v} onClick={() => chooseType(v)}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-[14px] font-semibold transition-colors ${type === v ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>
                  <Icon className="h-4 w-4" /> {t(`type.${v}`)}
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {(data?.metrics ?? ['citations']).map((m) => (
                <button key={m} type="button" onClick={() => setMetric(m)} aria-pressed={metric === m}
                  className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${metric === m ? 'border-violet-300 bg-violet-400/20 text-white' : 'border-white/10 text-slate-300 hover:border-white/30'}`}>
                  {t(`metrics.${type}.${m}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('arena.title', { metric: metricLabel })}</p>
              <p className="font-mono text-[11px] text-slate-500">{t(`type.${type}`)}{group ? ` · ${groupName(group)}` : ''}{sdg ? ` · SDG ${sdg}` : ''}</p>
            </div>
            {data ? (
              <GroupArena arena={data.arena} value={continent} onSelect={chooseContinent} fmtV={fmtV} linear={isWizdam}
                labels={{ empty: t('arena.empty'), none: t('arena.none'), name: groupName, median: t('arena.median'), leader: t('arena.leader'), hint: t('arena.hint'), n: (n) => t('arena.n', { n: fmt(n) }) }} />
            ) : <p className="py-24 text-center text-slate-500">{failed ? t('error') : t('loading')}</p>}
          </div>
        </div>
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((r, i) => (
              <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {r.v === null || r.v === undefined ? '—' : r.metric ? fmtV(r.v) : <CountUp value={r.v} format={fmt} />}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`, { metric: metricLower })}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* Cakupan */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="L-00">{t('eyebrow.scope')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('scope.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('scope.lead')}</p>
          {data && (
            <GroupFilter groups={data.groups} value={group} onChange={chooseGroup} allCount={data.summary.all} fmt={fmt}
              labels={{ all: t('groups.global'), blocs: t('scope.blocs'), continents: t('scope.continents'), name: groupName, desc: (g) => t(`groups_desc.${g}`) }} />
          )}
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <select value={continent} onChange={(e) => chooseContinent(e.target.value)} aria-label={t('filters.continent')} className={sel}>
              <option value="">{t('filters.continent_all')}</option>
              {(data?.arena ?? []).map((a) => <option key={a.group} value={a.group} disabled={!a.n && continent !== a.group}>{`${groupName(a.group)} · ${fmt(a.n)}`}</option>)}
            </select>
            <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label={t('filters.country')} className={sel}>
              <option value="">{group || continent ? t('filters.country_all_in', { g: scopeLabel }) : t('filters.country_all')}</option>
              {(data?.countries ?? []).map((c) => <option key={c.iso} value={c.iso}>{`${countryFlag(c.iso)} ${countryName(c.iso, lang)} · ${fmt(c.count)}`}</option>)}
            </select>
            <select value={sdg} onChange={(e) => setSdg(e.target.value)} aria-label={t('filters.sdg')} className={sel}>
              <option value="">{t('filters.sdg_all')}</option>
              {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{`SDG ${n} · ${t(`sdg_names.${n}`)}`}</option>)}
            </select>
          </div>
          {filtered && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {group && <button type="button" onClick={() => chooseGroup('')} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200">{groupName(group)} <X className="h-3.5 w-3.5" /></button>}
              {continent && <button type="button" onClick={() => chooseContinent('')} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200">{groupName(continent)} <X className="h-3.5 w-3.5" /></button>}
              {country && <button type="button" onClick={() => setCountry('')} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200">{countryName(country, lang)} <X className="h-3.5 w-3.5" /></button>}
              {sdg && <button type="button" onClick={() => setSdg('')} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700 hover:bg-slate-200">SDG {sdg} <X className="h-3.5 w-3.5" /></button>}
            </div>
          )}
        </Panel>

        {/* L-01 Podium */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="L-01">{t('eyebrow.podium')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('podium.title', { type: t(`type.${type}`).toLowerCase(), scope: scopeLabel })}</h2>
          <p className="mb-8 text-[14px] text-slate-500">{t('podium.lead', { metric: metricLower })}{metric === 'cpp' ? ` ${t('cpp_note', { n: s?.cppMin ?? 5 })}` : ''}</p>
          {loading && !data ? <p className="py-10 text-center text-slate-500">{t('loading')}</p>
            : <Podium items={podium} wide={wide} verifiedTitle={t('verified')} emptyText={failed ? t('error') : t('empty')} />}
        </Panel>

        {/* L-02 Peringkat 4–50 */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="L-02">{t('eyebrow.table')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('table.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('table.lead', { metric: metricLower })}</p>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
              {t('table.showing', { from: rows.length ? rows[0].rank : 0, to: rows.length ? rows[rows.length - 1].rank : 0, total: fmt(s?.ranked ?? 0) })}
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
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{(s?.ranked ?? 0) > 0 ? t('table.only_podium') : t('empty')}</p>
          ) : view === 'grid' ? (
            <Reveal key={`g-${type}-${metric}`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((x, i) => {
                const to = hrefOf(x);
                return (
                  <article key={`${x.rank}`} className="viz-fade rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-indigo-300 hover:shadow-lg" style={at(Math.min(i, 12) * 35, 420)}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-[20px] font-semibold text-slate-900">#{x.rank}</span>
                      <span className="text-right"><span className="block font-mono text-[18px] font-semibold text-slate-900">{valueEl(x)}</span><span className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{metricLabel}</span></span>
                    </div>
                    <h3 className="mt-2 flex min-w-0 items-center gap-1.5 text-[15px] font-semibold text-slate-900">
                      {to ? <Link to={to} className="truncate hover:text-indigo-700">{titleOf(x)}</Link> : <span className="truncate">{titleOf(x)}</span>}
                      <VerifiedBadge verified={!!x.verified} title={t('verified')} />
                    </h3>
                    {sidOf(x) && <p className="truncate font-mono text-[11px] text-slate-400">{sidOf(x)}</p>}
                    <p className="truncate text-[13px] text-slate-500">{subOf(x) || '—'}</p>
                    <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      {statsOf(x).map((st) => <div key={st.label}><dt className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{st.label}</dt><dd className="font-mono text-[13px] font-semibold text-slate-800">{st.value}</dd></div>)}
                    </dl>
                    {filtered && <p className="mt-2 font-mono text-[11px] text-slate-400">{t('global_rank', { n: fmt(x.globalRank) })}</p>}
                  </article>
                );
              })}
            </Reveal>
          ) : (
            <Reveal key={`l-${type}-${metric}`} as="ol" className="divide-y divide-slate-100">
              {rows.map((x, i) => {
                const to = hrefOf(x);
                const pct = maxV > 0 ? Math.max(2, (Number(x.value) / maxV) * 100) : 0;
                return (
                  <li key={`${x.rank}`} className={`viz-fade grid items-center gap-x-4 gap-y-1 py-3 ${wide ? 'grid-cols-[48px_2fr_1fr_72px_72px_72px]' : 'grid-cols-[40px_1fr_auto]'}`} style={at(Math.min(i, 12) * 25, 380)}>
                    <span className="font-mono text-[15px] font-semibold text-slate-900">{x.rank}{filtered && <span className="block font-mono text-[10px] font-normal text-slate-400">{t('global_short', { n: x.globalRank })}</span>}</span>
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-900">
                        {to ? <Link to={to} className="truncate hover:text-indigo-700">{titleOf(x)}</Link> : <span className="truncate">{titleOf(x)}</span>}
                        <VerifiedBadge verified={!!x.verified} title={t('verified')} />
                      </span>
                      <span className="block truncate text-[13px] text-slate-500">{[sidOf(x), subOf(x)].filter(Boolean).join(' · ') || '—'}</span>
                    </span>
                    <span className={wide ? 'flex items-center gap-2' : 'text-right'}>
                      {wide && <span className="h-1.5 flex-1 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-violet-500" style={{ width: `${pct}%` }} /></span>}
                      <span className="font-mono text-[15px] font-semibold text-slate-900">{valueEl(x)}</span>
                    </span>
                    {wide && statsOf(x).map((st) => <span key={st.label} className="text-right"><span className="block font-mono text-[13px] text-slate-800">{st.value}</span><span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{st.label}</span></span>)}
                  </li>
                );
              })}
            </Reveal>
          )}
          {isWizdam && rows.length > 0 && <p className="mt-4 text-[13px] text-slate-500">{t('wizdam_note')}</p>}
        </Panel>

        {/* L-03 Perbandingan kelompok */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="L-03">{t('eyebrow.compare')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('compare.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('compare.lead', { metric: metricLower })}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[14px]">
              <thead className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                <tr><th className="py-2 pr-4">{t('compare.group')}</th><th className="py-2 pr-4 text-right">{t('compare.n')}</th><th className="py-2 pr-4 text-right">{t('compare.median')}</th><th className="py-2 pr-4 text-right">{t('compare.max')}</th><th className="py-2">{t('compare.leader')}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.compare ?? []).map((a) => {
                  const on = a.kind === 'continent' ? continent === a.group : group === a.group;
                  const toggle = () => (a.kind === 'continent' ? chooseContinent(on ? '' : a.group) : chooseGroup(on ? '' : a.group));
                  return (
                  <tr key={a.group} className={on ? 'bg-violet-50/60' : ''}>
                    <td className="py-2.5 pr-4"><button type="button" onClick={toggle} className="font-medium text-slate-900 hover:text-indigo-700 disabled:text-slate-400" disabled={!a.n}>{groupName(a.group)}</button>
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">{t(`scope.${a.kind === 'continent' ? 'continent_tag' : 'bloc_tag'}`)}</span>
                      <span className="block text-[12px] text-slate-400">{t(`groups_desc.${a.group}`)}</span></td>
                    <td className="py-2.5 pr-4 text-right font-mono">{fmt(a.n)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono">{fmtV(a.median)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono">{fmtV(a.max)}</td>
                    <td className="max-w-[260px] truncate py-2.5">{a.leader?.name ?? '—'}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-[13px] text-slate-500">{t('compare.note')}{data?.unplaced > 0 ? ` ${t('compare.unplaced', { n: fmt(data.unplaced) })}` : ''}</p>
        </Panel>
      </div>
    </main>
  );
};

export default Leaderboard;
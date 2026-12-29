import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Building2, Search, Users, X } from 'lucide-react';
import MetricHero, { Panel } from '../components/layout/MetricHero';
import ViewToggle from '../components/shared/ViewToggle';
import { SdgIcon } from '../components/shared/SdgAnalysis';
import VerifiedBadge from '../components/researchers/VerifiedBadge';
import { at } from '../components/shared/Viz';
import useMediaQuery from '../hooks/useMediaQuery';
import { countryFlag } from '../components/rankings/countryFlag';
import { countryName } from '../utils/countryName';

/*
 * /about/teams — roster tim bergaya direktori peneliti (aplikasi metrik/pengindeks):
 * satu grid seragam (bukan satu seksi per divisi), divisi sebagai label pada kartu dan filter,
 * afiliasi + negara, fokus SDG, dan metrik bibliometrik dari publikasi tercatat di Sciecola.
 * Data: /api/wrapper/teams.php (anggota + TeamEnrich: institusi, negara ISO, metrik).
 */

const initials = (name) => (name ?? '').replace(/^(Dr\.|Prof\.|Drs\.|Ir\.)\s+/i, '')
  .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

const Avatar = ({ m, className = 'h-14 w-14 text-[15px]' }) => {
  const [err, setErr] = useState(false);
  return (
    <span className={`${className} relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 font-mono font-bold text-white ring-2 ring-white`}>
      {m.photo && !err
        ? <img src={m.photo} alt="" onError={() => setErr(true)} className="h-full w-full object-cover" />
        : initials(m.name)}
    </span>
  );
};

/** Negara: kode ISO dari data peneliti (bendera + nama lengkap), selain itu teks lokasi isian admin. */
const placeOf = (m) => (m.country
  ? `${countryFlag(m.country)} ${countryName(m.country)}`.trim()
  : (m.location || null));

/** SDG: fokus yang diisi admin, selain itu SDG terbanyak dari publikasi. */
const sdgsOf = (m) => ((m.sdg_focus ?? []).length
  ? m.sdg_focus.map((n) => ({ sdg: Number(n) }))
  : (m.metrics?.sdgs ?? []));

const MemberCard = ({ m, t, fmt, i }) => {
  const sdgs = sdgsOf(m).slice(0, 5);
  const place = placeOf(m);
  const x = m.metrics;
  return (
    <article className="viz-fade group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
      style={at(Math.min(i, 12) * 45, 450)}>
      <div className="flex items-start gap-3.5">
        <Avatar m={m} />
        <div className="min-w-0 flex-1">
          <h3 className="flex min-w-0 items-center gap-1.5 text-[16px] font-semibold leading-snug text-slate-900">
            <Link to={`/about/teams/${m.slug}`} className="truncate after:absolute after:inset-0 hover:text-indigo-700">{m.name}</Link>
            <VerifiedBadge verified={m.verified} title={t('card.verified')} />
          </h3>
          {m.position && <p className="mt-0.5 line-clamp-2 text-[14px] font-medium leading-snug text-indigo-700">{m.position}</p>}
          {m.department && (
            <p className="mt-2 inline-flex max-w-full rounded-md bg-slate-100 px-2 py-0.5 text-[12px] font-medium text-slate-600">
              <span className="truncate">{m.department}</span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-1 text-[13px] text-slate-500">
        {m.institution && (
          <p className="flex min-w-0 items-center gap-1.5"><Building2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{m.institution.name}</span></p>
        )}
        {place && <p className="truncate">{place}</p>}
      </div>

      {sdgs.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {sdgs.map((s) => <span key={s.sdg} title={`SDG ${s.sdg} · ${t(`sdg_analysis.names.${s.sdg}`, { ns: 'common_ui' })}`}><SdgIcon n={s.sdg} className="h-7 w-7" /></span>)}
        </div>
      )}

      {x && (
        <div className="mt-4 grid grid-cols-3 divide-x divide-slate-200/70 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-inset ring-slate-100">
          {[['hindex', x.hIndex], ['publications', x.publications], ['citations', x.citations]].map(([k, v]) => (
            <div key={k} className="px-2 py-2.5 text-center">
              <p className="font-mono text-[17px] font-semibold leading-none text-slate-900">{fmt(v)}</p>
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${k}`)}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 pt-4 font-mono text-[11px] text-slate-400">
        {m.orcid
          ? <span className="inline-flex min-w-0 items-center gap-1"><span className="rounded bg-lime-600 px-1 text-[9px] font-bold text-white">iD</span><span className="truncate">{m.orcid}</span></span>
          : <span />}
        {m.joined_year > 0 && <span className="shrink-0">{t('card.joined', { year: m.joined_year })}</span>}
      </div>
    </article>
  );
};

const MemberRow = ({ m, t, fmt, i, wide }) => {
  const place = placeOf(m);
  const x = m.metrics;
  return (
    <li className={`viz-fade relative grid items-center gap-x-4 gap-y-1.5 py-3.5 ${wide ? 'grid-cols-[2.2fr_1.3fr_1.6fr_64px_64px_72px_auto]' : 'grid-cols-[1fr_auto]'}`}
      style={at(Math.min(i, 12) * 35, 400)}>
      <div className="flex min-w-0 items-center gap-3">
        <Avatar m={m} className="h-10 w-10 text-[12px]" />
        <div className="min-w-0">
          <span className="flex min-w-0 items-center gap-1.5">
            <Link to={`/about/teams/${m.slug}`} className="truncate font-semibold text-slate-900 after:absolute after:inset-0 hover:text-indigo-700">{m.name}</Link>
            <VerifiedBadge verified={m.verified} title={t('card.verified')} />
          </span>
          {m.position && <p className="truncate text-[13px] text-indigo-700">{m.position}</p>}
        </div>
      </div>
      {wide ? (
        <>
          <p className="truncate text-[13px] text-slate-600">{m.department || '—'}</p>
          <div className="min-w-0 text-[13px] text-slate-500">
            {m.institution && <p className="truncate">{m.institution.name}</p>}
            {place && <p className="truncate">{place}</p>}
            {!m.institution && !place && '—'}
          </div>
          {[['hindex', x?.hIndex], ['publications', x?.publications], ['citations', x?.citations]].map(([k, v]) => (
            <div key={k} className="text-right">
              <p className="font-mono text-[14px] font-semibold text-slate-900">{v != null ? fmt(v) : '—'}</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${k}`)}</p>
            </div>
          ))}
        </>
      ) : (
        <p className="col-span-2 pl-[52px] text-[12px] text-slate-500">
          {[m.department, place].filter(Boolean).join(' · ')}
          {x && <span className="block font-mono">h {fmt(x.hIndex)} · {fmt(x.publications)} {t('card.publications').toLowerCase()} · {fmt(x.citations)} {t('card.citations').toLowerCase()}</span>}
        </p>
      )}
      <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white ${wide ? 'justify-self-end' : 'col-start-2 row-start-1 justify-self-end'}`}>
        <ArrowUpRight className="h-4 w-4" />
      </span>
    </li>
  );
};

const Teams = () => {
  const { t, i18n } = useTranslation('teams');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(locale) : '—');
  const wide = useMediaQuery('(min-width: 1024px)');

  const [members, setMembers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [activeDept, setActiveDept] = useState('all');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('grid');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/wrapper/teams.php?limit=200');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || 'error');
      setMembers(json.members ?? []);
      setDepartments(json.departments ?? []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const deptCounts = useMemo(() => {
    const c = {};
    members.forEach((m) => { if (m.department) c[m.department] = (c[m.department] ?? 0) + 1; });
    return c;
  }, [members]);

  const q = search.trim().toLowerCase();
  const filtered = members.filter((m) => (activeDept === 'all' || m.department === activeDept) && (!q
    || (m.name ?? '').toLowerCase().includes(q)
    || (m.position ?? '').toLowerCase().includes(q)
    || (m.department ?? '').toLowerCase().includes(q)
    || (m.institution?.name ?? '').toLowerCase().includes(q)
    || (m.expertise ?? []).some((e) => e.toLowerCase().includes(q))));

  const countries = new Set(members.map((m) => m.country || (m.location ? m.location.split(',').pop().trim() : null)).filter(Boolean)).size;
  const totalPubs = members.reduce((s, m) => s + (m.metrics?.publications ?? 0), 0);
  const hasFilter = activeDept !== 'all' || q !== '';
  const pending = loading ? '…' : error ? '—' : null;
  const heroMetrics = [
    { label: t('stats.members'), value: pending ?? fmt(members.length) },
    { label: t('stats.departments'), value: pending ?? fmt(departments.length) },
    { label: t('stats.countries'), value: pending ?? fmt(countries) },
    { label: t('stats.publications'), value: pending ?? fmt(totalPubs) },
  ];
  const deptList = departments.filter((d) => (deptCounts[d.name] ?? 0) > 0);

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        trail={[{ to: '/about', label: t('breadcrumb.about') }]}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: Users, text: t('hero.kicker') }}
        title={t('header.title')}
        accent={t('hero.accent')}
        subtitle={t('header.subtitle')}
        panelTitle={t('stats.title')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        {!loading && !error && members.length > 0 && (
          <Panel className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative w-full lg:max-w-xs">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('filter.search')}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400/40" />
              </div>
              {deptList.length > 1 && (
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:pb-0">
                  <DeptTab label={t('filter.all')} count={members.length} active={activeDept === 'all'} onClick={() => setActiveDept('all')} />
                  {deptList.map((d) => (
                    <DeptTab key={d.id} label={d.name} count={deptCounts[d.name] ?? 0}
                      active={activeDept === d.name} onClick={() => setActiveDept(d.name)} />
                  ))}
                </div>
              )}
            </div>
          </Panel>
        )}

        {loading && (
          <Panel className="flex items-center justify-center gap-3 py-24 text-[15px] text-slate-500">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
            {t('loading')}
          </Panel>
        )}

        {error && !loading && (
          <Panel className="px-6 py-12 text-center">
            <p className="text-[15px] font-medium text-slate-900">{t('error')}</p>
            <button type="button" onClick={fetchData}
              className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
              {t('retry')}
            </button>
          </Panel>
        )}

        {!loading && !error && (filtered.length === 0 ? (
          <EmptyState hasFilter={hasFilter} t={t} onReset={() => { setActiveDept('all'); setSearch(''); }} />
        ) : (
          <section>
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
                {t('showing', { n: fmt(filtered.length), total: fmt(members.length) })}
                {hasFilter && (
                  <button type="button" onClick={() => { setActiveDept('all'); setSearch(''); }}
                    className="ml-3 inline-flex items-center gap-1 normal-case tracking-normal text-indigo-600 hover:text-indigo-800">
                    <X className="h-3 w-3" />{t('filter.reset')}
                  </button>
                )}
              </p>
              <ViewToggle view={view} setView={setView} size="sm"
                labels={{ label: t('view.label'), grid: t('view.grid'), list: t('view.list') }} />
            </div>
            {view === 'grid' ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((m, i) => <MemberCard key={m.id} m={m} t={t} fmt={fmt} i={i} />)}
              </div>
            ) : (
              <Panel className="px-5">
                {wide && (
                  <div className="grid grid-cols-[2.2fr_1.3fr_1.6fr_64px_64px_72px_auto] gap-x-4 border-b border-slate-100 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                    <span>{t('list.member')}</span><span>{t('list.department')}</span><span>{t('list.affiliation')}</span>
                    <span className="text-right">{t('card.hindex')}</span><span className="text-right">{t('card.publications')}</span><span className="text-right">{t('card.citations')}</span><span className="w-9" />
                  </div>
                )}
                <ul className="divide-y divide-slate-100">
                  {filtered.map((m, i) => <MemberRow key={m.id} m={m} t={t} fmt={fmt} i={i} wide={wide} />)}
                </ul>
              </Panel>
            )}
          </section>
        ))}

        <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-8 text-white sm:p-10">
          <div className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              backgroundImage: 'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
            }} />
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-500/20 blur-3xl" />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl">
              <h3 className="text-2xl font-semibold tracking-tight">{t('cta.title')}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-300">{t('cta.subtitle')}</p>
            </div>
            <Link to="/contact"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-7 py-3 text-[15px] font-semibold text-slate-900 shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 hover:bg-cyan-50">
              {t('cta.button')} <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
};

const DeptTab = ({ label, count, active, onClick }) => (
  <button type="button" onClick={onClick}
    className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[14px] font-medium transition-colors ${
      active ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-slate-900'}`}>
    {label}
    <span className={`font-mono text-xs tabular-nums ${active ? 'text-cyan-300' : 'text-slate-400'}`}>{count}</span>
  </button>
);

const EmptyState = ({ hasFilter, onReset, t }) => {
  const variant = hasFilter ? 'no_match' : 'no_data';
  return (
    <Panel className="px-6 py-16 text-center">
      <p className="text-[15px] font-semibold text-slate-900">{t(`empty.${variant}.title`)}</p>
      <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-slate-500">{t(`empty.${variant}.subtitle`)}</p>
      {hasFilter && (
        <button type="button" onClick={onReset}
          className="mt-6 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
          {t('filter.reset')}
        </button>
      )}
    </Panel>
  );
};

export default Teams;

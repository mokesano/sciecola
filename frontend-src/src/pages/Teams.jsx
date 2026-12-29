import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Search, Users } from 'lucide-react';
import MetricHero, { Panel } from '../components/layout/MetricHero';
import ViewToggle from '../components/shared/ViewToggle';
import { at } from '../components/shared/Viz';
import { countryName } from '../utils/countryName';

/*
 * /about/teams — galeri orang (pola halaman dewan/tim penerbit ilmiah, mis. MDPI Advisory Board):
 * potret besar, nama, jabatan, dan afiliasi singkat. Tanpa kartu berbingkai dan tanpa metrik —
 * metrik, ID peneliti, SDG, pendidikan, dan lainnya ada di halaman detail /about/teams/:slug.
 * Data: /api/wrapper/teams.php.
 */

const initials = (name) => (name ?? '').replace(/^(Dr\.|Prof\.|Drs\.|Ir\.)\s+/i, '')
  .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

/** Afiliasi satu baris: institusi (atau unit isian admin), lalu nama lengkap negara. */
const affiliationOf = (m) => [
  m.institution?.name || m.department || null,
  m.country ? countryName(m.country) : (m.location || null),
].filter(Boolean).join(', ');

/** Potret: foto bila ada; bila tidak, bidang gelap bergrid dengan inisial bergradien. */
const Portrait = ({ m, className = '' }) => {
  const [err, setErr] = useState(false);
  if (m.photo && !err) {
    return (
      <img src={m.photo} alt={m.name} loading="lazy" onError={() => setErr(true)}
        className={`h-full w-full object-cover grayscale-[35%] transition duration-500 group-hover:scale-[1.03] group-hover:grayscale-0 ${className}`} />
    );
  }
  return (
    <div className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 ${className}`}>
      <div className="pointer-events-none absolute inset-0 opacity-50"
        style={{
          backgroundImage: 'linear-gradient(rgba(148,163,184,.10) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.10) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }} />
      <div className="pointer-events-none absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-cyan-500/20 blur-3xl transition-opacity duration-500 group-hover:opacity-100" />
      <span className="relative select-none bg-gradient-to-br from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text font-mono text-6xl font-semibold tracking-tight text-transparent transition-transform duration-500 group-hover:scale-105">
        {initials(m.name)}
      </span>
    </div>
  );
};

const Person = ({ m, t, i }) => {
  const aff = affiliationOf(m);
  return (
    <Link to={`/about/teams/${m.slug}`} className="viz-fade group block focus:outline-none" style={at(Math.min(i, 12) * 50, 500)}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200/70 transition-shadow duration-300 group-hover:shadow-xl group-hover:shadow-indigo-500/10 group-focus-visible:ring-2 group-focus-visible:ring-indigo-500">
        <Portrait m={m} />
        <span className="absolute bottom-3 right-3 inline-flex h-9 w-9 translate-y-2 items-center justify-center rounded-full bg-white/90 text-slate-900 opacity-0 shadow transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>
      <h3 className="mt-4 text-[17px] font-semibold leading-snug text-slate-900 transition-colors group-hover:text-indigo-700">{m.name}</h3>
      {m.position && <p className="mt-1 text-[14px] font-medium leading-snug text-indigo-700">{m.position}</p>}
      {aff && <p className="mt-1.5 text-[14px] leading-snug text-slate-500">{aff}</p>}
      <span className="sr-only">{t('card.view_profile')}</span>
    </Link>
  );
};

const PersonRow = ({ m, i }) => {
  const aff = affiliationOf(m);
  return (
    <li className="viz-fade" style={at(Math.min(i, 12) * 35, 400)}>
      <Link to={`/about/teams/${m.slug}`} className="group flex items-center gap-4 py-3.5">
        <span className="h-16 w-14 shrink-0 overflow-hidden rounded-xl ring-1 ring-slate-200/70"><Portrait m={m} className="[&>span]:text-xl" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-semibold text-slate-900 group-hover:text-indigo-700">{m.name}</span>
          {m.position && <span className="block truncate text-[14px] text-indigo-700">{m.position}</span>}
          {aff && <span className="block truncate text-[13px] text-slate-500">{aff}</span>}
        </span>
        <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-indigo-600" />
      </Link>
    </li>
  );
};

const Teams = () => {
  const { t, i18n } = useTranslation('teams');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(locale) : '—');

  const [members, setMembers] = useState([]);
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
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const q = search.trim().toLowerCase();
  const filtered = !q ? members : members.filter((m) => [m.name, m.position, m.department, m.institution?.name, ...(m.expertise ?? [])]
    .some((v) => (v ?? '').toLowerCase().includes(q)));

  const countries = new Set(members.map((m) => m.country || (m.location ? m.location.split(',').pop().trim() : null)).filter(Boolean)).size;
  const institutions = new Set(members.map((m) => m.institution?.name).filter(Boolean)).size;
  const totalPubs = members.reduce((s, m) => s + (m.metrics?.publications ?? 0), 0);
  const pending = loading ? '…' : error ? '—' : null;
  const heroMetrics = [
    { label: t('stats.members'), value: pending ?? fmt(members.length) },
    { label: t('stats.countries'), value: pending ?? fmt(countries) },
    { label: t('stats.institutions'), value: pending ?? fmt(institutions) },
    { label: t('stats.publications'), value: pending ?? fmt(totalPubs) },
  ];

  return (
    <main className="w-full bg-white pb-16">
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

      <div className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8">
        {loading && (
          <div className="flex items-center justify-center gap-3 py-24 text-[15px] text-slate-500">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" /> {t('loading')}
          </div>
        )}

        {error && !loading && (
          <Panel className="px-6 py-12 text-center">
            <p className="text-[15px] font-medium text-slate-900">{t('error')}</p>
            <button type="button" onClick={fetchData}
              className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">{t('retry')}</button>
          </Panel>
        )}

        {!loading && !error && (members.length === 0 ? (
          <Panel className="px-6 py-16 text-center">
            <p className="text-[15px] font-semibold text-slate-900">{t('empty.no_data.title')}</p>
            <p className="mx-auto mt-2 max-w-sm text-[15px] text-slate-500">{t('empty.no_data.subtitle')}</p>
          </Panel>
        ) : (
          <section>
            <div className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="text-3xl font-semibold tracking-tight text-slate-900">{t('members_heading')}</h2>
              {members.length > 12 && (
                <div className="relative w-full sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('filter.search')}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400/40" />
                </div>
              )}
            </div>

            <div className="mb-6 flex items-center justify-between gap-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
                {t('showing', { n: fmt(filtered.length), total: fmt(members.length) })}
              </p>
              <ViewToggle view={view} setView={setView} size="sm"
                labels={{ label: t('view.label'), grid: t('view.grid'), list: t('view.list') }} />
            </div>

            {filtered.length === 0 ? (
              <p className="py-16 text-center text-[15px] text-slate-500">{t('empty.no_match.title')}</p>
            ) : view === 'grid' ? (
              <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4">
                {filtered.map((m, i) => <Person key={m.id} m={m} t={t} i={i} />)}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 border-y border-slate-100">
                {filtered.map((m, i) => <PersonRow key={m.id} m={m} i={i} />)}
              </ul>
            )}
          </section>
        ))}

        <section className="relative mt-16 overflow-hidden rounded-2xl bg-slate-950 p-8 text-white sm:p-10">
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

export default Teams;

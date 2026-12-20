import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Gem } from 'lucide-react';
import MetricHero, { Eyebrow, Panel } from '../components/layout/MetricHero';

/* ─── constants ─────────────────────────────────────────────────────────── */

// Aksen per tier (sama dengan halaman Jadi Sponsor).
const TIER_CFG = {
  platinum: { dot: 'bg-cyan-300',   line: 'from-indigo-500 via-cyan-400 to-emerald-400', chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200', bar: 'from-indigo-500 to-cyan-400' },
  gold:     { dot: 'bg-amber-300',  line: 'from-amber-500 to-yellow-300',               chip: 'bg-amber-50 text-amber-700 ring-amber-200',    bar: 'from-amber-500 to-yellow-300' },
  silver:   { dot: 'bg-slate-300',  line: 'from-slate-400 to-slate-200',                chip: 'bg-slate-100 text-slate-700 ring-slate-200',   bar: 'from-slate-400 to-slate-300' },
  bronze:   { dot: 'bg-orange-300', line: 'from-orange-500 to-amber-300',               chip: 'bg-orange-50 text-orange-700 ring-orange-200', bar: 'from-orange-500 to-amber-300' },
};

const TIER_ORDER = ['platinum', 'gold', 'silver', 'bronze'];
const GRID = {
  platinum: 'grid-cols-1 md:grid-cols-2',
  gold:     'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
  silver:   'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  bronze:   'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
};
const BECOME_SPONSOR = '/sponsors/become-sponsor';
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/* ─── OrgInitials fallback ───────────────────────────────────────────────── */
const OrgAvatar = ({ name }) => {
  const initials = (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return (
    <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-xl bg-slate-900 font-mono text-lg font-semibold tracking-wider text-cyan-300">
      {initials}
    </span>
  );
};

/* ─── sponsor card ───────────────────────────────────────────────────────── */
const SponsorCard = ({ sponsor, t, code, large = false }) => {
  const [imgErr, setImgErr] = useState(false);
  const cfg  = TIER_CFG[sponsor.tier] ?? TIER_CFG.bronze;
  const dark = sponsor.tier === 'platinum';

  return (
    <div className={`group relative flex flex-col overflow-hidden rounded-2xl border transition-all hover:-translate-y-0.5 hover:shadow-lg ${
      dark ? 'border-slate-800 bg-slate-950 text-white shadow-lg shadow-indigo-500/20' : 'border-slate-200 bg-white shadow-sm hover:border-indigo-300 hover:shadow-indigo-500/10'
    }`}>
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${cfg.line}`} />
      {dark && <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-cyan-500/20 blur-2xl" />}

      <div className={`relative flex flex-1 flex-col p-5 ${large ? 'gap-4' : 'gap-3'}`}>
        <div className="flex items-center justify-between">
          <span className={`font-mono text-[10px] uppercase tracking-[0.18em] ${dark ? 'text-slate-400' : 'text-slate-400'}`}>{code}</span>
          {sponsor.since > 0 && (
            <span className={`font-mono text-[11px] ${dark ? 'text-slate-400' : 'text-slate-400'}`}>{t('card.since', { year: sponsor.since })}</span>
          )}
        </div>

        <div className="flex items-start gap-4">
          {!imgErr && sponsor.logo ? (
            <img src={sponsor.logo} alt={sponsor.name}
              onError={() => setImgErr(true)}
              className="h-16 w-16 flex-shrink-0 rounded-xl bg-white object-contain p-1 ring-1 ring-slate-200" />
          ) : (
            <OrgAvatar name={sponsor.name} />
          )}
          <div className="min-w-0 flex-1">
            <h3 className={`font-semibold leading-snug ${large ? 'text-lg' : 'text-base'} ${dark ? 'text-white' : 'text-slate-900'}`}>
              {sponsor.name}
            </h3>
            <span className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
              dark ? 'bg-white/10 text-cyan-200 ring-white/15' : cfg.chip
            }`}>
              <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
              {t('tier_label', { tier: cap(sponsor.tier) })}
            </span>
          </div>
        </div>

        {sponsor.description && (
          <p className={`line-clamp-3 flex-1 text-[15px] leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {sponsor.description}
          </p>
        )}

        {sponsor.focus_areas?.length > 0 && (
          <div>
            <p className={`mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] ${dark ? 'text-slate-500' : 'text-slate-400'}`}>{t('card.focus')}</p>
            <div className="flex flex-wrap gap-1.5">
              {sponsor.focus_areas.slice(0, 4).map((area, i) => (
                <span key={i} className={`rounded-md px-2 py-0.5 text-xs font-medium ${dark ? 'bg-white/10 text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                  {area}
                </span>
              ))}
            </div>
          </div>
        )}

        {sponsor.website && (
          <a href={sponsor.website} target="_blank" rel="noopener noreferrer"
            className={`mt-auto inline-flex items-center gap-1.5 text-[14px] font-semibold transition-colors ${
              dark ? 'text-cyan-300 hover:text-cyan-200' : 'text-indigo-600 hover:text-indigo-700'
            }`}>
            {t('card.website')} <ArrowUpRight className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
};

/* ─── main ────────────────────────────────────────────────────────────────── */
const Sponsors = () => {
  const { t } = useTranslation('sponsors');

  const [sponsors,   setSponsors]   = useState([]);
  const [tierCounts, setTierCounts] = useState({});
  const [activeTier, setActiveTier] = useState('all');
  const [search,     setSearch]     = useState('');
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '200' });
      const res  = await fetch(`/api/wrapper/sponsors.php?${params}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || 'error');
      setSponsors(json.sponsors ?? []);
      setTierCounts(json.tier_counts ?? {});
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  /* filter client-side so tabs respond instantly */
  const q = search.trim().toLowerCase();
  const filtered = sponsors.filter(s => {
    const matchTier   = activeTier === 'all' || s.tier === activeTier;
    const matchSearch = !q ||
      (s.name ?? '').toLowerCase().includes(q) ||
      (s.description ?? '').toLowerCase().includes(q) ||
      (s.focus_areas ?? []).some(a => String(a).toLowerCase().includes(q));
    return matchTier && matchSearch;
  });

  const totalActive = sponsors.length;
  const hasFilter = activeTier !== 'all' || q !== '';

  const byTier = TIER_ORDER.reduce((acc, tier) => {
    acc[tier] = filtered.filter(s => s.tier === tier);
    return acc;
  }, {});

  // Panel hero: jumlah dari /api/wrapper/sponsors.php (bukan angka contoh).
  const pending = loading ? '…' : error ? '—' : null;
  const heroMetrics = [
    { label: t('stats.total'), value: pending ?? String(totalActive), wide: true, live: !loading && !error },
    ...TIER_ORDER.map(k => ({ label: t(`stats.${k}`), value: pending ?? String(tierCounts[k] ?? 0) })),
  ];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: Gem, text: t('hero.kicker') }}
        title={t('header.title')}
        accent={t('hero.accent')}
        subtitle={t('header.subtitle')}
        panelTitle={t('hero.panel')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-12 px-4 sm:px-6 lg:px-8">

        {/* Komposisi tier + saring */}
        <Panel className="p-5 sm:p-6">
          <Eyebrow code="TIER">{t('composition.title')}</Eyebrow>
          {!loading && !error && totalActive > 0 && (
            <div className="mb-5">
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                {TIER_ORDER.map(k => {
                  const n = tierCounts[k] ?? 0;
                  return n > 0 ? (
                    <div key={k} title={`${cap(k)}: ${n}`}
                      className={`h-full bg-gradient-to-r ${TIER_CFG[k].bar}`} style={{ width: `${(n / totalActive) * 100}%` }} />
                  ) : null;
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                {TIER_ORDER.map(k => (
                  <span key={k} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                    <span className={`h-2 w-2 rounded-full ${TIER_CFG[k].dot}`} />
                    {cap(k)} · {Math.round(((tierCounts[k] ?? 0) / totalActive) * 100)}%
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder={t('filter.search')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400/40" />
              <svg className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>

            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:pb-0">
              {['all', ...TIER_ORDER].map(tier => {
                const count  = tier === 'all' ? totalActive : (tierCounts[tier] ?? 0);
                const active = activeTier === tier;
                return (
                  <button key={tier} onClick={() => setActiveTier(tier)}
                    className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[15px] font-medium transition-colors ${
                      active ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
                    }`}>
                    {TIER_CFG[tier] && <span className={`h-2 w-2 rounded-full ${TIER_CFG[tier].dot}`} />}
                    {t(`filter.${tier}`)}
                    <span className={`font-mono text-xs tabular-nums ${active ? 'text-cyan-300' : 'text-slate-400'}`}>{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </Panel>

        {/* Loading */}
        {loading && (
          <Panel className="flex items-center justify-center gap-3 py-20 text-[15px] text-slate-500">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
            {t('loading')}
          </Panel>
        )}

        {/* Error */}
        {error && !loading && (
          <Panel className="flex flex-col items-center gap-3 py-16">
            <p className="font-medium text-rose-600">{t('error')}</p>
            <button onClick={fetchData}
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
              {t('retry')}
            </button>
          </Panel>
        )}

        {/* Content */}
        {!loading && !error && (
          filtered.length === 0 ? (
            <EmptyState hasFilter={hasFilter} t={t}
              onReset={() => { setActiveTier('all'); setSearch(''); }} />
          ) : (
            <div className="space-y-12">
              {TIER_ORDER.filter(tier => byTier[tier].length > 0).map((tier, ti) => (
                <section key={tier}>
                  <div className="mb-5 flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
                    <div>
                      <Eyebrow code={`T-${String(ti + 1).padStart(2, '0')}`}>{t('tier_section')}</Eyebrow>
                      <h2 className="flex items-center gap-2 text-2xl font-semibold text-slate-900">
                        <span className={`h-2.5 w-2.5 rounded-full ${TIER_CFG[tier].dot}`} />
                        {t('tier_label', { tier: cap(tier) })}
                      </h2>
                    </div>
                    <span className="font-mono text-[13px] tabular-nums text-slate-500">{byTier[tier].length}</span>
                  </div>
                  <div className={`grid gap-5 ${GRID[tier]}`}>
                    {byTier[tier].map((s, i) => (
                      <SponsorCard key={s.id} sponsor={s} t={t} large={tier === 'platinum'}
                        code={`${tier.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(2, '0')}`} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )
        )}

        {/* CTA */}
        <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-8 text-white sm:p-10">
          <div
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
            }}
          />
          <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-indigo-600/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 right-0 h-56 w-56 rounded-full bg-cyan-500/20 blur-3xl" />
          <div className="relative flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h3 className="text-2xl font-semibold tracking-tight">{t('cta.title')}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-300">{t('cta.subtitle')}</p>
            </div>
            <Link to={BECOME_SPONSOR}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-white px-7 py-3 text-[15px] font-semibold text-slate-900 shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 hover:bg-cyan-50">
              {t('cta.button')} <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
};

/* ─── empty state ────────────────────────────────────────────────────────── */
const EmptyState = ({ hasFilter, onReset, t }) => {
  const variant = hasFilter ? 'no_match' : 'no_data';
  return (
    <Panel className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-900 text-cyan-300">
        <Gem className="h-7 w-7" />
      </div>
      <p className="font-semibold text-slate-900">{t(`empty.${variant}.title`)}</p>
      <p className="max-w-sm text-[15px] text-slate-500">{t(`empty.${variant}.subtitle`)}</p>
      {hasFilter ? (
        <button onClick={onReset}
          className="mt-1 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
          {t('action.reset')}
        </button>
      ) : (
        <Link to={BECOME_SPONSOR}
          className="mt-1 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
          {t('cta.button')}
        </Link>
      )}
    </Panel>
  );
};

export default Sponsors;

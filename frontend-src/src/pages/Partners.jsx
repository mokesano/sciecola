import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Handshake } from 'lucide-react';
import MetricHero, { Eyebrow, Panel } from '../components/layout/MetricHero';

/* ─── constants ─────────────────────────────────────────────────────────── */

// Warna per jenis mitra: titik penanda, chip, dan batang komposisi.
const TYPE_CFG = {
  academic:   { dot: 'bg-emerald-400', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200', bar: 'from-emerald-500 to-emerald-300', code: 'ACD' },
  nonprofit:  { dot: 'bg-cyan-400',    chip: 'bg-cyan-50 text-cyan-700 ring-cyan-200',          bar: 'from-cyan-500 to-cyan-300',       code: 'NPO' },
  industry:   { dot: 'bg-violet-400',  chip: 'bg-violet-50 text-violet-700 ring-violet-200',    bar: 'from-violet-500 to-violet-300',   code: 'IND' },
  government: { dot: 'bg-amber-400',   chip: 'bg-amber-50 text-amber-700 ring-amber-200',       bar: 'from-amber-500 to-amber-300',     code: 'GOV' },
};
const TYPES = Object.keys(TYPE_CFG);

/* ─── org initials fallback ──────────────────────────────────────────────── */
const OrgAvatar = ({ name }) => {
  const initials = (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return (
    <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-xl bg-slate-900 font-mono text-base font-semibold tracking-wider text-cyan-300">
      {initials}
    </span>
  );
};

/* ─── type badge ─────────────────────────────────────────────────────────── */
const TypeBadge = ({ type, t }) => {
  const cfg = TYPE_CFG[type] ?? TYPE_CFG.academic;
  return (
    <span className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${cfg.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {t(`type_label.${type}`, { defaultValue: type })}
    </span>
  );
};

/* ─── partner card ───────────────────────────────────────────────────────── */
const PartnerCard = ({ partner, t, code }) => {
  const [imgErr, setImgErr] = useState(false);

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-500/10">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent" />

      {/* logo row */}
      <div className="flex items-start gap-4 px-5 pb-4 pt-5">
        {!imgErr && partner.logo ? (
          <img src={partner.logo} alt={partner.name}
            onError={() => setImgErr(true)}
            className="h-14 w-14 flex-shrink-0 rounded-xl bg-slate-50 object-contain p-1 ring-1 ring-slate-200" />
        ) : (
          <OrgAvatar name={partner.name} />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{code}</p>
          <h3 className="text-base font-semibold leading-snug text-slate-900">{partner.name}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <TypeBadge type={partner.type} t={t} />
            {partner.since > 0 && (
              <span className="font-mono text-[11px] text-slate-400">{t('card.since', { year: partner.since })}</span>
            )}
          </div>
        </div>
      </div>

      <div className="mx-5 border-t border-slate-100" />

      {/* body */}
      <div className="flex flex-1 flex-col gap-3 p-5">
        {partner.description && (
          <p className="line-clamp-3 flex-1 text-[15px] leading-relaxed text-slate-600">
            {partner.description}
          </p>
        )}

        {partner.cooperation_areas?.length > 0 && (
          <div>
            <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              {t('card.cooperation')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {partner.cooperation_areas.slice(0, 5).map((area, i) => (
                <span key={i} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {area}
                </span>
              ))}
            </div>
          </div>
        )}

        {partner.website && (
          <a href={partner.website} target="_blank" rel="noopener noreferrer"
            className="mt-auto inline-flex items-center gap-1.5 text-[14px] font-semibold text-indigo-600 transition-colors hover:text-indigo-700">
            {t('card.website')}
            <ArrowUpRight className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
};

/* ─── main ────────────────────────────────────────────────────────────────── */
const Partners = () => {
  const { t } = useTranslation('partners');

  const [partners,   setPartners]   = useState([]);
  const [typeCounts, setTypeCounts] = useState({});
  const [activeType, setActiveType] = useState('all');
  const [search,     setSearch]     = useState('');
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res  = await fetch('/api/wrapper/partners.php?limit=200');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || 'error');
      setPartners(json.partners ?? []);
      setTypeCounts(json.type_counts ?? {});
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = partners.filter(p => {
    const matchType = activeType === 'all' || p.type === activeType;
    const q = search.trim().toLowerCase();
    const matchSearch = !q ||
      p.name.toLowerCase().includes(q) ||
      (p.description ?? '').toLowerCase().includes(q) ||
      (p.cooperation_areas ?? []).some(a => a.toLowerCase().includes(q));
    return matchType && matchSearch;
  });

  const hasFilter = activeType !== 'all' || search.trim() !== '';
  const totalAll  = partners.length;

  // Panel hero: jumlah dari /api/wrapper/partners.php (bukan angka contoh).
  const pending = loading ? '…' : error ? '—' : null;
  const heroMetrics = [
    { label: t('stats.total'), value: pending ?? String(totalAll), wide: true, live: !loading && !error },
    ...TYPES.map(k => ({ label: t(`stats.${k}`), value: pending ?? String(typeCounts[k] ?? 0) })),
  ];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: Handshake, text: t('hero.kicker') }}
        title={t('header.title')}
        accent={t('hero.accent')}
        subtitle={t('header.subtitle')}
        panelTitle={t('hero.panel')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-10 px-4 sm:px-6 lg:px-8">

        {/* Komposisi jaringan + saring */}
        <Panel className="p-5 sm:p-6">
          <Eyebrow code="NET">{t('composition.title')}</Eyebrow>
          {!loading && !error && totalAll > 0 && (
            <div className="mb-5">
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                {TYPES.map(k => {
                  const n = typeCounts[k] ?? 0;
                  return n > 0 ? (
                    <div key={k} title={`${t(`type_label.${k}`)}: ${n}`}
                      className={`h-full bg-gradient-to-r ${TYPE_CFG[k].bar}`} style={{ width: `${(n / totalAll) * 100}%` }} />
                  ) : null;
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                {TYPES.map(k => (
                  <span key={k} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                    <span className={`h-2 w-2 rounded-full ${TYPE_CFG[k].dot}`} />
                    {TYPE_CFG[k].code} · {totalAll ? Math.round(((typeCounts[k] ?? 0) / totalAll) * 100) : 0}%
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder={t('filter.search')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-9 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400/40" />
              <svg className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {search && (
                <button onClick={() => setSearch('')} aria-label={t('action.reset')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:pb-0">
              {['all', ...TYPES].map(type => {
                const count  = type === 'all' ? totalAll : (typeCounts[type] ?? 0);
                const active = activeType === type;
                return (
                  <button key={type} onClick={() => setActiveType(type)}
                    className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[15px] font-medium transition-colors ${
                      active ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
                    }`}>
                    {TYPE_CFG[type] && <span className={`h-2 w-2 rounded-full ${TYPE_CFG[type].dot}`} />}
                    {t(`filter.${type}`)}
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

        {/* Grid */}
        {!loading && !error && (
          filtered.length === 0 ? (
            <Panel className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-900 text-cyan-300">
                <Handshake className="h-7 w-7" />
              </div>
              <p className="font-semibold text-slate-900">
                {t(`empty.${hasFilter ? 'no_match' : 'no_data'}.title`)}
              </p>
              <p className="max-w-sm text-[15px] text-slate-500">
                {t(`empty.${hasFilter ? 'no_match' : 'no_data'}.subtitle`)}
              </p>
              {hasFilter && (
                <button onClick={() => { setActiveType('all'); setSearch(''); }}
                  className="mt-1 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
                  {t('action.reset')}
                </button>
              )}
            </Panel>
          ) : (
            <section>
              <div className="mb-5 flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
                <div>
                  <Eyebrow code="DIR">{t('directory.eyebrow')}</Eyebrow>
                  <h2 className="text-2xl font-semibold text-slate-900">{t('directory.title')}</h2>
                </div>
                <span className="font-mono text-[13px] tabular-nums text-slate-500">
                  {t('directory.count', { shown: filtered.length, total: totalAll })}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filtered.map((p, i) => (
                  <PartnerCard key={p.id} partner={p} t={t}
                    code={`${(TYPE_CFG[p.type] ?? TYPE_CFG.academic).code}-${String(i + 1).padStart(2, '0')}`} />
                ))}
              </div>
            </section>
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
            <Link to="/contact?subject=partnership"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-white px-6 py-3 text-[15px] font-semibold text-slate-900 shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 hover:bg-cyan-50">
              {t('cta.button')} <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
};

export default Partners;

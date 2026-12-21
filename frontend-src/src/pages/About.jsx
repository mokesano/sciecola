import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Clock, Users, Zap } from 'lucide-react';
import MetricHero, { Eyebrow, Panel } from '../components/layout/MetricHero';

/* ─── constants ─────────────────────────────────────────────────────────── */

const MISSION_ICONS = {
  global:    'M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  ai:        'M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z',
  community: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
};

// Bobot sama dengan SdgConfig di sangia-apis (KEYWORD/SIMILARITY/SUBSTANTIVE/CAUSAL_WEIGHT).
const TECH_CFG = {
  keyword:     { icon: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z', color: 'bg-indigo-500'  },
  similarity:  { icon: 'M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01', color: 'bg-emerald-500' },
  substantive: { icon: 'M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z', color: 'bg-amber-500' },
  causal:      { icon: 'M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1', color: 'bg-purple-500' },
};

const VALUE_ICONS = {
  transparency:   'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  collaboration:  'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  sustainability: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z',
  equity:         'M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3',
};

/* ─── component ──────────────────────────────────────────────────────────── */

const TILE = 'rounded-xl border border-slate-200 bg-white p-6 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md';

const IconBox = ({ d, className = 'bg-slate-900 text-cyan-300' }) => (
  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${className}`}>
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={d} />
    </svg>
  </div>
);

const SectionHead = ({ code, eyebrow, title, lead }) => (
  <div className="mb-6">
    <Eyebrow code={code}>{eyebrow}</Eyebrow>
    <h2 className="text-2xl font-semibold text-slate-900">{title}</h2>
    {lead && <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-slate-600">{lead}</p>}
  </div>
);

const About = () => {
  const { t } = useTranslation('about');

  const [stats, setStats]     = useState([]);
  const [statsLoading, setSL] = useState(true);

  useEffect(() => {
    setSL(true);
    fetch('/api/platform_stats.php')
      .then(r => r.json())
      .then(j => { if (j.status === 'success') setStats(j.data ?? []); })
      .catch(() => setStats([]))
      .finally(() => setSL(false));
  }, []);

  const techItems   = ['keyword', 'similarity', 'substantive', 'causal'];
  const missionKeys = ['global', 'ai', 'community'];
  const valueKeys   = ['transparency', 'collaboration', 'sustainability', 'equity'];

  // Panel hero: indikator langsung dari database; bila belum ada, fakta tetap metodologi.
  const heroMetrics = statsLoading
    ? [{ label: t('panel.loading'), value: '…' }]
    : stats.length > 0
      ? stats.slice(0, 4).map(s => ({ label: s.label, value: s.value }))
      : [
          { label: t('panel.sdgs'),       value: '17' },
          { label: t('panel.components'), value: String(techItems.length) },
          { label: t('panel.pillars'),    value: '4' },
          { label: t('panel.status'),     value: t('panel.online'), live: true },
        ];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: Zap, text: t('hero.kicker') }}
        title={t('header.title')}
        accent={t('hero.accent')}
        subtitle={t('header.subtitle')}
        panelTitle={stats.length > 0 ? t('panel.title_live') : t('panel.title')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-14 px-4 sm:px-6 lg:px-8">

        {/* M-01 Misi */}
        <Panel className="p-6 sm:p-8">
          <SectionHead code="M-01" eyebrow={t('eyebrow.mission')} title={t('mission.title')} lead={t('mission.paragraph')} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {missionKeys.map(key => (
              <div key={key} className={TILE}>
                <IconBox d={MISSION_ICONS[key]} />
                <h3 className="mt-4 font-semibold text-slate-900">{t(`mission.cards.${key}.title`)}</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{t(`mission.cards.${key}.description`)}</p>
              </div>
            ))}
          </div>
        </Panel>

        {/* T-02 Teknologi */}
        <section>
          <SectionHead code="T-02" eyebrow={t('eyebrow.tech')} title={t('tech.title')} lead={t('tech.subtitle')} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {techItems.map((key, i) => {
              const cfg    = TECH_CFG[key];
              const weight = Number(t(`tech.items.${key}.weight`)) || 0;
              return (
                <div key={key} className={TILE}>
                  <div className="flex items-start gap-4">
                    <IconBox d={cfg.icon} />
                    <div className="min-w-0 flex-grow">
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{`C-${String(i + 1).padStart(2, '0')}`}</p>
                      <h3 className="font-semibold text-slate-900">{t(`tech.items.${key}.title`)}</h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{t(`tech.items.${key}.description`)}</p>
                      <div className="mt-4 flex items-center gap-3">
                        <div className="h-1.5 flex-grow overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-500" style={{ width: `${weight}%` }} />
                        </div>
                        <span className="w-12 text-right font-mono text-[13px] font-semibold text-slate-700">{weight}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('tech.weight_note')}</p>
        </section>

        {/* D-03 Dampak dalam angka (dari database) */}
        <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-indigo-600/25 blur-3xl" />
          <div className="relative">
            <p className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-cyan-300">D-03</span>
              {t('eyebrow.stats')}
            </p>
            <h2 className="text-2xl font-semibold">{t('stats.title')}</h2>
            <p className="mt-2 max-w-3xl text-[15px] text-slate-300">{t('stats.subtitle')}</p>

            {statsLoading ? (
              <div className="flex items-center gap-3 py-10 text-slate-400">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
                {t('stats.loading')}
              </div>
            ) : stats.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-white/20 py-10 text-center text-slate-400">
                {t('stats.empty')}
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                {stats.map((s, idx) => (
                  <div key={s.key ?? idx} className="rounded-xl border border-white/10 bg-slate-900/60 px-4 py-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{s.label}</p>
                    <p className="mt-1 bg-gradient-to-r from-indigo-200 via-cyan-200 to-emerald-200 bg-clip-text text-2xl font-semibold text-transparent lg:text-3xl">{s.value}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* V-04 Nilai */}
        <section>
          <SectionHead code="V-04" eyebrow={t('eyebrow.values')} title={t('values.title')} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {valueKeys.map(key => (
              <div key={key} className={TILE}>
                <div className="flex items-start gap-4">
                  <IconBox d={VALUE_ICONS[key]} className="bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200" />
                  <div>
                    <h3 className="font-semibold text-slate-900">{t(`values.items.${key}.title`)}</h3>
                    <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{t(`values.items.${key}.description`)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Lihat juga */}
        <section>
          <SectionHead code="NAV" eyebrow={t('eyebrow.see_also')} title={t('see_also.title')} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              { to: '/about/history', Icon: Clock, key: 'history' },
              { to: '/about/teams',   Icon: Users, key: 'team' },
            ].map(({ to, Icon, key }) => (
              <Link key={key} to={to} className={`group flex items-center gap-4 ${TILE}`}>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-cyan-300">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-grow">
                  <h3 className="font-semibold text-slate-900 transition-colors group-hover:text-indigo-700">{t(`see_also.${key}.title`)}</h3>
                  <p className="text-[15px] text-slate-600">{t(`see_also.${key}.subtitle`)}</p>
                </div>
                <ArrowUpRight className="h-5 w-5 text-slate-300 transition-colors group-hover:text-indigo-600" />
              </Link>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-8 text-white">
          <div
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
            }}
          />
          <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-indigo-600/30 blur-3xl" />
          <div className="relative flex flex-col items-center justify-between gap-6 lg:flex-row">
            <div>
              <h2 className="flex items-center gap-2 text-2xl font-semibold">
                <Zap className="h-6 w-6 text-cyan-300" /> {t('cta.title')}
              </h2>
              <p className="mt-2 max-w-xl text-slate-300">{t('cta.subtitle')}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 lg:justify-end">
              <Link to="/" className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-indigo-500/20 transition-colors hover:bg-cyan-50">
                {t('cta.analyze')}
              </Link>
              <Link to="/contact" className="rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">
                {t('cta.contact')}
              </Link>
              <Link to="/docs/documentation" className="rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">
                {t('cta.learn')}
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};

export default About;

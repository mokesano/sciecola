import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Award, CalendarClock, ExternalLink, Flag, FlaskConical, Handshake, Star, Zap,
} from 'lucide-react';
import MetricHero, { Eyebrow, Panel } from '../components/layout/MetricHero';

/* ─── jenis peristiwa (sama dengan ENUM platform_timeline.event_type) ─────── */

const TYPE_CFG = {
  milestone:   { Icon: Flag,         dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  feature:     { Icon: Zap,          dot: 'bg-indigo-500',  chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  partnership: { Icon: Handshake,    dot: 'bg-violet-500',  chip: 'bg-violet-50 text-violet-700 ring-violet-200' },
  award:       { Icon: Award,        dot: 'bg-amber-500',   chip: 'bg-amber-50 text-amber-700 ring-amber-200' },
  research:    { Icon: FlaskConical, dot: 'bg-cyan-500',    chip: 'bg-cyan-50 text-cyan-700 ring-cyan-200' },
};
const TYPE_KEYS = Object.keys(TYPE_CFG);

/**
 * 'YYYY-MM-DD' dibaca sebagai tanggal lokal. new Date('2026-05-01') dibaca sebagai UTC,
 * sehingga di zona waktu negatif bisa bergeser ke hari (dan bulan) sebelumnya.
 */
const parseDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

const SectionHead = ({ code, eyebrow, title, lead, children }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <Eyebrow code={code}>{eyebrow}</Eyebrow>
      <h2 className="text-2xl font-semibold text-slate-900">{title}</h2>
      {lead && <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-slate-600">{lead}</p>}
    </div>
    {children}
  </div>
);

/* ─── satu peristiwa ─────────────────────────────────────────────────────── */

const EventCard = ({ event, t, locale }) => {
  const cfg  = TYPE_CFG[event.type] ?? TYPE_CFG.milestone;
  const date = parseDate(event.date);
  return (
    <li className="relative pl-10">
      {/* simpul di rel linimasa */}
      <span className="absolute left-0 top-5 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white ring-1 ring-slate-200">
        <span className={`h-2.5 w-2.5 rounded-full ${cfg.dot}`} />
      </span>

      <article className="group rounded-xl border border-slate-200 bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md">
        <div className="flex flex-col gap-4 sm:flex-row sm:gap-5">
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {date && (
                <time dateTime={event.date} className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-cyan-300">
                  {date.toLocaleDateString(locale, { day: '2-digit', month: 'short' }).toUpperCase()}
                </time>
              )}
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${cfg.chip}`}>
                <cfg.Icon className="h-3.5 w-3.5" />
                {t(`type_label.${event.type}`, { defaultValue: event.type })}
              </span>
              {event.is_featured && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[12px] font-semibold text-amber-700 ring-1 ring-amber-300">
                  <Star className="h-3 w-3 fill-current" /> {t('badge.featured')}
                </span>
              )}
            </div>

            <h3 className="text-lg font-semibold text-slate-900">{event.title}</h3>
            {event.description && (
              <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-slate-600">{event.description}</p>
            )}

            {(event.impact_area || event.link) && (
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                {event.impact_area && (
                  <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">
                    {t('impact_area')} · <span className="text-slate-600">{event.impact_area}</span>
                  </span>
                )}
                {event.link && (
                  <a href={event.link} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[14px] font-semibold text-indigo-700 hover:text-indigo-900">
                    {t('action.learn_more')} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            )}
          </div>

          {event.image_url && (
            <img src={event.image_url} alt="" loading="lazy"
              className="h-40 w-full shrink-0 rounded-lg object-cover ring-1 ring-slate-200 sm:h-24 sm:w-36" />
          )}
        </div>
      </article>
    </li>
  );
};

/* ─── halaman ────────────────────────────────────────────────────────────── */

const STAT_KEYS = ['articles', 'researchers', 'journals', 'sdgs', 'citations'];

const History = () => {
  const { t, i18n } = useTranslation('history');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';

  const [timeline, setTimeline]     = useState({});
  const [total, setTotal]           = useState(0);
  const [unavailable, setUnavail]   = useState(false);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState(null);
  const [featuredOnly, setFeatured] = useState(false);

  const [stats, setStats]               = useState([]);
  const [statsLoading, setStatsLoading] = useState(true);

  const fetchTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // 500 = batas maksimum endpoint, agar hitungan di panel mencakup seluruh linimasa.
      const res = await fetch('/api/platform_timeline.php?limit=500&sort=date');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || 'error');
      setTimeline(json.timeline ?? {});
      setTotal(Number(json.total) || 0);
      setUnavail(json.data_source === 'unavailable');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTimeline();
    setStatsLoading(true);
    fetch('/api/platform_stats.php')
      .then(r => r.json())
      .then(j => { if (j.status === 'success') setStats(j.data ?? []); })
      .catch(() => setStats([]))
      .finally(() => setStatsLoading(false));
  }, [fetchTimeline]);

  /* Tahun terbaru di atas; peristiwa dalam satu tahun sudah urut tanggal terbaru dari API. */
  const groups = useMemo(() => Object.keys(timeline)
    .sort((a, b) => Number(b) - Number(a))
    .map(year => ({ year, events: timeline[year] ?? [] }))
    .filter(g => g.events.length > 0), [timeline]);

  const allEvents = useMemo(() => groups.flatMap(g => g.events), [groups]);
  const featuredCount = allEvents.filter(e => e.is_featured).length;
  const typeCounts = TYPE_KEYS
    .map(k => ({ k, n: allEvents.filter(e => e.type === k).length }))
    .filter(x => x.n > 0);

  const visible = groups
    .map(g => ({ ...g, events: g.events.filter(e => !featuredOnly || e.is_featured) }))
    .filter(g => g.events.length > 0);

  const firstYear = groups.length ? groups[groups.length - 1].year : null;
  const latest    = allEvents.length ? parseDate(allEvents[0].date) : null;

  /* Panel hero: semua angka dihitung dari linimasa yang dimuat. */
  const heroMetrics = loading
    ? [{ label: t('panel.loading'), value: '…', wide: true }]
    : error || unavailable
      ? [{ label: t('panel.status'), value: t('panel.unavailable'), wide: true }]
      : [
          { label: t('panel.events'),   value: total.toLocaleString(locale) },
          { label: t('panel.featured'), value: featuredCount.toLocaleString(locale) },
          { label: t('panel.since'),    value: firstYear ?? '—' },
          { label: t('panel.latest'),   value: latest ? latest.toLocaleDateString(locale, { month: 'short', year: 'numeric' }) : '—' },
        ];

  const filterBtn = (on) => `rounded-lg px-3.5 py-1.5 text-[14px] font-medium transition-colors ${
    on ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-slate-900'}`;

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        trail={[{ to: '/about', label: t('breadcrumb.about') }]}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: CalendarClock, text: t('hero.kicker') }}
        title={t('header.title')}
        accent={t('hero.accent')}
        subtitle={t('header.subtitle')}
        panelTitle={t('panel.title')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-14 px-4 sm:px-6 lg:px-8">

        {/* L-01 Linimasa */}
        <Panel className="p-6 sm:p-8">
          <SectionHead code="L-01" eyebrow={t('eyebrow.timeline')} title={t('timeline.title')} lead={t('timeline.lead')}>
            {allEvents.length > 0 && (
              <div className="inline-flex rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200" role="group" aria-label={t('filter.label')}>
                <button type="button" onClick={() => setFeatured(false)} aria-pressed={!featuredOnly} className={filterBtn(!featuredOnly)}>
                  {t('filter.all')} <span className="ml-1 font-mono text-[12px] opacity-70">{allEvents.length}</span>
                </button>
                <button type="button" onClick={() => setFeatured(true)} aria-pressed={featuredOnly} className={filterBtn(featuredOnly)}>
                  {t('filter.featured')} <span className="ml-1 font-mono text-[12px] opacity-70">{featuredCount}</span>
                </button>
              </div>
            )}
          </SectionHead>

          {/* Legenda jenis peristiwa (hanya jenis yang ada) */}
          {typeCounts.length > 0 && (
            <div className="mb-8 flex flex-wrap gap-2">
              {typeCounts.map(({ k, n }) => {
                const cfg = TYPE_CFG[k];
                return (
                  <span key={k} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] text-slate-600">
                    <span className={`h-2 w-2 rounded-full ${cfg.dot}`} />
                    {t(`type_label.${k}`)}
                    <span className="font-mono text-[12px] font-semibold text-slate-900">{n}</span>
                  </span>
                );
              })}
            </div>
          )}

          {loading && (
            <div className="flex items-center justify-center gap-3 py-20 text-slate-500">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
              {t('loading')}
            </div>
          )}

          {error && !loading && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-rose-200 bg-rose-50/50 py-14">
              <p className="font-medium text-rose-700">{t('error')}</p>
              <button type="button" onClick={fetchTimeline}
                className="rounded-lg bg-slate-900 px-5 py-2 text-[15px] font-medium text-white transition-colors hover:bg-slate-800">
                {t('retry')}
              </button>
            </div>
          )}

          {!loading && !error && groups.length === 0 && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-cyan-300">
                <CalendarClock className="h-6 w-6" />
              </div>
              <p className="font-semibold text-slate-900">{unavailable ? t('unavailable.title') : t('empty.title')}</p>
              <p className="max-w-sm text-[15px] text-slate-500">{unavailable ? t('unavailable.subtitle') : t('empty.subtitle')}</p>
            </div>
          )}

          {!loading && !error && visible.length > 0 && (
            <div className="space-y-12">
              {visible.map(({ year, events }) => (
                <section key={year} className="grid gap-6 lg:grid-cols-[140px_1fr]">
                  {/* Tahun: menempel saat digulir di layar lebar */}
                  <div className="lg:sticky lg:top-24 lg:self-start">
                    <p className="bg-gradient-to-r from-indigo-600 via-cyan-600 to-emerald-600 bg-clip-text font-mono text-4xl font-semibold tracking-tight text-transparent">
                      {year}
                    </p>
                    <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">
                      {t('timeline.count', { n: events.length })}
                    </p>
                  </div>

                  <ol className="relative space-y-4">
                    {/* rel vertikal */}
                    <span aria-hidden="true" className="absolute bottom-2 left-[10px] top-2 w-px bg-gradient-to-b from-indigo-300 via-slate-200 to-transparent" />
                    {events.map((event, idx) => (
                      <EventCard key={event.id ?? idx} event={event} t={t} locale={locale} />
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </Panel>

        {/* D-02 Platform hari ini (dari database) */}
        <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-indigo-600/25 blur-3xl" />
          <div className="relative">
            <p className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-cyan-300">D-02</span>
              {t('eyebrow.today')}
            </p>
            <h2 className="text-2xl font-semibold">{t('summary.title')}</h2>
            <p className="mt-2 max-w-3xl text-[15px] text-slate-300">{t('summary.subtitle')}</p>

            {statsLoading ? (
              <div className="flex items-center gap-3 py-10 text-slate-400">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
                {t('summary.loading')}
              </div>
            ) : stats.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-white/20 py-10 text-center text-slate-400">
                {t('summary.empty')}
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                {stats.map((s, idx) => (
                  <div key={s.key ?? idx} className="rounded-xl border border-white/10 bg-slate-900/60 px-4 py-4">
                    {/* Label diterjemahkan lewat key; label API (bahasa Indonesia) sebagai cadangan. */}
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">
                      {STAT_KEYS.includes(s.key) ? t(`summary.labels.${s.key}`) : s.label}
                    </p>
                    <p className="mt-1 bg-gradient-to-r from-indigo-200 via-cyan-200 to-emerald-200 bg-clip-text text-2xl font-semibold text-transparent lg:text-3xl">
                      {typeof s.raw === 'number' ? s.raw.toLocaleString(locale) : s.value}
                    </p>
                  </div>
                ))}
              </div>
            )}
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
              <Link to="/sponsors/become-sponsor" className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-indigo-500/20 transition-colors hover:bg-cyan-50">
                {t('cta.sponsor')}
              </Link>
              <Link to="/contact" className="rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">
                {t('cta.contact')}
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};

export default History;

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Activity, AlertTriangle, CheckCircle2, CircleDot, Clock, ExternalLink, LayoutGrid, List, RefreshCw, Wrench, XCircle } from 'lucide-react';
import { BarChart, Bar, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import useMediaQuery from '../hooks/useMediaQuery';

/*
 * Status Sistem (/system-status) — api/wrapper/system_status.php → src/Status/StatusMonitor.php.
 *   Sumber: pemeriksaan internal (selalu, riwayat di tabel status_checks), UptimeRobot dan
 *   Atlassian Statuspage (opsional, diatur di .env server; kunci tidak pernah sampai ke browser).
 *   Hero ringkas: status keseluruhan + sumber data.  S-01 insiden aktif & pemeliharaan.
 *   S-02 angka utama.  S-03 komponen (Kartu/Daftar, uptime harian 90 hari, Recharts).
 *   S-04 waktu respons (Recharts).  S-05 riwayat insiden 14 hari.  Muat ulang otomatis 60 dtk.
 */

const REFRESH = 60;
const WIDTH = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8';
const RANK = { operational: 0, under_maintenance: 1, degraded_performance: 2, partial_outage: 3, major_outage: 4 };
const TONE = {
  operational:          { dot: '#10b981', pill: 'border-emerald-200 bg-emerald-50 text-emerald-700', Icon: CheckCircle2 },
  degraded_performance: { dot: '#f59e0b', pill: 'border-amber-200 bg-amber-50 text-amber-700', Icon: AlertTriangle },
  partial_outage:       { dot: '#f97316', pill: 'border-orange-200 bg-orange-50 text-orange-700', Icon: AlertTriangle },
  major_outage:         { dot: '#ef4444', pill: 'border-red-200 bg-red-50 text-red-700', Icon: XCircle },
  under_maintenance:    { dot: '#3b82f6', pill: 'border-blue-200 bg-blue-50 text-blue-700', Icon: Wrench },
  unknown:              { dot: '#94a3b8', pill: 'border-slate-200 bg-slate-50 text-slate-600', Icon: CircleDot },
};
const HERO_GLOW = {
  operational: 'rgba(16,185,129,0.20)', degraded_performance: 'rgba(245,158,11,0.20)', partial_outage: 'rgba(249,115,22,0.22)',
  major_outage: 'rgba(239,68,68,0.24)', under_maintenance: 'rgba(59,130,246,0.22)', unknown: 'rgba(148,163,184,0.16)',
};
const LINE_COLORS = ['#6366f1', '#06b6d4', '#f59e0b', '#ec4899', '#10b981', '#8b5cf6'];
const NO_DATA = '#e2e8f0';

const tone = (s) => TONE[s] ?? TONE.unknown;

/** Warna batang harian: dari uptime, dipertajam oleh status terburuk hari itu (pemeriksaan internal). */
const dayColor = (d) => {
  if (!d || d.uptime === null || d.uptime === undefined) return NO_DATA;
  if (d.uptime >= 99.9) return d.worst && RANK[d.worst] >= 2 ? TONE.degraded_performance.dot : TONE.operational.dot;
  if (d.uptime >= 99) return '#84cc16';
  if (d.uptime >= 95) return TONE.degraded_performance.dot;
  if (d.uptime >= 80) return TONE.partial_outage.dot;
  return TONE.major_outage.dot;
};

const useAgo = (t) => useCallback((iso, now) => {
  if (!iso) return '—';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 10) return t('ago.now');
  if (s < 60) return t('ago.s', { n: s });
  if (s < 3600) return t('ago.m', { n: Math.floor(s / 60) });
  if (s < 86400) return t('ago.h', { n: Math.floor(s / 3600) });
  return t('ago.d', { n: Math.floor(s / 86400) });
}, [t]);

const fmtDur = (t, ms) => {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return t('dur.m', { n: m });
  if (m < 1440) return t('dur.h', { h: Math.floor(m / 60), m: m % 60 });
  return t('dur.d', { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60) });
};

/* ─── Komponen kecil ─────────────────────────────────────────────────────── */

const StatusPill = ({ status, t, size = 'sm' }) => {
  const k = TONE[status] ? status : 'unknown';
  const { pill, Icon } = tone(k);
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold ${pill} ${size === 'lg' ? 'px-3 py-1 text-[14px]' : 'px-2.5 py-0.5 text-[13px]'}`}>
      <Icon className={size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5'} /> {t(`status.${k}`)}
    </span>
  );
};

const SourceBadge = ({ source, t }) => (
  <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-slate-500">
    {t(`source_badge.${source}`)}
  </span>
);

const ViewToggle = ({ view, setView, t }) => (
  <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('view.label')}>
    {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
      <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
        <Icon className="h-4 w-4" /> {t(`view.${v}`)}
      </button>
    ))}
  </div>
);

const SectionHead = ({ title, lead, right }) => (
  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <h2 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h2>
      {lead && <p className="mt-1 max-w-3xl text-[14px] text-slate-500">{lead}</p>}
    </div>
    {right}
  </div>
);

/** Batang uptime harian (Recharts): satu batang per hari, warna menurut uptime. */
const UptimeBars = ({ days, height = 34, t, locale }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={days.map((d) => ({ ...d, v: 1 }))} margin={{ top: 0, right: 0, bottom: 0, left: 0 }} barCategoryGap={1.5}>
      <XAxis dataKey="date" hide />
      <YAxis hide domain={[0, 1]} />
      <Tooltip cursor={{ fill: 'rgba(15,23,42,0.06)' }} wrapperStyle={{ outline: 'none', zIndex: 30 }}
        content={({ active, payload }) => {
          const d = active && payload?.[0]?.payload;
          if (!d) return null;
          return (
            <div className="rounded-xl border border-white/10 bg-slate-950/95 px-3 py-2 text-[12px] text-slate-200 shadow-xl">
              <p className="font-semibold text-white">{new Date(`${d.date}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</p>
              <p className="mt-0.5 font-mono">{d.uptime === null || d.uptime === undefined ? t('components.no_data') : t('components.uptime', { v: d.uptime.toFixed(2) })}</p>
            </div>
          );
        }} />
      <Bar dataKey="v" radius={[2, 2, 2, 2]} isAnimationActive={false}>
        {days.map((d) => <Cell key={d.date} fill={dayColor(d)} />)}
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);

const compName = (c, t) => c.name ?? t(`components.names.${c.id}`, { defaultValue: c.id });
const pct = (v) => (v === null || v === undefined ? '—' : `${Number(v).toFixed(v >= 99.995 ? 0 : 2)}%`);

const ComponentRow = ({ c, t, locale, span }) => {
  const days = c.days ? c.days.slice(-span) : null;
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: tone(c.status).dot }} />
        <p className="min-w-0 font-medium text-slate-900">{compName(c, t)}</p>
        <SourceBadge source={c.source} t={t} />
        <div className="ml-auto flex items-center gap-3">
          {c.latencyMs !== null && c.latencyMs !== undefined && <span className="font-mono text-[13px] text-slate-500">{t('components.latency', { ms: c.latencyMs })}</span>}
          {c.uptime?.d90 !== null && c.uptime?.d90 !== undefined && <span className="font-mono text-[13px] text-slate-500">{pct(c.uptime.d90)}</span>}
          <StatusPill status={c.status} t={t} />
        </div>
      </div>
      {c.source === 'internal' && <p className="mt-1 pl-5 text-[13px] text-slate-500">{t(`components.desc.${c.id}`, { defaultValue: '' })}</p>}
      {c.message && c.status !== 'operational' && <p className="mt-1 pl-5 text-[13px] text-slate-600">{c.message}</p>}
      {days && (
        <div className="mt-3">
          <UptimeBars days={days} t={t} locale={locale} />
          <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-400">
            <span>{t('components.days_ago', { n: span })}</span><span>{t('components.today')}</span>
          </div>
        </div>
      )}
    </div>
  );
};

const ComponentCard = ({ c, t, locale }) => (
  <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">{compName(c, t)}</p>
        <div className="mt-1"><SourceBadge source={c.source} t={t} /></div>
      </div>
      <StatusPill status={c.status} t={t} />
    </div>
    {c.source === 'internal' && <p className="mt-2 text-[13px] text-slate-500">{t(`components.desc.${c.id}`, { defaultValue: '' })}</p>}
    {c.message && c.status !== 'operational' && <p className="mt-2 text-[13px] text-slate-600">{c.message}</p>}
    {c.uptime && (
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {['d1', 'd7', 'd30'].map((k) => (
          <div key={k} className="rounded-xl bg-slate-50 px-2.5 py-2">
            <dt className="text-[11px] text-slate-500">{t(`components.${k}`)}</dt>
            <dd className="font-mono text-[14px] font-semibold text-slate-900">{pct(c.uptime[k])}</dd>
          </div>
        ))}
      </dl>
    )}
    {c.days && (
      <div className="mt-4">
        <UptimeBars days={c.days.slice(-30)} height={28} t={t} locale={locale} />
        <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-400">
          <span>{t('components.days_ago', { n: 30 })}</span><span>{t('components.today')}</span>
        </div>
      </div>
    )}
    {c.latencyMs !== null && c.latencyMs !== undefined && (
      <p className="mt-auto pt-3 text-[13px] text-slate-500"><Clock className="mr-1 inline h-3.5 w-3.5" />{t('components.latency', { ms: c.latencyMs })}</p>
    )}
  </article>
);

const incidentTitle = (i, t, names) => i.title || t('history.auto_title', {
  component: i.componentName || names[i.component] || i.component,
  impact: t(`status.${i.impact}`, { defaultValue: i.impact }),
});

const IncidentCard = ({ i, t, locale, names, active }) => {
  const k = TONE[i.impact] ? i.impact : 'unknown';
  const end = i.resolvedAt ? new Date(i.resolvedAt).getTime() : Date.now();
  return (
    <article className={`rounded-2xl border bg-white p-5 ${active ? 'shadow-sm' : ''}`} style={{ borderColor: active ? tone(k).dot : '#e2e8f0' }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: tone(k).dot }} />
        <h3 className="font-semibold text-slate-900">{incidentTitle(i, t, names)}</h3>
        <SourceBadge source={i.source} t={t} />
        {i.status && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px] font-medium text-slate-600">{t(`update_status.${i.status}`, { defaultValue: i.status })}</span>}
        {i.url && (
          <a href={i.url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-indigo-600 hover:text-indigo-800">
            {t('active.view')} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
      <p className="mt-1 text-[13px] text-slate-500">
        {new Date(i.startedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
        {' · '}
        {i.resolvedAt ? t('history.duration', { d: fmtDur(t, end - new Date(i.startedAt).getTime()) }) : t('history.ongoing')}
      </p>
      {i.updates?.length > 0 && (
        <ol className="mt-3 space-y-2 border-l border-slate-200 pl-4">
          {i.updates.map((u, n) => (
            <li key={n} className="text-[14px] text-slate-700">
              <span className="font-semibold text-slate-900">{t(`update_status.${u.status}`, { defaultValue: u.status })}</span>
              {u.body ? ` — ${u.body}` : ''}
              {u.at && <span className="ml-2 font-mono text-[12px] text-slate-400">{new Date(u.at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</span>}
            </li>
          ))}
        </ol>
      )}
    </article>
  );
};

/* ─── Halaman ────────────────────────────────────────────────────────────── */

const SystemStatus = () => {
  const { t, i18n } = useTranslation('system_status');
  const locale = i18n.language === 'en' ? 'en-US' : 'id-ID';
  const ago = useAgo(t);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const [view, setView] = useState('list');
  const [series, setSeries] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/system_status.php', { cache: 'no-store', headers: { Accept: 'application/json' } });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') throw new Error('bad');
      setData(json.data);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setLoadedAt(Date.now());
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, REFRESH - Math.round((now - loadedAt) / 1000));
  useEffect(() => {
    if (left === 0 && !loading && document.visibilityState === 'visible') load();
  }, [left, loading, load]);

  const comps = data?.components ?? [];
  const names = useMemo(() => Object.fromEntries(comps.map((c) => [c.id, compName(c, t)])), [comps, t]);
  const groups = useMemo(() => {
    const m = new Map();
    for (const c of comps) {
      const g = c.group === 'internal' ? t('components.groups.internal') : c.group;
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(c);
    }
    return [...m.entries()];
  }, [comps, t]);

  const overall = error && !data ? 'unknown' : data?.overall ?? 'unknown';
  const OverallIcon = tone(overall).Icon;
  const overallText = loading && !data ? t('overall.loading') : error && !data ? t('overall.error') : t(`overall.${overall}`);

  const up30 = comps.map((c) => c.uptime?.d30).filter((v) => v !== null && v !== undefined);
  const lats = comps.map((c) => c.latencyMs).filter((v) => v !== null && v !== undefined);
  const active = data?.incidents?.active ?? [];
  const history = data?.incidents?.history ?? [];
  const maint = data?.maintenances ?? [];
  const histDays = data?.historyDays ?? 14;

  // Waktu respons: satu garis per komponen yang punya titik latensi.
  const lineComps = comps.filter((c) => (c.latency ?? []).length > 1);
  const shown = series ?? lineComps.map((c) => c.id);
  const lineData = useMemo(() => {
    const byT = new Map();
    for (const c of lineComps) {
      for (const p of c.latency) {
        const k = new Date(p.t);
        k.setMinutes(0, 0, 0);
        const key = k.toISOString();
        if (!byT.has(key)) byT.set(key, { t: key });
        byT.get(key)[c.id] = p.ms;
      }
    }
    return [...byT.values()].sort((a, b) => a.t.localeCompare(b.t));
  }, [lineComps]);

  const historyByDay = useMemo(() => {
    const m = new Map();
    for (const i of history) {
      const d = new Date(i.startedAt).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      if (!m.has(d)) m.set(d, []);
      m.get(d).push(i);
    }
    return [...m.entries()];
  }, [history, locale]);

  const sources = data?.sources ?? {};
  const statuspageUrl = sources.statuspage?.enabled ? sources.statuspage.url : null;

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero ringkas: status keseluruhan ── */}
      <section className="relative overflow-hidden bg-[#050b16] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: `radial-gradient(ellipse at 80% 30%, ${HERO_GLOW[overall] ?? HERO_GLOW.unknown}, transparent 55%), radial-gradient(ellipse at 5% 10%, rgba(129,140,248,0.12), transparent 45%)` }} />
        <div className={`relative ${WIDTH} py-10 lg:py-12`}>
          <nav className="mb-6 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
            <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
            <span className="text-slate-700">/</span>
            <span className="text-slate-300">{t('breadcrumb.current')}</span>
          </nav>
          <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div className="min-w-0">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[13px] font-medium text-cyan-200">
                <Activity className="h-4 w-4" /> {t('kicker')}
              </p>
              <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('title')}</h1>
              <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-slate-300">{t('subtitle')}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur sm:p-6">
              <div className="flex items-center gap-4">
                <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: `${tone(overall).dot}26` }}>
                  {/* denyut sama dengan titik peta monitoring (WorldPointMap): 2,5 detik, linear */}
                  {overall === 'operational' && <span className="status-pulse absolute inset-0 rounded-2xl" style={{ backgroundColor: tone(overall).dot }} />}
                  <OverallIcon className="relative h-7 w-7" style={{ color: tone(overall).dot }} />
                </span>
                <div className="min-w-0">
                  <p className="text-xl font-semibold sm:text-2xl">{overallText}</p>
                  {data && <p className="mt-1 text-[14px] text-slate-400">{t('checked', { ago: ago(data.checkedAt, now) })}</p>}
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
                <span className="mr-1 font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">{t('sources.label')}</span>
                {['internal', 'uptimerobot', 'statuspage'].map((k) => {
                  const s = sources[k];
                  if (!s) return null;
                  const state = !s.enabled ? 'off' : s.stale ? 'stale' : s.ok === false ? 'error' : 'on';
                  const color = state === 'on' ? '#34d399' : state === 'off' ? '#64748b' : '#fbbf24';
                  return (
                    <span key={k} title={t(`sources.${state}`)}
                      className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[12px] ${state === 'off' ? 'text-slate-500' : 'text-slate-200'}`}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                      {t(`sources.${k}`)}{(state === 'stale' || state === 'error') && <span className="text-slate-500">· {t(`sources.${state}`)}</span>}
                    </span>
                  );
                })}
                <button type="button" onClick={load} disabled={loading}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[13px] font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50">
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {loading ? t('refresh') : t('next_refresh', { s: left })}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className={`${WIDTH} space-y-10 pt-8`}>
        {/* S-01 Insiden aktif & pemeliharaan */}
        {active.length > 0 && (
          <section>
            <SectionHead title={t('active.title')} />
            <div className="space-y-3">
              {active.map((i) => <IncidentCard key={i.id} i={i} t={t} locale={locale} names={names} active />)}
            </div>
          </section>
        )}
        {maint.length > 0 && (
          <section>
            <SectionHead title={t('maintenance.title')} />
            <div className="grid gap-3 md:grid-cols-2">
              {maint.map((m) => (
                <article key={m.id} className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5">
                  <div className="flex items-center gap-2">
                    <Wrench className="h-4 w-4 text-blue-600" />
                    <h3 className="font-semibold text-slate-900">{m.title}</h3>
                    <SourceBadge source={m.source} t={t} />
                  </div>
                  {m.scheduledFor && (
                    <p className="mt-1 text-[13px] text-slate-600">{t('maintenance.window', {
                      from: new Date(m.scheduledFor).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }),
                      to: m.scheduledUntil ? new Date(m.scheduledUntil).toLocaleString(locale, { timeStyle: 'short' }) : '…',
                    })}{m.componentName ? ` · ${m.componentName}` : ''}</p>
                  )}
                  {m.updates?.[0]?.body && <p className="mt-2 text-[14px] text-slate-700">{m.updates[0].body}</p>}
                </article>
              ))}
            </div>
          </section>
        )}

        {/* S-02 Angka utama */}
        {data && (
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { k: 'uptime30', v: up30.length ? pct(up30.reduce((a, b) => a + b, 0) / up30.length) : '—', note: t('kpi.uptime30_note') },
              { k: 'latency', v: lats.length ? `${Math.round(lats.reduce((a, b) => a + b, 0) / lats.length)} ms` : '—', note: t('kpi.latency_note') },
              { k: 'active', v: String(active.length), note: active.length ? null : t('kpi.active_none') },
              { k: 'history', v: String(history.length), note: t('kpi.history_note'), label: t('kpi.history', { n: histDays }) },
            ].map((s) => (
              <div key={s.k} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-[13px] text-slate-500">{s.label ?? t(`kpi.${s.k}`)}</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-900">{s.v}</p>
                {s.note && <p className="mt-0.5 text-[12px] text-slate-400">{s.note}</p>}
              </div>
            ))}
          </section>
        )}

        {/* S-03 Komponen */}
        {comps.length > 0 && (
          <section>
            <SectionHead title={t('components.title')} lead={t('components.lead')} />
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="text-[14px] text-slate-500">{t('components.showing', { n: comps.length })}</p>
              <ViewToggle view={view} setView={setView} t={t} />
            </div>
            <div className="space-y-6">
              {groups.map(([g, list]) => (
                <div key={g}>
                  <div className="mb-2 flex items-center gap-2">
                    <h3 className="text-[15px] font-semibold text-slate-800">{g}</h3>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tone(list.reduce((w, c) => (RANK[c.status] ?? 0) > (RANK[w] ?? 0) ? c.status : w, 'operational')).dot }} />
                  </div>
                  {view === 'list' ? (
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      {list.map((c) => <ComponentRow key={c.id} c={c} t={t} locale={locale} span={isDesktop ? 90 : 30} />)}
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {list.map((c) => <ComponentCard key={c.id} c={c} t={t} locale={locale} />)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* S-04 Waktu respons */}
        {lineData.length > 1 && (
          <section>
            <SectionHead title={t('latency.title')} lead={t('latency.lead')}
              right={lineComps.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {lineComps.map((c, n) => {
                    const on = shown.includes(c.id);
                    return (
                      <button key={c.id} type="button" aria-pressed={on}
                        onClick={() => setSeries(on ? shown.filter((x) => x !== c.id) : [...shown, c.id])}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium ${on ? 'border-slate-300 bg-white text-slate-800' : 'border-slate-200 bg-slate-50 text-slate-400'}`}>
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: on ? LINE_COLORS[n % LINE_COLORS.length] : '#cbd5e1' }} /> {compName(c, t)}
                      </button>
                    );
                  })}
                </div>
              )} />
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={lineData} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="t" tickFormatter={(v) => new Date(v).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                    tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={28} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} axisLine={false} unit=" ms" width={64} />
                  <Tooltip wrapperStyle={{ outline: 'none' }} content={({ active: a, payload, label }) => (a && payload?.length ? (
                    <div className="rounded-xl border border-white/10 bg-slate-950/95 px-3 py-2 text-[12px] text-slate-200 shadow-xl">
                      <p className="font-semibold text-white">{new Date(label).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</p>
                      {payload.map((p) => <p key={p.dataKey} className="font-mono" style={{ color: p.color }}>{names[p.dataKey]}: {p.value} ms</p>)}
                    </div>
                  ) : null)} />
                  {lineComps.map((c, n) => shown.includes(c.id) && (
                    <Line key={c.id} type="monotone" dataKey={c.id} stroke={LINE_COLORS[n % LINE_COLORS.length]} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        {/* S-05 Riwayat insiden */}
        {data && (
          <section>
            <SectionHead title={t('history.title')} lead={t('history.lead', { n: histDays })} />
            {historyByDay.length === 0 ? (
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-[15px] text-slate-600 shadow-sm">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" /> {t('history.none', { n: histDays })}
              </div>
            ) : (
              <div className="space-y-6">
                {historyByDay.map(([day, list]) => (
                  <div key={day}>
                    <h3 className="mb-2 border-b border-slate-200 pb-2 text-[15px] font-semibold text-slate-800">{day}</h3>
                    <div className="space-y-3">
                      {list.map((i) => <IncidentCard key={i.id} i={i} t={t} locale={locale} names={names} />)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Bantuan */}
        <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{t('cta.title')}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{t('cta.lead')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {statuspageUrl && (
              <a href={statuspageUrl} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50">
                {t('cta.subscribe')} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <Link to="/help" className="inline-flex items-center rounded-lg border border-slate-200 px-4 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50">{t('cta.help')}</Link>
            <a href="mailto:support@sciecola.com" className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-[14px] font-medium text-white hover:bg-slate-800">{t('cta.report')}</a>
          </div>
        </section>
      </div>
    </main>
  );
};

export default SystemStatus;

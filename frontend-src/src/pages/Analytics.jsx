import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Activity, ArrowUpRight, BarChart3, Download, LayoutGrid, List } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { CountUp, Reveal, at } from '../components/shared/Viz';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import { countryFlag } from '../components/rankings/countryFlag';
import { countryName } from '../utils/countryName';
import useMediaQuery from '../hooks/useMediaQuery';

/*
 * Dasbor Analitik (/analytics) — api/wrapper/analytics.php.
 *   Hero : kolom karya per tahun (bagian berwarna = karya ber-SDG), tahun berjalan bergaris putus.
 *   Bagian (bernomor A-xx sesuai yang tampil; bagian tanpa data tidak dirender):
 *     tren tahunan · portofolio SDG (Kartu/Daftar) · keterkaitan SDG · sebaran sitasi ·
 *     jurnal · peneliti · institusi (Kartu/Daftar) · jenis dokumen · kelengkapan data ·
 *     analisis lanjutan · metode.
 */

const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
const PERIODS = [3, 5, 10, 0];
const TREND_METRICS = ['works', 'citations', 'researchers', 'new_researchers', 'sdg_works', 'cited_share'];
const SDG_SORTS = ['works', 'cpp', 'growth', 'researchers'];
const EXPLORE = [
  { k: 'sdgs', to: '/sdgs' },
  { k: 'impact', to: '/article-impact' },
  { k: 'distribution', to: '/researcher-distribution' },
  { k: 'leaderboard', to: '/leaderboard' },
  { k: 'trends', to: '/trends-analysis' },
  { k: 'overview', to: '/platform-overview' },
];

/* ─── Komponen kecil ─────────────────────────────────────────────────────── */

const SdgIcon = ({ n, className = 'h-7 w-7' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded font-mono text-[10px] font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] }}>
    {n}
    <img src={`/assets/sdgs/icons/sdg-${n}.svg`} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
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

/** Baris jumlah butir + tombol Kartu/Daftar di kanan. */
const CountRow = ({ children, view, setView, t }) => (
  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">{children}</p>
    <ViewToggle view={view} setView={setView} t={t} />
  </div>
);

const Head = ({ code, eyebrow, title, lead, children }) => (
  <>
    <Eyebrow code={code}>{eyebrow}</Eyebrow>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
        {lead && <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{lead}</p>}
      </div>
      {children}
    </div>
  </>
);

const Pills = ({ options, value, onChange, label }) => (
  <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-0.5">
    {options.map((o) => (
      <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
        className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[14px] font-medium transition-colors ${value === o.value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
        {o.label}
      </button>
    ))}
  </div>
);

const Growth = ({ g, fmt1, className = '' }) => {
  if (!g || g.pct === null || g.pct === undefined) return <span className={`font-mono text-[12px] text-slate-400 ${className}`}>—</span>;
  const up = g.pct > 0;
  const flat = g.pct === 0;
  return (
    <span className={`font-mono text-[12px] font-semibold ${flat ? 'text-slate-500' : up ? 'text-emerald-600' : 'text-rose-600'} ${className}`}>
      {flat ? '±' : up ? '▲ ' : '▼ '}{fmt1(Math.abs(g.pct))}%
    </span>
  );
};

const Bar = ({ pct, color = '#06b6d4', className = 'h-1.5' }) => (
  <div className={`w-full overflow-hidden rounded-full bg-slate-100 ${className}`}>
    <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%`, backgroundColor: color }} />
  </div>
);

const Spark = ({ values, color, partialLast }) => {
  const max = Math.max(1, ...values);
  if (values.length < 2) return null;
  const W = 96; const H = 28;
  const pts = values.map((v, i) => [i * (W / (values.length - 1)), H - 3 - (v / max) * (H - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-24 shrink-0" aria-hidden="true">
      <path d={`${d}L${W},${H}L0,${H}Z`} fill={color} opacity="0.12" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeDasharray={partialLast ? undefined : undefined} />
      <circle cx={last[0]} cy={last[1]} r="2.4" fill={partialLast ? '#fff' : color} stroke={color} strokeWidth="1.4" />
    </svg>
  );
};

const Stat = ({ label, value, hint }) => (
  <div className="min-w-0" title={hint}>
    <p className="truncate font-mono text-[10px] uppercase tracking-[0.08em] text-slate-500">{label}</p>
    <p className="mt-1 font-mono text-[15px] font-semibold text-slate-900">{value}</p>
  </div>
);

/* ─── Hero: kolom karya per tahun ────────────────────────────────────────── */

const HeroColumns = ({ yearly, t, fmt, fmt1, compact }) => {
  const [hover, setHover] = useState(null);
  if (!yearly.length) return <p className="py-24 text-center text-slate-500">{t('hero.no_years')}</p>;
  const W = compact ? 360 : 640; const H = compact ? 220 : 250; const L = compact ? 34 : 40; const B = 26; const T = 10;
  const max = Math.max(1, ...yearly.map((y) => y.works));
  const step = (W - L) / yearly.length;
  const bw = Math.max(4, Math.min(36, step * 0.62));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const every = Math.ceil(yearly.length / (compact ? 6 : 12));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const h = hover !== null ? yearly[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('hero.chart_aria')} onMouseLeave={() => setHover(null)}>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="rgba(148,163,184,0.15)" />
            <text x={L - 8} y={y(v) + 3} textAnchor="end" className="fill-slate-500 font-mono" fontSize="10">{fmt(v)}</text>
          </g>
        ))}
        {yearly.map((d, i) => {
          const x = L + i * step + (step - bw) / 2;
          const top = y(d.works);
          const mid = y(d.sdg_works);
          return (
            <g key={d.year} onMouseEnter={() => setHover(i)} className="cursor-default">
              <rect x={L + i * step} y={T} width={step} height={H - T - B} fill="transparent" />
              <rect x={x} y={top} width={bw} height={Math.max(0, y(0) - top)} rx="2" fill="rgba(148,163,184,0.28)"
                stroke={d.partial ? 'rgba(226,232,240,0.7)' : 'none'} strokeDasharray={d.partial ? '3 3' : undefined} />
              <rect x={x} y={mid} width={bw} height={Math.max(0, y(0) - mid)} rx="2" fill="#22d3ee" opacity={hover === null || hover === i ? (d.partial ? 0.55 : 0.95) : 0.35} />
              {(i % every === 0 || i === yearly.length - 1) && (
                <text x={x + bw / 2} y={H - 8} textAnchor="middle" className="fill-slate-400 font-mono" fontSize="10">{d.year}{d.partial ? '*' : ''}</text>
              )}
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-2 z-10 w-max max-w-[240px] -translate-x-1/2 rounded-xl border border-white/10 bg-slate-950/95 px-3.5 py-2.5 text-[13px] text-slate-200 shadow-xl"
          style={{ left: `${((L + (hover + 0.5) * step) / W) * 100}%` }}>
          <p className="font-semibold text-white">{h.year}{h.partial ? ` · ${t('hero.partial')}` : ''}</p>
          <p>{t('hero.tip_works', { n: fmt(h.works) })}</p>
          <p className="text-cyan-300">{t('hero.tip_sdg', { n: fmt(h.sdg_works), p: h.works ? fmt1((h.sdg_works / h.works) * 100) : '0' })}</p>
          <p>{t('hero.tip_researchers', { n: fmt(h.researchers) })}</p>
          <p>{t('hero.tip_citations', { n: fmt(h.citations) })}</p>
        </div>
      )}
    </div>
  );
};

/* ─── Grafik tren ────────────────────────────────────────────────────────── */

const TrendChart = ({ rows, metric, t, fmt, fmt1, compact }) => {
  const [hover, setHover] = useState(null);
  const val = (r) => (metric === 'cited_share' ? (r.works ? (r.cited / r.works) * 100 : 0) : r[metric]);
  const W = compact ? 400 : 1100; const H = compact ? 240 : 300; const L = compact ? 44 : 56; const R = 16; const T = 16; const B = 30;
  const vals = rows.map(val);
  const max = metric === 'cited_share' ? 100 : Math.max(1, ...vals);
  const x = (i) => L + (rows.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (rows.length - 1));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const show = (v) => (metric === 'cited_share' ? `${fmt1(v)}%` : fmt(Math.round(v)));
  const solid = rows.map((r, i) => [x(i), y(vals[i]), r]).filter((p) => !p[2].partial);
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const lastFull = solid[solid.length - 1];
  const partial = rows.length && rows[rows.length - 1].partial ? [x(rows.length - 1), y(vals[rows.length - 1])] : null;
  const every = Math.ceil(rows.length / (compact ? 5 : 14));
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t(`trend.metrics.${metric}`)} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="anx-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke="#e2e8f0" />
            <text x={L - 8} y={y(max * f) + 3} textAnchor="end" fontSize="11" className="fill-slate-400 font-mono">{show(max * f)}</text>
          </g>
        ))}
        {solid.length > 1 && <path d={`${line(solid)}L${solid[solid.length - 1][0]},${y(0)}L${solid[0][0]},${y(0)}Z`} fill="url(#anx-area)" />}
        {solid.length > 1 && <path d={line(solid)} fill="none" stroke="#6366f1" strokeWidth="2.2" strokeLinejoin="round" />}
        {partial && lastFull && <path d={`M${lastFull[0]},${lastFull[1]}L${partial[0]},${partial[1]}`} fill="none" stroke="#6366f1" strokeWidth="2" strokeDasharray="5 4" />}
        {rows.map((r, i) => (
          <g key={r.year} onMouseEnter={() => setHover(i)}>
            <rect x={x(i) - (W - L - R) / Math.max(1, rows.length) / 2} y={T} width={(W - L - R) / Math.max(1, rows.length)} height={H - T - B} fill="transparent" />
            <circle cx={x(i)} cy={y(vals[i])} r={hover === i ? 5 : 3.5} fill={r.partial ? '#fff' : '#6366f1'} stroke="#6366f1" strokeWidth="2" />
            {(i % every === 0 || i === rows.length - 1) && <text x={x(i)} y={H - 9} textAnchor="middle" fontSize="11" className="fill-slate-500 font-mono">{r.year}{r.partial ? '*' : ''}</text>}
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl border border-white/10 bg-slate-950/95 px-3.5 py-2.5 text-[13px] text-slate-200 shadow-xl"
          style={{ left: `${(x(hover) / W) * 100}%` }}>
          <p className="font-semibold text-white">{rows[hover].year}{rows[hover].partial ? ` · ${t('hero.partial')}` : ''}</p>
          <p>{t(`trend.metrics.${metric}`)}: <span className="font-mono">{show(vals[hover])}</span></p>
        </div>
      )}
    </div>
  );
};

/* ─── Halaman ────────────────────────────────────────────────────────────── */

const Analytics = () => {
  const { t, i18n } = useTranslation('analytics');
  const lang = String(i18n.language || 'id').startsWith('en') ? 'en' : 'id';
  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  const fmt = useCallback((n) => Number(n ?? 0).toLocaleString(locale), [locale]);
  const fmt1 = useCallback((n) => Number(n ?? 0).toLocaleString(locale, { maximumFractionDigits: 1 }), [locale]);
  const fmt2 = useCallback((n) => Number(n ?? 0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), [locale]);
  const wide = useMediaQuery('(min-width: 1024px)');
  const sm = useMediaQuery('(min-width: 640px)');

  const [years, setYears] = useState(5);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [metric, setMetric] = useState('works');
  const [sdgSort, setSdgSort] = useState('works');
  const [views, setViews] = useState({ sdgs: 'grid', journals: 'list', researchers: 'grid', institutions: 'list' });
  const viewOf = (k) => views[k];
  const setViewOf = (k) => (v) => setViews((s) => ({ ...s, [k]: v }));

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const r = await fetch(`/api/analytics.php?years=${years}`);
      const j = await r.json();
      if (!r.ok || j.status !== 'success') throw new Error(j.message || `HTTP ${r.status}`);
      setData(j.data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [years]);
  useEffect(() => { load(); }, [load]);

  const s = data?.summary;
  const period = data?.period;
  const yearly = data?.yearly ?? [];
  const sdgs = useMemo(() => {
    const rows = (data?.sdgs ?? []).filter((x) => x.works > 0);
    const key = { works: (x) => x.works, cpp: (x) => x.cpp ?? -1, growth: (x) => x.growth?.pct ?? -Infinity, researchers: (x) => x.researchers }[sdgSort];
    return [...rows].sort((a, b) => key(b) - key(a) || b.works - a.works);
  }, [data, sdgSort]);
  const sdgMax = Math.max(1, ...sdgs.map((x) => x.share ?? 0));
  const knownTypes = (data?.doc_types ?? []).filter((d) => d.type !== 'unknown');
  const citeMax = Math.max(1, ...(data?.citations ?? []).map((b) => b.works));
  const pairMax = Math.max(1, ...(data?.pairs ?? []).map((p) => p.works));

  const scopeLabel = period
    ? (period.years ? t('period.scope_years', { n: period.years, from: period.from, to: period.to }) : (period.from ? t('period.scope_all', { from: period.from, to: period.to }) : t('period.all')))
    : '';

  // Bagian yang tampil menentukan nomornya.
  const order = data ? [
    yearly.length >= 2 && 'trend',
    sdgs.length > 0 && 'sdgs',
    (data.pairs ?? []).length > 0 && 'pairs',
    s.works > 0 && 'citations',
    (data.journals ?? []).length > 0 && 'journals',
    (data.researchers ?? []).length > 0 && 'researchers',
    (data.institutions ?? []).length > 0 && 'institutions',
    knownTypes.length > 0 && 'types',
    (data.completeness ?? []).length > 0 && 'complete',
    'explore',
    'method',
  ].filter(Boolean) : [];
  const code = (k) => `A-${String(order.indexOf(k) + 1).padStart(2, '0')}`;
  const has = (k) => order.includes(k);

  const readout = s ? [
    { k: 'works', v: s.works },
    { k: 'citations', v: s.citations },
    { k: 'cpp', v: s.cpp, dec: true },
    { k: 'cited_share', v: s.cited_share, pct: true },
    { k: 'h_index', v: s.h_index },
    { k: 'sdg_share', v: s.sdg_share, pct: true },
    { k: 'researchers', v: s.researchers },
    { k: 'journals', v: s.journals },
  ] : [];

  const exportCsv = () => {
    if (!data) return;
    const q = (v) => (v === null || v === undefined ? '' : /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const lines = [
      [t('csv.yearly')],
      ['year', 'works', 'citations', 'cited', 'sdg_works', 'researchers', 'new_researchers', 'journals', 'partial'],
      ...yearly.map((r) => [r.year, r.works, r.citations, r.cited, r.sdg_works, r.researchers, r.new_researchers, r.journals, r.partial ? 1 : 0]),
      [],
      [t('csv.sdgs')],
      ['sdg', 'name', 'works', 'share_pct', 'citations', 'cpp', 'cited_share_pct', 'researchers'],
      ...(data.sdgs ?? []).map((r) => [r.sdg, t(`sdg_names.${r.sdg}`), r.works, r.share, r.citations, r.cpp, r.cited_share, r.researchers]),
    ];
    const blob = new Blob([`\uFEFF${lines.map((l) => l.map(q).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sciecola-analytics-${period?.years || 'all'}y-${period?.current_year ?? ''}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const flag = (iso) => (iso ? `${countryFlag(iso) || ''} ${countryName(iso, lang) || iso}`.trim() : null);
  const g = data?.growth;

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-[#060a14] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 78% 30%, rgba(34,211,238,0.13), transparent 55%), radial-gradient(ellipse at 0% 0%, rgba(99,102,241,0.18), transparent 45%), radial-gradient(ellipse at 100% 100%, rgba(16,185,129,0.08), transparent 40%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-400/10 px-3 py-1 text-[13px] font-medium text-indigo-200">
              <BarChart3 className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-white/[0.04] p-1" role="radiogroup" aria-label={t('period.label')}>
                {PERIODS.map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={years === p} onClick={() => setYears(p)}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors ${years === p ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>
                    {p ? t('period.years', { n: p }) : t('period.all')}
                  </button>
                ))}
              </div>
              {data && (
                <button type="button" onClick={exportCsv}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 px-4 text-[13px] font-semibold text-slate-200 hover:border-cyan-400/50 hover:text-white">
                  <Download className="h-4 w-4" /> {t('period.export')}
                </button>
              )}
            </div>
            {period?.partial && <p className="mt-4 text-[13px] text-slate-500">{t('period.partial_note', { year: period.current_year })}</p>}
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('hero.chart_title')}</p>
              <p className="font-mono text-[11px] text-slate-500">{scopeLabel}</p>
            </div>
            {data ? <HeroColumns yearly={yearly} t={t} fmt={fmt} fmt1={fmt1} compact={!sm} />
              : <p className="py-28 text-center text-slate-500">{failed ? t('error') : t('loading')}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-cyan-400" />{t('hero.legend_sdg')}</span>
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-slate-400/40" />{t('hero.legend_other')}</span>
              {period?.partial && <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-slate-300" />{t('hero.legend_partial')}</span>}
            </div>
          </div>
        </div>
        {s && (
          <div className="relative border-t border-white/10">
            <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:grid-cols-4 sm:px-6 lg:grid-cols-8 lg:px-8">
              {readout.map((r, i) => (
                <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)} title={t(`stats_desc.${r.k}`)}>
                  <p className="font-mono text-[24px] font-semibold leading-none text-white">
                    {r.v === null || r.v === undefined ? '—' : r.pct ? `${fmt1(r.v)}%` : r.dec ? fmt2(r.v) : <CountUp value={r.v} format={fmt} />}
                  </p>
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
                </div>
              ))}
            </Reveal>
          </div>
        )}
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {failed && (
          <Panel className="p-6 text-center">
            <p className="text-rose-700">{t('error')}</p>
            <button type="button" onClick={load} className="mt-3 rounded-xl bg-slate-900 px-5 py-2.5 text-[14px] font-semibold text-white">{t('retry')}</button>
          </Panel>
        )}
        {loading && data && <p className="text-center font-mono text-[12px] uppercase tracking-[0.16em] text-slate-400">{t('loading')}</p>}
        {data && s.works === 0 && (
          <Panel className="p-8 text-center text-[15px] text-slate-600">{t('empty')}</Panel>
        )}

        {/* Tren tahunan */}
        {has('trend') && (
          <Panel className="p-6 sm:p-8">
            <Head code={code('trend')} eyebrow={t('eyebrow.trend')} title={t('trend.title')} lead={t('trend.lead')}>
              <Pills options={TREND_METRICS.map((m) => ({ value: m, label: t(`trend.metrics.${m}`) }))} value={metric} onChange={setMetric} label={t('trend.metric_label')} />
            </Head>
            {g && (
              <div className="mb-6 grid gap-3 sm:grid-cols-3">
                {['works', 'researchers', 'sdg_works'].map((k) => (
                  <div key={k} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">{t(`growth.${k}`)}</p>
                    <div className="mt-2 flex items-baseline justify-between gap-3">
                      <p className="font-mono text-[22px] font-semibold text-slate-900">{fmt(g[k]?.current)}</p>
                      <Growth g={g[k]} fmt1={fmt1} />
                    </div>
                    <p className="mt-1 text-[13px] text-slate-500">{t('growth.vs', { year: g.year, prev: g.previous, n: fmt(g[k]?.previous) })}</p>
                  </div>
                ))}
              </div>
            )}
            <TrendChart rows={yearly} metric={metric} t={t} fmt={fmt} fmt1={fmt1} compact={!sm} />
            {period?.partial && <p className="mt-3 text-[13px] text-slate-500">{t('trend.partial', { year: period.current_year })}</p>}
            {metric === 'citations' && <p className="mt-1 text-[13px] text-slate-500">{t('trend.citations_note')}</p>}
          </Panel>
        )}

        {/* Portofolio SDG */}
        {has('sdgs') && (
          <Panel className="p-6 sm:p-8">
            <Head code={code('sdgs')} eyebrow={t('eyebrow.sdgs')} title={t('sdgs.title')}
              lead={t('sdgs.lead', { n: fmt(s.sdg_works), p: fmt1(s.sdg_share) })}>
              <Pills options={SDG_SORTS.map((m) => ({ value: m, label: t(`sdgs.sort.${m}`) }))} value={sdgSort} onChange={setSdgSort} label={t('sdgs.sort_label')} />
            </Head>
            <CountRow view={viewOf('sdgs')} setView={setViewOf('sdgs')} t={t}>{t('sdgs.count', { n: sdgs.length })}</CountRow>
            {viewOf('sdgs') === 'grid' ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sdgs.map((x) => (
                  <div key={x.sdg} className="rounded-xl border border-slate-200 bg-white p-4" style={{ borderTop: `3px solid ${SDG_COLORS[x.sdg]}` }}>
                    <div className="flex items-start gap-3">
                      <SdgIcon n={x.sdg} className="h-10 w-10" />
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">SDG {x.sdg}</p>
                        <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-slate-900">{t(`sdg_names.${x.sdg}`)}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-2">
                      <div>
                        <p className="font-mono text-[22px] font-semibold leading-none text-slate-900">{fmt(x.works)}</p>
                        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">{t('sdgs.works_share', { p: fmt1(x.share) })}</p>
                      </div>
                      <Spark values={x.series} color={SDG_COLORS[x.sdg]} partialLast={period?.partial} />
                    </div>
                    <Bar pct={((x.share ?? 0) / sdgMax) * 100} color={SDG_COLORS[x.sdg]} className="mt-3 h-1.5" />
                    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      <Stat label={t('cols.cpp')} value={x.cpp === null ? '—' : fmt2(x.cpp)} hint={t('cols.cpp_hint')} />
                      <Stat label={t('cols.researchers')} value={fmt(x.researchers)} />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[10px] uppercase tracking-[0.08em] text-slate-500">{t('cols.growth')}</p>
                        <Growth g={x.growth} fmt1={fmt1} className="mt-1 inline-block" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border-y border-slate-100">
                {wide && (
                  <div className="grid items-center gap-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500" style={{ gridTemplateColumns: '2.2fr 1.4fr 0.7fr 0.7fr 0.7fr 0.8fr 110px 0.7fr' }}>
                    <span>SDG</span><span>{t('cols.share')}</span><span className="text-right">{t('cols.works')}</span><span className="text-right">{t('cols.cpp')}</span>
                    <span className="text-right">{t('cols.cited')}</span><span className="text-right">{t('cols.researchers')}</span><span>{t('cols.trend')}</span><span className="text-right">{t('cols.growth')}</span>
                  </div>
                )}
                {sdgs.map((x) => (wide ? (
                  <div key={x.sdg} className="grid items-center gap-4 py-3" style={{ gridTemplateColumns: '2.2fr 1.4fr 0.7fr 0.7fr 0.7fr 0.8fr 110px 0.7fr' }}>
                    <span className="flex min-w-0 items-center gap-3"><SdgIcon n={x.sdg} /><span className="truncate text-[14px] font-medium text-slate-900">{x.sdg}. {t(`sdg_names.${x.sdg}`)}</span></span>
                    <span className="flex items-center gap-2"><Bar pct={((x.share ?? 0) / sdgMax) * 100} color={SDG_COLORS[x.sdg]} /><span className="w-12 shrink-0 text-right font-mono text-[12px] text-slate-600">{fmt1(x.share)}%</span></span>
                    <span className="text-right font-mono text-[14px] font-semibold text-slate-900">{fmt(x.works)}</span>
                    <span className="text-right font-mono text-[13px] text-slate-700">{x.cpp === null ? '—' : fmt2(x.cpp)}</span>
                    <span className="text-right font-mono text-[13px] text-slate-700">{x.cited_share === null ? '—' : `${fmt1(x.cited_share)}%`}</span>
                    <span className="text-right font-mono text-[13px] text-slate-700">{fmt(x.researchers)}</span>
                    <Spark values={x.series} color={SDG_COLORS[x.sdg]} partialLast={period?.partial} />
                    <span className="text-right"><Growth g={x.growth} fmt1={fmt1} /></span>
                  </div>
                ) : (
                  <div key={x.sdg} className="flex items-center gap-3 py-3">
                    <SdgIcon n={x.sdg} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-slate-900">{t(`sdg_names.${x.sdg}`)}</span>
                      <span className="mt-1 flex items-center gap-2"><Bar pct={((x.share ?? 0) / sdgMax) * 100} color={SDG_COLORS[x.sdg]} /><span className="shrink-0 font-mono text-[11px] text-slate-500">{fmt1(x.share)}%</span></span>
                    </span>
                    <span className="text-right"><span className="block font-mono text-[14px] font-semibold text-slate-900">{fmt(x.works)}</span><Growth g={x.growth} fmt1={fmt1} /></span>
                  </div>
                )))}
              </div>
            )}
            <p className="mt-4 text-[13px] text-slate-500">{t('sdgs.note', g ? { year: g.year, prev: g.previous } : { year: '—', prev: '—' })}</p>
          </Panel>
        )}

        {/* Keterkaitan SDG + sebaran sitasi */}
        {(has('pairs') || has('citations')) && (
          <div className={`grid gap-8 ${has('pairs') && has('citations') ? 'lg:grid-cols-2' : ''}`}>
            {has('pairs') && (
              <Panel className="p-6 sm:p-8">
                <Head code={code('pairs')} eyebrow={t('eyebrow.pairs')} title={t('pairs.title')}
                  lead={t('pairs.lead', { n: fmt(data.multi.works), p: fmt1(data.multi.share), avg: fmt2(data.multi.avg) })} />
                <ol className="space-y-3">
                  {data.pairs.map((p, i) => (
                    <li key={`${p.a}-${p.b}`} className="flex items-center gap-3">
                      <span className="w-5 shrink-0 text-right font-mono text-[11px] text-slate-400">{i + 1}</span>
                      <span className="flex shrink-0 items-center gap-1"><SdgIcon n={p.a} className="h-6 w-6" /><SdgIcon n={p.b} className="h-6 w-6" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-slate-700" title={`${t(`sdg_names.${p.a}`)} + ${t(`sdg_names.${p.b}`)}`}>{t(`sdg_short.${p.a}`)} + {t(`sdg_short.${p.b}`)}</span>
                        <Bar pct={(p.works / pairMax) * 100} color="#6366f1" className="mt-1 h-1" />
                      </span>
                      <span className="w-16 shrink-0 text-right font-mono text-[13px] font-semibold text-slate-900">{fmt(p.works)}</span>
                    </li>
                  ))}
                </ol>
              </Panel>
            )}
            {has('citations') && (
              <Panel className="p-6 sm:p-8">
                <Head code={code('citations')} eyebrow={t('eyebrow.citations')} title={t('citations.title')} lead={t('citations.lead')} />
                <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat label={t('citations.median')} value={s.median === null ? '—' : fmt1(s.median)} />
                  <Stat label={t('citations.cpp')} value={s.cpp === null ? '—' : fmt2(s.cpp)} />
                  <Stat label={t('citations.cited')} value={s.cited_share === null ? '—' : `${fmt1(s.cited_share)}%`} />
                  <Stat label={t('citations.h')} value={s.h_index ?? '—'} hint={t('citations.h_hint')} />
                </div>
                <div className="flex h-48 items-end gap-2 sm:gap-3">
                  {data.citations.map((b) => (
                    <div key={b.from} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={t('citations.tip', { n: fmt(b.works), p: fmt1(b.share) })}>
                      <span className="mb-1 text-center font-mono text-[11px] text-slate-600">{fmt1(b.share)}%</span>
                      <div className="rounded-t-md bg-gradient-to-t from-indigo-600 to-cyan-400" style={{ height: `${(b.works / citeMax) * 78}%`, minHeight: b.works ? 3 : 0 }} />
                      <span className="mt-2 text-center font-mono text-[11px] text-slate-500">{b.to === null ? `≥${b.from}` : b.from === b.to ? b.from : `${b.from}–${b.to}`}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t('citations.axis')}</p>
              </Panel>
            )}
          </div>
        )}

        {/* Jurnal */}
        {has('journals') && (
          <Panel className="p-6 sm:p-8">
            <Head code={code('journals')} eyebrow={t('eyebrow.journals')} title={t('journals.title')} lead={t('journals.lead', { n: fmt(s.journals) })} />
            <CountRow view={viewOf('journals')} setView={setViewOf('journals')} t={t}>{t('journals.count', { shown: data.journals.length, n: fmt(s.journals) })}</CountRow>
            {viewOf('journals') === 'grid' ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.journals.map((j, i) => (
                  <div key={`${j.name}-${i}`} className="rounded-xl border border-slate-200 p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">#{i + 1}{j.issn ? ` · ISSN ${j.issn}` : ''}</p>
                    {j.issn ? <Link to={`/journals/${j.issn}`} className="mt-1 line-clamp-2 block font-semibold text-slate-900 hover:text-indigo-700">{j.name}</Link>
                      : <p className="mt-1 line-clamp-2 font-semibold text-slate-900">{j.name}</p>}
                    {(j.quartile || j.sinta) && (
                      <div className="mt-2 flex gap-1.5">
                        {j.quartile && <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">Q{j.quartile}</span>}
                        {j.sinta && <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-700">SINTA {j.sinta.replace(/^S/i, '')}</span>}
                      </div>
                    )}
                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      <Stat label={t('cols.works')} value={fmt(j.works)} />
                      <Stat label={t('cols.citations')} value={fmt(j.citations)} />
                      <Stat label={t('cols.cpp')} value={j.cpp === null ? '—' : fmt2(j.cpp)} />
                    </div>
                    {j.sdg_share !== null && <div className="mt-3"><p className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">{t('cols.sdg_share')} · {fmt1(j.sdg_share)}%</p><Bar pct={j.sdg_share} color="#22d3ee" /></div>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-[14px]">
                  <thead className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="py-2 pr-3 font-medium">#</th><th className="py-2 pr-3 font-medium">{t('cols.journal')}</th><th className="py-2 pr-3 font-medium">{t('cols.rank')}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t('cols.works')}</th><th className="py-2 pr-3 text-right font-medium">{t('cols.citations')}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t('cols.cpp')}</th><th className="py-2 text-right font-medium">{t('cols.sdg_share')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.journals.map((j, i) => (
                      <tr key={`${j.name}-${i}`} className="border-b border-slate-100">
                        <td className="py-2.5 pr-3 font-mono text-[12px] text-slate-400">{i + 1}</td>
                        <td className="py-2.5 pr-3">{j.issn ? <Link to={`/journals/${j.issn}`} className="font-medium text-slate-900 hover:text-indigo-700">{j.name}</Link> : <span className="font-medium text-slate-900">{j.name}</span>}</td>
                        <td className="py-2.5 pr-3 font-mono text-[12px] text-slate-600">{[j.quartile && `Q${j.quartile}`, j.sinta && `SINTA ${j.sinta.replace(/^S/i, '')}`].filter(Boolean).join(' · ') || '—'}</td>
                        <td className="py-2.5 pr-3 text-right font-mono font-semibold text-slate-900">{fmt(j.works)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">{fmt(j.citations)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">{j.cpp === null ? '—' : fmt2(j.cpp)}</td>
                        <td className="py-2.5 text-right font-mono text-slate-700">{j.sdg_share === null ? '—' : `${fmt1(j.sdg_share)}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}

        {/* Peneliti */}
        {has('researchers') && (
          <Panel className="p-6 sm:p-8">
            <Head code={code('researchers')} eyebrow={t('eyebrow.researchers')} title={t('researchers.title')} lead={t('researchers.lead', { n: fmt(s.researchers) })}>
              <Link to="/leaderboard" className="inline-flex items-center gap-1 text-[14px] font-medium text-indigo-700 hover:underline">{t('researchers.more')} <ArrowUpRight className="h-4 w-4" /></Link>
            </Head>
            <CountRow view={viewOf('researchers')} setView={setViewOf('researchers')} t={t}>{t('researchers.count', { shown: data.researchers.length, n: fmt(s.researchers) })}</CountRow>
            {viewOf('researchers') === 'grid' ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {data.researchers.map((r, i) => (
                  <Link key={r.orcid} to={`/orcid/${r.orcid}`} className="group rounded-xl border border-slate-200 p-4 transition-shadow hover:shadow-md">
                    <div className="flex items-center gap-3">
                      <InitialsAvatar name={r.name || r.orcid} seed={r.orcid} className="h-10 w-10 shrink-0 rounded-full" textClassName="text-[13px]" />
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] text-slate-400">#{i + 1}</p>
                        <p className="truncate font-semibold text-slate-900 group-hover:text-indigo-700">{r.name || r.orcid}</p>
                      </div>
                    </div>
                    {r.institution?.name && <p className="mt-2 truncate text-[13px] text-slate-600">{r.institution.name}</p>}
                    {r.country && <p className="truncate text-[12px] text-slate-500">{flag(r.country)}</p>}
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                      <Stat label={t('cols.citations')} value={fmt(r.citations)} />
                      <Stat label={t('cols.works')} value={fmt(r.works)} />
                      <Stat label={t('cols.h')} value={r.h_index ?? '—'} />
                      <Stat label="Wizdam" value={r.wizdam === null ? '—' : fmt2(r.wizdam)} />
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-[14px]">
                  <thead className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="py-2 pr-3 font-medium">#</th><th className="py-2 pr-3 font-medium">{t('cols.researcher')}</th><th className="py-2 pr-3 font-medium">{t('cols.institution')}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t('cols.citations')}</th><th className="py-2 pr-3 text-right font-medium">{t('cols.works')}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t('cols.h')}</th><th className="py-2 text-right font-medium">Wizdam</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.researchers.map((r, i) => (
                      <tr key={r.orcid} className="border-b border-slate-100">
                        <td className="py-2.5 pr-3 font-mono text-[12px] text-slate-400">{i + 1}</td>
                        <td className="py-2.5 pr-3"><Link to={`/orcid/${r.orcid}`} className="font-medium text-slate-900 hover:text-indigo-700">{r.name || r.orcid}</Link></td>
                        <td className="py-2.5 pr-3 text-slate-600">{[r.institution?.name, r.country && flag(r.country)].filter(Boolean).join(' · ') || '—'}</td>
                        <td className="py-2.5 pr-3 text-right font-mono font-semibold text-slate-900">{fmt(r.citations)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">{fmt(r.works)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">{r.h_index ?? '—'}</td>
                        <td className="py-2.5 text-right font-mono text-slate-700">{r.wizdam === null ? '—' : fmt2(r.wizdam)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-[13px] text-slate-500">{t('researchers.note')}</p>
          </Panel>
        )}

        {/* Institusi */}
        {has('institutions') && (
          <Panel className="p-6 sm:p-8">
            <Head code={code('institutions')} eyebrow={t('eyebrow.institutions')} title={t('institutions.title')}
              lead={t('institutions.lead', { n: fmt(s.institutions), c: fmt(s.countries) })} />
            <CountRow view={viewOf('institutions')} setView={setViewOf('institutions')} t={t}>{t('institutions.count', { shown: data.institutions.length, n: fmt(s.institutions) })}</CountRow>
            {viewOf('institutions') === 'grid' ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.institutions.map((x, i) => {
                  const name = x.code ? <Link to={`/institutions/${x.code}`} className="hover:text-indigo-700">{x.name}</Link> : x.name;
                  return (
                    <div key={`${x.name}-${i}`} className="rounded-xl border border-slate-200 p-4">
                      <p className="font-mono text-[10px] text-slate-400">#{i + 1}</p>
                      <p className="mt-1 line-clamp-2 font-semibold text-slate-900">{name}</p>
                      {x.country && <p className="text-[13px] text-slate-500">{flag(x.country)}</p>}
                      <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                        <Stat label={t('cols.researchers')} value={fmt(x.researchers)} />
                        <Stat label={t('cols.works')} value={fmt(x.works)} />
                        <Stat label={t('cols.cpp')} value={x.cpp === null ? '—' : fmt2(x.cpp)} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[14px]">
                  <thead className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="py-2 pr-3 font-medium">#</th><th className="py-2 pr-3 font-medium">{t('cols.institution')}</th><th className="py-2 pr-3 font-medium">{t('cols.country')}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t('cols.researchers')}</th><th className="py-2 pr-3 text-right font-medium">{t('cols.works')}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t('cols.citations')}</th><th className="py-2 text-right font-medium">{t('cols.cpp')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.institutions.map((x, i) => (
                      <tr key={`${x.name}-${i}`} className="border-b border-slate-100">
                        <td className="py-2.5 pr-3 font-mono text-[12px] text-slate-400">{i + 1}</td>
                        <td className="py-2.5 pr-3">{x.code ? <Link to={`/institutions/${x.code}`} className="font-medium text-slate-900 hover:text-indigo-700">{x.name}</Link> : <span className="font-medium text-slate-900">{x.name}</span>}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{flag(x.country) || '—'}</td>
                        <td className="py-2.5 pr-3 text-right font-mono font-semibold text-slate-900">{fmt(x.researchers)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">{fmt(x.works)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">{fmt(x.citations)}</td>
                        <td className="py-2.5 text-right font-mono text-slate-700">{x.cpp === null ? '—' : fmt2(x.cpp)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-[13px] text-slate-500">{t('institutions.note')}</p>
          </Panel>
        )}

        {/* Jenis dokumen + kelengkapan data */}
        {(has('types') || has('complete')) && (
          <div className={`grid gap-8 ${has('types') && has('complete') ? 'lg:grid-cols-2' : ''}`}>
            {has('types') && (
              <Panel className="p-6 sm:p-8">
                <Head code={code('types')} eyebrow={t('eyebrow.types')} title={t('types.title')} lead={t('types.lead')} />
                <ul className="space-y-3">
                  {data.doc_types.map((d) => (
                    <li key={d.type}>
                      <div className="mb-1 flex items-baseline justify-between gap-3 text-[14px]">
                        <span className="text-slate-800">{t(`types.names.${d.type}`, { defaultValue: d.type })}</span>
                        <span className="font-mono text-[12px] text-slate-500">{fmt(d.works)} · {fmt1(d.share)}%</span>
                      </div>
                      <Bar pct={d.share} color={d.type === 'unknown' ? '#cbd5e1' : '#6366f1'} />
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {has('complete') && (
              <Panel className="p-6 sm:p-8">
                <Head code={code('complete')} eyebrow={t('eyebrow.complete')} title={t('complete.title')} lead={t('complete.lead', { n: fmt(s.corpus) })} />
                <ul className="space-y-3">
                  {data.completeness.map((c) => (
                    <li key={c.key} title={t(`complete.desc.${c.key}`)}>
                      <div className="mb-1 flex items-baseline justify-between gap-3 text-[14px]">
                        <span className="text-slate-800">{t(`complete.items.${c.key}`)}</span>
                        <span className="font-mono text-[12px] text-slate-500">{fmt(c.works)} · {fmt1(c.share)}%</span>
                      </div>
                      <Bar pct={c.share} color={c.share >= 90 ? '#10b981' : c.share >= 50 ? '#f59e0b' : '#f43f5e'} />
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        )}

        {/* Analisis lanjutan */}
        {data && (
          <Panel className="p-6 sm:p-8">
            <Head code={code('explore')} eyebrow={t('eyebrow.explore')} title={t('explore.title')} lead={t('explore.lead')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {EXPLORE.map((e) => (
                <Link key={e.k} to={e.to} className="group flex items-start gap-3 rounded-xl border border-slate-200 p-4 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40">
                  <Activity className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900 group-hover:text-indigo-700">{t(`explore.items.${e.k}.title`)}</span>
                    <span className="mt-0.5 block text-[14px] leading-snug text-slate-600">{t(`explore.items.${e.k}.desc`)}</span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-indigo-600" />
                </Link>
              ))}
            </div>
          </Panel>
        )}

        {/* Metode */}
        {data && (
          <Panel className="p-6 sm:p-8">
            <Eyebrow code={code('method')}>{t('eyebrow.method')}</Eyebrow>
            <h2 className="mb-5 text-xl font-semibold text-slate-900">{t('method.title')}</h2>
            <div className="grid gap-6 text-[14px] leading-relaxed text-slate-600 md:grid-cols-3">
              {['works', 'people', 'time'].map((k) => (
                <div key={k}>
                  <h3 className="mb-2 font-semibold text-slate-900">{t(`method.${k}.title`)}</h3>
                  <p>{t(`method.${k}.body`)}</p>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </main>
  );
};

export default Analytics;
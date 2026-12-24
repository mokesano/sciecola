import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Gauge, LayoutGrid, List, Search, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { CountUp, Reveal, Segmented, at } from '../components/shared/Viz';
import Pagination from '../components/shared/Pagination';
import RichText from '../components/shared/RichText';
import usePaginationParams, { useOnChange } from '../hooks/usePaginationParams';
import useMediaQuery from '../hooks/useMediaQuery';
import { doiPath } from '../utils/doi';

/*
 * Dampak Artikel (/article-impact) — api/wrapper/article_impact.php.
 *   Hero : Peta dampak — setiap titik satu artikel (tahun terbit × sitasi, skala log),
 *          warna = kelas dampak (persentil di antara artikel seangkatan).
 *   A-01 : Peringkat artikel (Kartu/Daftar) menurut indeks dampak, sitasi, kecepatan, atau terbaru.
 *   A-02 : Detail artikel terpilih — posisi dalam angkatan (median, P90), kecepatan sitasi.
 *   A-03 : Distribusi kelas dampak hasil filter dibanding seluruh korpus.
 *   A-04 : Dampak per SDG — PP(top 10%), indeks rata-rata, sitasi/artikel; klik untuk memfilter.
 *   A-05 : Angkatan tahun terbit.   A-06 : Akreditasi jurnal (SINTA, kuartil Scopus).   A-07 : Metode.
 */

const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
const CLASSES = ['top1', 'top10', 'top25', 'upper', 'lower', 'uncited'];
const CLASS_COLOR = { top1: '#f59e0b', top10: '#22d3ee', top25: '#818cf8', upper: '#64748b', lower: '#94a3b8', uncited: '#cbd5e1' };
const CLASS_DARK = { top1: '#fbbf24', top10: '#22d3ee', top25: '#818cf8', upper: '#64748b', lower: '#475569', uncited: '#334155' };
const SORTS = ['impact', 'citations', 'velocity', 'recent'];
const PERIODS = [0, 10, 5, 3];
const SDG_SORTS = ['pp10', 'impact', 'cpp', 'articles'];

/* ─── Peta dampak (hero) ─────────────────────────────────────────────────── */

/** Geser horizontal yang stabil per titik agar titik setahun tidak menumpuk pada satu garis. */
const jitter = (i) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x) - 0.5;
};

const ImpactMap = ({ points, labels, fmt, fmt1 }) => {
  const [hover, setHover] = useState(null);
  const W = 640;
  const H = 360;
  const pad = { l: 44, r: 14, t: 16, b: 34 };
  const years = points.map((p) => p.y);
  const y0 = years.length ? Math.min(...years) : 2015;
  const y1 = years.length ? Math.max(...years) : 2026;
  const maxC = Math.max(1, ...points.map((p) => p.c));
  const logMax = Math.log10(maxC + 1);
  const band = 26; // pita "tanpa sitasi" di dasar
  const xOf = (y, i) => pad.l + ((y - y0 + 0.5 + jitter(i) * 0.8) / (y1 - y0 + 1)) * (W - pad.l - pad.r);
  // sitasi berupa bilangan bulat: sedikit geser tegak agar titik bernilai sama tidak menjadi satu garis
  const yOf = (c, i) => (c === 0
    ? H - pad.b - band / 2 + jitter(i + 7) * (band - 8)
    : H - pad.b - band - (Math.log10(c + 1) / logMax) * (H - pad.t - pad.b - band) + (i >= 0 ? jitter(i + 3) * 6 : 0));
  const ticks = [1, 10, 100, 1000, 10000].filter((v) => v <= maxC * 1.05);
  const yearTicks = [];
  const stepY = Math.max(1, Math.ceil((y1 - y0 + 1) / 8));
  for (let y = y0; y <= y1; y += stepY) yearTicks.push(y);
  // titik kelas rendah digambar lebih dulu, top 1% paling atas
  const order = useMemo(() => points.map((p, i) => [p, i]).sort((a, b) => CLASSES.indexOf(b[0].k) - CLASSES.indexOf(a[0].k)), [points]);
  const h = hover !== null ? points[hover] : null;

  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={labels.aria}>
        <rect x={pad.l} y={H - pad.b - band} width={W - pad.l - pad.r} height={band} fill="rgba(148,163,184,0.06)" />
        <text x={pad.l - 8} y={H - pad.b - band / 2 + 4} textAnchor="end" className="fill-slate-500 font-mono text-[10px]">0</text>
        {ticks.map((v) => {
          const y = yOf(v, -1);
          return (
            <g key={v}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="rgba(148,163,184,0.14)" strokeDasharray="2 4" />
              <text x={pad.l - 8} y={y + 4} textAnchor="end" className="fill-slate-500 font-mono text-[10px]">{fmt(v)}</text>
            </g>
          );
        })}
        {yearTicks.map((y) => (
          <text key={y} x={xOf(y, -1) - jitter(-1) * 0.8 * ((W - pad.l - pad.r) / (y1 - y0 + 1))} y={H - 12} textAnchor="middle" className="fill-slate-500 font-mono text-[10px]">{y}</text>
        ))}
        {order.map(([p, i]) => {
          const on = hover === i;
          const big = p.k === 'top1';
          return (
            <circle key={i} cx={xOf(p.y, i)} cy={yOf(p.c, i)} r={on ? 5.5 : big ? 3.6 : p.k === 'top10' ? 2.8 : 2.1}
              fill={CLASS_DARK[p.k]} fillOpacity={big ? 0.95 : p.k === 'uncited' ? 0.55 : 0.8}
              stroke={on ? '#fff' : big ? 'rgba(251,191,36,0.35)' : 'none'} strokeWidth={on ? 1.5 : big ? 4 : 0}
              onMouseEnter={() => setHover(i)} className="cursor-crosshair" />
          );
        })}
      </svg>
      {h && (
        <div className="pointer-events-none absolute z-20 w-max max-w-[280px] rounded-xl border border-white/10 bg-slate-950/95 px-3.5 py-2.5 text-[13px] text-slate-200 shadow-xl"
          style={{ left: `${Math.min(80, Math.max(20, (xOf(h.y, hover) / W) * 100))}%`, top: `${(yOf(h.c, hover) / H) * 100}%`, transform: 'translate(-50%, calc(-100% - 12px))' }}>
          {h.t && <p className="mb-1 line-clamp-2 font-semibold text-white"><RichText text={h.t} /></p>}
          <p className="font-mono text-[12px] text-slate-400">{labels.readout(h)}</p>
          <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11px]" style={{ color: CLASS_DARK[h.k] }}>
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CLASS_DARK[h.k] }} /> {labels.cls(h.k)} · P{fmt1(h.p)}
          </p>
        </div>
      )}
    </div>
  );
};

/* ─── Komponen kecil ─────────────────────────────────────────────────────── */

const SdgIcon = ({ n, className = 'h-6 w-6' }) => (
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

/** Cincin indeks dampak 0–100. */
const Ring = ({ value, cls, size = 52, dark = false, fmt = (x) => x.toFixed(1) }) => {
  const r = size / 2 - 4;
  const len = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? '#1e293b' : '#e2e8f0'} strokeWidth={size > 80 ? 7 : 4} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={CLASS_COLOR[cls] ?? '#94a3b8'} strokeWidth={size > 80 ? 7 : 4} strokeLinecap="round"
          strokeDasharray={`${(v / 100) * len} ${len}`} />
      </svg>
      {/* satu desimal: 99,7 tidak dibulatkan menjadi 100 */}
      <span className={`font-mono font-semibold ${dark ? 'text-white' : 'text-slate-900'} ${size > 80 ? 'text-[28px]' : size > 46 ? 'text-[12px]' : 'text-[11px]'}`}>
        {Number.isInteger(v) ? v : fmt(v)}
      </span>
    </span>
  );
};

const ClassChip = ({ cls, t }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em]"
    style={{ borderColor: `${CLASS_COLOR[cls]}66`, color: cls === 'uncited' || cls === 'lower' ? '#64748b' : CLASS_COLOR[cls] === '#22d3ee' ? '#0891b2' : CLASS_COLOR[cls] }}>
    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: CLASS_COLOR[cls] }} /> {t(`classes.${cls}`)}
  </span>
);

const Venue = ({ a }) => (
  <span className="inline-flex flex-wrap gap-1">
    {a.sinta && <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">SINTA {a.sinta.slice(1)}</span>}
    {a.quartile && <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">{a.quartile}</span>}
  </span>
);

const Empty = ({ children }) => <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-[14px] text-slate-500">{children}</p>;

/* ─── Halaman ────────────────────────────────────────────────────────────── */

const ArticleImpactMetrics = () => {
  const { t, i18n } = useTranslation('article_impact');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt1 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 1 }));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const sdgName = (n) => t(`sdg_names.${n}`);
  const wide = useMediaQuery('(min-width: 1024px)');

  const [sdg, setSdg] = useState(0);
  const [years, setYears] = useState(0);
  const [sort, setSort] = useState('impact');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState('grid');
  const [sdgSort, setSdgSort] = useState('pp10');
  const [selected, setSelected] = useState(null);
  const { page, pageSize, setPage, setPageSize, resetPage, clampPage } = usePaginationParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const detailRef = useRef(null);
  const listRef = useRef(null);

  // pencarian judul: kirim setelah berhenti mengetik
  useEffect(() => {
    const id = setTimeout(() => setQ(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({ sort, page: String(page), limit: String(pageSize) });
      if (sdg > 0) params.set('sdg', String(sdg));
      if (years > 0) params.set('years', String(years));
      if (q) params.set('q', q);
      const r = await fetch(`/api/article_impact.php?${params}`);
      const json = await r.json();
      if (json.status !== 'success') throw new Error(json.message);
      setData(json.data);
      clampPage(json.data?.total_pages || 1);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [sdg, years, sort, q, page, pageSize, clampPage]);

  useEffect(() => { load(); }, [load]);
  useOnChange([sdg, years, sort, q], resetPage);

  const s = data?.summary;
  const articles = data?.articles ?? [];
  const total = data?.total ?? 0;
  const now = data?.filters?.now ?? new Date().getFullYear();
  const sel = selected ? (articles.find((a) => a.doi === selected.doi) ?? selected) : null;

  const choose = (a) => {
    setSelected((cur) => (cur?.doi === a.doi ? null : a));
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const filterSdg = (n) => {
    setSdg((cur) => (cur === n ? 0 : n));
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const reset = () => { setSdg(0); setYears(0); setQuery(''); setQ(''); setSort('impact'); };
  const filtered = sdg > 0 || years > 0 || q !== '';

  const readout = [
    { k: 'articles', v: s?.articles, n: true },
    { k: 'citations', v: s?.citations, n: true },
    { k: 'median', v: s?.median, d: 1 },
    { k: 'h_index', v: s?.h_index, n: true },
    { k: 'pp10', v: s?.pp10, pct: true },
    { k: 'cited', v: s?.cited, pct: true },
    { k: 'gini', v: s?.gini, d: 2 },
  ];

  const sdgRows = useMemo(() => {
    const rows = (data?.by_sdg ?? []).filter((r) => r.articles > 0);
    return [...rows].sort((a, b) => (b[sdgSort] ?? -1) - (a[sdgSort] ?? -1) || b.articles - a.articles);
  }, [data, sdgSort]);
  const sdgMax = Math.max(1e-9, ...sdgRows.map((r) => r[sdgSort] ?? 0));
  const byYear = data?.by_year ?? [];
  const yearMax = Math.max(1, ...byYear.map((y) => y.articles));
  const classes = data?.classes ?? [];

  const periodLabel = (p) => (p === 0 ? t('period.all') : t('period.since', { from: now - p + 1 }));
  const sortLabel = t(`sort.${sort}`);
  const mapLabels = {
    aria: t('map.aria'),
    cls: (k) => t(`classes.${k}`),
    readout: (p) => t('map.readout', { y: p.y, c: fmt(p.c) }),
  };

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: Peta dampak ── */}
      <section className="relative overflow-hidden bg-[#050b16] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 75% 35%, rgba(34,211,238,0.14), transparent 50%), radial-gradient(ellipse at 10% 15%, rgba(129,140,248,0.14), transparent 45%), radial-gradient(ellipse at 90% 95%, rgba(251,191,36,0.10), transparent 40%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-40"
          style={{ backgroundImage: 'linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px)', backgroundSize: '32px 32px', maskImage: 'radial-gradient(ellipse at 70% 45%, black, transparent 72%)', WebkitMaskImage: 'radial-gradient(ellipse at 70% 45%, black, transparent 72%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <Link to="/analytics" className="hover:text-cyan-300">{t('breadcrumb.analytics')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[13px] font-medium text-cyan-200">
              <Gauge className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>

            <div className="mt-8 space-y-4">
              <div>
                <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t('period.label')}</p>
                <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-white/[0.04] p-1" role="radiogroup" aria-label={t('period.label')}>
                  {PERIODS.map((p) => (
                    <button key={p} type="button" role="radio" aria-checked={years === p} onClick={() => setYears(p)}
                      className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-[13px] font-semibold transition-colors ${years === p ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>
                      {periodLabel(p)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <label className="relative flex-1">
                  <span className="sr-only">{t('filter.search')}</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('filter.search')}
                    className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-3 text-[14px] text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none" />
                </label>
                <label className="sm:w-56">
                  <span className="sr-only">{t('filter.sdg')}</span>
                  <select value={sdg} onChange={(e) => setSdg(Number(e.target.value))}
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#0b1324] px-3 text-[14px] text-white focus:border-cyan-400/60 focus:outline-none">
                    <option value={0}>{t('filter.sdg_all')}</option>
                    {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>SDG {n} · {sdgName(n)}</option>)}
                  </select>
                </label>
              </div>
              {filtered && (
                <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-cyan-300 hover:text-cyan-200">
                  <X className="h-3.5 w-3.5" /> {t('filter.reset')}
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('map.title')}</p>
              <p className="font-mono text-[11px] text-slate-500">
                {data ? t('map.count', { n: fmt(data.points.length), total: fmt(total) }) : ''}
              </p>
            </div>
            {data && data.points.length > 0 ? (
              <ImpactMap points={data.points} labels={mapLabels} fmt={fmt} fmt1={fmt1} />
            ) : (
              <p className="py-32 text-center text-slate-500">{failed ? t('error') : loading ? t('loading') : t('empty.filtered')}</p>
            )}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
              {CLASSES.map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CLASS_DARK[k] }} /> {t(`classes.${k}`)}
                </span>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-slate-500">{t('map.hint')}</p>
          </div>
        </div>
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:grid-cols-4 sm:px-6 lg:grid-cols-7 lg:px-8">
            {readout.map((r, i) => (
              <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)} title={t(`stats_desc.${r.k}`)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {r.v === null || r.v === undefined ? '—' : r.pct ? `${fmt1(r.v)}%` : r.d === 2 ? fmt2(r.v) : r.d ? fmt1(r.v) : <CountUp value={r.v} format={fmt} />}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {failed && (
          <Panel className="p-6 text-center">
            <p className="text-rose-700">{t('error')}</p>
            <button type="button" onClick={load} className="mt-3 rounded-xl bg-slate-900 px-5 py-2.5 text-[14px] font-semibold text-white">{t('retry')}</button>
          </Panel>
        )}

        {/* A-01 Peringkat artikel */}
        <div ref={listRef} className="scroll-mt-24" />
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="A-01">{t('eyebrow.ranking')}</Eyebrow>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t('ranking.title')}</h2>
              <p className="mt-1 max-w-2xl text-[14px] text-slate-500">{t('ranking.lead')}</p>
            </div>
            <div className="max-w-full overflow-x-auto">
              <Segmented label={t('sort.label')} value={sort} onChange={setSort} options={SORTS.map((k) => ({ value: k, label: t(`sort.${k}`) }))} />
            </div>
          </div>
          {(sdg > 0 || q) && (
            <div className="mb-4 flex flex-wrap gap-2">
              {sdg > 0 && (
                <button type="button" onClick={() => setSdg(0)} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-3 text-[13px] text-slate-700 hover:border-slate-300">
                  <SdgIcon n={sdg} className="h-6 w-6" /> SDG {sdg} · {sdgName(sdg)} <X className="h-3.5 w-3.5 text-slate-400" />
                </button>
              )}
              {q && (
                <button type="button" onClick={() => setQuery('')} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[13px] text-slate-700 hover:border-slate-300">
                  “{q}” <X className="h-3.5 w-3.5 text-slate-400" />
                </button>
              )}
            </div>
          )}
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
              {total > 0
                ? t('ranking.showing', { from: fmt((page - 1) * pageSize + 1), to: fmt((page - 1) * pageSize + articles.length), total: fmt(total), sort: sortLabel.toLowerCase() })
                : t('ranking.none')}
            </p>
            <ViewToggle view={view} setView={setView} t={t} />
          </div>

          {loading && !data ? (
            <div className="flex items-center gap-3 py-16 text-slate-500"><div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /> {t('loading')}</div>
          ) : articles.length === 0 ? (
            <Empty>{filtered ? t('empty.filtered') : t('empty.corpus')}</Empty>
          ) : view === 'grid' ? (
            <Reveal key={`g-${sort}-${page}-${sdg}-${years}-${q}`} className={`grid gap-3 sm:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
              {articles.map((a, i) => {
                const on = sel?.doi === a.doi;
                return (
                  <button key={a.doi} type="button" onClick={() => choose(a)} aria-pressed={on}
                    className={`viz-fade group relative flex flex-col overflow-hidden rounded-2xl border bg-white p-4 text-left transition-all hover:shadow-lg ${on ? 'border-slate-900 shadow-md' : 'border-slate-200 hover:border-slate-300'}`}
                    style={at(Math.min(i, 12) * 35, 420)}>
                    <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: CLASS_COLOR[a.class] }} />
                    <div className="flex items-start gap-3">
                      <Ring value={a.impact} cls={a.class} fmt={fmt1} />
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">#{fmt(a.rank)} · {a.year ?? '—'}</p>
                        <p className="line-clamp-3 text-[14px] font-semibold leading-snug text-slate-900"><RichText text={a.title} /></p>
                      </div>
                    </div>
                    <p className="mt-2 truncate text-[13px] text-slate-500">{a.authors.slice(0, 3).join(', ') || '—'}{a.authors.length > 3 ? ' …' : ''}</p>
                    <p className="truncate text-[13px] text-slate-500">{a.journal || '—'}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <ClassChip cls={a.class} t={t} />
                      <Venue a={a} />
                    </div>
                    <dl className="mt-auto grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      {[['citations', fmt(a.citations)], ['velocity', fmt2(a.velocity)], ['cohort_rank', `${fmt(a.cohort.rank)}/${fmt(a.cohort.n)}`]].map(([k, v]) => (
                        <div key={k}><dt className="truncate font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</dt><dd className="font-mono text-[13px] font-semibold text-slate-800">{v}</dd></div>
                      ))}
                    </dl>
                    {a.sdgs.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">{a.sdgs.map((n) => <SdgIcon key={n} n={n} className="h-5 w-5" />)}</div>
                    )}
                  </button>
                );
              })}
            </Reveal>
          ) : (
            <Reveal key={`l-${sort}-${page}-${sdg}-${years}-${q}`} as="ol" className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
              {articles.map((a, i) => {
                const on = sel?.doi === a.doi;
                return (
                  <li key={a.doi} className="viz-fade" style={at(Math.min(i, 12) * 25, 380)}>
                    <button type="button" onClick={() => choose(a)} aria-pressed={on}
                      className={`grid w-full items-center gap-x-4 gap-y-1 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 ${on ? 'bg-slate-50 ring-1 ring-inset ring-slate-300' : ''} `}
                      style={{ gridTemplateColumns: wide ? '44px 44px minmax(0, 1fr) 120px 76px 76px 92px' : '44px minmax(0, 1fr) auto' }}>
                      {wide && <span className="font-mono text-[13px] text-slate-400">#{fmt(a.rank)}</span>}
                      <Ring value={a.impact} cls={a.class} size={42} fmt={fmt1} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-slate-900"><RichText text={a.title} /></span>
                        <span className="block truncate text-[12px] text-slate-500">{[a.authors.slice(0, 2).join(', '), a.journal, a.year].filter(Boolean).join(' · ')}</span>
                      </span>
                      {wide ? (
                        <>
                          <span className="flex flex-col items-start gap-1"><ClassChip cls={a.class} t={t} /><Venue a={a} /></span>
                          {[['citations', fmt(a.citations)], ['velocity', fmt2(a.velocity)], ['cohort_rank', `${fmt(a.cohort.rank)}/${fmt(a.cohort.n)}`]].map(([k, v]) => (
                            <span key={k} className="text-right"><span className="block font-mono text-[13px] font-semibold text-slate-800">{v}</span><span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</span></span>
                          ))}
                        </>
                      ) : (
                        <span className="text-right"><span className="block font-mono text-[15px] font-semibold text-slate-900">{fmt(a.citations)}</span><span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t('cols.citations')}</span></span>
                      )}
                    </button>
                  </li>
                );
              })}
            </Reveal>
          )}
          {total > 0 && (
            <Pagination className="mt-6 border-t border-slate-100 pt-5" page={page} totalPages={data?.total_pages ?? 1} total={total}
              pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
          )}
        </Panel>

        {/* A-02 Detail artikel */}
        <div ref={detailRef} className="scroll-mt-24" />
        {sel && <Detail a={sel} t={t} fmt={fmt} fmt1={fmt1} fmt2={fmt2} sdgName={sdgName} onClose={() => setSelected(null)} />}

        <div className="grid items-start gap-8 lg:grid-cols-[1fr_1.2fr]">
          {/* A-03 Kelas dampak */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-03">{t('eyebrow.classes')}</Eyebrow>
            <h2 className="text-xl font-semibold text-slate-900">{t('classes_panel.title')}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{filtered ? t('classes_panel.lead_filtered') : t('classes_panel.lead')}</p>
            {s?.articles ? (
              <>
                {[['set', filtered ? t('classes_panel.selection') : t('classes_panel.corpus'), 'share'], ...(filtered ? [['corpus', t('classes_panel.corpus'), 'corpus_share']] : [])].map(([id, label, key]) => (
                  <div key={id} className="mt-6">
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{label}</p>
                    <div className="flex h-4 overflow-hidden rounded-full bg-slate-100">
                      {classes.map((c) => c[key] > 0 && (
                        <span key={c.class} className="h-full" title={`${t(`classes.${c.class}`)} · ${fmt1(c[key])}%`}
                          style={{ width: `${c[key]}%`, backgroundColor: CLASS_COLOR[c.class] }} />
                      ))}
                    </div>
                  </div>
                ))}
                <table className="mt-6 w-full text-[14px]">
                  <thead>
                    <tr className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">
                      <th className="pb-2 text-left font-medium">{t('classes_panel.class')}</th>
                      <th className="pb-2 text-right font-medium">{t('cols.articles')}</th>
                      <th className="pb-2 text-right font-medium">{t('classes_panel.share')}</th>
                      {filtered && <th className="pb-2 text-right font-medium">{t('classes_panel.vs')}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classes.map((c) => {
                      const diff = c.share - c.corpus_share;
                      return (
                        <tr key={c.class}>
                          <td className="py-2"><span className="inline-flex items-center gap-2 text-slate-700"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CLASS_COLOR[c.class] }} />{t(`classes.${c.class}`)}</span>
                            <span className="block pl-[18px] text-[12px] text-slate-400">{t(`classes_desc.${c.class}`)}</span></td>
                          <td className="py-2 text-right font-mono text-slate-800">{fmt(c.articles)}</td>
                          <td className="py-2 text-right font-mono font-semibold text-slate-900">{fmt1(c.share)}%</td>
                          {filtered && (
                            <td className={`py-2 text-right font-mono text-[13px] ${Math.abs(diff) < 0.05 ? 'text-slate-400' : (diff > 0) === (c.class !== 'uncited' && c.class !== 'lower') ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {diff > 0 ? '+' : ''}{fmt1(diff)}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
                  {[['pp1', `${fmt1(s.pp1)}%`], ['top10_share', `${fmt1(s.top10_cite_share)}%`], ['cpp', fmt2(s.cpp)], ['velocity', fmt2(s.velocity)], ['impact', fmt1(s.impact)], ['max', fmt(s.max)]].map(([k, v]) => (
                    <div key={k}><dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t(`stats.${k}`)}</dt><dd className="mt-1 font-mono text-[17px] font-semibold text-slate-900">{v}</dd></div>
                  ))}
                </dl>
              </>
            ) : <div className="mt-6"><Empty>{t('empty.filtered')}</Empty></div>}
          </Panel>

          {/* A-04 Dampak per SDG */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-04">{t('eyebrow.sdg')}</Eyebrow>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">{t('sdg_panel.title')}</h2>
                <p className="mt-1 text-[14px] text-slate-500">{t('sdg_panel.lead')}</p>
              </div>
              <div className="max-w-full overflow-x-auto">
                <Segmented label={t('sort.label')} value={sdgSort} onChange={setSdgSort} options={SDG_SORTS.map((k) => ({ value: k, label: t(`sdg_sort.${k}`) }))} />
              </div>
            </div>
            {sdgRows.length === 0 ? <Empty>{t('empty.sdg')}</Empty> : (
              <ol className="space-y-1">
                {sdgRows.map((r) => {
                  const v = r[sdgSort] ?? 0;
                  const on = sdg === r.sdg;
                  const disp = sdgSort === 'pp10' ? `${fmt1(v)}%` : sdgSort === 'cpp' ? fmt2(v) : sdgSort === 'impact' ? fmt1(v) : fmt(v);
                  return (
                    <li key={r.sdg}>
                      <button type="button" onClick={() => filterSdg(r.sdg)} aria-pressed={on} title={t('sdg_panel.filter_hint')}
                        style={{ gridTemplateColumns: '28px minmax(0, 1fr) 64px' }}
                        className={`grid w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50 ${on ? 'bg-slate-50 ring-1 ring-inset ring-slate-300' : ''}`}>
                        <SdgIcon n={r.sdg} className="h-7 w-7" />
                        <span className="min-w-0">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-[13px] font-semibold text-slate-800">{sdgName(r.sdg)}</span>
                            <span className="shrink-0 font-mono text-[10px] text-slate-400">{t('sdg_panel.meta', { a: fmt(r.articles), m: fmt1(r.median) })}</span>
                          </span>
                          <span className="mt-1 block h-1.5 rounded-full bg-slate-100">
                            <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (v / sdgMax) * 100)}%`, backgroundColor: SDG_COLORS[r.sdg] }} />
                          </span>
                        </span>
                        <span className="text-right font-mono text-[14px] font-semibold text-slate-900">{disp}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
            <p className="mt-4 text-[13px] text-slate-500">{t('sdg_panel.note')}</p>
          </Panel>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-[1.3fr_1fr]">
          {/* A-05 Angkatan tahun */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-05">{t('eyebrow.cohorts')}</Eyebrow>
            <h2 className="text-xl font-semibold text-slate-900">{t('cohorts.title')}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{t('cohorts.lead')}</p>
            {byYear.length === 0 ? <div className="mt-6"><Empty>{t('empty.filtered')}</Empty></div> : (
              <>
                <div className="mt-8 flex h-52 items-end gap-1 overflow-x-auto pb-1">
                  {byYear.map((y) => (
                    <div key={y.year} className="group relative flex h-full min-w-[22px] flex-1 flex-col items-center justify-end">
                      <span className="mb-1 font-mono text-[10px] font-semibold text-cyan-700">{fmt1(y.pp10)}%</span>
                      <span className={`w-full rounded-t-md ${y.partial ? 'bg-slate-300' : 'bg-slate-800'} transition-colors group-hover:bg-cyan-600`}
                        style={{ height: `${Math.max(2, (y.articles / yearMax) * 78)}%` }} />
                      <span className="mt-1.5 font-mono text-[10px] text-slate-500">{String(y.year).slice(2)}</span>
                      <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max rounded-lg bg-slate-950 px-3 py-2 text-[12px] text-slate-200 shadow-xl group-hover:block">
                        <b className="text-white">{y.year}{y.partial ? ` · ${t('cohorts.partial')}` : ''}</b><br />
                        {t('cohorts.tip', { a: fmt(y.articles), c: fmt(y.citations), m: fmt1(y.median), p: fmt1(y.pp10), v: fmt2(y.velocity) })}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-[13px] text-slate-500">{t('cohorts.legend')}</p>
              </>
            )}
          </Panel>

          {/* A-06 Akreditasi jurnal */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-06">{t('eyebrow.venue')}</Eyebrow>
            <h2 className="text-xl font-semibold text-slate-900">{t('venue.title')}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{t('venue.lead')}</p>
            {[['sinta', data?.by_sinta ?? []], ['quartile', data?.by_quartile ?? []]].map(([id, rows]) => {
              const max = Math.max(1e-9, ...rows.map((r) => r.pp10 ?? 0));
              return (
                <div key={id} className="mt-6">
                  <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t(`venue.${id}`)}</p>
                  {rows.length === 0 ? <Empty>{t('empty.filtered')}</Empty> : (
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">
                          <th className="pb-1.5 text-left font-medium">{t('venue.grade')}</th>
                          <th className="pb-1.5 text-right font-medium">{t('cols.articles')}</th>
                          <th className="pb-1.5 text-right font-medium">{t('cols.median')}</th>
                          <th className="w-[38%] pb-1.5 pl-3 text-left font-medium">PP(top 10%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.map((r) => (
                          <tr key={r.grade}>
                            <td className="py-1.5 font-semibold text-slate-800">{r.grade === 'none' ? t('venue.none') : id === 'sinta' ? `SINTA ${r.grade.slice(1)}` : r.grade}</td>
                            <td className="py-1.5 text-right font-mono text-slate-700">{fmt(r.articles)}</td>
                            <td className="py-1.5 text-right font-mono text-slate-700">{fmt1(r.median)}</td>
                            <td className="py-1.5 pl-3">
                              <span className="flex items-center gap-2">
                                <span className="h-1.5 flex-1 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-cyan-500" style={{ width: `${((r.pp10 ?? 0) / max) * 100}%` }} /></span>
                                <span className="w-11 text-right font-mono font-semibold text-slate-900">{fmt1(r.pp10)}%</span>
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </Panel>
        </div>

        {/* A-07 Metode */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="A-07">{t('eyebrow.method')}</Eyebrow>
          <h2 className="text-xl font-semibold text-slate-900">{t('method.title')}</h2>
          <div className="mt-5 grid gap-6 text-[14px] leading-relaxed text-slate-600 md:grid-cols-3">
            {['index', 'classes', 'other'].map((k) => (
              <div key={k}>
                <h3 className="mb-2 font-semibold text-slate-900">{t(`method.${k}.title`)}</h3>
                <p>{t(`method.${k}.body`)}</p>
              </div>
            ))}
          </div>
          {s && <p className="mt-6 border-t border-slate-100 pt-4 font-mono text-[11px] text-slate-400">{t('method.corpus', { n: fmt(s.corpus) })}</p>}
        </Panel>
      </div>
    </main>
  );
};

/* ─── A-02 Detail artikel ────────────────────────────────────────────────── */

const Detail = ({ a, t, fmt, fmt1, fmt2, sdgName, onClose }) => {
  const c = a.cohort;
  // skala log untuk garis angkatan: 0 … maks(sitasi artikel, P90 × 2)
  const top = Math.max(a.citations, c.p90 * 2, 1);
  const pos = (v) => `${(Math.log10(v + 1) / Math.log10(top + 1)) * 100}%`;
  const marks = [
    { k: 'median', v: c.median, color: '#94a3b8' },
    { k: 'p90', v: c.p90, color: '#22d3ee' },
  ];
  return (
    <Panel className="p-6 sm:p-8">
      <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: CLASS_COLOR[a.class] }} />
      <Eyebrow code="A-02">{t('eyebrow.detail')}</Eyebrow>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold leading-snug text-slate-900"><RichText text={a.title} /></h2>
          <p className="mt-1 text-[14px] text-slate-500">{[a.authors.join(', '), a.journal, a.year].filter(Boolean).join(' · ') || '—'}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('detail.close')} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[220px_1fr]">
        <div className="flex flex-col items-center rounded-2xl bg-slate-950 p-5 text-white">
          <Ring value={a.impact} cls={a.class} size={120} dark fmt={fmt1} />
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">{t('detail.index')}</p>
          <p className="mt-2 text-center text-[13px] text-slate-300">{a.citations > 0 ? t('detail.beats', { p: fmt1(a.impact), y: a.year ?? '—' }) : t('detail.uncited')}</p>
          <div className="mt-3"><ClassChip cls={a.class} t={t} /></div>
        </div>

        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t('detail.cohort', { y: a.year ?? '—', n: fmt(c.n) })}</p>
          <div className="relative mt-10 h-2 rounded-full bg-gradient-to-r from-slate-200 via-indigo-200 to-cyan-300">
            {marks.map((m) => (
              <span key={m.k} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: pos(m.v) }}>
                <span className="block h-5 w-0.5" style={{ backgroundColor: m.color }} />
                <span className="absolute left-1/2 top-6 -translate-x-1/2 whitespace-nowrap font-mono text-[10px] text-slate-500">{t(`detail.${m.k}`)} {fmt1(m.v)}</span>
              </span>
            ))}
            <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: pos(a.citations) }}>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{fmt(a.citations)}</span>
              <span className="block h-4 w-4 rounded-full ring-4 ring-white" style={{ backgroundColor: CLASS_COLOR[a.class] }} />
            </span>
          </div>
          {c.small && <p className="mt-10 text-[12px] text-amber-700">{t('detail.small_cohort')}</p>}

          <dl className={`grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-4 ${c.small ? 'mt-4' : 'mt-12'}`}>
            {[['citations', fmt(a.citations)], ['velocity', fmt2(a.velocity)], ['cohort_rank', `${fmt(c.rank)} / ${fmt(c.n)}`], ['rank', `#${fmt(a.rank)}`]].map(([k, v]) => (
              <div key={k}><dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t(`cols.${k}`)}</dt><dd className="mt-1 font-mono text-[17px] font-semibold text-slate-900">{v}</dd></div>
            ))}
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Venue a={a} />
            {a.sdgs.map((n) => (
              <span key={n} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 py-0.5 pl-0.5 pr-2.5 text-[12px] text-slate-700">
                <SdgIcon n={n} className="h-5 w-5" /> {sdgName(n)}
              </span>
            ))}
          </div>
          {a.doi && (
            <Link to={doiPath(a.doi)} className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-slate-800">
              {t('detail.open')} <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </Panel>
  );
};

export default ArticleImpactMetrics;
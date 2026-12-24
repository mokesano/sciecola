import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, LayoutGrid, List, Orbit, X } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { CountUp, Lollipop, Reveal, Segmented, at } from '../components/shared/Viz';
import RichText from '../components/shared/RichText';
import { countryFlag } from '../components/rankings/countryFlag';
import { countryName } from '../utils/countryName';
import { doiPath } from '../utils/doi';
import useMediaQuery from '../hooks/useMediaQuery';

/*
 * Jelajah SDG (/sdgs) — api/wrapper/sdg_explorer.php.
 *   Hero  : Roda SDG — 17 batang radial, panjang = jumlah artikel (skala akar); klik untuk memilih.
 *   S-01  : Indeks 17 SDG (Kartu/Daftar), urut menurut artikel, pertumbuhan, sitasi/artikel, keyakinan.
 *   S-02  : Detail SDG terpilih — deret tahunan, negara, SDG pendamping, artikel paling disitasi.
 *   S-03  : Keterkaitan SDG — matriks 17×17 artikel yang memuat dua SDG sekaligus.
 *   S-04  : Lima pilar PBB (People, Planet, Prosperity, Peace, Partnership) per tahun.
 *   S-05  : Metode.
 * Satu artikel = satu DOI; artikel bisa terpetakan ke beberapa SDG.
 */

const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
const PILLARS = [
  { id: 'people', color: '#8b5cf6' },
  { id: 'planet', color: '#10b981' },
  { id: 'prosperity', color: '#f59e0b' },
  { id: 'peace', color: '#3b82f6' },
  { id: 'partnership', color: '#ec4899' },
];
const SORTS = ['articles', 'growth', 'cpp', 'confidence'];

/* ─── Roda SDG (hero) ─────────────────────────────────────────────────────── */

const polar = (cx, cy, r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const sector = (cx, cy, r1, r2, a0, a1) => {
  const [x1, y1] = polar(cx, cy, r2, a0);
  const [x2, y2] = polar(cx, cy, r2, a1);
  const [x3, y3] = polar(cx, cy, r1, a1);
  const [x4, y4] = polar(cx, cy, r1, a0);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${x1},${y1} A${r2},${r2} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 ${large} 0 ${x4},${y4} Z`;
};

const SdgWheel = ({ sdgs, selected, onSelect, labels, fmt, fmt1 }) => {
  const [hover, setHover] = useState(null);
  const S = 520;
  const C = S / 2;
  const R0 = 96;
  const L = 128;
  const max = Math.max(1, ...sdgs.map((s) => s.articles));
  const step = 360 / 17;
  const focus = sdgs.find((s) => s.sdg === (hover ?? selected)) ?? null;
  const total = labels.total;

  return (
    <div className="relative mx-auto w-full max-w-[520px] select-none" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${S} ${S}`} className="block h-auto w-full overflow-visible" role="img" aria-label={labels.aria}>
        <defs>
          <radialGradient id="sw-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(34,211,238,0.18)" /><stop offset="100%" stopColor="rgba(34,211,238,0)" />
          </radialGradient>
        </defs>
        {/* cincin panduan: 25%, 50%, 75%, 100% artikel SDG terbanyak (skala akar) */}
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <circle key={f} cx={C} cy={C} r={R0 + 6 + L * Math.sqrt(f)} fill="none" stroke="rgba(148,163,184,0.12)" strokeDasharray={f === 1 ? '0' : '2 5'} />
        ))}
        <circle cx={C} cy={C} r={R0 - 6} fill="url(#sw-core)" stroke="rgba(148,163,184,0.18)" />
        {sdgs.map((s, i) => {
          const a0 = i * step + 1.1;
          const a1 = (i + 1) * step - 1.1;
          const len = s.articles > 0 ? Math.max(4, L * Math.sqrt(s.articles / max)) : 0;
          const on = (hover ?? selected) === s.sdg;
          const dim = (hover ?? selected) != null && !on;
          const [lx, ly] = polar(C, C, R0 + L + 34, (a0 + a1) / 2);
          return (
            <g key={s.sdg} className="cursor-pointer" onMouseEnter={() => setHover(s.sdg)} onClick={() => onSelect(s.sdg)}>
              {/* lintasan penuh (sasaran sorot) */}
              <path d={sector(C, C, R0 + 6, R0 + 6 + L, a0, a1)} fill={on ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.025)'} />
              {len > 0 && (
                <path d={sector(C, C, R0 + 6, R0 + 6 + len, a0, a1)} fill={SDG_COLORS[s.sdg]} className="sw-bar"
                  opacity={dim ? 0.35 : 1} style={{ '--sw-d': `${i * 45}ms` }} />
              )}
              {on && len > 0 && <path d={sector(C, C, R0 + 6 + len, R0 + 9 + len, a0, a1)} fill="#ffffff" opacity="0.85" />}
              <text x={lx} y={ly + 4} textAnchor="middle" className="font-mono text-[13px] font-semibold"
                fill={on ? '#ffffff' : s.articles > 0 ? 'rgba(203,213,225,0.85)' : 'rgba(100,116,139,0.6)'}>{s.sdg}</text>
            </g>
          );
        })}
        {/* pusat */}
        <foreignObject x={C - (R0 - 14)} y={C - (R0 - 14)} width={(R0 - 14) * 2} height={(R0 - 14) * 2}>
          <div className="flex h-full w-full flex-col items-center justify-center text-center">
            {focus ? (
              <>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em]" style={{ color: SDG_COLORS[focus.sdg] }}>SDG {focus.sdg}</p>
                <p className="mt-1 font-mono text-[26px] font-semibold leading-none text-white">{fmt(focus.articles)}</p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{labels.articles}</p>
                <p className="mt-1.5 font-mono text-[11px] text-slate-300">{fmt1(focus.share)}%</p>
              </>
            ) : (
              <>
                <p className="font-mono text-[28px] font-semibold leading-none text-white">{fmt(total)}</p>
                <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{labels.center}</p>
              </>
            )}
          </div>
        </foreignObject>
      </svg>
      <div className="mt-2 min-h-[44px] rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 font-mono text-[12px] text-slate-300">
        {focus ? (
          <p className="flex flex-wrap gap-x-4 gap-y-0.5">
            <span className="font-sans text-[13px] font-semibold text-white">SDG {focus.sdg} · {labels.name(focus.sdg)}</span>
            <span>{labels.readout(focus)}</span>
          </p>
        ) : <p className="text-[11px] text-slate-400">{labels.hint}</p>}
      </div>
      <style>{`
        @keyframes sw-in { from { opacity: 0; transform: scale(.55); } to { opacity: 1; transform: scale(1); } }
        .sw-bar { transform-origin: ${C}px ${C}px; animation: sw-in 800ms cubic-bezier(.22,1,.36,1) both; animation-delay: var(--sw-d); transition: opacity 200ms; }
        @media (prefers-reduced-motion: reduce) { .sw-bar { animation: none; } }
      `}</style>
    </div>
  );
};

/* ─── Komponen kecil ──────────────────────────────────────────────────────── */

const SdgIcon = ({ n, className = 'h-10 w-10' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg font-mono text-[13px] font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] }}>
    {n}
    <img src={`/assets/sdgs/icons/sdg-${n}.svg`} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </span>
);

const Spark = ({ values, color, className = 'h-8 w-full' }) => {
  const max = Math.max(1, ...values);
  const w = 100;
  const h = 28;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * w},${h - (v / max) * (h - 2) - 1}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={className} aria-hidden="true">
      <polyline points={`0,${h} ${pts} ${w},${h}`} fill={`${color}22`} stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

const Growth = ({ v, t, fmt1 }) => {
  if (v == null) return <span className="font-mono text-[12px] text-slate-400" title={t('growth.none')}>—</span>;
  const up = v >= 0;
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[12px] font-semibold ${up ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
      {up ? '▲' : '▼'} {up ? '+' : ''}{fmt1(v)}%
    </span>
  );
};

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

const Empty = ({ children }) => <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-[14px] text-slate-500">{children}</p>;

/* ─── Matriks keterkaitan SDG ─────────────────────────────────────────────── */

const CoMatrix = ({ matrix, sdgs, onSelect, selected, labels, fmt, fmt1 }) => {
  const [hover, setHover] = useState(null); // [i, j]
  let maxOff = 0;
  matrix.forEach((row, i) => row.forEach((v, j) => { if (i !== j && v > maxOff) maxOff = v; }));
  const hv = hover ? { a: hover[0] + 1, b: hover[1] + 1, n: matrix[hover[0]][hover[1]] } : null;
  return (
    <div className="select-none" onMouseLeave={() => setHover(null)}>
      <div className="overflow-x-auto">
        <div className="inline-grid min-w-full gap-[3px]" style={{ gridTemplateColumns: '28px repeat(17, minmax(18px, 1fr))' }}>
          <span />
          {sdgs.map((s) => (
            <button key={`c${s.sdg}`} type="button" onClick={() => onSelect(s.sdg)}
              className={`pb-1 text-center font-mono text-[10px] font-semibold ${selected === s.sdg ? 'text-slate-900' : 'text-slate-400 hover:text-slate-700'}`}>{s.sdg}</button>
          ))}
          {matrix.map((row, i) => (
            <React.Fragment key={`r${i}`}>
              <button type="button" onClick={() => onSelect(i + 1)}
                className={`pr-1 text-right font-mono text-[10px] font-semibold ${selected === i + 1 ? 'text-slate-900' : 'text-slate-400 hover:text-slate-700'}`}>{i + 1}</button>
              {row.map((v, j) => {
                const diag = i === j;
                const on = hover && (hover[0] === i || hover[1] === j);
                const k = !diag && maxOff > 0 ? Math.sqrt(v / maxOff) : 0;
                return (
                  <span key={j} onMouseEnter={() => setHover([i, j])}
                    className="aspect-square rounded-[3px] transition-[outline] duration-100"
                    style={{
                      backgroundColor: diag ? (v > 0 ? SDG_COLORS[i + 1] : '#f1f5f9') : v > 0 ? `rgba(79,70,229,${0.12 + 0.88 * k})` : '#f8fafc',
                      outline: hover && hover[0] === i && hover[1] === j ? '2px solid #0f172a' : on ? '1px solid rgba(15,23,42,0.12)' : 'none',
                      opacity: diag && v === 0 ? 0.5 : 1,
                    }} />
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="mt-4 min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 font-mono text-[12px] text-slate-300">
        {hv ? (
          hv.a === hv.b
            ? <p><span className="font-sans font-semibold text-white">SDG {hv.a} · {labels.name(hv.a)}</span> — {labels.diag(fmt(hv.n))}</p>
            : <p><span className="font-sans font-semibold text-white">SDG {hv.a} × SDG {hv.b}</span> — {labels.pair(fmt(hv.n), sdgs[hv.a - 1].articles ? fmt1((hv.n / sdgs[hv.a - 1].articles) * 100) : '0')}</p>
        ) : <p className="text-[11px] text-slate-400">{labels.hint}</p>}
      </div>
    </div>
  );
};

/* ─── Lima pilar per tahun ────────────────────────────────────────────────── */

const PillarColumns = ({ years, labels, fmt, height = 240 }) => {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...years.map((y) => y.total));
  const hv = hover != null ? years[hover] : null;
  return (
    <div className="select-none" onMouseLeave={() => setHover(null)}>
      <div className="flex items-end gap-1.5 sm:gap-2" style={{ height }}>
        {years.map((y, i) => {
          const sum = PILLARS.reduce((a, p) => a + y[p.id], 0) || 1;
          const h = (y.total / max) * (height - 22);
          return (
            <div key={y.year} className="flex h-full min-w-0 flex-1 flex-col justify-end" onMouseEnter={() => setHover(i)}>
              <div className="viz-grow-y flex w-full flex-col-reverse overflow-hidden rounded-t-md" style={{ height: h, opacity: hover != null && hover !== i ? 0.45 : 1, ...at(i * 50, 700) }}>
                {PILLARS.map((p) => <span key={p.id} style={{ height: `${(y[p.id] / sum) * 100}%`, backgroundColor: p.color }} />)}
              </div>
              <span className={`mt-1.5 text-center font-mono text-[10px] ${y.partial ? 'text-amber-600' : 'text-slate-400'}`}>{years.length > 9 ? `'${String(y.year).slice(2)}` : y.year}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 font-mono text-[12px] text-slate-300">
        {hv ? (
          <p className="flex flex-wrap gap-x-4 gap-y-0.5">
            <span className="font-sans font-semibold text-white">{hv.year}{hv.partial ? ` · ${labels.partial}` : ''}</span>
            <span>{labels.total(fmt(hv.total))}</span>
            {PILLARS.map((p) => <span key={p.id} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ backgroundColor: p.color }} />{labels.pillar(p.id)} {fmt(hv[p.id])}</span>)}
          </p>
        ) : <p className="text-[11px] text-slate-400">{labels.hint}</p>}
      </div>
    </div>
  );
};

/* ─── Halaman ─────────────────────────────────────────────────────────────── */

const SdgsCluster = () => {
  const { t, i18n } = useTranslation('sdgs_cluster');
  const lang = i18n.language === 'id' ? 'id' : 'en';
  const locale = lang === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt1 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 1 }));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 2 }));
  const wide = useMediaQuery('(min-width: 1024px)');
  const now = new Date().getFullYear();
  const detailRef = useRef(null);

  const [period, setPeriod] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [sort, setSort] = useState('articles');
  const [view, setView] = useState('grid');
  const [selected, setSelected] = useState(null);
  const [works, setWorks] = useState({}); // sdg → { loading, items, total }

  const since = period === '10' ? now - 9 : period === '5' ? now - 4 : 0;
  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/sdg_explorer.php${since ? `?since=${since}` : ''}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.status !== 'success') throw new Error(d.message);
        setData(d); setFailed(false);
        setSelected((cur) => cur ?? ([...d.sdgs].sort((a, b) => b.articles - a.articles)[0]?.articles ? [...d.sdgs].sort((a, b) => b.articles - a.articles)[0].sdg : null));
      })
      .catch((e) => { if (!cancelled) { console.error('[SdgsCluster]', e); setFailed(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [since]);
  useEffect(() => load(), [load]);

  // Artikel paling disitasi untuk SDG terpilih (semua tahun).
  useEffect(() => {
    if (!selected || works[selected]) return;
    setWorks((w) => ({ ...w, [selected]: { loading: true, items: [], total: 0 } }));
    fetch(`/api/articles.php?sdg=${selected}&limit=6&sort=citations`)
      .then((r) => r.json())
      .then((d) => setWorks((w) => ({ ...w, [selected]: { loading: false, items: d.status === 'success' ? d.data ?? [] : [], total: d.total ?? 0 } })))
      .catch(() => setWorks((w) => ({ ...w, [selected]: { loading: false, items: [], total: 0, failed: true } })));
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const sdgName = (n) => t(`sdg_names.${n}`);
  const sdgs = data?.sdgs ?? [];
  const s = data?.summary;
  const sel = sdgs.find((x) => x.sdg === selected) ?? null;
  const choose = (n) => {
    setSelected(n);
    setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const sorted = useMemo(() => {
    const val = (x) => (sort === 'growth' ? x.growth : sort === 'cpp' ? x.cpp : sort === 'confidence' ? x.confidence : x.articles);
    return [...sdgs].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (va == null || vb == null) return va === vb ? b.articles - a.articles : va == null ? 1 : -1;
      return vb - va || b.articles - a.articles;
    });
  }, [sdgs, sort]);
  const rankOf = useMemo(() => Object.fromEntries([...sdgs].sort((a, b) => b.articles - a.articles).map((x, i) => [x.sdg, x.articles ? i + 1 : null])), [sdgs]);
  const maxArticles = Math.max(1, ...sdgs.map((x) => x.articles));

  const readout = [
    { k: 'classified', v: s?.classified },
    { k: 'coverage', v: s?.coverage, pct: true },
    { k: 'represented', v: s?.represented, suffix: '/17' },
    { k: 'per_article', v: s?.perArticle, dec: true },
    { k: 'researchers', v: s?.researchers },
    { k: 'countries', v: s?.countries },
  ];
  const sortLabel = t(`sort.${sort}`);
  const gw = s?.growthWindow;

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: Roda SDG ── */}
      <section className="relative overflow-hidden bg-[#050b16] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 72% 50%, rgba(16,185,129,0.16), transparent 52%), radial-gradient(ellipse at 8% 10%, rgba(59,130,246,0.14), transparent 45%), radial-gradient(ellipse at 95% 100%, rgba(236,72,153,0.10), transparent 40%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-40"
          style={{ backgroundImage: 'radial-gradient(rgba(148,163,184,0.18) 1px, transparent 1px)', backgroundSize: '22px 22px', maskImage: 'radial-gradient(ellipse at 70% 50%, black, transparent 70%)', WebkitMaskImage: 'radial-gradient(ellipse at 70% 50%, black, transparent 70%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-emerald-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[13px] font-medium text-emerald-200">
              <Orbit className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>
            <div className="mt-8 [&_button]:text-[13px]">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t('period.label')}</p>
              <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-1" role="radiogroup" aria-label={t('period.label')}>
                {['all', '10', '5'].map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={period === p} onClick={() => setPeriod(p)}
                    className={`rounded-lg px-4 py-2 font-semibold transition-colors ${period === p ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>
                    {t(`period.${p}`, { from: p === '10' ? now - 9 : now - 4 })}
                  </button>
                ))}
              </div>
            </div>
            {data && (
              <div className="mt-6 flex flex-wrap gap-2">
                {data.pillars.map((p) => {
                  const c = PILLARS.find((x) => x.id === p.id)?.color;
                  return (
                    <span key={p.id} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[13px] text-slate-200" title={t(`pillars_desc.${p.id}`)}>
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: c }} />
                      {t(`pillars.${p.id}`)} <span className="font-mono text-[11px] text-slate-400">{fmt1(p.share)}%</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-6">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('wheel.title')}</p>
              <p className="font-mono text-[11px] text-slate-500">{t(`period.${period}`, { from: since })}</p>
            </div>
            {data ? (
              <SdgWheel sdgs={sdgs} selected={selected} onSelect={choose} fmt={fmt} fmt1={fmt1}
                labels={{
                  total: s.classified, center: t('wheel.center'), articles: t('wheel.articles'), aria: t('wheel.aria'), hint: t('wheel.hint'), name: sdgName,
                  readout: (x) => t('wheel.readout', { a: fmt(x.articles), s: fmt1(x.share), c: fmt(x.citations), r: fmt(x.researchers) }),
                }} />
            ) : <p className="py-32 text-center text-slate-500">{failed ? t('error') : t('loading')}</p>}
          </div>
        </div>
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((r, i) => (
              <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {r.v === null || r.v === undefined ? '—' : r.pct ? `${fmt1(r.v)}%` : r.dec ? fmt2(r.v) : <><CountUp value={r.v} format={fmt} />{r.suffix && <span className="text-[15px] text-slate-500">{r.suffix}</span>}</>}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {failed && !data && (
          <Panel className="p-6 text-center">
            <p className="text-rose-700">{t('error')}</p>
            <button type="button" onClick={load} className="mt-3 rounded-xl bg-slate-900 px-5 py-2.5 text-[14px] font-semibold text-white">{t('retry')}</button>
          </Panel>
        )}

        {/* S-01 Indeks 17 SDG */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="S-01">{t('eyebrow.index')}</Eyebrow>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t('index.title')}</h2>
              <p className="mt-1 text-[14px] text-slate-500">{t('index.lead')}</p>
            </div>
            <div className="max-w-full overflow-x-auto">
              <Segmented label={t('sort.label')} value={sort} onChange={setSort} options={SORTS.map((k) => ({ value: k, label: t(`sort.${k}`) }))} />
            </div>
          </div>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('index.showing', { n: sdgs.length || 17, sort: sortLabel.toLowerCase() })}</p>
            <ViewToggle view={view} setView={setView} t={t} />
          </div>
          {loading && !data ? (
            <div className="flex items-center gap-3 py-16 text-slate-500"><div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /> {t('loading')}</div>
          ) : view === 'grid' ? (
            <Reveal key={`g-${sort}-${period}`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {sorted.map((x, i) => {
                const on = selected === x.sdg;
                return (
                  <button key={x.sdg} type="button" onClick={() => choose(x.sdg)} aria-pressed={on}
                    className={`viz-fade group relative flex flex-col overflow-hidden rounded-2xl border bg-white p-4 text-left transition-all hover:shadow-lg ${on ? 'border-slate-900 shadow-md' : 'border-slate-200 hover:border-slate-300'}`}
                    style={at(Math.min(i, 12) * 35, 420)}>
                    <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: SDG_COLORS[x.sdg] }} />
                    <div className="flex items-start gap-3">
                      <SdgIcon n={x.sdg} className="h-11 w-11" />
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">SDG {x.sdg}{rankOf[x.sdg] ? ` · #${rankOf[x.sdg]}` : ''}</p>
                        <p className="line-clamp-2 min-h-[2.5rem] text-[14px] font-semibold leading-snug text-slate-900">{sdgName(x.sdg)}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-2">
                      <div>
                        <p className="font-mono text-[24px] font-semibold leading-none text-slate-900">{fmt(x.articles)}</p>
                        <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t('cols.articles')} · {fmt1(x.share)}%</p>
                      </div>
                      <Growth v={x.growth} t={t} fmt1={fmt1} />
                    </div>
                    <div className="mt-3"><Spark values={x.yearly.map((y) => y.articles)} color={SDG_COLORS[x.sdg]} /></div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      {[['cpp', fmt2(x.cpp)], ['confidence', x.confidence != null ? `${Math.round(x.confidence * 100)}%` : '—'], ['researchers', fmt(x.researchers)]].map(([k, v]) => (
                        <div key={k}><dt className="truncate font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</dt><dd className="font-mono text-[13px] font-semibold text-slate-800">{v}</dd></div>
                      ))}
                    </dl>
                  </button>
                );
              })}
            </Reveal>
          ) : (
            <Reveal key={`l-${sort}-${period}`} as="ol" className="divide-y divide-slate-100">
              {sorted.map((x, i) => {
                const on = selected === x.sdg;
                return (
                  <li key={x.sdg} className="viz-fade" style={at(Math.min(i, 12) * 25, 380)}>
                    <button type="button" onClick={() => choose(x.sdg)} aria-pressed={on}
                      className={`grid w-full items-center gap-x-4 gap-y-1 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 ${on ? 'bg-slate-50 ring-1 ring-inset ring-slate-300' : ''} ${wide ? 'grid-cols-[28px_40px_1.6fr_1.4fr_84px_72px_72px_72px]' : 'grid-cols-[40px_1fr_auto]'}`}>
                      {wide && <span className="font-mono text-[13px] text-slate-400">{i + 1}</span>}
                      <SdgIcon n={x.sdg} className="h-9 w-9" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-slate-900">SDG {x.sdg} · {sdgName(x.sdg)}</span>
                        <span className="block truncate font-mono text-[11px] text-slate-400">{t('index.row_meta', { j: fmt(x.journals), c: fmt(x.countries), y: x.firstYear ?? '—' })}</span>
                      </span>
                      {wide ? (
                        <>
                          <span className="flex items-center gap-2">
                            <span className="h-1.5 flex-1 rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${x.articles ? Math.max(2, (x.articles / maxArticles) * 100) : 0}%`, backgroundColor: SDG_COLORS[x.sdg] }} /></span>
                            <span className="w-14 text-right font-mono text-[14px] font-semibold text-slate-900">{fmt(x.articles)}</span>
                          </span>
                          <span className="text-right"><Growth v={x.growth} t={t} fmt1={fmt1} /></span>
                          {[['share', `${fmt1(x.share)}%`], ['cpp', fmt2(x.cpp)], ['confidence', x.confidence != null ? `${Math.round(x.confidence * 100)}%` : '—']].map(([k, v]) => (
                            <span key={k} className="text-right"><span className="block font-mono text-[13px] text-slate-800">{v}</span><span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</span></span>
                          ))}
                        </>
                      ) : (
                        <span className="text-right"><span className="block font-mono text-[15px] font-semibold text-slate-900">{fmt(x.articles)}</span><Growth v={x.growth} t={t} fmt1={fmt1} /></span>
                      )}
                    </button>
                  </li>
                );
              })}
            </Reveal>
          )}
          {gw && <p className="mt-4 text-[13px] text-slate-500">{t('growth.note', { a: gw.recent[0], b: gw.recent[1], c: gw.previous[0], d: gw.previous[1] })}</p>}
        </Panel>

        {/* S-02 Detail SDG terpilih */}
        <div ref={detailRef} className="scroll-mt-24" />
        {sel && (
          <Panel className="p-6 sm:p-8">
            <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: SDG_COLORS[sel.sdg] }} />
            <Eyebrow code="S-02">{t('eyebrow.detail')}</Eyebrow>
            <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <SdgIcon n={sel.sdg} className="h-14 w-14" />
                <div className="min-w-0">
                  <h2 className="text-2xl font-semibold text-slate-900">SDG {sel.sdg} · {sdgName(sel.sdg)}</h2>
                  <p className="mt-1 text-[14px] text-slate-500">{t('detail.lead', { a: fmt(sel.articles), s: fmt1(sel.share), r: rankOf[sel.sdg] ?? '—' })}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link to={`/articles?sdg=${sel.sdg}`} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-slate-800">
                  {t('detail.all_articles')} <ArrowUpRight className="h-4 w-4" />
                </Link>
                <button type="button" onClick={() => setSelected(null)} className="rounded-xl border border-slate-200 p-2.5 text-slate-500 hover:text-slate-900" aria-label={t('detail.close')}><X className="h-4 w-4" /></button>
              </div>
            </div>
            {sel.articles === 0 ? <Empty>{t('detail.empty')}</Empty> : (
              <>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                  {[
                    ['articles', fmt(sel.articles)], ['citations', fmt(sel.citations)], ['cpp', fmt2(sel.cpp)],
                    ['confidence', sel.confidence != null ? `${Math.round(sel.confidence * 100)}%` : '—'], ['researchers', fmt(sel.researchers)],
                    ['journals', fmt(sel.journals)], ['first_year', sel.firstYear ?? '—'], ['peak_year', sel.peakYear ?? '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-100">
                      <dd className="font-mono text-[18px] font-semibold text-slate-900">{v}</dd>
                      <dt className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t(`cols.${k}`)}</dt>
                    </div>
                  ))}
                </dl>

                <div className="mt-8 grid gap-8 lg:grid-cols-[1.3fr_1fr]">
                  <div>
                    <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('detail.trend')}</p>
                    <div className="flex h-44 items-end gap-1.5">
                      {sel.yearly.map((y, i) => {
                        const mx = Math.max(1, ...sel.yearly.map((z) => z.articles));
                        return (
                          <div key={y.year} className="group flex h-full min-w-0 flex-1 flex-col justify-end" title={`${y.year}: ${fmt(y.articles)}`}>
                            <span className="mb-1 text-center font-mono text-[10px] text-slate-500 opacity-0 transition-opacity group-hover:opacity-100">{fmt(y.articles)}</span>
                            <div className="viz-grow-y rounded-t-md" style={{ height: `${(y.articles / mx) * 100}%`, minHeight: y.articles ? 2 : 0, backgroundColor: SDG_COLORS[sel.sdg], opacity: y.year === now ? 0.55 : 1, ...at(i * 40, 600) }} />
                            <span className={`mt-1.5 text-center font-mono text-[10px] ${y.year === now ? 'text-amber-600' : 'text-slate-400'}`}>{`'${String(y.year).slice(2)}`}</span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[12px] text-slate-400">{t('detail.partial', { y: now })}</p>

                    <p className="mb-3 mt-8 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('detail.works')}</p>
                    {(() => {
                      const w = works[sel.sdg];
                      if (!w || w.loading) return <p className="py-6 text-[14px] text-slate-500">{t('loading')}</p>;
                      if (!w.items.length) return <Empty>{t('detail.works_empty')}</Empty>;
                      return (
                        <ol className="divide-y divide-slate-100">
                          {w.items.map((a, k) => (
                            <li key={a.doi} className="grid grid-cols-[24px_1fr_auto] gap-3 py-3">
                              <span className="font-mono text-[12px] text-slate-400">{k + 1}</span>
                              <span className="min-w-0">
                                <Link to={doiPath(a.doi)} className="line-clamp-2 text-[14px] font-medium leading-snug text-slate-900 hover:text-indigo-700"><RichText text={a.title} /></Link>
                                <span className="block truncate font-mono text-[11px] text-slate-400">{[a.year, a.journal].filter(Boolean).join(' · ')}</span>
                              </span>
                              <span className="text-right"><span className="block font-mono text-[14px] font-semibold text-slate-900">{fmt(a.citations)}</span><span className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">{t('cols.citations')}</span></span>
                            </li>
                          ))}
                        </ol>
                      );
                    })()}
                  </div>
                  <div className="space-y-8">
                    <div>
                      <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('detail.countries')}</p>
                      {sel.topCountries.length === 0 ? <Empty>{t('detail.countries_empty')}</Empty> : (
                        <Lollipop color={SDG_COLORS[sel.sdg]} max={sel.articles}
                          rows={sel.topCountries.map((c) => ({ key: c.iso, value: c.articles, display: fmt(c.articles), label: <span className="block truncate">{countryFlag(c.iso)} {countryName(c.iso, lang)}</span> }))} />
                      )}
                      <p className="mt-2 text-[12px] text-slate-400">{t('detail.countries_note', { n: fmt(sel.countries) })}</p>
                    </div>
                    <div>
                      <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('detail.cooccur')}</p>
                      {sel.cooccur.length === 0 ? <Empty>{t('detail.cooccur_empty')}</Empty> : (
                        <Lollipop max={sel.articles}
                          rows={sel.cooccur.map((c) => ({
                            key: c.sdg, value: c.articles, color: SDG_COLORS[c.sdg], display: `${fmt(c.articles)} · ${fmt1((c.articles / sel.articles) * 100)}%`,
                            label: <button type="button" onClick={() => setSelected(c.sdg)} className="block truncate text-left hover:text-indigo-700">SDG {c.sdg} · <span className="font-normal text-slate-500">{sdgName(c.sdg)}</span></button>,
                          }))} />
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </Panel>
        )}

        <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_1fr]">
          {/* S-03 Keterkaitan SDG */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="S-03">{t('eyebrow.links')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('links.title')}</h2>
            <p className="mb-5 text-[14px] text-slate-500">{t('links.lead', { k: fmt2(s?.perArticle) })}</p>
            {data && (data.matrix.some((row, i) => row.some((v, j) => i !== j && v > 0)) ? (
              <CoMatrix matrix={data.matrix} sdgs={sdgs} selected={selected} onSelect={choose} fmt={fmt} fmt1={fmt1}
                labels={{ name: sdgName, hint: t('links.hint'), diag: (n) => t('links.diag', { n }), pair: (n, p) => t('links.pair', { n, p }) }} />
            ) : <Empty>{t('links.empty')}</Empty>)}
          </Panel>

          {/* S-04 Lima pilar */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="S-04">{t('eyebrow.pillars')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('pillars_panel.title')}</h2>
            <p className="mb-5 text-[14px] text-slate-500">{t('pillars_panel.lead')}</p>
            {data && (
              <>
                <div className="mb-6 space-y-2.5">
                  {data.pillars.map((p) => {
                    const c = PILLARS.find((x) => x.id === p.id)?.color;
                    return (
                      <div key={p.id} className="grid grid-cols-[7.5rem_1fr_7.5rem] items-center gap-3 text-[13px]">
                        <span className="truncate font-medium text-slate-700" title={t(`pillars_desc.${p.id}`)}>{t(`pillars.${p.id}`)} <span className="font-mono text-[10px] text-slate-400">{p.sdgs.length > 1 ? `${p.sdgs[0]}…${p.sdgs[p.sdgs.length - 1]}` : p.sdgs[0]}</span></span>
                        <span className="h-2 rounded-full bg-slate-100"><span className="viz-grow-x block h-full rounded-full" style={{ width: `${Math.min(100, p.share)}%`, backgroundColor: c }} /></span>
                        <span className="whitespace-nowrap text-right font-mono text-slate-800">{fmt1(p.share)}% <span className="text-slate-400">· {fmt(p.articles)}</span></span>
                      </div>
                    );
                  })}
                </div>
                {data.yearly.length === 0 ? <Empty>{t('pillars_panel.empty')}</Empty> : (
                  <PillarColumns years={data.yearly} fmt={fmt}
                    labels={{ hint: t('pillars_panel.hint'), partial: t('pillars_panel.partial'), total: (n) => t('pillars_panel.total', { n }), pillar: (id) => t(`pillars.${id}`) }} />
                )}
              </>
            )}
          </Panel>
        </div>

        {/* S-05 Metode */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="S-05">{t('eyebrow.method')}</Eyebrow>
          <h2 className="mb-4 text-xl font-semibold text-slate-900">{t('method.title')}</h2>
          <div className="grid gap-6 text-[15px] leading-relaxed text-slate-600 lg:grid-cols-2">
            <div className="space-y-3">
              <p>{t('method.unit')}</p>
              <p>{t('method.share')}</p>
              <p>{t('method.confidence')}</p>
            </div>
            <div className="space-y-3">
              <p>{t('method.growth', { a: gw?.recent[0] ?? '', b: gw?.recent[1] ?? '', c: gw?.previous[0] ?? '', d: gw?.previous[1] ?? '' })}</p>
              <p>{t('method.cpp', { n: s?.cppMin ?? 5 })}</p>
              <p>{t('method.pillars')}</p>
            </div>
          </div>
        </Panel>
      </div>
    </main>
  );
};

export default SdgsCluster;
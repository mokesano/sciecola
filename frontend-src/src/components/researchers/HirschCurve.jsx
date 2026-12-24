import React, { useId, useMemo, useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { plainText } from '../shared/RichText';

/*
 * Kurva Hirsch (hero profil peneliti, Recharts ComposedChart): sitasi setiap karya, diurutkan dari yang paling banyak
 * disitasi (sumbu x = peringkat karya, sumbu y = sitasi, skala akar agar ekor tetap terbaca).
 *   - batang cyan   = karya ke-1…h (inti h-index: h karya dengan ≥ h sitasi)
 *   - garis diagonal sitasi = peringkat; h-index ada di titik potongnya
 *   - garis amber   = ambang i10 (10 sitasi)
 * Sorot batang untuk membaca judul & sitasinya; klik untuk membuka artikel (bila ada DOI).
 *
 * curve: [{ rank, citations, year, title, doi }] terurut menurun.
 * tone: 'dark' (latar gelap) atau 'light' (di dalam Panel putih halaman yang sudah di-rebranding).
 */

const TONES = {
  dark: {
    grid: 'rgba(148,163,184,0.10)', tick: 'fill-slate-500', axis: 'fill-slate-400',
    hFill: 'rgba(34,211,238,0.07)', hStroke: 'rgba(34,211,238,0.35)', core: ['#67e8f9', '#0891b2'],
    tailHi: '#64748b', tailLo: '#334155', i10: 'rgba(251,191,36,0.6)', i10Text: 'fill-amber-200/80',
    diag: 'rgba(226,232,240,0.55)', dot: '#22d3ee', dotRing: '#ecfeff', hText: 'fill-cyan-200',
    tip: 'border-white/10 bg-slate-950/85', tipMuted: 'text-slate-400', tipTitle: 'text-white', tipCites: 'text-cyan-200',
    legend: 'text-slate-500', swTail: 'bg-slate-500', swDiag: 'bg-slate-300', swI10: 'border-amber-300', swCore: 'bg-cyan-400',
  },
  light: {
    grid: 'rgba(100,116,139,0.14)', tick: 'fill-slate-400', axis: 'fill-slate-500',
    hFill: 'rgba(8,145,178,0.06)', hStroke: 'rgba(8,145,178,0.40)', core: ['#22d3ee', '#0e7490'],
    tailHi: '#94a3b8', tailLo: '#cbd5e1', i10: 'rgba(217,119,6,0.75)', i10Text: 'fill-amber-600',
    diag: 'rgba(51,65,85,0.45)', dot: '#0891b2', dotRing: '#ffffff', hText: 'fill-cyan-700',
    tip: 'border-slate-200 bg-white/95 shadow-sm', tipMuted: 'text-slate-500', tipTitle: 'text-slate-900', tipCites: 'text-cyan-700',
    legend: 'text-slate-500', swTail: 'bg-slate-400', swDiag: 'bg-slate-500', swI10: 'border-amber-500', swCore: 'bg-cyan-500',
  },
};

/** Kurva Hirsch (Recharts ComposedChart): sumbu tegak = √sitasi, dilabeli dengan nilai sitasi aslinya. */
const HirschCurve = ({ curve, h, fmt, labels, onOpen, height = 340, tone = 'dark' }) => {
  const P = TONES[tone] ?? TONES.dark;
  const [hover, setHover] = useState(null);
  const uid = useId().replace(/:/g, '');
  const m = useMemo(() => {
    const n = curve.length;
    const max = Math.max(1, ...curve.map((c) => c.citations), h + 1, 10);
    const data = curve.map((c) => ({ ...c, sc: Math.sqrt(Math.max(0, c.citations)), diag: c.rank <= Math.ceil(max) ? Math.sqrt(c.rank) : null }));
    const yt = [0, 1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000].filter((v) => v <= max).map(Math.sqrt);
    return { n, max, data, yt };
  }, [curve, h]);

  if (!curve.length) return <p className="py-24 text-center text-slate-500">{labels.empty}</p>;

  const hv = hover != null ? curve[hover] : null;
  const xTicks = [1, h, m.n].filter((v, i, a) => v >= 1 && a.indexOf(v) === i);
  const tickFill = tone === 'light' ? '#94a3b8' : '#64748b';
  const axisFill = tone === 'light' ? '#64748b' : '#94a3b8';
  const tick = { fontSize: 10, fill: tickFill, fontFamily: 'ui-monospace, monospace' };
  const anim = !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const back = (v) => Math.round(v * v);

  return (
    <div className="relative w-full select-none" onMouseLeave={() => setHover(null)}>
      <p className="pl-10 font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: axisFill }}>{labels.y_axis}</p>
      <div role="img" aria-label={labels.aria}>
        <ResponsiveContainer width="100%" height={height - 30}>
          <ComposedChart data={m.data} margin={{ top: 18, right: 12, bottom: 6, left: 0 }} barCategoryGap={m.n > 120 ? 0 : '12%'}
            onMouseMove={(st) => setHover(st?.activeTooltipIndex != null ? Number(st.activeTooltipIndex) : null)}
            onClick={(st) => { const c = st?.activeTooltipIndex != null ? curve[Number(st.activeTooltipIndex)] : null; if (c?.doi) onOpen?.(c); }}>
            <defs>
              <linearGradient id={`hc-core-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={P.core[0]} /><stop offset="100%" stopColor={P.core[1]} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={P.grid} />
            <XAxis dataKey="rank" ticks={xTicks} interval={0} tickFormatter={(v) => `#${v}`} tick={tick} tickLine={false} axisLine={false} />
            <YAxis domain={[0, Math.sqrt(m.max)]} ticks={m.yt} tickFormatter={(v) => { const n = back(v); return n >= 1000 ? `${n / 1000}k` : n; }}
              tick={tick} tickLine={false} axisLine={false} width={40} />
            <Tooltip cursor={{ fill: tone === 'light' ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.04)' }} content={() => null} />
            {h > 0 && <ReferenceArea x1={1} x2={h} y1={0} y2={Math.sqrt(h)} fill={P.hFill} stroke={P.hStroke} strokeDasharray="3 4" ifOverflow="extendDomain" />}
            <Bar dataKey="sc" isAnimationActive={anim} radius={m.n < 60 ? [1.5, 1.5, 0, 0] : 0} minPointSize={(v) => (v > 0 ? 1.5 : 0)}>
              {m.data.map((c, i) => (
                <Cell key={c.rank} cursor={c.doi ? 'pointer' : 'default'} fillOpacity={hover != null && hover !== i ? 0.45 : 1}
                  fill={c.rank <= h ? `url(#hc-core-${uid})` : c.citations >= 10 ? P.tailHi : P.tailLo} />
              ))}
            </Bar>
            <ReferenceLine y={Math.sqrt(10)} stroke={P.i10} strokeDasharray="5 5"
              label={{ value: labels.i10_line, position: 'insideTopRight', fill: tone === 'light' ? '#d97706' : 'rgba(253,230,138,0.8)', fontSize: 10, fontFamily: 'ui-monospace, monospace' }} />
            <Line dataKey="diag" stroke={P.diag} strokeWidth={1.2} dot={false} activeDot={false} isAnimationActive={false} connectNulls />
            {h > 0 && <ReferenceDot x={h} y={Math.sqrt(h)} r={4.5} fill={P.dot} stroke={P.dotRing} strokeWidth={1.5}
              label={{ value: `h = ${h}`, position: 'right', offset: 8, fill: tone === 'light' ? '#0e7490' : '#a5f3fc', fontSize: 12, fontWeight: 600, fontFamily: 'ui-monospace, monospace' }} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className={`pointer-events-none absolute right-3 top-7 max-w-[62%] rounded-xl border px-3 py-2 text-right backdrop-blur ${P.tip}`}>
        {hv ? (
          <>
            <p className={`font-mono text-[11px] ${P.tipMuted}`}>#{hv.rank}{hv.year ? ` · ${hv.year}` : ''}</p>
            {hv.title && <p className={`line-clamp-2 text-[13px] font-medium leading-snug ${P.tipTitle}`}>{plainText(hv.title)}</p>}
            <p className={`mt-0.5 font-mono text-[12px] ${P.tipCites}`}>{labels.cites(fmt(hv.citations))}</p>
          </>
        ) : <p className={`font-mono text-[11px] ${P.tipMuted}`}>{labels.hint}</p>}
      </div>

      <p className="text-right font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: axisFill }}>{labels.x_axis}</p>
      <div className={`mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[10px] uppercase tracking-[0.12em] ${P.legend}`}>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-2.5 w-2.5 rounded-sm ${P.swCore}`} />{labels.legend_core}</span>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-2.5 w-2.5 rounded-sm ${P.swTail}`} />{labels.legend_tail}</span>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-px w-5 ${P.swDiag}`} />{labels.legend_diag}</span>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-px w-5 border-t border-dashed ${P.swI10}`} />{labels.legend_i10}</span>
      </div>
    </div>
  );
};

export default HirschCurve;
import React, { useMemo, useState } from 'react';
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Konstelasi peneliti (hero /researchers, Recharts ScatterChart): satu titik = satu peneliti.
 *   x = publikasi tercatat (skala log), y = sitasi (skala log)
 *   ukuran titik = h-index, warna = SDG dominan karyanya
 *   garis putus-putus = median publikasi & median sitasi → empat kuadran
 * Sorot titik untuk membaca angkanya; klik untuk membuka profil.
 *
 * items: [{ id, orcid, name, publications, citations, hIndex, sdg }]
 */

const lg = (v) => Math.log10(Math.max(0, v) + 1);
// geser kecil yang tetap (dari id) agar titik dengan angka sama tidak menumpuk persis
const jitter = (id, k) => {
  let h = 2166136261;
  for (const ch of `${id}${k}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
};
const median = (v) => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Konstelasi (Recharts ScatterChart): sumbu log10(n + 1), ukuran = h-index, garis rujukan = median. */
const ResearcherConstellation = ({ items, fmt, onSelect, labels, height = 380 }) => {
  const [hover, setHover] = useState(null);
  const model = useMemo(() => {
    const pts = items.filter((x) => x.publications > 0).map((p) => ({
      ...p,
      x: lg(p.publications) + jitter(p.id, 'x') * 0.02,
      y: lg(p.citations) + jitter(p.id, 'y') * 0.02,
      r: 3 + Math.sqrt(Math.max(0, p.hIndex)) * 1.7,
    })).sort((a, b) => b.r - a.r); // titik besar dulu agar titik kecil tetap terlihat
    const ceilX = Math.ceil(Math.max(1, ...pts.map((p) => p.x)) * 10) / 10;
    const ceilY = Math.ceil(Math.max(1, ...pts.map((p) => p.y)) * 10) / 10;
    const ticks = (ceil) => [0, 1, 10, 100, 1000, 10000, 100000].filter((v) => lg(v) <= ceil + 1e-9).map(lg);
    return { pts, ceilX, ceilY, xt: ticks(ceilX), yt: ticks(ceilY), mx: lg(median(pts.map((p) => p.publications))), my: lg(median(pts.map((p) => p.citations))) };
  }, [items]);

  const legend = useMemo(() => {
    const c = {};
    items.forEach((p) => { if (p.sdg) c[p.sdg] = (c[p.sdg] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s]) => Number(s));
  }, [items]);

  if (!model.pts.length) return <p className="py-24 text-center text-slate-500">{labels.empty}</p>;
  const h = hover;
  const back = (v) => Math.round(10 ** v - 1);
  const short = (v) => { const n = back(v); return n >= 1000 ? `${n / 1000}k` : String(n); };
  const tick = { fontSize: 10, fill: '#64748b', fontFamily: 'ui-monospace, monospace' };
  const anim = !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  return (
    <div className="relative w-full select-none" onMouseLeave={() => setHover(null)}>
      <p className="pl-11 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{labels.y_axis}</p>
      <div role="img" aria-label={labels.aria}>
        <ResponsiveContainer width="100%" height={height}>
          <ScatterChart margin={{ top: 10, right: 18, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="rgba(148,163,184,0.10)" />
            <XAxis type="number" dataKey="x" domain={[0, model.ceilX]} ticks={model.xt} tickFormatter={short} tick={tick} tickLine={false} axisLine={false} />
            <YAxis type="number" dataKey="y" domain={[0, model.ceilY]} ticks={model.yt} tickFormatter={short} tick={tick} tickLine={false} axisLine={false} width={44} />
            <ReferenceLine x={model.mx} stroke="rgba(251,191,36,0.45)" strokeDasharray="4 5" />
            <ReferenceLine y={model.my} stroke="rgba(251,191,36,0.45)" strokeDasharray="4 5"
              label={{ value: labels.quadrant_top, position: 'insideTopRight', fill: 'rgba(253,230,138,0.7)', fontSize: 10, fontFamily: 'ui-monospace, monospace' }} />
            <Tooltip cursor={false} content={() => null} />
            <Scatter data={model.pts} isAnimationActive={anim}
              onMouseEnter={(d) => setHover(d.payload ?? d)} onClick={(d) => onSelect?.(d.payload ?? d)}
              shape={({ cx, cy, payload }) => {
                const col = SDG_COLORS[payload.sdg] ?? '#94a3b8';
                const on = h?.id === payload.id;
                return (
                  <g style={{ cursor: 'pointer' }}>
                    {on && <circle cx={cx} cy={cy} r={payload.r + 8} fill="#fff" fillOpacity={0.15} />}
                    <circle cx={cx} cy={cy} r={payload.r} fill={col} fillOpacity={h && !on ? 0.18 : 0.78}
                      stroke={on ? '#fff' : 'rgba(2,6,23,0.6)'} strokeWidth={on ? 2 : 1} />
                  </g>
                );
              }} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      {/* pembacaan */}
      <div className="pointer-events-none absolute left-[52px] top-6 max-w-[70%] rounded-xl border border-white/10 bg-slate-950/85 px-3 py-2 backdrop-blur">
        {h ? (
          <>
            <p className="truncate text-[14px] font-semibold text-white">{h.name ?? h.orcid}</p>
            <p className="mt-0.5 font-mono text-[12px] text-slate-300">{labels.readout(h)}</p>
          </>
        ) : <p className="font-mono text-[11px] text-slate-400">{labels.hint}</p>}
      </div>

      <p className="text-right font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{labels.x_axis}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-slate-400" /><span className="inline-block h-3.5 w-3.5 rounded-full bg-slate-400" />{labels.legend_size}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-px w-5 border-t border-dashed border-amber-300" />{labels.legend_median}</span>
        {legend.length > 0 && (
          <span className="flex items-center gap-1.5">
            {legend.map((s) => <span key={s} className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: SDG_COLORS[s] }} title={`SDG ${s}`} />)}
            {labels.legend_color}
          </span>
        )}
      </div>
    </div>
  );
};

export default ResearcherConstellation;
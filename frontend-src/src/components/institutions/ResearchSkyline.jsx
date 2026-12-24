import React, { useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/*
 * "Cakrawala riset" untuk hero halaman detail institusi (/institutions/:kode).
 *
 * Recharts ComposedChart:
 *  - satu kolom = satu tahun terbit; tinggi ∝ jumlah publikasi institusi tahun itu
 *  - bagian cyan = publikasi yang terpetakan SDG; bagian gelap = sisanya
 *  - garis amber (sumbu kanan) = jumlah sitasi publikasi terbitan tahun itu
 *  - tahun tanpa publikasi tetap tampil (kolom kosong) agar jarak waktu jujur
 *  - sorot kolom → papan baca berisi angka tahun itu
 */

/** Isi papan baca saat menara disorot. */
const Readout = ({ h, labels, fmt }) => (h ? (
  <>
    <span className="text-white">{h.year}</span>
    <span className="text-slate-200">{labels.pubs(fmt(h.publications))}</span>
    <span className="text-cyan-300">{labels.sdg(fmt(h.withSdg))}</span>
    <span className="text-amber-300">{labels.cites(fmt(h.citations))}</span>
  </>
) : <span>{labels.hint}</span>);

const ResearchSkyline = ({ trend, labels, fmt, maxYears = 16 }) => {
  const [hover, setHover] = useState(null);
  const rows = useMemo(() => {
    if (!trend.length) return [];
    const by = new Map(trend.map((r) => [r.year, r]));
    const ys = trend.map((r) => r.year);
    const out = [];
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) out.push(by.get(y) ?? { year: y, publications: 0, withSdg: 0, citations: 0 });
    const shown = out.slice(-maxYears);
    return shown.map((r) => ({ ...r, other: Math.max(0, r.publications - r.withSdg), tick: shown.length > 10 ? `'${String(r.year).slice(2)}` : String(r.year) }));
  }, [trend, maxYears]);
  const h = hover != null ? rows[hover] : null;
  const tick = { fontSize: 10, fill: '#64748b', fontFamily: 'ui-monospace, monospace' };
  const anim = !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  return (
    <div className="relative">
      <div className="mb-2 flex h-6 items-center gap-3 overflow-hidden whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
        <Readout h={h} labels={labels} fmt={fmt} />
      </div>
      <div role="img" aria-label={labels.aria} onMouseLeave={() => setHover(null)}>
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={rows} margin={{ top: 10, right: 4, left: 4, bottom: 0 }} barCategoryGap="32%"
            onMouseMove={(st) => setHover(st?.activeTooltipIndex != null ? Number(st.activeTooltipIndex) : null)}>
            <CartesianGrid vertical={false} stroke="rgba(148,163,184,0.10)" strokeDasharray="2 6" />
            <XAxis dataKey="tick" tick={tick} tickLine={false} axisLine={{ stroke: 'rgba(103,232,249,0.6)' }} interval={0} />
            <YAxis yAxisId="p" hide allowDecimals={false} />
            <YAxis yAxisId="c" orientation="right" hide />
            <Tooltip cursor={{ fill: 'rgba(148,163,184,0.08)' }} content={() => null} />
            <Bar yAxisId="p" dataKey="withSdg" stackId="t" fill="#22d3ee" isAnimationActive={anim} />
            <Bar yAxisId="p" dataKey="other" stackId="t" fill="#334155" radius={[2, 2, 0, 0]} isAnimationActive={anim} />
            {rows.length > 1 && <Line yAxisId="c" type="monotone" dataKey="citations" stroke="#fbbf24" strokeWidth={1.8} dot={false}
              activeDot={{ r: 4, fill: '#fbbf24', stroke: '#0f172a', strokeWidth: 1.5 }} isAnimationActive={anim} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap gap-4 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-cyan-300" />{labels.legend_sdg}</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-slate-600" />{labels.legend_other}</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-amber-400" />{labels.legend_cites}</span>
      </div>
    </div>
  );
};

export default ResearchSkyline;
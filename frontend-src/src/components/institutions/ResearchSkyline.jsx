import React, { useEffect, useMemo, useState } from 'react';

/*
 * "Cakrawala riset" untuk hero halaman detail institusi (/institutions/:kode).
 *
 *  - satu menara = satu tahun terbit; tinggi ∝ jumlah publikasi institusi tahun itu
 *  - jendela menyala (cyan) = bagian publikasi yang terpetakan SDG; jendela gelap = sisanya
 *  - garis cakrawala (amber) = jumlah sitasi publikasi terbitan tahun itu
 *  - tahun tanpa publikasi tetap tampil (menara rata tanah) agar jarak waktu jujur
 *  - menara tumbuh bergiliran saat muncul; sorot menara → papan baca berisi angka tahun itu
 */

const reduceMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const ResearchSkyline = ({ trend, labels, fmt, maxYears = 16 }) => {
  const [grown, setGrown] = useState(reduceMotion());
  const [hover, setHover] = useState(null);
  useEffect(() => {
    if (grown) return undefined;
    const id = setTimeout(() => setGrown(true), 60);
    return () => clearTimeout(id);
  }, [grown]);

  const rows = useMemo(() => {
    if (!trend.length) return [];
    const by = new Map(trend.map((r) => [r.year, r]));
    const ys = trend.map((r) => r.year);
    const out = [];
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) out.push(by.get(y) ?? { year: y, publications: 0, withSdg: 0, citations: 0 });
    return out.slice(-maxYears);
  }, [trend, maxYears]);

  const W = 560; const H = 300; const base = 262; const top = 34;
  const n = rows.length || 1;
  const slot = W / n; const tw = Math.max(8, Math.min(30, slot * 0.62));
  const maxP = Math.max(1, ...rows.map((r) => r.publications));
  const maxC = Math.max(1, ...rows.map((r) => r.citations));
  const hp = (v) => ((base - top) * v) / maxP;
  const cy = (v) => base - ((base - top) * 0.92 * v) / maxC;
  const line = rows.map((r, i) => `${(i + 0.5) * slot},${cy(r.citations)}`).join(' ');
  const h = hover != null ? rows[hover] : null;

  return (
    <div className="relative">
      <div className="mb-2 flex h-6 items-center gap-3 overflow-hidden whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
        {h ? (
          <>
            <span className="text-white">{h.year}</span>
            <span className="text-slate-200">{labels.pubs(fmt(h.publications))}</span>
            <span className="text-cyan-300">{labels.sdg(fmt(h.withSdg))}</span>
            <span className="text-amber-300">{labels.cites(fmt(h.citations))}</span>
          </>
        ) : <span>{labels.hint}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={labels.aria} onMouseLeave={() => setHover(null)}>
        <defs>
          <pattern id="win-lit" width="6" height="7" patternUnits="userSpaceOnUse">
            <rect width="6" height="7" fill="#0e7490" />
            <rect x="1" y="1.5" width="3.2" height="3.6" rx="0.6" fill="#67e8f9" />
          </pattern>
          <pattern id="win-dark" width="6" height="7" patternUnits="userSpaceOnUse">
            <rect width="6" height="7" fill="#1e293b" />
            <rect x="1" y="1.5" width="3.2" height="3.6" rx="0.6" fill="#334155" />
          </pattern>
          <linearGradient id="sky-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgba(34,211,238,0.25)" />
            <stop offset="1" stopColor="rgba(34,211,238,0)" />
          </linearGradient>
          <filter id="sky-glow" x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        {/* garis bantu */}
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1="0" x2={W} y1={base - (base - top) * f} y2={base - (base - top) * f} stroke="rgba(148,163,184,0.10)" strokeDasharray="2 6" />
        ))}

        {rows.map((r, i) => {
          const x = (i + 0.5) * slot - tw / 2;
          const th = hp(r.publications);
          const litH = r.publications > 0 ? (th * r.withSdg) / r.publications : 0;
          const on = hover === i; const dim = hover != null && !on;
          const delay = reduceMotion() ? 0 : i * 55;
          return (
            <g key={r.year} onMouseEnter={() => setHover(i)} style={{ cursor: 'default' }} opacity={dim ? 0.4 : 1}>
              <rect x={(i) * slot} y={top - 20} width={slot} height={H - top + 20} fill="transparent" />
              <g style={{ transform: `scaleY(${grown ? 1 : 0})`, transformOrigin: `0 ${base}px`, transformBox: 'view-box', transition: reduceMotion() ? 'none' : `transform 900ms cubic-bezier(.22,1,.36,1) ${delay}ms` }}>
                <rect x={x} y={base - th} width={tw} height={th - litH} fill="url(#win-dark)" />
                <rect x={x} y={base - litH} width={tw} height={litH} fill="url(#win-lit)" />
                {th > 0 && <rect x={x} y={base - th} width={tw} height={th} fill="none" stroke={on ? '#a5f3fc' : 'rgba(148,163,184,0.35)'} strokeWidth={on ? 1.5 : 0.8} />}
                {th > 0 && <rect x={x + tw / 2 - 0.5} y={base - th - 6} width="1" height="6" fill="rgba(148,163,184,0.5)" />}
              </g>
              <text x={(i + 0.5) * slot} y={base + 18} textAnchor="middle" fontSize="10" className="font-mono" fill={on ? '#fff' : '#64748b'}>
                {n > 10 ? `'${String(r.year).slice(2)}` : r.year}
              </text>
            </g>
          );
        })}

        {/* tanah + pantulan */}
        <line x1="0" x2={W} y1={base} y2={base} stroke="rgba(103,232,249,0.6)" />
        <rect x="0" y={base} width={W} height="10" fill="url(#sky-ground)" />

        {/* cakrawala sitasi */}
        {rows.length > 1 && (
          <polyline points={line} fill="none" stroke="#fbbf24" strokeWidth="1.8" strokeLinejoin="round" filter="url(#sky-glow)"
            strokeDasharray="2000" strokeDashoffset={grown ? 0 : 2000}
            style={{ transition: reduceMotion() ? 'none' : 'stroke-dashoffset 1600ms ease-out 500ms' }} />
        )}
        {rows.map((r, i) => (hover === i ? <circle key={r.year} cx={(i + 0.5) * slot} cy={cy(r.citations)} r="4" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" /> : null))}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-cyan-300" />{labels.legend_sdg}</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-slate-600" />{labels.legend_other}</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-amber-400" />{labels.legend_cites}</span>
      </div>
    </div>
  );
};

export default ResearchSkyline;
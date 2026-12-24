import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, useXAxisScale, useYAxisScale } from 'recharts';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Orbit jurnal untuk hero halaman /journals.
 *
 *  - satu titik = satu jurnal; lingkar = tingkat (tier 0 paling dalam … 3, 4 = sabuk luar
 *    "tanpa tingkat"). Halaman menentukan arti tingkat: kuartil Scopus bila ada di data,
 *    selain itu kuartil jumlah artikel.
 *  - ukuran ∝ √jumlah artikel; warna = SDG dominan jurnal
 *  - Recharts ScatterChart: posisi titik = koordinat kutub lingkar (tingkat) × sudut tetap per jurnal
 *  - sorot titik → tooltip (nama + renderMeta), lingkarnya menyala; klik titik → onSelect(jurnal)
 */

const RING = [0.3, 0.47, 0.64, 0.8, 0.95];
const TAU = Math.PI * 2;

/** Bilangan semu-acak stabil per indeks (tata letak sama di setiap render). */
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Lingkar panduan + label tingkat, digambar di area plot memakai skala sumbu Recharts. */
const Rings = ({ perRing, ringLabels, hvRing }) => {
  const sx = useXAxisScale(); const sy = useYAxisScale();
  if (!sx || !sy) return null;
  const cx = sx(0); const cy = sy(0); const R = Math.abs(sx(1) - cx);
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={R * 0.16} fill="rgba(34,211,238,0.10)" />
      {RING.map((f, r) => (
        <circle key={f} cx={cx} cy={cy} r={f * R} fill="none" stroke={r === hvRing ? 'rgba(103,232,249,0.55)' : 'rgba(148,163,184,0.16)'}
          strokeDasharray={r === 4 ? '2 5' : undefined} />
      ))}
      {RING.map((f, r) => {
        if (!perRing[r] || !ringLabels?.[r]) return null;
        const a = -Math.PI / 2 + 0.42;
        const x = cx + Math.cos(a) * f * R + 6; const y = cy + Math.sin(a) * f * R;
        return (
          <g key={`l${r}`}>
            <rect x={x - 3} y={y - 8} width={(`${ringLabels[r]} · ${perRing[r]}`.length) * 6.4 + 6} height={16} fill="rgba(2,6,23,0.75)" />
            <text x={x} y={y + 3.5} fontSize={10} fontWeight={600} fontFamily="ui-monospace, monospace"
              fill={r === hvRing ? 'rgba(165,243,252,1)' : 'rgba(148,163,184,0.85)'}>{ringLabels[r]} · {perRing[r]}</text>
          </g>
        );
      })}
    </g>
  );
};

const JournalOrbit = ({ journals, ringLabels, onSelect, renderMeta, ariaLabel, className = '' }) => {
  const [hover, setHover] = useState(null);
  const { nodes, perRing } = useMemo(() => {
    const per = [0, 0, 0, 0, 0];
    journals.forEach((j) => { per[j.tier] += 1; });
    const seen = [0, 0, 0, 0, 0];
    const out = journals.map((j, i) => {
      const k = seen[j.tier]; seen[j.tier] += 1;
      const ang = (k / Math.max(1, per[j.tier])) * TAU + j.tier * 0.9 + (hash(i) - 0.5) * 0.35;
      const rr = RING[j.tier] + (hash(i + 99) - 0.5) * (j.tier === 4 ? 0.07 : 0.035);
      return { j, key: i, tier: j.tier, x: Math.cos(ang) * rr, y: Math.sin(ang) * rr, rad: Math.min(13, 2.6 + Math.sqrt(Math.max(0, j.articles ?? 0)) * 1.15), color: SDG_COLORS[j.sdg] ?? '#94a3b8' };
    });
    return { nodes: out.sort((a, b) => b.rad - a.rad), perRing: per };
  }, [journals]);
  const anim = !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const hvRing = hover != null ? nodes.find((n) => n.key === hover)?.tier : null;

  return (
    <div className={`relative ${className}`} onMouseLeave={() => setHover(null)} role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
          <XAxis type="number" dataKey="x" domain={[-1.02, 1.02]} hide />
          <YAxis type="number" dataKey="y" domain={[-1.02, 1.02]} hide />
          <Rings perRing={perRing} ringLabels={ringLabels} hvRing={hvRing} />
          <Tooltip cursor={false} wrapperStyle={{ outline: 'none', zIndex: 30 }} content={({ active, payload }) => {
            const n = active && payload?.[0]?.payload;
            if (!n) return null;
            return (
              <div className="max-w-[240px] rounded-lg border border-white/10 bg-slate-950/95 px-3 py-2 shadow-xl">
                <p className="text-[13px] font-semibold leading-snug text-white">{n.j.name ?? ''}</p>
                <p className="mt-0.5 font-mono text-[11px] text-cyan-300">{renderMeta?.(n.j) ?? ''}</p>
              </div>
            );
          }} />
          <Scatter data={nodes} isAnimationActive={anim} onMouseEnter={(d) => setHover((d.payload ?? d).key)} onClick={(d) => onSelect?.((d.payload ?? d).j)}
            shape={({ cx, cy, payload }) => {
              const on = hover === payload.key;
              return (
                <g cursor="pointer">
                  {on && <circle cx={cx} cy={cy} r={payload.rad * 1.6 + 6} fill={payload.color} fillOpacity={0.18} />}
                  <circle cx={cx} cy={cy} r={on ? payload.rad * 1.6 : payload.rad} fill={payload.color} fillOpacity={hover != null && !on ? 0.45 : 0.9}
                    stroke={on ? '#fff' : 'rgba(2,6,23,0.55)'} strokeWidth={on ? 2 : 1} />
                </g>
              );
            }} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
};

export default JournalOrbit;
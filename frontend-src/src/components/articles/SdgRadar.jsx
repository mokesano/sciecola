import React, { useEffect, useState } from 'react';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Radar klasifikasi SDG untuk hero halaman detail artikel (/doi/…).
 *
 * Mesin SDG Sciecola menilai tiap SDG dari empat komponen (0–1):
 *   kata kunci · kemiripan semantik · substansi (kata solusi/dampak/metode) · hubungan kausal
 * Radar menggambar keempatnya untuk setiap SDG yang ditetapkan (satu poligon per SDG).
 * SDG terpilih tampil penuh dan bercahaya; lainnya tipis. Papan baca di bawah radar menampilkan
 * skor kepercayaan SDG terpilih. Sorot sumbu → nilai tiap SDG pada sumbu itu.
 *
 * items: [{ sdg, confidence, level, components: { keyword, similarity, substantive, causal } }]
 */

const AXES = ['keyword', 'similarity', 'substantive', 'causal'];
const reduceMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const SdgRadar = ({ items, selected, onSelect, labels, className = '' }) => {
  const [grown, setGrown] = useState(reduceMotion());
  const [axisHover, setAxisHover] = useState(null);
  useEffect(() => {
    if (grown) return undefined;
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, [grown]);

  const S = 400; const c = S / 2; const R = 140;
  // sumbu: atas, kanan, bawah, kiri
  const ang = (i) => -Math.PI / 2 + (i / AXES.length) * Math.PI * 2;
  const pt = (i, v) => [c + Math.cos(ang(i)) * R * v, c + Math.sin(ang(i)) * R * v];
  const poly = (comp) => AXES.map((k, i) => pt(i, grown ? Math.max(0.02, Math.min(1, comp?.[k] ?? 0)) : 0.02).join(',')).join(' ');
  const sel = items.find((it) => it.sdg === selected) ?? items[0];
  const order = [...items].sort((a, b) => (a.sdg === sel?.sdg) - (b.sdg === sel?.sdg)); // terpilih digambar terakhir

  return (
    <div className={`relative ${className}`}>
      <svg viewBox={`0 0 ${S} ${S}`} className="aspect-square w-full overflow-visible" role="img" aria-label={labels.aria}>
        <defs>
          <filter id="radar-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        {/* kisi: cincin 0,25 … 1 */}
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <polygon key={f} points={AXES.map((_, i) => pt(i, f).join(',')).join(' ')}
            fill={f === 1 ? 'rgba(148,163,184,0.04)' : 'none'} stroke="rgba(148,163,184,0.18)" strokeDasharray={f === 1 ? undefined : '3 5'} />
        ))}
        {AXES.map((k, i) => {
          const [x, y] = pt(i, 1);
          const [lx, ly] = pt(i, 1.17);
          return (
            <g key={k} onMouseEnter={() => setAxisHover(k)} onMouseLeave={() => setAxisHover(null)} style={{ cursor: 'default' }}>
              <line x1={c} y1={c} x2={x} y2={y} stroke={axisHover === k ? 'rgba(103,232,249,0.8)' : 'rgba(148,163,184,0.25)'} />
              <rect x={lx - 60} y={ly - 14} width="120" height="28" fill="transparent" />
              <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle"
                className="font-mono" fontSize="11" letterSpacing="1.5" fill={axisHover === k ? '#a5f3fc' : '#94a3b8'}>
                {labels.axes[k].toUpperCase()}
              </text>
            </g>
          );
        })}

        {/* poligon per SDG */}
        {order.map((it) => {
          const on = it.sdg === sel?.sdg;
          const col = SDG_COLORS[it.sdg] ?? '#94a3b8';
          return (
            <g key={it.sdg} onClick={() => onSelect?.(it.sdg)} style={{ cursor: 'pointer' }}>
              <polygon points={poly(it.components)} fill={col} fillOpacity={on ? 0.28 : 0.06} stroke={col} strokeWidth={on ? 2.5 : 1.2}
                strokeOpacity={on ? 1 : 0.55} filter={on ? 'url(#radar-glow)' : undefined}
                style={{ transition: reduceMotion() ? 'none' : 'all 900ms cubic-bezier(.22,1,.36,1)' }} />
              {on && AXES.map((k, i) => {
                const [x, y] = pt(i, grown ? Math.max(0.02, Math.min(1, it.components?.[k] ?? 0)) : 0.02);
                return <circle key={k} cx={x} cy={y} r={4} fill="#fff" stroke={col} strokeWidth={2}
                  style={{ transition: reduceMotion() ? 'none' : 'all 900ms cubic-bezier(.22,1,.36,1)' }} />;
              })}
            </g>
          );
        })}
      </svg>

      {/* nilai sumbu yang disorot */}
      {axisHover && (
        <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-lg border border-white/10 bg-slate-950/95 px-3 py-2 text-[12px] shadow-xl">
          <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{labels.axes[axisHover]}</p>
          {items.map((it) => (
            <p key={it.sdg} className="flex items-center justify-between gap-4 font-mono">
              <span style={{ color: SDG_COLORS[it.sdg] }}>SDG {it.sdg}</span>
              <span className="text-white">{(it.components?.[axisHover] ?? 0).toFixed(2)}</span>
            </p>
          ))}
        </div>
      )}

      {/* papan baca: SDG terpilih (di bawah radar, tidak menutupi label sumbu) */}
      {sel && (
        <div className="mt-1 flex items-center justify-center gap-3">
          <span className="rounded-md px-2 py-0.5 font-mono text-[11px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[sel.sdg] }}>SDG {sel.sdg}</span>
          <span className="font-mono text-[28px] font-semibold leading-none text-white">
            {sel.confidence != null ? Math.round(sel.confidence * 100) : '—'}<span className="text-[15px] text-slate-400">%</span>
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{labels.confidence}{sel.level ? ` · ${labels.level(sel.level)}` : ''}</span>
        </div>
      )}
    </div>
  );
};

export default SdgRadar;
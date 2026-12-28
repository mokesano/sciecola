import React, { useState } from 'react';
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from 'recharts';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Radar klasifikasi SDG untuk hero halaman detail artikel (/doi/…) — Recharts RadarChart.
 *
 * Mesin SDG Sciecola menilai tiap SDG dari empat komponen (0–1):
 *   kata kunci · kemiripan semantik · substansi (kata solusi/dampak/metode) · hubungan kausal
 * Radar menggambar keempatnya untuk setiap SDG yang ditetapkan (satu poligon per SDG).
 * SDG terpilih tampil penuh dan bercahaya; lainnya tipis. Papan baca di bawah radar menampilkan
 * skor kepercayaan SDG terpilih. Sorot sumbu → nilai tiap SDG pada sumbu itu.
 *
 * items: [{ sdg, confidence, level, components: { keyword, similarity, substantive, causal } }]
 * tone: 'dark' (latar gelap, bawaan) | 'light' (latar terang, mis. panel samping SDG artikel) —
 * hanya warna kisi, label sumbu, papan baca, dan keterangan sorot yang berubah; warna SDG tetap.
 */

const TONES = {
  dark: { grid: 'rgba(148,163,184,0.18)', label: '#94a3b8', labelOn: '#a5f3fc', tip: 'border-white/10 bg-slate-950/95', strong: 'text-white', muted: 'text-slate-400' },
  light: { grid: 'rgba(100,116,139,0.32)', label: '#64748b', labelOn: '#0e7490', tip: 'border-slate-200 bg-white', strong: 'text-slate-900', muted: 'text-slate-500' },
};

const AXES = ['keyword', 'similarity', 'substantive', 'causal'];

const SdgRadar = ({ items, selected, onSelect, labels, className = '', tone = 'dark' }) => {
  const C = TONES[tone] ?? TONES.dark;
  const [axisHover, setAxisHover] = useState(null);
  const sel = items.find((it) => it.sdg === selected) ?? items[0];
  const order = [...items].sort((a, b) => (a.sdg === sel?.sdg) - (b.sdg === sel?.sdg)); // terpilih digambar terakhir
  const data = AXES.map((k) => ({ axis: k, ...Object.fromEntries(items.map((it) => [`s${it.sdg}`, Math.max(0.02, Math.min(1, it.components?.[k] ?? 0))])) }));
  const anim = !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  return (
    <div className={`relative ${className}`}>
      <div className="aspect-square w-full" role="img" aria-label={labels.aria}>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="62%" margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
            <PolarGrid stroke={C.grid} strokeDasharray="3 5" />
            <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} tickCount={5} />
            <PolarAngleAxis dataKey="axis" tickLine={false}
              tick={({ x, y, payload, textAnchor }) => (
                <text x={x} y={y} textAnchor={textAnchor} dominantBaseline="middle" fontSize={11} letterSpacing={1.5} fontFamily="ui-monospace, monospace"
                  fill={axisHover === payload.value ? C.labelOn : C.label} style={{ cursor: 'default' }}
                  onMouseEnter={() => setAxisHover(payload.value)} onMouseLeave={() => setAxisHover(null)}>
                  {labels.axes[payload.value].toUpperCase()}
                </text>
              )} />
            {order.map((it) => {
              const on = it.sdg === sel?.sdg;
              const col = SDG_COLORS[it.sdg] ?? '#94a3b8';
              return (
                <Radar key={it.sdg} dataKey={`s${it.sdg}`} stroke={col} strokeWidth={on ? 2.5 : 1.2} strokeOpacity={on ? 1 : 0.55}
                  fill={col} fillOpacity={on ? 0.28 : 0.06} isAnimationActive={anim}
                  dot={on ? { r: 4, fill: '#fff', stroke: col, strokeWidth: 2 } : false}
                  onClick={() => onSelect?.(it.sdg)} style={{ cursor: 'pointer' }} />
              );
            })}
          </RadarChart>
        </ResponsiveContainer>
      </div>

      {/* nilai sumbu yang disorot */}
      {axisHover && (
        <div className={`pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-lg border px-3 py-2 text-[12px] shadow-xl ${C.tip}`}>
          <p className={`mb-1 font-mono text-[10px] uppercase tracking-[0.14em] ${C.muted}`}>{labels.axes[axisHover]}</p>
          {items.map((it) => (
            <p key={it.sdg} className="flex items-center justify-between gap-4 font-mono">
              <span style={{ color: SDG_COLORS[it.sdg] }}>SDG {it.sdg}</span>
              <span className={C.strong}>{(it.components?.[axisHover] ?? 0).toFixed(2)}</span>
            </p>
          ))}
        </div>
      )}

      {/* papan baca: SDG terpilih */}
      {sel && (
        <div className="mt-1 flex items-center justify-center gap-3">
          <span className="rounded-md px-2 py-0.5 font-mono text-[11px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[sel.sdg] }}>SDG {sel.sdg}</span>
          <span className={`font-mono text-[28px] font-semibold leading-none ${C.strong}`}>
            {sel.confidence != null ? Math.round(sel.confidence * 100) : '—'}<span className={`text-[15px] ${C.muted}`}>%</span>
          </span>
          <span className={`font-mono text-[10px] uppercase tracking-[0.14em] ${C.muted}`}>{labels.confidence}{sel.level ? ` · ${labels.level(sel.level)}` : ''}</span>
        </div>
      )}
    </div>
  );
};

export default SdgRadar;
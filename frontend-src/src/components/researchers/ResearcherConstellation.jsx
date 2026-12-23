import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Konstelasi peneliti (hero /researchers): satu titik = satu peneliti.
 *   x = publikasi tercatat (skala log), y = sitasi (skala log)
 *   ukuran titik = h-index, warna = SDG dominan karyanya
 *   garis putus-putus = median publikasi & median sitasi → empat kuadran
 * Sorot titik untuk membaca angkanya; klik untuk membuka profil.
 *
 * items: [{ id, orcid, name, publications, citations, hIndex, sdg }]
 */

const PAD = { l: 44, r: 14, t: 16, b: 34 };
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

const ResearcherConstellation = ({ items, fmt, onSelect, labels, height = 380 }) => {
  const boxRef = useRef(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const model = useMemo(() => {
    const pts = items.filter((x) => x.publications > 0);
    const maxX = Math.max(1, ...pts.map((p) => lg(p.publications)));
    const maxY = Math.max(1, ...pts.map((p) => lg(p.citations)));
    const ceilX = Math.ceil(maxX * 10) / 10;
    const ceilY = Math.ceil(maxY * 10) / 10;
    const iw = w - PAD.l - PAD.r;
    const ih = height - PAD.t - PAD.b;
    const sx = (v) => PAD.l + (lg(v) / ceilX) * iw;
    const sy = (v) => PAD.t + ih - (lg(v) / ceilY) * ih;
    const ticks = (ceil) => [0, 1, 10, 100, 1000, 10000, 100000].filter((v) => lg(v) <= ceil + 1e-9);
    const placed = pts.map((p, i) => ({
      ...p,
      cx: Math.min(w - PAD.r, Math.max(PAD.l, sx(p.publications) + jitter(p.id, 'x') * 6)),
      cy: Math.min(PAD.t + ih, Math.max(PAD.t, sy(p.citations) + jitter(p.id, 'y') * 6)),
      r: 3 + Math.sqrt(Math.max(0, p.hIndex)) * 1.7,
      i,
    }));
    // titik besar digambar dulu agar titik kecil tetap terlihat di atasnya
    placed.sort((a, b) => b.r - a.r);
    const mx = median(pts.map((p) => p.publications));
    const my = median(pts.map((p) => p.citations));
    return { placed, sx, sy, ih, iw, xt: ticks(ceilX), yt: ticks(ceilY), mx, my };
  }, [items, w, height]);

  const legend = useMemo(() => {
    const c = {};
    items.forEach((p) => { if (p.sdg) c[p.sdg] = (c[p.sdg] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s]) => Number(s));
  }, [items]);

  if (!model.placed.length) {
    return <p className="py-24 text-center text-slate-500">{labels.empty}</p>;
  }
  const h = hover;
  const short = (v) => (v >= 1000 ? `${v / 1000}k` : String(v));

  return (
    <div ref={boxRef} className="relative w-full select-none">
      <svg width={w} height={height} role="img" aria-label={labels.aria} className="block overflow-visible"
        onMouseLeave={() => setHover(null)}>
        <defs>
          <radialGradient id="rc-glow"><stop offset="0%" stopColor="#fff" stopOpacity="0.9" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></radialGradient>
        </defs>
        {/* kisi & sumbu */}
        {model.xt.map((v) => (
          <g key={`x${v}`}>
            <line x1={model.sx(v)} x2={model.sx(v)} y1={PAD.t} y2={PAD.t + model.ih} stroke="rgba(148,163,184,0.10)" />
            <text x={model.sx(v)} y={height - 14} textAnchor="middle" className="fill-slate-500 font-mono text-[10px]">{short(v)}</text>
          </g>
        ))}
        {model.yt.map((v) => (
          <g key={`y${v}`}>
            <line x1={PAD.l} x2={w - PAD.r} y1={model.sy(v)} y2={model.sy(v)} stroke="rgba(148,163,184,0.10)" />
            <text x={PAD.l - 8} y={model.sy(v) + 3} textAnchor="end" className="fill-slate-500 font-mono text-[10px]">{short(v)}</text>
          </g>
        ))}
        <text x={w - PAD.r} y={height - 1} textAnchor="end" className="fill-slate-400 font-mono text-[10px] uppercase tracking-[0.14em]">{labels.x_axis}</text>
        <text x={PAD.l} y={PAD.t - 4} className="fill-slate-400 font-mono text-[10px] uppercase tracking-[0.14em]">{labels.y_axis}</text>

        {/* median → kuadran */}
        <line x1={model.sx(model.mx)} x2={model.sx(model.mx)} y1={PAD.t} y2={PAD.t + model.ih} stroke="rgba(251,191,36,0.45)" strokeDasharray="4 5" />
        <line x1={PAD.l} x2={w - PAD.r} y1={model.sy(model.my)} y2={model.sy(model.my)} stroke="rgba(251,191,36,0.45)" strokeDasharray="4 5" />
        {w >= 520 && <text x={w - PAD.r - 4} y={PAD.t + 12} textAnchor="end" className="fill-amber-200/70 font-mono text-[10px] uppercase tracking-[0.12em]">{labels.quadrant_top}</text>}

        {/* titik */}
        {model.placed.map((p) => {
          const col = SDG_COLORS[p.sdg] ?? '#94a3b8';
          const on = h?.id === p.id;
          const dim = h && !on;
          return (
            <g key={p.id} className="rc-dot cursor-pointer" style={{ '--rc-d': `${Math.min(p.i, 120) * 9}ms` }}
              onMouseEnter={() => setHover(p)} onFocus={() => setHover(p)} onBlur={() => setHover(null)}
              onClick={() => onSelect?.(p)} onKeyDown={(e) => { if (e.key === 'Enter') onSelect?.(p); }}
              tabIndex={0} role="button" aria-label={`${p.name ?? p.orcid ?? p.id}: ${labels.readout(p)}`}>
              {on && <circle cx={p.cx} cy={p.cy} r={p.r + 10} fill="url(#rc-glow)" opacity="0.35" />}
              <circle cx={p.cx} cy={p.cy} r={p.r} fill={col} fillOpacity={dim ? 0.18 : 0.78}
                stroke={on ? '#fff' : 'rgba(2,6,23,0.6)'} strokeWidth={on ? 2 : 1} style={{ transition: 'fill-opacity 200ms' }} />
            </g>
          );
        })}
      </svg>

      {/* pembacaan */}
      <div className="pointer-events-none absolute left-[52px] top-6 max-w-[70%] rounded-xl border border-white/10 bg-slate-950/85 px-3 py-2 backdrop-blur">
        {h ? (
          <>
            <p className="truncate text-[14px] font-semibold text-white">{h.name ?? h.orcid}</p>
            <p className="mt-0.5 font-mono text-[12px] text-slate-300">{labels.readout(h)}</p>
          </>
        ) : <p className="font-mono text-[11px] text-slate-400">{labels.hint}</p>}
      </div>

      <style>{`
        @keyframes rc-in { from { transform: scale(0); } to { transform: scale(1); } }
        .rc-dot { transform-box: fill-box; transform-origin: center; animation: rc-in 650ms cubic-bezier(.22,1,.36,1) both; animation-delay: var(--rc-d); }
        .rc-dot:focus { outline: none; }
        @media (prefers-reduced-motion: reduce) { .rc-dot { animation: none; } }
      `}</style>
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
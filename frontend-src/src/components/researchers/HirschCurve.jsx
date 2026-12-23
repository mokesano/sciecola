import React, { useEffect, useMemo, useRef, useState } from 'react';
import { plainText } from '../shared/RichText';

/*
 * Kurva Hirsch (hero profil peneliti): sitasi setiap karya, diurutkan dari yang paling banyak
 * disitasi (sumbu x = peringkat karya, sumbu y = sitasi, skala akar agar ekor tetap terbaca).
 *   - batang cyan   = karya ke-1…h (inti h-index: h karya dengan ≥ h sitasi)
 *   - garis diagonal sitasi = peringkat; h-index ada di titik potongnya
 *   - garis amber   = ambang i10 (10 sitasi)
 * Sorot batang untuk membaca judul & sitasinya; klik untuk membuka artikel (bila ada DOI).
 *
 * curve: [{ rank, citations, year, title, doi }] terurut menurun.
 * tone: 'dark' (latar gelap) atau 'light' (di dalam Panel putih halaman yang sudah di-rebranding).
 */

const PAD = { l: 40, r: 12, t: 18, b: 30 };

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

const HirschCurve = ({ curve, h, fmt, labels, onOpen, height = 340, tone = 'dark' }) => {
  const P = TONES[tone] ?? TONES.dark;
  const boxRef = useRef(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const m = useMemo(() => {
    const n = curve.length;
    const max = Math.max(1, ...curve.map((c) => c.citations), h + 1, 10);
    const top = Math.sqrt(max);
    const iw = w - PAD.l - PAD.r;
    const ih = height - PAD.t - PAD.b;
    const bw = iw / Math.max(n, 1);
    const sy = (v) => PAD.t + ih - (Math.sqrt(Math.max(0, v)) / top) * ih;
    const sx = (rank) => PAD.l + (rank - 1) * bw; // tepi kiri batang ke-rank
    const yt = [0, 1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000].filter((v) => v <= max);
    // diagonal sitasi = peringkat (dalam skala akar ia melengkung)
    const diag = [];
    for (let r = 0; r <= Math.min(n, Math.ceil(max)); r += Math.max(1, Math.ceil(n / 60))) diag.push([PAD.l + r * bw, sy(r)]);
    return { n, max, bw, sy, sx, ih, iw, yt, diag };
  }, [curve, h, w, height]);

  if (!curve.length) return <p className="py-24 text-center text-slate-500">{labels.empty}</p>;

  const hv = hover != null ? curve[hover] : null;
  const gap = m.bw > 6 ? 1.5 : m.bw > 3 ? 0.75 : 0;
  const xTicks = [1, h, m.n].filter((v, i, a) => v >= 1 && a.indexOf(v) === i);

  return (
    <div ref={boxRef} className="relative w-full select-none">
      <svg width={w} height={height} role="img" aria-label={labels.aria} className="block overflow-visible"
        onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="hc-core" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={P.core[0]} /><stop offset="100%" stopColor={P.core[1]} />
          </linearGradient>
        </defs>
        {m.yt.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={w - PAD.r} y1={m.sy(v)} y2={m.sy(v)} stroke={P.grid} />
            <text x={PAD.l - 8} y={m.sy(v) + 3} textAnchor="end" className={`${P.tick} font-mono text-[10px]`}>{v >= 1000 ? `${v / 1000}k` : v}</text>
          </g>
        ))}

        {/* area h: kotak h karya × h sitasi */}
        {h > 0 && (
          <rect x={PAD.l} y={m.sy(h)} width={h * m.bw} height={PAD.t + m.ih - m.sy(h)}
            fill={P.hFill} stroke={P.hStroke} strokeDasharray="3 4" />
        )}

        {/* batang */}
        {curve.map((c, i) => {
          const core = c.rank <= h;
          const on = hover === i;
          const y = m.sy(c.citations);
          return (
            <rect key={c.rank} className="hc-bar" x={m.sx(c.rank) + gap / 2} y={y} width={Math.max(0.8, m.bw - gap)} height={Math.max(c.citations > 0 ? 1.5 : 0, PAD.t + m.ih - y)}
              rx={m.bw > 8 ? 1.5 : 0}
              fill={core ? 'url(#hc-core)' : c.citations >= 10 ? P.tailHi : P.tailLo}
              opacity={hover != null && !on ? 0.45 : 1}
              style={{ '--hc-d': `${Math.min(i, 80) * 12}ms` }}
              onMouseEnter={() => setHover(i)} />
          );
        })}
        {/* sasaran sorot selebar kolom (batang 0 sitasi pun bisa disorot) */}
        {curve.map((c, i) => (
          <rect key={`t${c.rank}`} x={m.sx(c.rank)} y={PAD.t} width={m.bw} height={m.ih} fill="transparent"
            className={c.doi ? 'cursor-pointer' : ''} onMouseEnter={() => setHover(i)}
            onClick={() => c.doi && onOpen?.(c)} />
        ))}

        {/* ambang i10 */}
        <line x1={PAD.l} x2={w - PAD.r} y1={m.sy(10)} y2={m.sy(10)} stroke={P.i10} strokeDasharray="5 5" />
        <text x={w - PAD.r} y={m.sy(10) - 5} textAnchor="end" className={`${P.i10Text} font-mono text-[10px] uppercase tracking-[0.12em]`}>{labels.i10_line}</text>

        {/* diagonal & titik potong h */}
        <polyline points={m.diag.map((p) => p.join(',')).join(' ')} fill="none" stroke={P.diag} strokeWidth="1.2" />
        {h > 0 && (
          <g>
            <circle cx={PAD.l + h * m.bw} cy={m.sy(h)} r="4.5" fill={P.dot} stroke={P.dotRing} strokeWidth="1.5" />
            <text x={PAD.l + h * m.bw + 8} y={m.sy(h) - 8} className={`${P.hText} font-mono text-[12px] font-semibold`}>h = {h}</text>
          </g>
        )}

        {xTicks.map((v) => (
          <text key={`x${v}`} x={m.sx(v) + m.bw / 2} y={height - 12} textAnchor="middle" className={`${P.tick} font-mono text-[10px]`}>#{v}</text>
        ))}
        <text x={w - PAD.r} y={height - 1} textAnchor="end" className={`${P.axis} font-mono text-[10px] uppercase tracking-[0.14em]`}>{labels.x_axis}</text>
        <text x={PAD.l} y={PAD.t - 6} className={`${P.axis} font-mono text-[10px] uppercase tracking-[0.14em]`}>{labels.y_axis}</text>
      </svg>

      <div className={`pointer-events-none absolute right-3 top-7 max-w-[62%] rounded-xl border px-3 py-2 text-right backdrop-blur ${P.tip}`}>
        {hv ? (
          <>
            <p className={`font-mono text-[11px] ${P.tipMuted}`}>#{hv.rank}{hv.year ? ` · ${hv.year}` : ''}</p>
            {hv.title && <p className={`line-clamp-2 text-[13px] font-medium leading-snug ${P.tipTitle}`}>{plainText(hv.title)}</p>}
            <p className={`mt-0.5 font-mono text-[12px] ${P.tipCites}`}>{labels.cites(fmt(hv.citations))}</p>
          </>
        ) : <p className={`font-mono text-[11px] ${P.tipMuted}`}>{labels.hint}</p>}
      </div>

      <div className={`mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[10px] uppercase tracking-[0.12em] ${P.legend}`}>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-2.5 w-2.5 rounded-sm ${P.swCore}`} />{labels.legend_core}</span>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-2.5 w-2.5 rounded-sm ${P.swTail}`} />{labels.legend_tail}</span>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-px w-5 ${P.swDiag}`} />{labels.legend_diag}</span>
        <span className="flex items-center gap-1.5"><span className={`inline-block h-px w-5 border-t border-dashed ${P.swI10}`} />{labels.legend_i10}</span>
      </div>

      <style>{`
        @keyframes hc-in { from { transform: scaleY(0); } to { transform: scaleY(1); } }
        .hc-bar { transform-box: fill-box; transform-origin: bottom; animation: hc-in 700ms cubic-bezier(.22,1,.36,1) both; animation-delay: var(--hc-d); transition: opacity 180ms; }
        @media (prefers-reduced-motion: reduce) { .hc-bar { animation: none; } }
      `}</style>
    </div>
  );
};

export default HirschCurve;
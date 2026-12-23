import React, { useEffect, useState } from 'react';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Cincin SDG untuk hero halaman detail jurnal (/journals/:issn).
 *
 *  - satu ruas = satu SDG; panjang ruas ∝ jumlah artikel jurnal yang dipetakan ke SDG itu
 *    (satu artikel bisa membawa lebih dari satu SDG, jadi ruas dibandingkan satu sama lain,
 *    bukan dengan total artikel)
 *  - cincin dalam (tipis) = bagian artikel jurnal yang sudah dipetakan ke SDG mana pun
 *  - ruas tumbuh berurutan saat muncul; sorot ruas → ruas menonjol, pusat menampilkan SDG,
 *    jumlah artikel, dan persentase artikel; klik ruas → onSelect(sdg)
 *  - 17 tanda di tepi luar = 17 SDG; tanda SDG yang ada pada jurnal menyala
 */

const TAU = Math.PI * 2;
const reduceMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const arc = (cx, cy, r, a0, a1) => {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (a) => `${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`;
  return `M ${p(a0)} A ${r} ${r} 0 ${large} 1 ${p(a1)}`;
};

const SdgRing = ({ items, totalArticles, mappedArticles, labels, onSelect, className = '' }) => {
  const [hover, setHover] = useState(null);
  const [grown, setGrown] = useState(reduceMotion());
  useEffect(() => {
    if (grown) return undefined;
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, [grown]);

  const S = 400; const c = S / 2; const R = 150; const W = 30;
  const sum = items.reduce((a, b) => a + b.count, 0);
  const gap = items.length > 1 ? 0.025 : 0;
  let acc = -Math.PI / 2;
  const segs = items.map((it, i) => {
    const span = sum > 0 ? (it.count / sum) * TAU : 0;
    const a0 = acc + gap / 2; const a1 = Math.min(acc + span - gap / 2, a0 + TAU - 0.0005); acc += span;
    return { ...it, a0, a1, mid: (a0 + a1) / 2, i };
  });
  const mappedShare = totalArticles > 0 ? mappedArticles / totalArticles : 0;
  const present = new Set(items.map((it) => it.sdg));
  const h = hover != null ? segs.find((s) => s.sdg === hover) : null;

  return (
    <div className={`relative ${className}`}>
      <svg viewBox={`0 0 ${S} ${S}`} className="h-full w-full overflow-visible" role="img" aria-label={labels.aria}>
        <defs>
          <radialGradient id="sdgring-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(45,212,191,0.18)" />
            <stop offset="100%" stopColor="rgba(45,212,191,0)" />
          </radialGradient>
        </defs>
        <circle cx={c} cy={c} r={R - W} fill="url(#sdgring-core)" />

        {/* 17 tanda SDG di tepi luar */}
        {Array.from({ length: 17 }, (_, k) => {
          const a = -Math.PI / 2 + (k / 17) * TAU; const on = present.has(k + 1);
          const r1 = R + W / 2 + 12; const r2 = r1 + (on ? 10 : 5);
          return (
            <line key={k} x1={c + Math.cos(a) * r1} y1={c + Math.sin(a) * r1} x2={c + Math.cos(a) * r2} y2={c + Math.sin(a) * r2}
              stroke={on ? SDG_COLORS[k + 1] : 'rgba(148,163,184,0.35)'} strokeWidth={on ? 3 : 1.5} strokeLinecap="round"
              opacity={hover != null && hover !== k + 1 ? 0.35 : 1} />
          );
        })}

        {/* lintasan */}
        <circle cx={c} cy={c} r={R} fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth={W} />

        {/* ruas SDG */}
        {segs.map((s) => {
          const len = Math.max(0.0001, (s.a1 - s.a0) * R);
          const lit = hover === s.sdg;
          const off = lit ? 6 : 0;
          return (
            <path key={s.sdg} d={arc(c + Math.cos(s.mid) * off, c + Math.sin(s.mid) * off, R, s.a0, Math.max(s.a0 + 0.001, s.a1))}
              fill="none" stroke={SDG_COLORS[s.sdg] ?? '#64748b'} strokeWidth={lit ? W + 6 : W}
              strokeDasharray={`${len} ${len + 10}`} strokeDashoffset={grown ? 0 : len}
              opacity={hover != null && !lit ? 0.4 : 1}
              style={{ transition: reduceMotion() ? 'none' : `stroke-dashoffset 900ms cubic-bezier(.22,1,.36,1) ${150 + s.i * 70}ms, stroke-width 200ms, opacity 200ms`, cursor: 'pointer' }}
              onMouseEnter={() => setHover(s.sdg)} onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(s.sdg)} onBlur={() => setHover(null)} tabIndex={0}
              onClick={() => onSelect?.(s.sdg)} onKeyDown={(e) => { if (e.key === 'Enter') onSelect?.(s.sdg); }}
              aria-label={`SDG ${s.sdg}: ${s.count}`} />
          );
        })}

        {/* cincin dalam: bagian artikel yang sudah dipetakan */}
        <circle cx={c} cy={c} r={R - W / 2 - 14} fill="none" stroke="rgba(148,163,184,0.15)" strokeWidth={4} />
        <path d={arc(c, c, R - W / 2 - 14, -Math.PI / 2, -Math.PI / 2 + Math.max(0.001, Math.min(0.9999, mappedShare)) * TAU)}
          fill="none" stroke="#2dd4bf" strokeWidth={4} strokeLinecap="round"
          strokeDasharray={`${TAU * (R - W / 2 - 14)}`} strokeDashoffset={grown ? 0 : TAU * (R - W / 2 - 14)}
          style={{ transition: reduceMotion() ? 'none' : 'stroke-dashoffset 1200ms cubic-bezier(.22,1,.36,1) 200ms' }} />
      </svg>

      {/* pusat */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {h ? (
          <>
            <span className="rounded-md px-2 py-0.5 font-mono text-[12px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[h.sdg] }}>SDG {h.sdg}</span>
            <span className="mt-2 font-mono text-[40px] font-semibold leading-none text-white">{h.count.toLocaleString()}</span>
            <span className="mt-1 text-[13px] text-slate-400">{labels.articles}</span>
            <span className="mt-1 font-mono text-[12px] text-teal-300">{labels.share(h)}</span>
          </>
        ) : (
          <>
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">{labels.center_kicker}</span>
            <span className="mt-2 font-mono text-[44px] font-semibold leading-none text-white">{totalArticles.toLocaleString()}</span>
            <span className="mt-1 text-[13px] text-slate-400">{labels.articles}</span>
            <span className="mt-2 font-mono text-[12px] text-teal-300">{labels.mapped(Math.round(mappedShare * 100))}</span>
          </>
        )}
      </div>
    </div>
  );
};

export default SdgRing;
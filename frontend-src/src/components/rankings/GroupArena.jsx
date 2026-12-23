import React, { useMemo, useState } from 'react';

/*
 * Arena benua (hero /leaderboard): satu lajur per benua (lima benua, selalu tampil; benua tanpa
 * data diredupkan). Setiap titik = satu entitas (contoh kuantil bila jumlahnya besar), diposisikan
 * menurut nilai metrik pada skala log (atau linear 0–100 untuk skor seperti Sangia Wizdam Score,
 * prop `linear`); garis putih = median benua. Lajur bisa diklik untuk memfilter.
 *
 * arena: [{ group, kind, n, median, max, values:[…], leader:{name,value} }]
 */
const lg = (v) => Math.log10(Math.max(0, Number(v) || 0) + 1);
const jitter = (g, i) => {
  let h = 2166136261;
  for (const ch of `${g}${i}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};

const GroupArena = ({ arena, value, onSelect, labels, fmtV, color = '#a78bfa', linear = false }) => {
  const [hover, setHover] = useState(null);
  const rows = arena;
  const max = useMemo(() => Math.max(1, ...rows.map((a) => a.max ?? 0)), [rows]);
  const top = lg(max) * 1.02 || 1;
  const x = linear ? (v) => `${Math.min(100, Math.max(0, Number(v) || 0))}%` : (v) => `${(lg(v) / top) * 100}%`;
  const ticks = linear ? [0, 25, 50, 75, 100] : [0, 1, 10, 100, 1000, 10000, 100000].filter((t) => lg(t) <= top);
  if (!rows.some((a) => a.n > 0)) return <p className="py-24 text-center text-slate-500">{labels.empty}</p>;
  const hv = hover != null ? rows.find((a) => a.group === hover) : null;

  return (
    <div className="select-none" onMouseLeave={() => setHover(null)}>
      <div className="relative ml-[96px] h-4 font-mono text-[10px] text-slate-500 sm:ml-[118px]">
        {ticks.map((t) => <span key={t} className="absolute -translate-x-1/2" style={{ left: x(t) }}>{t >= 1000 ? `${t / 1000}k` : t}</span>)}
      </div>
      <ul className="mt-1 space-y-1">
        {rows.map((a, ri) => {
          const on = value === a.group;
          return (
            <li key={a.group}>
              <button type="button" onClick={() => onSelect(on ? '' : a.group)} onMouseEnter={() => setHover(a.group)} onFocus={() => setHover(a.group)}
                aria-pressed={on} disabled={!a.n && !on}
                className={`grid w-full grid-cols-[88px_1fr] items-center gap-2 rounded-lg px-1 py-1 text-left transition-colors disabled:cursor-default disabled:opacity-40 sm:grid-cols-[110px_1fr] ${on ? 'bg-violet-400/15 ring-1 ring-violet-300/40' : hover === a.group ? 'bg-white/[0.05]' : ''}`}>
                <span className="min-w-0">
                  <span className={`block truncate text-[12px] font-semibold ${on ? 'text-white' : 'text-slate-200'}`}>{labels.name(a.group)}</span>
                  <span className="block font-mono text-[10px] text-slate-500">n={a.n}</span>
                </span>
                <span className="relative block h-9 rounded-md bg-cyan-400/[0.04]">
                  {ticks.map((t) => <span key={t} className="absolute inset-y-0 w-px bg-white/[0.05]" style={{ left: x(t) }} />)}
                  {a.values.map((v, i) => (
                    <span key={i} className="ga-dot absolute h-[5px] w-[5px] -translate-x-1/2 rounded-full"
                      style={{ left: x(v), top: `${4 + jitter(a.group, i) * 26}px`, backgroundColor: color, opacity: on || hover === a.group ? 0.95 : 0.6, '--ga-d': `${ri * 45 + (i % 20) * 8}ms` }} />
                  ))}
                  {a.median != null && <span className="absolute inset-y-0.5 w-[2px] rounded bg-white" style={{ left: x(a.median) }} title={labels.median} />}
                  {!a.n && <span className="absolute inset-0 flex items-center pl-3 font-mono text-[10px] text-slate-500">{labels.none}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 min-h-[44px] rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 font-mono text-[12px] text-slate-300">
        {hv ? (
          <p className="flex flex-wrap gap-x-4 gap-y-0.5">
            <span className="font-sans text-[13px] font-semibold text-white">{labels.name(hv.group)}</span>
            <span>{labels.n(hv.n)}</span>
            <span>{labels.median}: <b className="text-white">{fmtV(hv.median)}</b></span>
            {hv.leader && <span className="truncate">{labels.leader}: <b className="text-amber-200">{hv.leader.name}</b> ({fmtV(hv.leader.value)})</span>}
          </p>
        ) : <p className="text-[11px] text-slate-400">{labels.hint}</p>}
      </div>
      <style>{`
        @keyframes ga-in { from { opacity: 0; transform: translate(-50%, 6px) scale(.4); } to { transform: translate(-50%, 0) scale(1); } }
        .ga-dot { animation: ga-in 600ms cubic-bezier(.22,1,.36,1) both; animation-delay: var(--ga-d); transition: opacity 200ms; }
        @media (prefers-reduced-motion: reduce) { .ga-dot { animation: none; } }
      `}</style>
    </div>
  );
};

export default GroupArena;
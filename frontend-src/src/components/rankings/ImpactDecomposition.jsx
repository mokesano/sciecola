import React, { useState } from 'react';
import VerifiedBadge from '../researchers/VerifiedBadge';
import { countryFlag } from './countryFlag';
import { at } from '../shared/Viz';

/*
 * Komposisi Sangia Wizdam Score (hero /top-researchers): satu batang per peneliti teratas,
 * dipecah menjadi kontribusi berbobot empat pilar — Akademik, Sosial, Ekonomi, SDG.
 * Panjang batang = skor total 0–100, sehingga terlihat dari pilar mana skor tiap peneliti berasal.
 * "≈" = perkiraan dengan rumus yang sama (belum dihitung sangia-apis).
 *
 * rows: [{ rank, orcid, id, name, country, verified, source, score:{academic,social,economic,sdg,total} }]
 */
export const PARTS = [
  { k: 'academic', color: '#8b5cf6' },
  { k: 'social', color: '#22d3ee' },
  { k: 'economic', color: '#34d399' },
  { k: 'sdg', color: '#fbbf24' },
];

const ImpactDecomposition = ({ rows, labels, fmt1, onSelect, verifiedTitle }) => {
  const [hover, setHover] = useState(null);
  if (!rows.length) return <p className="py-24 text-center text-slate-500">{labels.empty}</p>;
  const hv = hover != null ? rows[hover] : null;
  return (
    <div className="select-none" onMouseLeave={() => setHover(null)}>
      <div className="mb-3 grid grid-cols-[22px_9rem_1fr_44px] gap-x-3 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-500 sm:grid-cols-[22px_11rem_1fr_44px]">
        <span>#</span><span>{labels.researcher}</span>
        <span className="flex justify-between"><span>0</span><span>50</span><span>100</span></span>
        <span className="text-right">{labels.score}</span>
      </div>
      <ol className="space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.orcid}>
            <button type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => onSelect?.(r)}
              className={`grid w-full grid-cols-[22px_9rem_1fr_44px] items-center gap-x-3 rounded-lg px-1 py-1 text-left transition-colors sm:grid-cols-[22px_11rem_1fr_44px] ${hover === i ? 'bg-white/[0.06]' : ''}`}
              style={{ opacity: hover != null && hover !== i ? 0.55 : 1 }}>
              <span className={`font-mono text-[12px] ${r.rank <= 3 ? 'font-bold text-amber-300' : 'text-slate-500'}`}>{r.rank}</span>
              <span className="flex min-w-0 items-center gap-1 text-[13px] text-slate-200">
                <span className="shrink-0">{countryFlag(r.country)}</span>
                <span className="truncate">{r.name ?? r.orcid}</span>
                <VerifiedBadge verified={r.verified} title={verifiedTitle} className="h-3.5 w-3.5" tone="text-sky-400" />
              </span>
              <span className="relative h-3.5 overflow-hidden rounded-full bg-white/[0.06]">
                <span className="viz-grow-x absolute inset-y-0 left-0 flex" style={{ width: `${Math.min(100, r.score.total)}%`, ...at(i * 50, 700) }}>
                  {PARTS.map((p) => (
                    <span key={p.k} className="h-full" style={{ width: `${r.score.total > 0 ? (r.score[p.k] / r.score.total) * 100 : 0}%`, backgroundColor: p.color }} />
                  ))}
                </span>
              </span>
              <span className="text-right font-mono text-[13px] font-semibold text-white" title={r.source === 'estimate' ? labels.estimate : undefined}>{r.source === 'estimate' ? '≈' : ''}{fmt1(r.score.total)}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-4 min-h-[44px] rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2">
        {hv ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12px] text-slate-300">
            <span className="font-sans text-[13px] font-semibold text-white">#{hv.rank} {hv.name ?? hv.orcid}</span>
            {hv.id && <span className="text-slate-500">sangiaid {hv.id}</span>}
            {PARTS.map((p) => (
              <span key={p.k} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: p.color }} />{labels.part(p.k)} {fmt1(hv.score[p.k])}
              </span>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">
            {PARTS.map((p) => (
              <span key={p.k} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: p.color }} />{labels.legend(p.k)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ImpactDecomposition;
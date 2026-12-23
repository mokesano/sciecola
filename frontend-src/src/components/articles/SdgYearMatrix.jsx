import React, { useMemo, useState } from 'react';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Matriks SDG × tahun untuk hero halaman /articles.
 *
 *  - baris = 17 SDG, kolom = tahun terbit; isi sel = jumlah artikel (dari ?facets=1, matrix)
 *  - kepekatan warna sel ∝ √(n / maks) dengan warna resmi SDG baris itu; sel kosong = titik redup
 *  - kanan: batang total per SDG; bawah: batang total per tahun
 *  - sorot sel → baris & kolomnya menyala (silang bidik), papan baca menampilkan angkanya
 *  - klik sel → onSelect({ sdg, year }); klik label SDG → onSelect({ sdg }); klik tahun → onSelect({ year })
 *  - garis pindai bergerak melintasi kolom (dimatikan pada prefers-reduced-motion lewat CSS)
 */

const SDGS = Array.from({ length: 17 }, (_, i) => i + 1);

// Animasi khusus komponen ini (muncul diagonal + garis pindai); mati pada reduced motion.
const CSS = `
@keyframes matrix-in { from { transform: scale(0.2); } to { transform: scale(1); } }
@keyframes matrix-scan { 0% { left: 0; opacity: 0; } 8% { opacity: 1; } 92% { opacity: 1; } 100% { left: 100%; opacity: 0; } }
.matrix-cell { animation: matrix-in 520ms cubic-bezier(.22,1,.36,1) both; }
.matrix-scan { position: absolute; top: 0; bottom: 0; width: 1px; animation: matrix-scan 6s linear infinite; }
@media (prefers-reduced-motion: reduce) { .matrix-cell, .matrix-scan { animation: none; } .matrix-scan { display: none; } }
`;

const SdgYearMatrix = ({ matrix, years, sdgTotals, yearTotals, selected, onSelect, labels, fmt }) => {
  const [hover, setHover] = useState(null); // { sdg?, year? }

  const cell = useMemo(() => {
    const m = new Map();
    matrix.forEach((r) => m.set(`${r.sdg}:${r.year}`, r.articles));
    return m;
  }, [matrix]);
  const max = useMemo(() => Math.max(1, ...years.flatMap((y) => SDGS.map((s) => cell.get(`${s}:${y}`) ?? 0))), [cell, years]);
  const maxSdg = Math.max(1, ...SDGS.map((s) => sdgTotals[s] ?? 0));
  const maxYear = Math.max(1, ...years.map((y) => yearTotals[y] ?? 0));

  const active = hover ?? selected ?? null;
  const readN = hover?.sdg && hover?.year ? (cell.get(`${hover.sdg}:${hover.year}`) ?? 0) : null;
  const cols = `28px repeat(${years.length}, minmax(0, 1fr)) 44px`;

  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <style>{CSS}</style>
      {/* papan baca */}
      <div className="mb-3 flex h-6 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
        {hover ? (
          <>
            {hover.sdg && <span className="rounded px-1.5 py-0.5 font-bold text-white" style={{ backgroundColor: SDG_COLORS[hover.sdg] }}>SDG {hover.sdg}</span>}
            {hover.year && <span className="text-slate-300">{hover.year}</span>}
            <span className="text-cyan-300">
              {readN !== null ? labels.cell(fmt(readN))
                : hover.sdg ? labels.cell(fmt(sdgTotals[hover.sdg] ?? 0))
                  : labels.cell(fmt(yearTotals[hover.year] ?? 0))}
            </span>
          </>
        ) : <span>{labels.hint}</span>}
      </div>

      <div className="relative">
        {/* garis pindai */}
        <div aria-hidden="true" className="pointer-events-none absolute bottom-10 top-0 z-10 overflow-hidden" style={{ left: 28, right: 44 }}>
          <div className="matrix-scan bg-gradient-to-b from-transparent via-cyan-300/80 to-transparent shadow-[0_0_12px_2px_rgba(34,211,238,0.35)]" />
        </div>

        <div role="grid" aria-label={labels.aria} className="grid gap-[3px]" style={{ gridTemplateColumns: cols }}>
          {SDGS.map((s, r) => {
            const rowOn = active?.sdg === s;
            return (
              <React.Fragment key={s}>
                <button type="button" onMouseEnter={() => setHover({ sdg: s })} onClick={() => onSelect({ sdg: s })}
                  className="flex h-[16px] items-center justify-center rounded-[3px] font-mono text-[9px] font-bold leading-none text-white transition-opacity sm:h-[18px]"
                  style={{ backgroundColor: SDG_COLORS[s], opacity: active?.sdg && !rowOn ? 0.35 : 1 }} aria-label={`SDG ${s}`}>
                  {s}
                </button>
                {years.map((y, c) => {
                  const n = cell.get(`${s}:${y}`) ?? 0;
                  const k = n > 0 ? Math.sqrt(n / max) : 0;
                  // silang bidik: baris dan kolom yang disorot/terpilih tetap terang
                  const on = !active || (active.sdg && active.sdg === s) || (active.year && active.year === y);
                  const pinned = selected?.sdg === s && selected?.year === y;
                  return (
                    <button key={y} type="button" role="gridcell" aria-label={`SDG ${s}, ${y}: ${n}`}
                      onMouseEnter={() => setHover({ sdg: s, year: y })} onFocus={() => setHover({ sdg: s, year: y })}
                      onClick={() => onSelect({ sdg: s, year: y })}
                      className={`matrix-cell relative h-[16px] rounded-[3px] sm:h-[18px] transition-[opacity,transform] duration-200 hover:z-20 hover:scale-[1.35] ${pinned ? 'ring-2 ring-white' : ''}`}
                      style={{
                        backgroundColor: n > 0 ? SDG_COLORS[s] : 'rgba(148,163,184,0.10)',
                        opacity: n > 0 ? (on ? 0.3 + k * 0.7 : 0.15) : (on ? 1 : 0.35),
                        animationDelay: `${(r + c) * 18}ms`,
                      }} />
                  );
                })}
                <div className="flex items-center gap-1 pl-1" title={labels.cell(fmt(sdgTotals[s] ?? 0))}>
                  <span className="h-[5px] rounded-full bg-slate-500/70" style={{ width: `${Math.round(((sdgTotals[s] ?? 0) / maxSdg) * 100)}%`, opacity: rowOn || !active?.sdg ? 1 : 0.35 }} />
                </div>
              </React.Fragment>
            );
          })}

          {/* total per tahun + label tahun */}
          <span />
          {years.map((y) => {
            const colOn = active?.year === y;
            return (
              <button key={y} type="button" onMouseEnter={() => setHover({ year: y })} onClick={() => onSelect({ year: y })}
                className="group flex flex-col items-center gap-1 pt-1" aria-label={String(y)}>
                <span className="flex h-8 w-full items-end justify-center">
                  <span className="w-[60%] rounded-t-[2px] bg-cyan-400/70 transition-opacity"
                    style={{ height: `${Math.max(2, Math.round(((yearTotals[y] ?? 0) / maxYear) * 100))}%`, opacity: colOn || !active?.year ? 1 : 0.3 }} />
                </span>
                <span className={`font-mono text-[10px] ${colOn ? 'text-white' : 'text-slate-500'}`}>{years.length > 10 ? `'${String(y).slice(2)}` : y}</span>
              </button>
            );
          })}
          <span />
        </div>
      </div>
    </div>
  );
};

export default SdgYearMatrix;
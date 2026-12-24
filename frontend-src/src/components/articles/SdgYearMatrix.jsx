import React, { useMemo, useState } from 'react';
import { Bar, BarChart, Cell, ResponsiveContainer, Scatter, ScatterChart, XAxis, YAxis } from 'recharts';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Matriks SDG × tahun untuk hero halaman /articles (Recharts).
 *
 *  - baris = 17 SDG, kolom = tahun terbit; isi sel = jumlah artikel (dari ?facets=1, matrix)
 *  - kepekatan warna sel ∝ √(n / maks) dengan warna resmi SDG baris itu; sel kosong = titik redup
 *  - kanan: batang total per SDG; bawah: batang total per tahun
 *  - sorot sel → baris & kolomnya menyala (silang bidik), papan baca menampilkan angkanya
 *  - klik sel → onSelect({ sdg, year }); klik label SDG → onSelect({ sdg }); klik tahun → onSelect({ year })
 */

const SDGS = Array.from({ length: 17 }, (_, i) => i + 1);

const ROW_H = 20;   // tinggi satu baris SDG pada peta panas
const Y_AXIS = 28;  // lebar kolom label SDG

/** Sel peta panas (bentuk Scatter): persegi panjang selebar satu kolom tahun. */
const HeatCell = ({ cx, cy, payload, w, active, selected, max }) => {
  const { sdg: s, year: y, n } = payload;
  const k = n > 0 ? Math.sqrt(n / max) : 0;
  const on = !active || (active.sdg && active.sdg === s) || (active.year && active.year === y);
  const pinned = selected?.sdg === s && selected?.year === y;
  const cw = Math.max(3, w - 3); const ch = ROW_H - 3;
  return (
    <rect x={cx - cw / 2} y={cy - ch / 2} width={cw} height={ch} rx={3} cursor="pointer"
      fill={n > 0 ? SDG_COLORS[s] : 'rgba(148,163,184,0.10)'} fillOpacity={n > 0 ? (on ? 0.3 + k * 0.7 : 0.15) : (on ? 1 : 0.35)}
      stroke={pinned ? '#fff' : 'none'} strokeWidth={pinned ? 2 : 0} />
  );
};

/**
 * Peta panas SDG × tahun (Recharts ScatterChart) + total per SDG di kanan (BarChart horizontal)
 * + total per tahun di bawah (BarChart). Ketiganya memakai pita baris/kolom yang sama.
 */
const SdgYearMatrix = ({ matrix, years, sdgTotals, yearTotals, selected, onSelect, labels, fmt }) => {
  const [hover, setHover] = useState(null); // { sdg?, year? }
  const [width, setWidth] = useState(0);

  const cell = useMemo(() => {
    const m = new Map();
    matrix.forEach((r) => m.set(`${r.sdg}:${r.year}`, r.articles));
    return m;
  }, [matrix]);
  const cells = useMemo(() => years.flatMap((y, c) => SDGS.map((sdg) => ({ sdg, year: y, x: c, y: sdg, n: cell.get(`${sdg}:${y}`) ?? 0 }))), [cell, years]);
  const max = useMemo(() => Math.max(1, ...cells.map((c) => c.n)), [cells]);
  const sdgRows = SDGS.map((sdg) => ({ sdg, v: sdgTotals[sdg] ?? 0 }));
  const yearRows = years.map((y, c) => ({ year: y, x: c, v: yearTotals[y] ?? 0, tick: years.length > 10 ? `'${String(y).slice(2)}` : String(y) }));

  const active = hover ?? selected ?? null;
  const readN = hover?.sdg && hover?.year ? (cell.get(`${hover.sdg}:${hover.year}`) ?? 0) : null;
  const H = SDGS.length * ROW_H;
  const step = width ? (width - Y_AXIS) / Math.max(1, years.length) : 16;
  const pick = (d) => d?.payload ?? d;

  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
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

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 48px' }} role="img" aria-label={labels.aria}>
        <ResponsiveContainer width="100%" height={H} onResize={(w) => setWidth(w)}>
          <ScatterChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
            <XAxis type="number" dataKey="x" domain={[-0.5, years.length - 0.5]} hide />
            <YAxis type="number" dataKey="y" domain={[0.5, 17.5]} reversed ticks={SDGS} interval={0} width={Y_AXIS} tickLine={false} axisLine={false}
              tick={({ x, y, payload }) => {
                const s = payload.value;
                return (
                  <g cursor="pointer" onMouseEnter={() => setHover({ sdg: s })} onClick={() => onSelect({ sdg: s })}
                    opacity={active?.sdg && active.sdg !== s ? 0.35 : 1}>
                    <rect x={x - 24} y={y - (ROW_H - 3) / 2} width={22} height={ROW_H - 3} rx={3} fill={SDG_COLORS[s]} />
                    <text x={x - 13} y={y + 3} textAnchor="middle" fontSize={9} fontWeight={700} fill="#fff" fontFamily="ui-monospace, monospace">{s}</text>
                  </g>
                );
              }} />
            <Scatter data={cells} isAnimationActive={false}
              shape={(p) => <HeatCell {...p} w={step} active={active} selected={selected} max={max} />}
              onMouseEnter={(d) => { const c = pick(d); setHover({ sdg: c.sdg, year: c.year }); }}
              onClick={(d) => { const c = pick(d); onSelect({ sdg: c.sdg, year: c.year }); }} />
          </ScatterChart>
        </ResponsiveContainer>
        {/* total per SDG */}
        <ResponsiveContainer width="100%" height={H}>
          <BarChart data={sdgRows} layout="vertical" margin={{ top: 0, right: 2, bottom: 0, left: 4 }} barCategoryGap={7}>
            <XAxis type="number" hide domain={[0, 'dataMax']} />
            <YAxis type="category" dataKey="sdg" hide />
            <Bar dataKey="v" radius={3} isAnimationActive={false} onMouseEnter={(d) => setHover({ sdg: pick(d).sdg })}>
              {sdgRows.map((r) => <Cell key={r.sdg} fill="rgba(100,116,139,0.7)" fillOpacity={active?.sdg && active.sdg !== r.sdg ? 0.35 : 1} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        {/* total per tahun + label tahun */}
        <ResponsiveContainer width="100%" height={52}>
          <BarChart data={yearRows} margin={{ top: 4, right: 0, bottom: 0, left: Y_AXIS }} barCategoryGap="40%">
            <XAxis dataKey="tick" interval={0} tickLine={false} axisLine={false}
              tick={({ x, y, payload, index }) => (
                <text x={x} y={y + 8} textAnchor="middle" fontSize={10} fontFamily="ui-monospace, monospace"
                  fill={active?.year === yearRows[index]?.year ? '#fff' : '#64748b'} cursor="pointer"
                  onMouseEnter={() => setHover({ year: yearRows[index].year })} onClick={() => onSelect({ year: yearRows[index].year })}>{payload.value}</text>
              )} />
            <YAxis hide domain={[0, 'dataMax']} />
            <Bar dataKey="v" radius={[2, 2, 0, 0]} isAnimationActive={false} cursor="pointer"
              onMouseEnter={(d) => setHover({ year: pick(d).year })} onClick={(d) => onSelect({ year: pick(d).year })}>
              {yearRows.map((r) => <Cell key={r.year} fill="rgba(34,211,238,0.7)" fillOpacity={active?.year && active.year !== r.year ? 0.3 : 1} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <span />
      </div>
    </div>
  );
};

export default SdgYearMatrix;
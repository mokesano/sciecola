import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';

/*
 * Peta petak (treemap) institusi untuk hero halaman /institutions.
 *
 *  - blok besar = negara, petak di dalamnya = institusi; luas ∝ metrik terpilih
 *    (publikasi atau peneliti, dari ?facets=1 → top)
 *  - tata letak "squarified" (Bruls dkk.) agar petak mendekati persegi dan mudah dibaca
 *  - ganti metrik → petak bergeser/berubah ukuran dengan animasi (transisi CSS posisi & ukuran)
 *  - sorot petak → petak lain meredup, papan baca menampilkan angka; klik → onSelect(institusi)
 */

const PALETTE = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#0ea5e9', '#84cc16'];

/** Squarified treemap: items [{value}] → [{...item, x, y, w, h}] di dalam kotak (x, y, w, h). */
const squarify = (items, x, y, w, h) => {
  const total = items.reduce((a, b) => a + b.value, 0);
  if (!items.length || total <= 0 || w <= 0 || h <= 0) return [];
  const scale = (w * h) / total;
  const nodes = items.map((it) => ({ ...it, area: it.value * scale }));
  const out = [];
  let rx = x; let ry = y; let rw = w; let rh = h;
  const worst = (row, side) => {
    const s = row.reduce((a, b) => a + b.area, 0);
    const mx = Math.max(...row.map((r) => r.area)); const mn = Math.min(...row.map((r) => r.area));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  const layRow = (row) => {
    const s = row.reduce((a, b) => a + b.area, 0);
    if (rw >= rh) {
      const cw = s / rh; let cy = ry;
      row.forEach((r) => { const ch = r.area / cw; out.push({ ...r, x: rx, y: cy, w: cw, h: ch }); cy += ch; });
      rx += cw; rw -= cw;
    } else {
      const ch = s / rw; let cx = rx;
      row.forEach((r) => { const cw = r.area / ch; out.push({ ...r, x: cx, y: ry, w: cw, h: ch }); cx += cw; });
      ry += ch; rh -= ch;
    }
  };
  let row = [];
  nodes.forEach((n) => {
    const side = Math.min(rw, rh);
    if (!row.length || worst([...row, n], side) <= worst(row, side)) row.push(n);
    else { layRow(row); row = [n]; }
  });
  if (row.length) layRow(row);
  return out;
};

const InstitutionTreemap = ({ items, metric, onSelect, labels, fmt, height = 420 }) => {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el); setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  const { cells, blocks } = useMemo(() => {
    if (!width) return { cells: [], blocks: [] };
    const byCountry = new Map();
    items.forEach((it) => {
      const v = it[metric] ?? 0; if (v <= 0) return;
      const c = it.country || labels.unknown_country;
      if (!byCountry.has(c)) byCountry.set(c, []);
      byCountry.get(c).push({ ...it, value: v });
    });
    const countries = [...byCountry.entries()]
      .map(([country, list], k) => ({ country, list: list.sort((a, b) => b.value - a.value), value: list.reduce((a, b) => a + b.value, 0) }))
      .sort((a, b) => b.value - a.value)
      .map((c, k) => ({ ...c, color: PALETTE[k % PALETTE.length] }));
    const outer = squarify(countries, 0, 0, width, height);
    const inner = [];
    outer.forEach((b) => {
      const pad = 2; const head = b.h > 60 && b.w > 70 ? 18 : 0;
      squarify(b.list, b.x + pad, b.y + pad + head, b.w - pad * 2, b.h - pad * 2 - head)
        .forEach((c, k) => inner.push({ ...c, color: b.color, shade: Math.max(0.45, 1 - k * 0.07) }));
    });
    return { cells: inner, blocks: outer };
  }, [items, metric, width, height, labels.unknown_country]);

  const h = hover != null ? cells.find((c) => c.id === hover) : null;

  return (
    <div>
      <div className="mb-3 flex h-6 items-center gap-2 overflow-hidden whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
        {h ? (
          <>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: h.color }} />
            <span className="truncate normal-case tracking-normal text-[13px] text-white">{h.name}</span>
            <span className="shrink-0 text-cyan-300">{labels.readout(h)}</span>
          </>
        ) : <span>{labels.hint}</span>}
      </div>
      <div ref={ref} className="relative w-full overflow-hidden rounded-xl" style={{ height }} onMouseLeave={() => setHover(null)}
        role="list" aria-label={labels.aria}>
        {blocks.map((b) => (
          <div key={b.country} aria-hidden="true" className="pointer-events-none absolute rounded-lg border border-white/10 transition-all duration-700 ease-[cubic-bezier(.22,1,.36,1)]"
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, background: `${b.color}12` }}>
            {b.h > 60 && b.w > 70 && (
              <span className="absolute left-2 top-0.5 max-w-[calc(100%-1rem)] truncate font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: b.color }}>
                {b.country} · {fmt(b.value)}
              </span>
            )}
          </div>
        ))}
        {cells.map((c, k) => {
          const dim = hover != null && hover !== c.id;
          const big = c.w > 74 && c.h > 40;
          return (
            <button key={c.id} type="button" role="listitem" onMouseEnter={() => setHover(c.id)} onFocus={() => setHover(c.id)} onBlur={() => setHover(null)}
              onClick={() => onSelect?.(c)} aria-label={`${c.name}: ${labels.readout(c)}`}
              className="tm-cell absolute overflow-hidden rounded-[6px] text-left transition-all duration-700 ease-[cubic-bezier(.22,1,.36,1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              style={{
                left: c.x + 1, top: c.y + 1, width: Math.max(0, c.w - 2), height: Math.max(0, c.h - 2),
                background: `linear-gradient(135deg, ${c.color}${Math.round(c.shade * 230).toString(16).padStart(2, '0')}, ${c.color}55)`,
                opacity: dim ? 0.3 : 1, animationDelay: `${Math.min(k, 30) * 25}ms`,
                boxShadow: hover === c.id ? `0 0 0 2px #fff, 0 0 24px ${c.color}` : undefined,
              }}>
              {big && (
                <span className="absolute inset-x-2 top-1.5 block">
                  <span className="block truncate text-[12px] font-semibold leading-tight text-white">{c.acronym || c.name}</span>
                  <span className="block font-mono text-[11px] text-white/75">{fmt(c.value)}</span>
                </span>
              )}
            </button>
          );
        })}
        {cells.length === 0 && <p className="absolute inset-0 flex items-center justify-center text-center text-slate-500">{labels.empty}</p>}
      </div>
      <style>{`
        @keyframes tm-in { from { transform: scale(.4); } to { transform: scale(1); } }
        .tm-cell { animation: tm-in 600ms cubic-bezier(.22,1,.36,1) both; }
        @media (prefers-reduced-motion: reduce) { .tm-cell { animation: none; transition: none !important; } }
      `}</style>
    </div>
  );
};

export default InstitutionTreemap;
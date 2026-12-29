import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, Treemap } from 'recharts';
import { countryName } from '../../utils/countryName';

/*
 * Peta petak (treemap) institusi untuk hero halaman /institutions.
 *
 *  - blok besar = negara, petak di dalamnya = institusi; luas ∝ metrik terpilih
 *    (publikasi atau peneliti, dari ?facets=1 → top)
 *  - Recharts Treemap (tata letak squarified) agar petak mendekati persegi dan mudah dibaca
 *  - sorot petak → petak lain meredup, papan baca menampilkan angka; klik → onSelect(institusi)
 */


const PALETTE = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#0ea5e9', '#84cc16'];

/** Isi petak Recharts Treemap: kedalaman 1 = blok negara, kedalaman 2 = institusi. */
const TileContent = (props) => {
  const { depth, x, y, width, height, name, payload, hover, setHover, onSelect, fmt } = props;
  const node = payload ?? props;
  if (depth === 1) {
    return (
      <g>
        <rect x={x} y={y} width={width} height={height} rx={8} fill={`${node.color}12`} stroke="rgba(255,255,255,0.10)" />
        {height > 60 && width > 70 && (
          <text x={x + 8} y={y + 13} fontSize={10} letterSpacing={1.4} fontFamily="ui-monospace, monospace" fill={node.color}>
            {String(name).toUpperCase().slice(0, Math.floor(width / 8))} · {fmt(node.size)}
          </text>
        )}
      </g>
    );
  }
  if (depth !== 2) return null;
  const on = hover === node.id;
  const dim = hover != null && !on;
  const big = width > 74 && height > 40;
  return (
    <g cursor="pointer" onMouseEnter={() => setHover(node.id)} onClick={() => onSelect?.(node.item)} opacity={dim ? 0.3 : 1}>
      <rect x={x + 1} y={y + 1} width={Math.max(0, width - 2)} height={Math.max(0, height - 2)} rx={6}
        fill={node.color} fillOpacity={node.shade} stroke={on ? '#fff' : 'none'} strokeWidth={on ? 2 : 0} />
      {big && (
        <>
          <text x={x + 9} y={y + 18} fontSize={12} fontWeight={600} fill="#fff">{String(node.item.acronym || node.item.name).slice(0, Math.floor(width / 7.5))}</text>
          <text x={x + 9} y={y + 33} fontSize={11} fill="rgba(255,255,255,0.75)" fontFamily="ui-monospace, monospace">{fmt(node.size)}</text>
        </>
      )}
    </g>
  );
};

/** Peta petak institusi (Recharts Treemap): blok = negara, petak = institusi, luas ∝ metrik terpilih. */
const InstitutionTreemap = ({ items, metric, onSelect, labels, fmt, height = 420 }) => {
  const [hover, setHover] = useState(null);
  const tree = useMemo(() => {
    const byCountry = new Map();
    items.forEach((it) => {
      const v = it[metric] ?? 0; if (v <= 0) return;
      const c = it.country || labels.unknown_country;
      if (!byCountry.has(c)) byCountry.set(c, []);
      byCountry.get(c).push({ ...it, value: v });
    });
    return [...byCountry.entries()]
      .map(([country, list]) => ({ country, list: list.sort((a, b) => b.value - a.value), value: list.reduce((a, b) => a + b.value, 0) }))
      .sort((a, b) => b.value - a.value)
      .map((c, k) => {
        const color = PALETTE[k % PALETTE.length];
        return {
          name: countryName(c.country), color, size: c.value,
          children: c.list.map((it, j) => ({ name: it.name, id: it.id, size: it.value, color, shade: Math.max(0.45, 1 - j * 0.07), item: it })),
        };
      });
  }, [items, metric, labels.unknown_country]);
  const flat = useMemo(() => tree.flatMap((b) => b.children), [tree]);
  const h = hover != null ? flat.find((c) => c.id === hover) : null;
  const anim = !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  return (
    <div>
      <div className="mb-3 flex h-6 items-center gap-2 overflow-hidden whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
        {h ? (
          <>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: h.color }} />
            <span className="truncate normal-case tracking-normal text-[13px] text-white">{h.item.name}</span>
            <span className="shrink-0 text-cyan-300">{labels.readout({ ...h.item, value: h.size })}</span>
          </>
        ) : <span>{labels.hint}</span>}
      </div>
      <div className="relative w-full overflow-hidden rounded-xl" style={{ height }} onMouseLeave={() => setHover(null)} role="img" aria-label={labels.aria}>
        {flat.length === 0 ? <p className="absolute inset-0 flex items-center justify-center text-center text-slate-500">{labels.empty}</p> : (
          <ResponsiveContainer width="100%" height="100%">
            <Treemap data={tree} dataKey="size" nameKey="name" aspectRatio={1} isAnimationActive={anim} stroke="none"
              content={<TileContent hover={hover} setHover={setHover} onSelect={onSelect} fmt={fmt} />} />
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

export default InstitutionTreemap;
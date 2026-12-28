import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { select } from 'd3-selection';
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { H, W, buildSimulation, fitTransform } from './networkLayout';

/*
 * Jejaring ego rekan penulis (SVG React; tata letak d3-force, lihat networkLayout.js).
 *   · titik tengah = peneliti; titik lain = rekan penulis, ukuran ∝ √karya bersama
 *   · garis ungu = dua rekan pernah menulis bersama dalam karya peneliti ini (tebal ∝ jumlah)
 * Interaksi: roda mouse / cubit = perbesar (0,5×–4×), seret latar = geser, seret titik = pindahkan
 * titik (tetangganya ikut bergerak), tombol +/−/atur ulang. Sorot titik → keterangan + tetangganya
 * disorot; klik → profil rekan (bila ber-ORCID / Sangia ID). Label semua nama tampil saat ≥ 1,6×.
 */

const short = (name) => {
  const p = String(name).trim().split(/\s+/);
  return p.length > 1 ? `${p[0][0]}. ${p[p.length - 1]}` : p[0];
};
const toOf = (c) => (c.orcid ? `/orcid/${c.orcid}` : c.sangiaId ? `/sangiaid/${c.sangiaId}` : null);

export default function CoauthorNetwork({ nodes, links, centerName, fmt, labels, onNavigate }) {
  const navigate = useNavigate();
  const svgRef = useRef(null);
  const zoomRef = useRef(null);
  const dragRef = useRef(null); // { id, moved }
  const [, setFrame] = useState(0);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [hover, setHover] = useState(null);

  const graph = useMemo(() => buildSimulation(nodes, links), [nodes, links]);
  const { sim, simNodes, simLinks, maxL } = graph;

  // Gambar ulang setiap langkah simulasi (hanya saat titik diseret / dilepas).
  useEffect(() => {
    sim.on('tick', () => setFrame((f) => f + 1));
    return () => { sim.on('tick', null); sim.stop(); };
  }, [sim]);

  // Zoom & geser (d3-zoom) pada <svg>; seret titik ditangani sendiri, jadi dikecualikan.
  useEffect(() => {
    const svg = select(svgRef.current);
    const z = d3zoom().scaleExtent([0.5, 4])
      .filter((e) => !e.target.closest?.('[data-node]') && (!e.ctrlKey || e.type === 'wheel') && !e.button)
      .on('zoom', (e) => setView({ k: e.transform.k, x: e.transform.x, y: e.transform.y }));
    zoomRef.current = z;
    svg.call(z);
    const f = fitTransform(simNodes);
    svg.call(z.transform, zoomIdentity.translate(f.x, f.y).scale(f.k));
    return () => { svg.on('.zoom', null); };
  }, [simNodes]);

  const zoomBy = (factor) => zoomRef.current && select(svgRef.current).call(zoomRef.current.scaleBy, factor);
  const reset = () => {
    if (!zoomRef.current) return;
    const f = fitTransform(simNodes);
    select(svgRef.current).call(zoomRef.current.transform, zoomIdentity.translate(f.x, f.y).scale(f.k));
  };

  // posisi penunjuk → koordinat jejaring (viewBox lalu kebalikan zoom)
  const toGraph = useCallback((e) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k };
  }, [view]);

  const onDown = (e, n) => {
    if (n.ego) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = toGraph(e);
    dragRef.current = { id: n.id, moved: false, sx: p.x, sy: p.y };
    n.fx = n.x; n.fy = n.y;
    sim.alphaTarget(0.25).restart();
  };
  const onMove = (e, n) => {
    const d = dragRef.current;
    if (!d || d.id !== n.id) return;
    const p = toGraph(e);
    if (Math.hypot(p.x - d.sx, p.y - d.sy) > 3) d.moved = true;
    n.fx = p.x; n.fy = p.y;
  };
  const onUp = (e, n, c) => {
    const d = dragRef.current;
    if (!d || d.id !== n.id) return;
    dragRef.current = null;
    n.fx = null; n.fy = null;
    sim.alphaTarget(0);
    if (!d.moved) { const to = toOf(c); if (to) { onNavigate?.(); navigate(to); } }
  };

  const neigh = useMemo(() => {
    if (hover === null) return null;
    const s = new Set([hover]);
    simLinks.forEach((l) => { if (l.source.id === hover) s.add(l.target.id); if (l.target.id === hover) s.add(l.source.id); });
    return s;
  }, [hover, simLinks]);

  const showAll = view.k >= 1.6;
  const initials = String(centerName ?? '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const hv = hover !== null && hover > 0 ? { c: nodes[hover - 1], n: simNodes[hover] } : null;
  const btn = 'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/90 text-slate-600 shadow-sm hover:text-slate-900';

  return (
    <div>
      <div className="relative">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full cursor-grab touch-none select-none rounded-2xl border border-slate-200 bg-white active:cursor-grabbing" role="img" aria-label={labels.aria}>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {simLinks.map((l) => {
            const on = neigh ? neigh.has(l.source.id) && neigh.has(l.target.id) : true;
            const ego = l.source.id === 0;
            return (
              <line key={`${l.source.id}-${l.target.id}`} x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
                stroke={ego ? '#cbd5e1' : '#8b5cf6'} strokeWidth={(ego ? 0.8 : 0.8 + (l.works / maxL) * 2.4) / Math.sqrt(view.k)}
                strokeOpacity={on ? (ego ? 0.7 : 0.55) : 0.08} />
            );
          })}
          {simNodes.slice(1).map((n, i) => {
            const c = nodes[i];
            const dim = neigh && !neigh.has(n.id);
            const linked = !!toOf(c);
            return (
              <g key={n.id} data-node="" transform={`translate(${n.x} ${n.y})`} opacity={dim ? 0.25 : 1}
                onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover(null)}
                onPointerDown={(e) => onDown(e, n)} onPointerMove={(e) => onMove(e, n)} onPointerUp={(e) => onUp(e, n, c)}
                onKeyDown={(e) => { if (e.key === 'Enter' && linked) { onNavigate?.(); navigate(toOf(c)); } }}
                onFocus={() => setHover(n.id)} onBlur={() => setHover(null)}
                tabIndex={linked ? 0 : -1} role={linked ? 'link' : undefined} aria-label={`${c.name} · ${labels.joint(c.works)}`}
                style={{ cursor: linked ? 'pointer' : 'grab' }}>
                <circle r={n.r} fill={c.orcid ? '#6366f1' : '#e0e7ff'} stroke={c.orcid ? '#4338ca' : '#818cf8'} strokeWidth={1.2 / view.k} />
                {(showAll || i < 10 || hover === n.id) && (
                  <text y={n.r + 11 / view.k} textAnchor="middle" fontSize={10.5 / Math.sqrt(view.k)} fill="#334155"
                    style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3 / view.k, pointerEvents: 'none' }}>{short(c.name)}</text>
                )}
              </g>
            );
          })}
          <g data-node="" transform={`translate(${simNodes[0].x} ${simNodes[0].y})`} onPointerEnter={() => setHover(0)} onPointerLeave={() => setHover(null)}>
            <circle r={24} fill="#0f172a" stroke="#22d3ee" strokeWidth={2.5} />
            <text dy="4.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" style={{ pointerEvents: 'none' }}>{initials}</text>
          </g>
        </g>
      </svg>

      <div className="absolute right-2 top-2 flex flex-col gap-1">
        <button type="button" onClick={() => zoomBy(1.4)} className={btn} aria-label={labels.zoom_in} title={labels.zoom_in}><Plus className="h-4 w-4" /></button>
        <button type="button" onClick={() => zoomBy(1 / 1.4)} className={btn} aria-label={labels.zoom_out} title={labels.zoom_out}><Minus className="h-4 w-4" /></button>
        <button type="button" onClick={reset} className={btn} aria-label={labels.reset} title={labels.reset}><Maximize2 className="h-4 w-4" /></button>
      </div>

      {hv && !dragRef.current && (
        <div className="pointer-events-none absolute z-10 max-w-[220px] -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-3 py-2 text-[12px] leading-snug text-slate-100 shadow-xl"
          style={{ left: `${((hv.n.x * view.k + view.x) / W) * 100}%`, top: `calc(${((hv.n.y * view.k + view.y) / H) * 100}% - ${hv.n.r * view.k + 8}px)` }}>
          <p className="font-semibold text-white">{hv.c.name}</p>
          <p className="text-slate-300">{labels.joint(hv.c.works)}{hv.c.lastYear ? ` · ${labels.last(hv.c.lastYear)}` : ''}</p>
          <p className="text-slate-400">{labels.peers(fmt(neigh ? neigh.size - 2 : 0))}</p>
          {toOf(hv.c) && <p className="mt-0.5 text-cyan-300">{labels.open}</p>}
        </div>
      )}
      </div>

      <p className="mt-2 text-[12px] text-slate-500">{labels.hint}</p>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-slate-600">
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-cyan-400 bg-slate-900" />{labels.legend_center}</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border border-indigo-700 bg-indigo-500" />{labels.legend_orcid}</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border border-indigo-400 bg-indigo-100" />{labels.legend_noorcid}</li>
        <li className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded bg-violet-500" />{labels.legend_link}</li>
      </ul>
    </div>
  );
}

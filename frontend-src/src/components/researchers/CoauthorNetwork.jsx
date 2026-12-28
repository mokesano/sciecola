import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

/*
 * Jejaring ego rekan penulis (SVG). Recharts tidak punya grafik jejaring, jadi tata letak dihitung
 * sekali dengan simulasi gaya sederhana yang deterministik (tanpa acak):
 *   · titik tengah = peneliti; titik lain = rekan penulis, ukuran ∝ √karya bersama
 *   · rekan dengan karya bersama lebih banyak ditarik lebih dekat ke tengah
 *   · garis ungu = dua rekan pernah menulis bersama dalam karya peneliti ini (tebal ∝ jumlah)
 * Sorot titik → keterangan + tetangganya disorot; klik → profil rekan (bila ber-ORCID / Sangia ID).
 */

const W = 640;
const H = 520;
const PAD = 26;

function layout(nodes, links) {
  const n = nodes.length;
  const maxW = Math.max(1, ...nodes.map((c) => c.works));
  const P = [{ x: W / 2, y: H / 2 }];
  nodes.forEach((c, i) => {
    const ang = i * 2.39996323;
    const r = 110 + (i / Math.max(1, n)) * 120;
    P.push({ x: W / 2 + Math.cos(ang) * r, y: H / 2 + Math.sin(ang) * r });
  });
  const len = (l) => (l.source === 0 ? 230 - 140 * Math.sqrt(nodes[l.target - 1].works / maxW) : 80);
  for (let it = 0; it < 320; it += 1) {
    const cool = 1 - it / 340;
    const F = P.map(() => ({ x: 0, y: 0 }));
    for (let a = 1; a <= n; a += 1) {
      for (let b = a + 1; b <= n; b += 1) {
        let dx = P[a].x - P[b].x; let dy = P[a].y - P[b].y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = (a - b) * 0.1; dy = 0.5; d2 = 1; }
        const f = 1400 / d2;
        const d = Math.sqrt(d2);
        F[a].x += (dx / d) * f; F[a].y += (dy / d) * f; F[b].x -= (dx / d) * f; F[b].y -= (dy / d) * f;
      }
    }
    links.forEach((l) => {
      const A = P[l.source]; const B = P[l.target];
      const dx = B.x - A.x; const dy = B.y - A.y; const d = Math.max(1, Math.hypot(dx, dy));
      const k = (l.source === 0 ? 0.06 : 0.015 * Math.min(4, l.works)) * (d - len(l));
      if (l.source !== 0) { F[l.source].x += (dx / d) * k; F[l.source].y += (dy / d) * k; }
      F[l.target].x -= (dx / d) * k; F[l.target].y -= (dy / d) * k;
    });
    for (let a = 1; a <= n; a += 1) {
      const fx = Math.max(-12, Math.min(12, F[a].x)) * cool; const fy = Math.max(-12, Math.min(12, F[a].y)) * cool;
      P[a].x = Math.max(PAD, Math.min(W - PAD, P[a].x + fx));
      P[a].y = Math.max(PAD, Math.min(H - PAD, P[a].y + fy));
    }
  }
  return P;
}

const radius = (w, maxW) => 5 + Math.sqrt(w / Math.max(1, maxW)) * 13;
const short = (name) => {
  const p = String(name).trim().split(/\s+/);
  return p.length > 1 ? `${p[0][0]}. ${p[p.length - 1]}` : p[0];
};

export default function CoauthorNetwork({ nodes, links, centerName, fmt, labels, onNavigate }) {
  const navigate = useNavigate();
  const [hover, setHover] = useState(null);
  const pos = useMemo(() => layout(nodes, links), [nodes, links]);
  const maxW = Math.max(1, ...nodes.map((c) => c.works));
  const maxL = Math.max(1, ...links.filter((l) => l.source !== 0).map((l) => l.works));
  const neigh = useMemo(() => {
    if (hover === null) return null;
    const s = new Set([hover]);
    links.forEach((l) => { if (l.source === hover) s.add(l.target); if (l.target === hover) s.add(l.source); });
    return s;
  }, [hover, links]);
  const toOf = (c) => (c.orcid ? `/orcid/${c.orcid}` : c.sangiaId ? `/sangiaid/${c.sangiaId}` : null);
  const hv = hover !== null && hover > 0 ? nodes[hover - 1] : null;
  const initials = String(centerName ?? '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full rounded-2xl border border-slate-200 bg-white" role="img" aria-label={labels.aria}>
        {links.map((l) => {
          const A = pos[l.source]; const B = pos[l.target];
          const on = neigh ? neigh.has(l.source) && neigh.has(l.target) : true;
          const ego = l.source === 0;
          return (
            <line key={`${l.source}-${l.target}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y}
              stroke={ego ? '#cbd5e1' : '#8b5cf6'} strokeWidth={ego ? 0.8 : 0.8 + (l.works / maxL) * 2.4}
              strokeOpacity={on ? (ego ? 0.7 : 0.55) : 0.08} />
          );
        })}
        {nodes.map((c, i) => {
          const id = i + 1; const p = pos[id]; const r = radius(c.works, maxW);
          const dim = neigh && !neigh.has(id);
          const linked = !!toOf(c);
          return (
            <g key={id} transform={`translate(${p.x} ${p.y})`} opacity={dim ? 0.25 : 1}
              onMouseEnter={() => setHover(id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(id)} onBlur={() => setHover(null)}
              onClick={() => { const to = toOf(c); if (to) { onNavigate?.(); navigate(to); } }}
              tabIndex={linked ? 0 : -1} role={linked ? 'link' : undefined} aria-label={`${c.name} · ${labels.joint(c.works)}`}
              style={{ cursor: linked ? 'pointer' : 'default' }}>
              <circle r={r} fill={c.orcid ? '#6366f1' : '#e0e7ff'} stroke={c.orcid ? '#4338ca' : '#818cf8'} strokeWidth={1.2} />
              {(i < 10 || hover === id) && (
                <text y={r + 11} textAnchor="middle" fontSize="10.5" fill="#334155" style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3 }}>{short(c.name)}</text>
              )}
            </g>
          );
        })}
        <g transform={`translate(${pos[0].x} ${pos[0].y})`} onMouseEnter={() => setHover(0)} onMouseLeave={() => setHover(null)}>
          <circle r={24} fill="#0f172a" stroke="#22d3ee" strokeWidth={2.5} />
          <text dy="4.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">{initials}</text>
        </g>
      </svg>
      {hv && (
        <div className="pointer-events-none absolute z-10 max-w-[220px] -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-3 py-2 text-[12px] leading-snug text-slate-100 shadow-xl"
          style={{ left: `${(pos[hover].x / W) * 100}%`, top: `calc(${(pos[hover].y / H) * 100}% - 18px)` }}>
          <p className="font-semibold text-white">{hv.name}</p>
          <p className="text-slate-300">{labels.joint(hv.works)}{hv.lastYear ? ` · ${labels.last(hv.lastYear)}` : ''}</p>
          <p className="text-slate-400">{labels.peers(fmt(neigh ? neigh.size - 2 : 0))}</p>
          {toOf(hv) && <p className="mt-0.5 text-cyan-300">{labels.open}</p>}
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-slate-600">
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-cyan-400 bg-slate-900" />{labels.legend_center}</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border border-indigo-700 bg-indigo-500" />{labels.legend_orcid}</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border border-indigo-400 bg-indigo-100" />{labels.legend_noorcid}</li>
        <li className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded bg-violet-500" />{labels.legend_link}</li>
      </ul>
    </div>
  );
}

import React, { useEffect, useRef } from 'react';

/*
 * Rasi jaringan kolaborasi untuk hero halaman /collaboration.
 *
 *  - satu titik = satu peneliti dari API; ukuran ∝ √jumlah kolaborasi; warna = SDG pertama
 *  - garis = dua peneliti berbagi minimal satu fokus SDG (maks. 3 garis per titik)
 *  - tata letak: simulasi gaya sederhana (tolak-menolak + pegas garis + gravitasi ke tengah)
 *  - kursor: titik di dekatnya melambat dan diam (mudah ditunjuk); titik yang disorot menyala beserta garisnya
 *  - klik titik → onSelect(peneliti); klik area kosong → gelombang kejut yang mendorong titik
 *
 * Ringan: berhenti menggambar saat tidak terlihat/tab tersembunyi; statis pada reduced motion.
 */

export const SDG_COLORS = {
  1: '#E5243B', 2: '#DDA63A', 3: '#4C9F38', 4: '#C5192D', 5: '#FF3A21', 6: '#26BDE2',
  7: '#FCC30B', 8: '#A21942', 9: '#FD6925', 10: '#DD1367', 11: '#FD9D24', 12: '#BF8B2E',
  13: '#3F7E44', 14: '#0A97D9', 15: '#56C02B', 16: '#00689D', 17: '#19486A',
};

const reduceMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const buildGraph = (researchers) => {
  const nodes = researchers.map((r, i) => ({
    i, r,
    sdgs: r.sdgFocus ?? [],
    rad: 3 + Math.sqrt(Math.max(0, r.collaborations ?? 0)) * 1.1,
    color: SDG_COLORS[(r.sdgFocus ?? [])[0]] ?? '#64748b',
    x: 0, y: 0, vx: 0, vy: 0,
  }));
  const edges = []; const deg = new Array(nodes.length).fill(0);
  for (let a = 0; a < nodes.length; a += 1) {
    for (let b = a + 1; b < nodes.length; b += 1) {
      if (deg[a] >= 3 || deg[b] >= 3) continue;
      if (nodes[a].sdgs.some((s) => nodes[b].sdgs.includes(s))) { edges.push([a, b]); deg[a] += 1; deg[b] += 1; }
    }
  }
  return { nodes, edges };
};

const NetworkCanvas = ({ researchers, onSelect, ariaLabel, className = '' }) => {
  const canvasRef = useRef(null);
  const tipRef = useRef(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return undefined;
    const ctx = cv.getContext('2d');
    const still = reduceMotion();
    const { nodes, edges } = buildGraph(researchers);
    const adj = nodes.map(() => new Set());
    edges.forEach(([a, b]) => { adj[a].add(b); adj[b].add(a); });
    const S = { w: 0, h: 0, dpr: 1, mx: null, my: null, hover: -1, waves: [], rings: [], visible: true, raf: 0, t: 0 };

    const resize = () => {
      const r = cv.getBoundingClientRect();
      const first = S.w === 0;
      S.dpr = Math.min(2, window.devicePixelRatio || 1); S.w = r.width; S.h = r.height;
      cv.width = Math.round(r.width * S.dpr); cv.height = Math.round(r.height * S.dpr);
      if (first) {
        nodes.forEach((n, k) => {
          const ang = k * 2.39996; const rad = Math.sqrt((k + 0.5) / Math.max(1, nodes.length)) * Math.min(S.w, S.h) * 0.42;
          n.x = S.w / 2 + Math.cos(ang) * rad; n.y = S.h / 2 + Math.sin(ang) * rad;
        });
      }
    };

    const step = (dt) => {
      const cx = S.w / 2; const cy = S.h / 2; const k = Math.min(S.w, S.h);
      for (let a = 0; a < nodes.length; a += 1) {
        const A = nodes[a];
        for (let b = a + 1; b < nodes.length; b += 1) {
          const B = nodes[b];
          let dx = A.x - B.x; let dy = A.y - B.y; let d2 = dx * dx + dy * dy;
          if (d2 < 0.01) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 0.5; }
          const f = Math.min(4, (k * 3.2) / d2);
          const d = Math.sqrt(d2);
          A.vx += (dx / d) * f; A.vy += (dy / d) * f; B.vx -= (dx / d) * f; B.vy -= (dy / d) * f;
        }
      }
      edges.forEach(([a, b]) => {
        const A = nodes[a]; const B = nodes[b];
        const dx = B.x - A.x; const dy = B.y - A.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - k * 0.11) * 0.015;
        A.vx += (dx / d) * f; A.vy += (dy / d) * f; B.vx -= (dx / d) * f; B.vy -= (dy / d) * f;
      });
      nodes.forEach((n, idx) => {
        n.vx += (cx - n.x) * 0.011; n.vy += (cy - n.y) * 0.011;
        // Dekat kursor titik ditenangkan (tidak lagi didorong menjauh) agar mudah ditunjuk & diklik;
        // titik yang sedang disorot diam di tempat.
        const calm = S.mx != null ? Math.max(0, 1 - ((n.x - S.mx) ** 2 + (n.y - S.my) ** 2) / 14000) : 0;
        if (calm === 0) { n.vx += Math.sin(S.t * 0.6 + idx) * 0.03; n.vy += Math.cos(S.t * 0.5 + idx * 1.3) * 0.03; } // napas halus
        if (idx === S.hover) { n.vx = 0; n.vy = 0; } else if (calm > 0) { n.vx *= 1 - 0.85 * calm; n.vy *= 1 - 0.85 * calm; }
        S.waves.forEach((w) => {
          const age = S.t - w.t0; const front = age * 420;
          const dx = n.x - w.x; const dy = n.y - w.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const band = Math.exp(-((d - front) ** 2) / 1800) * Math.exp(-age * 1.8);
          n.vx += (dx / d) * band * 9; n.vy += (dy / d) * band * 9;
        });
        n.vx *= 0.82; n.vy *= 0.82;
        n.x += n.vx * dt; n.y += n.vy * dt;
        n.x = Math.max(n.rad + 4, Math.min(S.w - n.rad - 4, n.x)); n.y = Math.max(n.rad + 4, Math.min(S.h - n.rad - 4, n.y));
      });
      S.waves = S.waves.filter((w) => S.t - w.t0 < 1.6);
      S.rings = S.rings.filter((r) => S.t - r.t0 < 0.9);
    };

    const draw = () => {
      const { w, h, dpr } = S;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const hv = S.hover; const near = hv >= 0 ? adj[hv] : null;
      edges.forEach(([a, b]) => {
        const lit = hv >= 0 && (a === hv || b === hv);
        ctx.strokeStyle = lit ? 'rgba(103,232,249,0.85)' : `rgba(148,163,184,${hv >= 0 ? 0.08 : 0.2})`;
        ctx.lineWidth = lit ? 1.4 : 1;
        ctx.beginPath(); ctx.moveTo(nodes[a].x, nodes[a].y); ctx.lineTo(nodes[b].x, nodes[b].y); ctx.stroke();
      });
      nodes.forEach((n, idx) => {
        const dim = hv >= 0 && idx !== hv && !near.has(idx);
        ctx.globalAlpha = dim ? 0.25 : 1;
        if (idx === hv) { ctx.fillStyle = 'rgba(103,232,249,0.18)'; ctx.beginPath(); ctx.arc(n.x, n.y, n.rad + 9, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = n.color; ctx.beginPath(); ctx.arc(n.x, n.y, n.rad, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(2,6,23,0.9)'; ctx.stroke();
      });
      ctx.globalAlpha = 1;
      S.rings.forEach((r) => {
        const age = (S.t - r.t0) / 0.9;
        ctx.strokeStyle = `rgba(103,232,249,${1 - age})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r + age * 36, 0, Math.PI * 2); ctx.stroke();
      });
      S.waves.forEach((wv) => {
        const age = S.t - wv.t0;
        ctx.strokeStyle = `rgba(148,163,184,${Math.max(0, 0.35 - age * 0.25)})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(wv.x, wv.y, age * 420, 0, Math.PI * 2); ctx.stroke();
      });
      // tooltip nama
      const tip = tipRef.current;
      if (tip) {
        if (hv >= 0) {
          const n = nodes[hv];
          tip.style.opacity = '1';
          tip.style.transform = `translate(${Math.min(w - 220, Math.max(8, n.x + 14))}px, ${Math.max(8, n.y - 22)}px)`;
          if (tip.dataset.idx !== String(hv)) {
            tip.dataset.idx = String(hv);
            tip.querySelector('[data-name]').textContent = n.r.name ?? '';
            tip.querySelector('[data-meta]').textContent = [(n.r.sdgFocus ?? []).map((s) => `SDG ${s}`).join(' · '), `${n.r.collaborations ?? 0} ⇄`].filter(Boolean).join('   ');
          }
        } else { tip.style.opacity = '0'; }
      }
    };

    const pick = (x, y) => {
      let best = -1; let bd = Infinity;
      nodes.forEach((n, idx) => { const d = Math.hypot(n.x - x, n.y - y); if (d < n.rad + 12 && d < bd) { bd = d; best = idx; } });
      return best;
    };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const onMove = (e) => { const [x, y] = pos(e); S.mx = x; S.my = y; S.hover = pick(x, y); cv.style.cursor = S.hover >= 0 ? 'pointer' : 'default'; if (still) draw(); };
    const onLeave = () => { S.mx = null; S.hover = -1; if (still) draw(); };
    const onClick = (e) => {
      const [x, y] = pos(e); const hit = pick(x, y);
      if (hit >= 0) { S.rings.push({ x: nodes[hit].x, y: nodes[hit].y, r: nodes[hit].rad, t0: S.t }); selectRef.current?.(nodes[hit].r); }
      else if (!still) S.waves.push({ x, y, t0: S.t });
    };
    cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerleave', onLeave); cv.addEventListener('click', onClick);

    resize();
    for (let i = 0; i < 220; i += 1) { S.t += 1 / 60; step(1); } // tata letak awal sudah tenang

    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(2, (now - last) / 16.7); last = now; S.t += dt / 60;
      step(dt); draw();
      if (S.visible) S.raf = requestAnimationFrame(loop);
    };
    const start = () => { cancelAnimationFrame(S.raf); last = performance.now(); S.raf = requestAnimationFrame(loop); };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); draw(); }) : null; ro?.observe(cv);
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([e]) => { S.visible = e.isIntersecting && !document.hidden; if (S.visible && !still) start(); else cancelAnimationFrame(S.raf); })
      : null;
    io?.observe(cv);
    const onVis = () => { S.visible = !document.hidden; if (S.visible && !still) start(); else cancelAnimationFrame(S.raf); };
    document.addEventListener('visibilitychange', onVis);
    if (still) draw(); else start();

    return () => {
      cancelAnimationFrame(S.raf); ro?.disconnect(); io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerleave', onLeave); cv.removeEventListener('click', onClick);
    };
  }, [researchers]);

  return (
    <div className={`relative ${className}`}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel} className="block h-full w-full" />
      <div ref={tipRef} aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 rounded-lg border border-white/10 bg-slate-950/95 px-3 py-2 opacity-0 shadow-xl transition-opacity duration-150">
        <p data-name className="text-[13px] font-semibold text-white" />
        <p data-meta className="font-mono text-[11px] text-cyan-300" />
      </div>
    </div>
  );
};

export default NetworkCanvas;

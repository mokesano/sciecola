import React, { useEffect, useRef } from 'react';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Orbit jurnal untuk hero halaman /journals.
 *
 *  - satu titik = satu jurnal; lingkar = tingkat (tier 0 paling dalam … 3, 4 = sabuk luar
 *    "tanpa tingkat"). Halaman menentukan arti tingkat: kuartil Scopus bila ada di data,
 *    selain itu kuartil jumlah artikel.
 *  - ukuran ∝ √jumlah artikel; warna = SDG dominan jurnal
 *  - tiap lingkar berputar pelan (lingkar dalam lebih cepat); sapuan radar redup terus beredar
 *  - kursor: titik di dekatnya membesar seperti lensa; titik yang disorot menyala, lingkarnya
 *    menyala dan berhenti berputar
 *  - klik titik → onSelect(jurnal); klik ruang kosong → sapuan radar cepat dari sudut klik
 *    yang menyalakan titik yang dilewatinya
 *
 * Berhenti menggambar saat tidak terlihat / tab tersembunyi; statis pada reduced motion.
 */

const RING = [0.3, 0.47, 0.64, 0.8, 0.95];
const SPEED = [0.075, 0.052, 0.036, 0.025, 0.014]; // rad/detik, bergantian arah
const TAU = Math.PI * 2;

const reduceMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Bilangan semu-acak stabil per indeks (tata letak sama di setiap render). */
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const wrap = (a) => ((a % TAU) + TAU) % TAU;

const JournalOrbit = ({ journals, ringLabels, onSelect, renderMeta, ariaLabel, className = '' }) => {
  const canvasRef = useRef(null);
  const tipRef = useRef(null);
  const selectRef = useRef(onSelect);
  const metaRef = useRef(renderMeta);
  selectRef.current = onSelect;
  metaRef.current = renderMeta;

  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return undefined;
    const ctx = cv.getContext('2d');
    const still = reduceMotion();

    const perRing = [0, 0, 0, 0, 0];
    journals.forEach((j) => { perRing[j.tier] += 1; });
    const seen = [0, 0, 0, 0, 0];
    const nodes = journals.map((j, i) => {
      const k = seen[j.tier]; seen[j.tier] += 1;
      return {
        j,
        ring: j.tier,
        base: (k / Math.max(1, perRing[j.tier])) * TAU + j.tier * 0.9 + (hash(i) - 0.5) * 0.35,
        dr: (hash(i + 99) - 0.5) * (j.tier === 4 ? 0.07 : 0.035),
        rad: Math.min(13, 2.6 + Math.sqrt(Math.max(0, j.articles ?? 0)) * 1.15),
        color: SDG_COLORS[j.sdg] ?? '#94a3b8',
        x: 0, y: 0, ang: 0, glow: 0, scale: 1,
      };
    });

    const S = {
      w: 0, h: 0, dpr: 1, cx: 0, cy: 0, R: 0,
      rot: [0, 0, 0, 0, 0], rate: [1, 1, 1, 1, 1],
      mx: null, my: null, hover: -1, sweeps: [], rings: [], t: 0, visible: true, raf: 0,
    };

    const resize = () => {
      const r = cv.getBoundingClientRect();
      S.dpr = Math.min(2, window.devicePixelRatio || 1); S.w = r.width; S.h = r.height;
      cv.width = Math.round(r.width * S.dpr); cv.height = Math.round(r.height * S.dpr);
      S.cx = S.w / 2; S.cy = S.h / 2; S.R = Math.min(S.w, S.h) * 0.47;
    };

    const place = () => {
      nodes.forEach((n) => {
        const dir = n.ring % 2 === 0 ? 1 : -1;
        n.ang = wrap(n.base + S.rot[n.ring] * dir);
        const rr = (RING[n.ring] + n.dr) * S.R;
        n.x = S.cx + Math.cos(n.ang) * rr; n.y = S.cy + Math.sin(n.ang) * rr;
      });
    };

    const step = (dt) => {
      const hvRing = S.hover >= 0 ? nodes[S.hover].ring : -1;
      for (let r = 0; r < 5; r += 1) {
        const target = r === hvRing ? 0 : 1;
        S.rate[r] += (target - S.rate[r]) * Math.min(1, dt * 6);
        S.rot[r] += SPEED[r] * S.rate[r] * dt;
      }
      place();
      const sweepNow = S.sweeps.map((s) => ({ a: wrap(s.a0 + (S.t - s.t0) * 4.2), life: 1 - (S.t - s.t0) / 1.6 }));
      const ambient = wrap(S.t * 0.55);
      nodes.forEach((n, idx) => {
        // lensa kursor
        let target = 1;
        if (S.mx != null) {
          const d = Math.hypot(n.x - S.mx, n.y - S.my);
          if (d < 90) target = 1 + (1 - d / 90) * 0.75;
        }
        if (idx === S.hover) target = 1.9;
        n.scale += (target - n.scale) * Math.min(1, dt * 10);
        // nyala dari sapuan: titik yang baru dilewati garis sapuan
        let g = 0;
        sweepNow.forEach((s) => { const behind = wrap(s.a - n.ang); if (behind < 0.5) g = Math.max(g, (1 - behind / 0.5) * s.life); });
        const amb = wrap(ambient - n.ang); if (amb < 0.25) g = Math.max(g, (1 - amb / 0.25) * 0.35);
        n.glow = Math.max(g, n.glow - dt * 1.5);
      });
      S.sweeps = S.sweeps.filter((s) => S.t - s.t0 < 1.6);
      S.rings = S.rings.filter((r) => S.t - r.t0 < 0.9);
    };

    const wedge = (a, len, alpha, rgb) => {
      const steps = 14;
      for (let i = 0; i < steps; i += 1) {
        const a1 = a - (i / steps) * len; const a2 = a - ((i + 1) / steps) * len;
        ctx.fillStyle = `rgba(${rgb},${alpha * (1 - i / steps)})`;
        ctx.beginPath(); ctx.moveTo(S.cx, S.cy); ctx.arc(S.cx, S.cy, S.R * 0.99, a2, a1); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = `rgba(${rgb},${Math.min(1, alpha * 2.4)})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(S.cx, S.cy); ctx.lineTo(S.cx + Math.cos(a) * S.R * 0.99, S.cy + Math.sin(a) * S.R * 0.99); ctx.stroke();
    };

    const draw = () => {
      const { w, h, dpr, cx, cy, R } = S;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const hvRing = S.hover >= 0 ? nodes[S.hover].ring : -1;

      // inti
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.2);
      core.addColorStop(0, 'rgba(34,211,238,0.35)'); core.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, R * 0.2, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(165,243,252,0.9)'; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, TAU); ctx.fill();

      // lingkar + tanda derajat
      RING.forEach((f, r) => {
        if (!perRing[r]) return;
        const lit = r === hvRing;
        ctx.setLineDash(r === 4 ? [2, 5] : []);
        ctx.strokeStyle = lit ? 'rgba(103,232,249,0.7)' : 'rgba(148,163,184,0.16)';
        ctx.lineWidth = lit ? 1.4 : 1;
        ctx.beginPath(); ctx.arc(cx, cy, f * R, 0, TAU); ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(148,163,184,0.22)';
      for (let i = 0; i < 72; i += 1) {
        const a = (i / 72) * TAU; const long = i % 6 === 0;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R * 0.995, cy + Math.sin(a) * R * 0.995);
        ctx.lineTo(cx + Math.cos(a) * R * (long ? 1.03 : 1.015), cy + Math.sin(a) * R * (long ? 1.03 : 1.015));
        ctx.stroke();
      }

      // sapuan radar: redup terus-menerus + sapuan klik
      if (!still) wedge(wrap(S.t * 0.55), 0.6, 0.05, '148,163,184');
      S.sweeps.forEach((s) => {
        const age = S.t - s.t0;
        wedge(wrap(s.a0 + age * 4.2), 0.9, 0.16 * (1 - age / 1.6), '34,211,238');
      });

      // titik jurnal
      nodes.forEach((n, idx) => {
        const dim = hvRing >= 0 && n.ring !== hvRing;
        ctx.globalAlpha = dim ? 0.3 : 1;
        const rad = n.rad * n.scale;
        if (n.glow > 0.02 || idx === S.hover) {
          const g = idx === S.hover ? 1 : n.glow;
          ctx.fillStyle = `rgba(103,232,249,${0.22 * g})`;
          ctx.beginPath(); ctx.arc(n.x, n.y, rad + 8 * g, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = n.color; ctx.beginPath(); ctx.arc(n.x, n.y, rad, 0, TAU); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = n.j.id ? 'rgba(2,6,23,0.9)' : 'rgba(148,163,184,0.7)';
        if (!n.j.id) ctx.setLineDash([2, 2]);
        ctx.stroke(); ctx.setLineDash([]);
      });
      ctx.globalAlpha = 1;

      // label lingkar (di kanan atas lingkar)
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'middle';
      RING.forEach((f, r) => {
        if (!perRing[r] || !ringLabels?.[r]) return;
        const a = -Math.PI / 2 + 0.42;
        const x = cx + Math.cos(a) * f * R + 6; const y = cy + Math.sin(a) * f * R;
        const text = `${ringLabels[r]} · ${perRing[r]}`;
        const tw = ctx.measureText(text).width;
        ctx.fillStyle = 'rgba(2,6,23,0.75)'; ctx.fillRect(x - 3, y - 8, tw + 6, 16);
        ctx.fillStyle = r === hvRing ? 'rgba(165,243,252,1)' : 'rgba(148,163,184,0.85)';
        ctx.fillText(text, x, y);
      });

      S.rings.forEach((r) => {
        const age = (S.t - r.t0) / 0.9;
        ctx.strokeStyle = `rgba(103,232,249,${1 - age})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r + age * 34, 0, TAU); ctx.stroke();
      });

      // garis bidik ke titik yang disorot
      if (S.hover >= 0) {
        const n = nodes[S.hover];
        ctx.strokeStyle = 'rgba(103,232,249,0.35)'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(n.x, n.y); ctx.stroke(); ctx.setLineDash([]);
      }

      const tip = tipRef.current;
      if (tip) {
        if (S.hover >= 0) {
          const n = nodes[S.hover];
          tip.style.opacity = '1';
          tip.style.transform = `translate(${Math.min(w - 250, Math.max(8, n.x + 16))}px, ${Math.max(8, Math.min(h - 70, n.y - 24))}px)`;
          if (tip.dataset.idx !== String(S.hover)) {
            tip.dataset.idx = String(S.hover);
            tip.querySelector('[data-name]').textContent = n.j.name ?? '';
            tip.querySelector('[data-meta]').textContent = metaRef.current?.(n.j) ?? '';
          }
        } else { tip.style.opacity = '0'; }
      }
    };

    const pick = (x, y) => {
      let best = -1; let bd = Infinity;
      nodes.forEach((n, idx) => { const d = Math.hypot(n.x - x, n.y - y); if (d < n.rad * n.scale + 7 && d < bd) { bd = d; best = idx; } });
      return best;
    };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const onMove = (e) => {
      const [x, y] = pos(e); S.mx = x; S.my = y; S.hover = pick(x, y);
      cv.style.cursor = S.hover >= 0 && nodes[S.hover].j.id ? 'pointer' : 'crosshair';
      if (still) draw();
    };
    const onLeave = () => { S.mx = null; S.hover = -1; if (still) draw(); };
    const onClick = (e) => {
      const [x, y] = pos(e); const hit = pick(x, y);
      if (hit >= 0) {
        const n = nodes[hit];
        S.rings.push({ x: n.x, y: n.y, r: n.rad * n.scale, t0: S.t });
        selectRef.current?.(n.j);
      } else if (!still) {
        S.sweeps.push({ a0: Math.atan2(y - S.cy, x - S.cx), t0: S.t });
      }
    };
    cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerleave', onLeave); cv.addEventListener('click', onClick);

    resize(); place();
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; S.t += dt;
      step(dt); draw();
      if (S.visible) S.raf = requestAnimationFrame(loop);
    };
    const start = () => { cancelAnimationFrame(S.raf); last = performance.now(); S.raf = requestAnimationFrame(loop); };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); place(); draw(); }) : null; ro?.observe(cv);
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
  }, [journals, ringLabels]);

  return (
    <div className={`relative ${className}`}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel} className="block h-full w-full" />
      <div ref={tipRef} aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 max-w-[240px] rounded-lg border border-white/10 bg-slate-950/95 px-3 py-2 opacity-0 shadow-xl transition-opacity duration-150">
        <p data-name className="text-[13px] font-semibold leading-snug text-white" />
        <p data-meta className="mt-0.5 font-mono text-[11px] text-cyan-300" />
      </div>
    </div>
  );
};

export default JournalOrbit;
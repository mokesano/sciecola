import React, { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Perangkat visualisasi data (React + Tailwind, tanpa library grafik).
 *
 *  - StackedColumns : deret waktu dua bagian dari satu total, mode Persentase / Total.
 *                     Kolom luar = total (transisi tinggi 600 ms), batang dalam = bagian
 *                     utama (transisi skala 900 ms, jeda 250 ms) — seperti grafik
 *                     Agents/Humans di mintlify.com/data.
 *  - Waffle         : pangsa dari keseluruhan, 100 kotak (1 kotak = 1%).
 *  - Lollipop       : perbandingan antarkategori: lintasan + penanda nilai.
 *  - SignalField    : kanvas garis sinyal untuk hero; bergerak halus, menggunung di
 *                     dekat kursor, dan melonjak membentuk gelombang saat diklik.
 *
 * Semua animasi berhenti pada prefers-reduced-motion dan menunggu sampai terlihat.
 */

const EASE = 'cubic-bezier(0.19, 1, 0.22, 1)';

export const reduceMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * true setelah elemen pertama kali masuk layar.
 * threshold 0 + margin bawah: elemen yang jauh lebih tinggi dari layar (mis. direktori
 * 50 kartu) tetap terpicu. Dengan threshold persentase (mis. 0.2), elemen setinggi itu
 * tidak pernah mencapai 20% terlihat sehingga animasinya tertahan selamanya.
 */
export const useInView = (rootMargin = '0px 0px -12% 0px') => {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0, rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);
  return [ref, seen];
};

/** Jeda animasi CSS (kelas viz-* di styles/animations.css) sebagai custom property. */
export const at = (ms, dur) => ({ '--viz-at': `${Math.round(ms)}ms`, ...(dur ? { '--viz-dur': `${dur}ms` } : {}) });

/** Wadah yang menahan animasi viz-* di dalamnya sampai terlihat. */
export const Reveal = ({ as: Tag = 'div', children, ...rest }) => {
  const [ref, seen] = useInView();
  return <Tag ref={ref} data-viz-hold={seen ? undefined : true} {...rest}>{children}</Tag>;
};

/** Angka yang berjalan naik sampai nilainya (≈0,9 dtk), lalu diam. */
export const CountUp = ({ value, format = (n) => String(n), duration = 900 }) => {
  const [shown, setShown] = useState(() => (reduceMotion() ? value : 0));
  useEffect(() => {
    if (typeof value !== 'number' || reduceMotion()) { setShown(value); return undefined; }
    let raf; const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 4))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{typeof shown === 'number' ? format(shown) : shown}</>;
};

/** Pilihan mode berbentuk tombol radio (mis. Persentase / Total). */
export const Segmented = ({ options, value, onChange, label }) => (
  <div role="radiogroup" aria-label={label} className="inline-flex max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-white p-0.5">
    {options.map((o) => (
      <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
        className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-[14px] font-medium transition-colors ${
          value === o.value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
        {o.label}
      </button>
    ))}
  </div>
);

/** Tooltip gelap dengan panah, diletakkan relatif terhadap wadahnya. */
const Tip = ({ x, y, side = 'top', children }) => (
  <div className="pointer-events-none absolute z-20 w-max max-w-[260px] rounded-xl border border-white/10 bg-slate-950/95 px-3.5 py-2.5 text-[13px] text-slate-200 shadow-xl shadow-black/30 backdrop-blur"
    style={{ left: x, top: y, transform: side === 'top' ? 'translate(-50%, calc(-100% - 10px))' : 'translate(12px, -50%)' }}>
    {children}
  </div>
);

/* ─── StackedColumns ─────────────────────────────────────────────────────── */

/**
 * cols: [{ key, label, a, b, partial? }]  a = bagian utama, b = sisanya (total = a + b)
 * mode: 'pct' | 'total'
 * colors: { a, track }  ·  renderTip(col) → isi tooltip
 */
export const StackedColumns = ({ cols, mode, height = 320, colors = { a: '#06b6d4', track: '#e2e8f0' }, renderTip, hatchLabel }) => {
  const [ref, seen] = useInView();
  const [focus, setFocus] = useState(null);
  const maxTotal = Math.max(1, ...cols.map((c) => (c.a || 0) + (c.b || 0)));
  const animate = !reduceMotion();

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setFocus(null)}>
      <div className="grid items-end gap-1.5 sm:gap-4" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
        {cols.map((c, i) => {
          const total = (c.a || 0) + (c.b || 0);
          const trackH = mode === 'pct' ? (total > 0 ? 100 : 0) : (total / maxTotal) * 100;
          const share = total > 0 ? (c.a / total) * 100 : 0;
          const dim = focus != null && focus !== c.key;
          return (
            <div key={c.key} className="relative w-full cursor-default" style={{ height }}
              onMouseEnter={() => setFocus(c.key)} onFocus={() => setFocus(c.key)} onBlur={() => setFocus(null)} tabIndex={0}
              aria-label={`${c.label}`}>
              <div className="absolute inset-x-0 bottom-0 overflow-hidden rounded-t-[3px]"
                style={{
                  height: `${seen ? trackH : 0}%`, backgroundColor: colors.track,
                  transition: animate ? `height 600ms ${EASE} ${i * 45}ms, opacity 200ms` : 'none',
                  opacity: dim ? 0.35 : 1,
                  backgroundImage: c.partial ? 'repeating-linear-gradient(135deg, rgba(100,116,139,.35) 0 1px, transparent 1px 7px)' : undefined,
                }}>
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 origin-bottom"
                  style={{
                    height: `${share}%`, minHeight: c.a > 0 ? 3 : 0, backgroundColor: colors.a,
                    transform: `scaleY(${seen ? 1 : 0})`,
                    transition: animate ? `transform 900ms ${EASE} ${250 + i * 45}ms, height 900ms ${EASE} 120ms` : 'none',
                  }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 h-px w-full bg-slate-200" />
      <div className="mt-2 grid gap-1.5 sm:gap-4" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
        {cols.map((c) => (
          <span key={c.key} className={`text-center font-mono text-[11px] uppercase tracking-[0.06em] transition-colors ${
            focus === c.key ? 'text-slate-900' : 'text-slate-500'}`}>
            {c.label}{c.partial ? '*' : ''}
          </span>
        ))}
      </div>
      {cols.some((c) => c.partial) && hatchLabel && (
        <p className="mt-3 font-mono text-[11px] text-slate-400">* {hatchLabel}</p>
      )}

      {focus != null && renderTip && (() => {
        const i = cols.findIndex((c) => c.key === focus);
        const c = cols[i];
        const total = (c.a || 0) + (c.b || 0);
        const trackH = mode === 'pct' ? 100 : (total / maxTotal) * 100;
        const x = `${((i + 0.5) / cols.length) * 100}%`;
        const y = height * (1 - trackH / 100) + Math.min(40, height * trackH / 200);
        return <Tip x={x} y={Math.max(0, y)}>{renderTip(c)}</Tip>;
      })()}
    </div>
  );
};

/* ─── Waffle ─────────────────────────────────────────────────────────────── */

/** Bagi `cells` kotak ke tiap item menurut proporsinya (sisa terbesar), total pas = cells. */
const allocate = (items, cells) => {
  const sum = items.reduce((a, b) => a + (b.value || 0), 0);
  if (sum <= 0) return items.map(() => 0);
  const raw = items.map((it) => (it.value / sum) * cells);
  const base = raw.map(Math.floor);
  let left = cells - base.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { base[i] += 1; left -= 1; } });
  return base;
};

/**
 * items: [{ key, label, value, color }] — urut dari terbesar.
 * renderTip(item, share) → isi tooltip. Legenda di sampingnya ikut menyorot.
 */
export const Waffle = ({ items, renderTip, formatValue = String, cols = 10, rows = 10 }) => {
  const [ref, seen] = useInView();
  const [focus, setFocus] = useState(null);
  const [tip, setTip] = useState(null);
  const cells = cols * rows;
  const counts = allocate(items, cells);
  const sum = items.reduce((a, b) => a + (b.value || 0), 0);
  const owner = [];
  counts.forEach((n, i) => { for (let k = 0; k < n; k += 1) owner.push(i); });
  const animate = !reduceMotion();

  return (
    <div ref={ref} className="grid items-start gap-8 md:grid-cols-[360px_1fr]" onMouseLeave={() => { setFocus(null); setTip(null); }}>
      <div className="relative w-full max-w-[360px]">
        <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cells }, (_, idx) => {
            const oi = owner[idx];
            const it = items[oi];
            const dim = focus != null && focus !== oi;
            return (
              <div key={idx} className="aspect-square rounded-[3px]"
                onMouseEnter={(e) => {
                  if (it == null) return;
                  setFocus(oi);
                  const box = e.currentTarget.parentElement.getBoundingClientRect();
                  const r = e.currentTarget.getBoundingClientRect();
                  setTip({ x: r.left - box.left + r.width / 2, y: r.top - box.top });
                }}
                style={{
                  backgroundColor: it ? it.color : '#f1f5f9',
                  opacity: seen ? (dim ? 0.18 : 1) : 0,
                  transform: seen ? 'scale(1)' : 'scale(.4)',
                  transition: animate
                    ? `opacity 400ms ${EASE} ${seen && focus == null ? idx * 7 : 0}ms, transform 500ms ${EASE} ${idx * 7}ms`
                    : 'none',
                }} />
            );
          })}
        </div>
        {focus != null && tip && renderTip && (
          <Tip x={tip.x} y={tip.y}>{renderTip(items[focus], sum ? items[focus].value / sum : 0)}</Tip>
        )}
      </div>

      <ul className="space-y-1">
        {items.map((it, i) => (
          <li key={it.key}>
            <button type="button" onMouseEnter={() => { setFocus(i); setTip(null); }} onFocus={() => setFocus(i)} onBlur={() => setFocus(null)}
              className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-opacity ${
                focus != null && focus !== i ? 'opacity-40' : ''} hover:bg-slate-50`}>
              <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ backgroundColor: it.color }} />
              <span className="min-w-0 flex-1 truncate text-[14px] text-slate-700">{it.label}</span>
              <span className="font-mono text-[12px] text-slate-500">
                <span className="font-semibold text-slate-900">{formatValue(it.value)}</span>
                {' · '}{sum ? Math.round((it.value / sum) * 1000) / 10 : 0}%
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/* ─── Lollipop ───────────────────────────────────────────────────────────── */

/**
 * rows: [{ key, label, sub?, value, display?, color? }]   max: nilai skala penuh
 * color per baris (opsional) menimpa `color` bawaan, mis. warna resmi SDG.
 * label & sub boleh berupa elemen React (mis. <Link>).
 */
export const Lollipop = ({ rows, max, color = '#06b6d4', renderTip }) => {
  const [ref, seen] = useInView();
  const [focus, setFocus] = useState(null);
  const animate = !reduceMotion();
  const top = Math.max(1e-9, max ?? Math.max(...rows.map((r) => r.value || 0)));
  return (
    <ol ref={ref} className="space-y-5" onMouseLeave={() => setFocus(null)}>
      {rows.map((r, i) => {
        const pct = Math.max(0, Math.min(100, ((r.value || 0) / top) * 100));
        const dim = focus != null && focus !== r.key;
        const c = r.color ?? color;
        return (
          <li key={r.key} className="relative transition-opacity duration-200" style={{ opacity: dim ? 0.35 : 1 }}
            onMouseEnter={() => setFocus(r.key)}>
            <div className="flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold text-slate-900">{r.label}</div>
                {r.sub && <div className="truncate text-[13px] text-slate-500">{r.sub}</div>}
              </div>
            </div>
            <div className="relative mt-3 h-4">
              <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-slate-100" />
              <div className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 origin-left rounded-full"
                style={{ width: `${pct}%`, backgroundColor: c, opacity: 0.55,
                  transform: `scaleX(${seen ? 1 : 0})`, transition: animate ? `transform 900ms ${EASE} ${150 + i * 80}ms` : 'none' }} />
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${seen ? pct : 0}%`, transition: animate ? `left 900ms ${EASE} ${150 + i * 80}ms` : 'none' }}>
                <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] font-semibold text-slate-700">
                  {r.display ?? r.value}
                </span>
                <span className={`block h-3 w-3 rounded-[2px] ring-2 ring-white transition-transform ${focus === r.key ? 'scale-125' : ''}`}
                  style={{ backgroundColor: c }} />
              </div>
            </div>
            {focus === r.key && renderTip && (
              <Tip x={`${Math.min(85, Math.max(15, pct))}%`} y={20}>{renderTip(r)}</Tip>
            )}
          </li>
        );
      })}
    </ol>
  );
};

/* ─── SignalField ────────────────────────────────────────────────────────── */

/**
 * Kanvas garis sinyal (dekoratif) untuk hero data. Pointer didengarkan pada elemen
 * `hostRef` (mis. <section> hero) karena kanvasnya sendiri pointer-events-none.
 *  - diam: garis berubah tinggi perlahan (noise halus)
 *  - kursor: garis di sekitarnya menggunung dan menyala cyan
 *  - klik: lonjakan di titik klik yang merambat ke kiri-kanan lalu meredam
 * Berhenti menggambar saat tidak terlihat / tab disembunyikan; statis pada reduced motion.
 */
export const SignalField = ({ hostRef, className = '', gap = 7, color = '148,163,184', accent = '34,211,238' }) => {
  const canvasRef = useRef(null);
  const state = useRef({ w: 0, h: 0, dpr: 1, seeds: [], mx: null, hover: 0, pulses: [], visible: true, raf: 0 });

  const resize = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const s = state.current;
    const r = cv.getBoundingClientRect();
    s.dpr = Math.min(2, window.devicePixelRatio || 1);
    s.w = r.width; s.h = r.height;
    cv.width = Math.round(r.width * s.dpr); cv.height = Math.round(r.height * s.dpr);
    const n = Math.ceil(r.width / gap) + 1;
    if (s.seeds.length !== n) s.seeds = Array.from({ length: n }, () => [Math.random() * 10, 0.3 + Math.random() * 0.7]);
  }, [gap]);

  useEffect(() => {
    const cv = canvasRef.current; const host = hostRef?.current || cv?.parentElement;
    if (!cv || !host) return undefined;
    const s = state.current; const ctx = cv.getContext('2d');
    const still = reduceMotion();
    resize();

    const draw = (t) => {
      const { w, h, dpr } = s;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      s.hover += ((s.mx != null ? 1 : 0) - s.hover) * 0.08;
      s.pulses = s.pulses.filter((p) => t - p.t0 < 1600);
      const time = t / 1000;
      for (let i = 0; i < s.seeds.length; i += 1) {
        const x = i * gap + 0.5;
        const [ph, amp] = s.seeds[i];
        // noise halus: dua gelombang sinus dengan fase acak per garis
        let v = still ? amp * 0.5 : (0.5 + 0.5 * Math.sin(time * 0.9 + ph)) * (0.55 + 0.45 * Math.sin(time * 0.37 + ph * 1.7)) * amp;
        let glow = 0;
        if (s.mx != null || s.hover > 0.01) {
          const d = (x - (s.mx ?? x)) / 70;
          const bump = Math.exp(-d * d) * s.hover;
          v += bump * 1.6; glow = Math.max(glow, bump);
        }
        for (const p of s.pulses) {
          const age = (t - p.t0) / 1000;
          const front = Math.abs(x - p.x) - age * 520;            // gelombang merambat ±520 px/dtk
          const ring = Math.exp(-(front * front) / 900) * Math.exp(-age * 2.2);
          const core = Math.exp(-((x - p.x) ** 2) / 600) * Math.exp(-age * 3);
          const k = ring * 1.8 + core * 3;
          v += k; glow = Math.max(glow, Math.min(1, k));
        }
        const lh = Math.min(h - 2, 4 + v * h * 0.32);
        ctx.strokeStyle = glow > 0.05
          ? `rgba(${accent},${0.35 + glow * 0.6})`
          : `rgba(${color},${0.22 + amp * 0.18})`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x, h - lh); ctx.stroke();
      }
      ctx.fillStyle = `rgba(${color},0.25)`; ctx.fillRect(0, h - 1, w, 1);
    };

    const loop = (t) => { draw(t); if (s.visible && !still) s.raf = requestAnimationFrame(loop); };
    const start = () => { cancelAnimationFrame(s.raf); s.raf = requestAnimationFrame(loop); };

    const rel = (e) => { const r = cv.getBoundingClientRect(); return e.clientX - r.left; };
    const onMove = (e) => { s.mx = rel(e); };
    const onLeave = () => { s.mx = null; };
    const onDown = (e) => { if (still) return; s.pulses.push({ x: rel(e), t0: performance.now() }); if (s.pulses.length > 6) s.pulses.shift(); };
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    host.addEventListener('pointerdown', onDown);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); if (still) draw(0); }) : null;
    ro?.observe(cv);
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([e]) => { s.visible = e.isIntersecting && !document.hidden; if (s.visible) start(); else cancelAnimationFrame(s.raf); })
      : null;
    io?.observe(cv);
    const onVis = () => { s.visible = !document.hidden; if (s.visible) start(); else cancelAnimationFrame(s.raf); };
    document.addEventListener('visibilitychange', onVis);
    if (still) draw(0); else start();

    return () => {
      cancelAnimationFrame(s.raf);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointerdown', onDown);
      ro?.disconnect(); io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [hostRef, resize, gap, color, accent]);

  return <canvas ref={canvasRef} aria-hidden="true" className={`pointer-events-none block h-full w-full ${className}`} />;
};

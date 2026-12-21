import React, { useEffect, useId, useRef, useState } from 'react';

/*
 * Perangkat grafik ringan untuk halaman data. Animasi memakai kelas viz-* dari
 * styles/animations.css (CSS murni, tanpa library grafik): tiap elemen membawa jeda
 * --viz-at sendiri sehingga grafik tumbuh bergiliran, dan seluruhnya dijeda sampai
 * wadahnya terlihat di layar.
 */

const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Tahan animasi sampai wadah masuk layar (sekali saja).
 *   const [ref, hold] = useReveal();
 *   <div ref={ref} data-viz-hold={hold || undefined}>…</div>
 */
export const useReveal = (threshold = 0.2) => {
  const ref = useRef(null);
  const [hold, setHold] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setHold(false); return undefined; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setHold(false); io.disconnect(); }
    }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, hold];
};

/** Wadah yang menahan animasi viz-* di dalamnya sampai terlihat di layar. */
export const Reveal = ({ as: Tag = 'div', children, ...rest }) => {
  const [ref, hold] = useReveal();
  return <Tag ref={ref} data-viz-hold={hold || undefined} {...rest}>{children}</Tag>;
};

/** Jeda animasi sebagai custom property. */
export const at = (ms, dur) => ({ '--viz-at': `${Math.round(ms)}ms`, ...(dur ? { '--viz-dur': `${dur}ms` } : {}) });

/** Angka yang berjalan dari 0 ke nilainya (≈0,9 dtk), lalu diam. */
export const CountUp = ({ value, format = (n) => String(n), duration = 900 }) => {
  const [shown, setShown] = useState(reduceMotion() ? value : 0);
  useEffect(() => {
    if (typeof value !== 'number' || reduceMotion()) { setShown(value); return undefined; }
    let raf; const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      setShown(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{typeof shown === 'number' ? format(shown) : shown}</>;
};

/** Lebar wadah dalam piksel (ikut berubah saat layar diubah). */
const useWidth = () => {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
};

/**
 * Matriks titik per kolom (gaya Mintlify): satu kolom per periode, satu titik per baris.
 * Satuan selalu bilangan bulat: bila nilai terbesar ≤ 20, 1 titik = 1 buah; di atas itu
 * satuannya dibulatkan ke atas agar paling banyak ±16 baris. Lingkaran di bawah tiap
 * kolom: ukurannya mengikuti nilai kedua (mis. rata-rata sitasi).
 *
 * cols: [{ key, label, value, valueLabel?, sub?, partial? }]
 * renderTip(col) → isi tooltip; unitLabel(unit) → teks legenda satuan
 */
export const DotColumns = ({ cols, renderTip, subTitle, unitLabel, partialLabel }) => {
  const [revealRef, hold] = useReveal();
  const [boxRef, width] = useWidth();
  const [focus, setFocus] = useState(null);
  const hatchId = `vh${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const max = Math.max(1, ...cols.map((c) => c.value || 0));
  const unit = max <= 20 ? 1 : Math.ceil(max / 16);
  const rows = Math.max(1, Math.ceil(max / unit));
  const n = Math.max(1, cols.length);
  const pitch = Math.min(width / n, 96);                           // lebar satu kolom (dibatasi agar matriks rapat)
  const offset = (width - pitch * n) / 2;                          // kumpulan kolom di tengah
  const d = Math.max(8, Math.min(18, pitch * 0.5, 260 / rows / 1.3)); // diameter titik
  const step = d * 1.3;                                            // jarak antarbaris
  const chartH = rows * step;
  const subMax = Math.max(1e-9, ...cols.map((c) => c.sub || 0));
  const H = chartH + 82;

  return (
    <div ref={revealRef} data-viz-hold={hold || undefined} data-viz-focus={focus != null || undefined} className="relative">
      <div ref={boxRef} className="w-full">
        {width > 0 && (
          <svg width={width} height={H} className="block" role="img" aria-label={subTitle}>
            <defs>
              <pattern id={hatchId} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="4" height="4" fill="#cffafe" />
                <line x1="0" y1="0" x2="0" y2="4" stroke="#06b6d4" strokeWidth="2" />
              </pattern>
            </defs>
            {cols.map((c, ci) => {
              const filled = c.value > 0 ? Math.max(1, Math.round(c.value / unit)) : 0;
              const cx = offset + pitch * ci + pitch / 2;
              const on = focus === c.key;
              return (
                <g key={c.key} className="viz-dim" data-viz-on={on || undefined} tabIndex={0} style={{ outline: 'none' }}
                  onMouseEnter={() => setFocus(c.key)} onMouseLeave={() => setFocus(null)}
                  onFocus={() => setFocus(c.key)} onBlur={() => setFocus(null)}>
                  <rect x={cx - Math.min(pitch, 64) / 2 + 2} y={0} width={Math.min(pitch, 64) - 4} height={H} rx="10"
                    fill={on ? '#f1f5f9' : 'transparent'} />
                  {Array.from({ length: rows }, (_, r) => {
                    const cy = chartH - r * step - step / 2 + 4;
                    return r < filled ? (
                      <circle key={r} cx={cx} cy={cy} r={d / 2} className="viz-pop"
                        fill={c.partial ? `url(#${hatchId})` : '#06b6d4'}
                        style={at(ci * 90 + r * 45, 450)} />
                    ) : (
                      <circle key={r} cx={cx} cy={cy} r={d / 2} fill="#f1f5f9" className="viz-fade" style={at(ci * 40, 300)} />
                    );
                  })}
                  <text x={cx} y={chartH + 26} textAnchor="middle" className="fill-slate-900 font-mono" fontSize="13" fontWeight="600">
                    {c.valueLabel ?? c.value}
                  </text>
                  <text x={cx} y={chartH + 42} textAnchor="middle" className="fill-slate-500 font-mono" fontSize="11">{c.label}</text>
                  {c.sub != null && (
                    <circle cx={cx} cy={chartH + 64} r={3 + 8 * Math.sqrt(c.sub / subMax)} fill="#6366f1" fillOpacity=".85"
                      className="viz-pop" style={at(600 + ci * 90, 500)} />
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {focus != null && renderTip && width > 0 && (() => {
        const ci = cols.findIndex((c) => c.key === focus);
        const left = Math.min(width - 90, Math.max(90, offset + pitch * ci + pitch / 2));
        return (
          <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-[12px] text-white shadow-lg"
            style={{ left }}>
            {renderTip(cols[ci])}
          </div>
        );
      })()}

      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 font-mono text-[11px] text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-cyan-500" /> {unitLabel(unit)}</span>
        {subTitle && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> {subTitle}</span>}
        {cols.some((c) => c.partial) && (
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[repeating-linear-gradient(45deg,#06b6d4_0_2px,#cffafe_2px_4px)]" /> {partialLabel}
          </span>
        )}
      </div>
    </div>
  );
};

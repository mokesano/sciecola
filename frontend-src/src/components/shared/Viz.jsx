import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, PolarAngleAxis,
  RadialBar, RadialBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

/*
 * Perangkat visualisasi data. Semua grafik memakai Recharts (library grafik React yang sudah
 * menjadi dependensi proyek); bagian lain adalah utilitas tampilan.
 *
 *  Grafik (Recharts):
 *  - StackedColumns : deret waktu dua bagian dari satu total, mode Persentase / Total (BarChart bertumpuk).
 *  - Donut          : pangsa dari keseluruhan (PieChart berlubang) + legenda.
 *  - Lollipop       : perbandingan antarkategori (BarChart horizontal berbentuk lollipop).
 *  - Columns        : kolom sederhana per kategori/tahun (BarChart).
 *  - HBars          : batang horizontal berlabel (BarChart layout vertical).
 *  - Sparkline      : garis tren kecil (AreaChart).
 *  - Gauge          : cincin nilai (RadialBarChart).
 *  - ChartTip       : tooltip gelap seragam untuk grafik Recharts di halaman.
 *
 *  Utilitas: useInView, Reveal, CountUp, Segmented, SignalField (kanvas dekoratif hero).
 * Animasi berhenti pada prefers-reduced-motion.
 */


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

/* ─── Grafik (Recharts) ──────────────────────────────────────────────────── */

const TIP_BOX = 'w-max max-w-[260px] rounded-xl border border-white/10 bg-slate-950/95 px-3.5 py-2.5 text-[13px] text-slate-200 shadow-xl shadow-black/30';
const AXIS_TICK = { fontSize: 11, fill: '#64748b', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' };

/** Isi tooltip Recharts dari fungsi render(payload baris). */
const tipContent = (render) => ({ active, payload }) => (active && payload?.length && render
  ? <div className={TIP_BOX}>{render(payload[0].payload, payload)}</div> : null);

/** Tooltip gelap seragam untuk semua grafik Recharts di aplikasi. render(row, payload) → isi. */
export const ChartTip = (render) => <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={tipContent(render)} wrapperStyle={{ outline: 'none', zIndex: 30 }} />;

/* ─── StackedColumns ─────────────────────────────────────────────────────── */

/**
 * Deret waktu dua bagian dari satu total (Recharts BarChart bertumpuk).
 * cols: [{ key, label, a, b, partial? }]  a = bagian utama, b = sisanya (total = a + b)
 * mode: 'pct' (stackOffset expand) | 'total'
 * colors: { a, track }  ·  renderTip(col) → isi tooltip  ·  partial = kolom tahun berjalan (diarsir)
 */
export const StackedColumns = ({ cols = [], mode, height = 320, colors = { a: '#06b6d4', track: '#e2e8f0' }, renderTip, hatchLabel }) => {
  const id = useId().replace(/:/g, '');
  const data = cols.map((c) => ({ ...c, a: c.a || 0, b: c.b || 0, tick: `${c.label}${c.partial ? '*' : ''}` }));
  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} stackOffset={mode === 'pct' ? 'expand' : 'none'} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barCategoryGap="18%">
          <defs>
            <pattern id={`hatch-${id}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill={colors.track} />
              <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(100,116,139,.45)" strokeWidth="1.5" />
            </pattern>
          </defs>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="tick" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} interval="preserveStartEnd" />
          <YAxis hide domain={mode === 'pct' ? [0, 1] : [0, 'auto']} />
          {ChartTip(renderTip)}
          <Bar dataKey="a" stackId="s" fill={colors.a} isAnimationActive={!reduceMotion()} />
          <Bar dataKey="b" stackId="s" fill={colors.track} radius={[3, 3, 0, 0]} isAnimationActive={!reduceMotion()}>
            {data.map((c) => <Cell key={c.key} fill={c.partial ? `url(#hatch-${id})` : colors.track} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      {cols.some((c) => c.partial) && hatchLabel && <p className="mt-2 font-mono text-[11px] text-slate-400">* {hatchLabel}</p>}
    </div>
  );
};

/* ─── Donut ──────────────────────────────────────────────────────────────── */

/**
 * Pangsa dari keseluruhan (Recharts PieChart berlubang) + legenda yang ikut menyorot.
 * items: [{ key, label, value, color }] — urut dari terbesar.  renderTip(item, share) → isi tooltip.
 */
export const Donut = ({ items = [], renderTip, formatValue = String, size = 260 }) => {
  const [focus, setFocus] = useState(null);
  const sum = items.reduce((a, b) => a + (b.value || 0), 0);
  return (
    <div className="grid items-center gap-8 md:grid-cols-2" onMouseLeave={() => setFocus(null)}>
      <div className="mx-auto w-full" style={{ maxWidth: size, height: size }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={items} dataKey="value" nameKey="label" innerRadius="58%" outerRadius="96%" paddingAngle={1} stroke="#fff" strokeWidth={2}
              isAnimationActive={!reduceMotion()} onMouseEnter={(_, i) => setFocus(i)}>
              {items.map((it, i) => <Cell key={it.key} fill={it.color} fillOpacity={focus === null || focus === i ? 1 : 0.25} />)}
            </Pie>
            <Tooltip wrapperStyle={{ outline: 'none', zIndex: 30 }} content={tipContent((it) => (renderTip ? renderTip(it, sum ? it.value / sum : 0) : it.label))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1">
        {items.map((it, i) => (
          <li key={it.key}>
            <button type="button" onMouseEnter={() => setFocus(i)} onFocus={() => setFocus(i)} onBlur={() => setFocus(null)}
              className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-opacity ${focus != null && focus !== i ? 'opacity-40' : ''} hover:bg-slate-50`}>
              <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ backgroundColor: it.color }} />
              <span className="min-w-0 flex-1 truncate text-[14px] text-slate-700">{it.label}</span>
              <span className="font-mono text-[12px] text-slate-500">
                <span className="font-semibold text-slate-900">{formatValue(it.value)}</span>{' · '}{sum ? Math.round((it.value / sum) * 1000) / 10 : 0}%
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/* ─── Lollipop ───────────────────────────────────────────────────────────── */

const LOLLI_ROW = 52;

/** Bentuk batang lollipop: lintasan tipis + penanda persegi di ujung nilai. */
const LolliShape = ({ x, y, width, height, payload, background, focus }) => {
  const cy = y + height / 2;
  const c = payload.fill;
  const on = focus === payload.key;
  return (
    <g>
      {background && <line x1={background.x} x2={background.x + background.width} y1={cy} y2={cy} stroke="#f1f5f9" strokeWidth={3} strokeLinecap="round" />}
      <line x1={x} x2={x + Math.max(0, width)} y1={cy} y2={cy} stroke={c} strokeOpacity={0.55} strokeWidth={3} strokeLinecap="round" />
      <rect x={x + Math.max(0, width) - (on ? 7.5 : 6)} y={cy - (on ? 7.5 : 6)} width={on ? 15 : 12} height={on ? 15 : 12} rx={2} fill={c} stroke="#fff" strokeWidth={2} />
    </g>
  );
};

/**
 * Perbandingan antarkategori (Recharts BarChart horizontal dengan bentuk lollipop).
 * rows: [{ key, label, sub?, value, display?, color? }]   max: nilai skala penuh
 * Label & sub (boleh elemen React, mis. <Link>) ada di kolom HTML yang sejajar dengan baris grafik.
 */
export const Lollipop = ({ rows = [], max, color = '#06b6d4', renderTip }) => {
  const [focus, setFocus] = useState(null);
  const top = Math.max(1e-9, max ?? Math.max(...rows.map((r) => r.value || 0)));
  const data = rows.map((r) => ({ ...r, value: Math.max(0, Math.min(top, r.value || 0)), raw: r.value, fill: r.color ?? color }));
  return (
    <div className="grid items-start gap-4" style={{ gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.1fr)' }} onMouseLeave={() => setFocus(null)}>
      <ol>
        {rows.map((r) => (
          <li key={r.key} className={`flex flex-col justify-center transition-opacity ${focus != null && focus !== r.key ? 'opacity-40' : ''}`} style={{ height: LOLLI_ROW }}
            onMouseEnter={() => setFocus(r.key)}>
            <div className="truncate text-[15px] font-semibold text-slate-900">{r.label}</div>
            {r.sub && <div className="truncate text-[13px] text-slate-500">{r.sub}</div>}
          </li>
        ))}
      </ol>
      <ResponsiveContainer width="100%" height={rows.length * LOLLI_ROW}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, left: 8, bottom: 0 }} barCategoryGap={0}
          onMouseMove={(s) => s?.activePayload?.[0] && setFocus(s.activePayload[0].payload.key)}>
          <XAxis type="number" hide domain={[0, top]} />
          <YAxis type="category" dataKey="key" hide />
          {renderTip ? ChartTip(renderTip) : null}
          <Bar dataKey="value" isAnimationActive={!reduceMotion()} background={{ fill: 'transparent' }}
            shape={(p) => <LolliShape {...p} focus={focus} />}>
            <LabelList dataKey="display" position="right" offset={12} content={({ x, y, width, height, index }) => (
              <text x={x + width + 12} y={y + height / 2 + 4} fontSize={11} fontWeight={600} fill="#334155" fontFamily="ui-monospace, monospace">
                {data[index].display ?? data[index].raw}
              </text>
            )} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

/* ─── Grafik kecil yang dipakai ulang ────────────────────────────────────── */

/** Garis tren kecil (Recharts AreaChart) tanpa sumbu. values: number[] */
export const Sparkline = ({ values = [], color = '#6366f1', height = 28, width = '100%', className = '' }) => {
  const id = useId().replace(/:/g, '');
  // values bisa kosong/undefined (mis. KPI hero tanpa deret) → tidak dirender
  const data = (Array.isArray(values) ? values : []).map((v, i) => ({ i, v }));
  if (data.length < 2) return null;
  return (
    <div className={className} style={{ width, height }} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 3, right: 3, left: 3, bottom: 3 }}>
          <defs>
            <linearGradient id={`sp-${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.25} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={[0, 'dataMax']} />
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.6} fill={`url(#sp-${id})`} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

/** Cincin nilai 0–max (Recharts RadialBarChart). children = isi di tengah. */
export const Gauge = ({ value, max = 100, color = '#22d3ee', track = 'rgba(148,163,184,0.2)', size = 136, thickness = 10, children }) => (
  <div className="relative shrink-0" style={{ width: size, height: size }}>
    <ResponsiveContainer width="100%" height="100%">
      <RadialBarChart data={[{ v: Math.max(0, Math.min(max, value || 0)) }]} innerRadius={size / 2 - thickness - 2} outerRadius={size / 2 - 2}
        startAngle={90} endAngle={-270} barSize={thickness}>
        <PolarAngleAxis type="number" domain={[0, max]} tick={false} />
        <RadialBar dataKey="v" fill={color} background={{ fill: track }} cornerRadius={thickness / 2} isAnimationActive={!reduceMotion()} />
      </RadialBarChart>
    </ResponsiveContainer>
    {children && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>}
  </div>
);

/**
 * Kolom sederhana (Recharts BarChart). data: [{ key, label, value, color?, partial? }]
 * renderTip(row) → isi tooltip · dark = warna sumbu untuk latar gelap.
 */
export const Columns = ({ data = [], height = 200, color = '#6366f1', renderTip, dark = false, showYAxis = false, format = (v) => v }) => {
  const id = useId().replace(/:/g, '');
  const tick = { ...AXIS_TICK, fill: dark ? '#94a3b8' : AXIS_TICK.fill };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: showYAxis ? 0 : 4, bottom: 0 }} barCategoryGap="22%">
        <defs>
          <pattern id={`ph-${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill={color} fillOpacity={0.35} />
            <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="2" />
          </pattern>
        </defs>
        <CartesianGrid vertical={false} stroke={dark ? 'rgba(148,163,184,0.15)' : '#eef2f7'} />
        <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: dark ? 'rgba(148,163,184,0.25)' : '#e2e8f0' }} interval="preserveStartEnd" minTickGap={4} />
        <YAxis hide={!showYAxis} tick={tick} tickLine={false} axisLine={false} width={40} allowDecimals={false} tickFormatter={format} />
        {renderTip ? ChartTip(renderTip) : null}
        <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={!reduceMotion()}>
          {data.map((d) => <Cell key={d.key} fill={d.partial ? `url(#ph-${id})` : (d.color ?? color)} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
};

/**
 * Batang horizontal berlabel (Recharts BarChart layout vertical).
 * data: [{ key, label, value, color?, display? }] · max: skala penuh (bawaan nilai terbesar)
 * onSelect(row) opsional (klik batang) · activeKey menyorot satu baris, lainnya meredup.
 */
export const HBars = ({ data = [], max, color = '#6366f1', rowHeight = 34, labelWidth = 170, renderTip, onSelect, activeKey }) => (
  <ResponsiveContainer width="100%" height={Math.max(1, data.length) * rowHeight + 8}>
    <BarChart data={data} layout="vertical" margin={{ top: 4, right: 104, left: 0, bottom: 4 }} barCategoryGap="32%">
      <XAxis type="number" hide domain={[0, max ?? 'dataMax']} />
      <YAxis type="category" dataKey="label" width={labelWidth} tickLine={false} axisLine={false} interval={0}
        tick={({ x, y, payload }) => {
          const v = String(payload.value);
          const n = Math.floor(labelWidth / 7.4);
          return (
            <text x={x - 6} y={y} dy={4} textAnchor="end" fontSize={13} fill="#334155">
              <title>{v}</title>{v.length > n ? `${v.slice(0, n - 1)}…` : v}
            </text>
          );
        }} />
      {renderTip ? ChartTip(renderTip) : null}
      <Bar dataKey="value" radius={[0, 4, 4, 0]} background={{ fill: '#f1f5f9', radius: 4 }} isAnimationActive={!reduceMotion()}
        cursor={onSelect ? 'pointer' : undefined} onClick={onSelect ? (d) => onSelect(d?.payload ?? d) : undefined}>
        {data.map((d) => <Cell key={d.key} fill={d.color ?? color} fillOpacity={activeKey != null && activeKey !== '' && activeKey !== d.key ? 0.35 : 1} />)}
        <LabelList dataKey="display" position="right" offset={8} style={{ fontSize: 11, fill: '#475569', fontFamily: 'ui-monospace, monospace' }} />
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);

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

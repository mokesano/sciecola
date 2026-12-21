import React, { useRef } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, Database } from 'lucide-react';
import { CountUp, Reveal, SignalField, at } from '../shared/Viz';

/**
 * Hero untuk halaman data dinamis (hasil analisis), berbeda dari MetricHero yang dipakai
 * halaman statis (Kontak, Tim, Tentang, …). Bergaya konsol data:
 *   - baris status: breadcrumb, indikator LIVE, waktu data diperbarui, dan sumber data
 *   - judul ringkas + pengantar singkat
 *   - pita sinyal (kanvas) selebar layar yang bereaksi pada kursor dan klik di seluruh hero
 *   - strip KPI: angka utama yang bisa diklik, opsional dengan sparkline
 *   - spektrum opsional: pita proporsi berwarna (mis. sebaran SDG)
 *
 * Props:
 *  - homeLabel, trail [{ to, label }], breadcrumb   jejak navigasi
 *  - title, subtitle                                 judul (h1) dan pengantar
 *  - status { state: 'loading'|'live'|'unavailable', label, updated, source }
 *  - kpis [{ key, label, value, raw?, format?, to?, Icon?, series?: number[], seriesLabel? }]
 *    raw (angka) + format → angka berjalan naik saat tampil; tanpa raw, value ditampilkan apa adanya
 *  - spectrum { title, items: [{ key, label, value, color }] }  — opsional
 *  - actions                                         elemen opsional di kanan judul
 * Isi hanya dengan data yang benar-benar diketahui.
 */

const Sparkline = ({ values }) => {
  if (!values || values.length < 2) return null;
  const w = 96; const h = 28; const max = Math.max(...values); const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / span) * (h - 6)]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-24" aria-hidden="true">
      <defs>
        <linearGradient id="dh-spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#22d3ee" stopOpacity=".35" />
          <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${h} ${line} ${w},${h}`} fill="url(#dh-spark)" className="viz-fade" style={at(500, 700)} />
      <polyline points={line} fill="none" stroke="#22d3ee" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"
        className="viz-draw" style={at(200, 1100)} />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.2" fill="#22d3ee" className="viz-pop" style={at(1200, 400)} />
    </svg>
  );
};

const StatusDot = ({ state }) => (
  state === 'live' ? (
    <span className="relative flex h-2 w-2">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
    </span>
  ) : state === 'loading'
    ? <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400" />
    : <span className="h-2 w-2 rounded-full bg-amber-400" />
);

const KpiTile = ({ k }) => {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">
          {k.Icon && <k.Icon className="h-3.5 w-3.5 text-cyan-300" />}
          {k.label}
        </span>
        {k.to && <ArrowUpRight className="h-3.5 w-3.5 text-slate-600 transition-colors group-hover:text-cyan-300" />}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <span className="font-mono text-[28px] font-semibold leading-none tracking-tight text-white">
          {typeof k.raw === 'number' ? <CountUp value={k.raw} format={k.format} /> : k.value}
        </span>
        <Sparkline values={k.series} />
      </div>
      {k.seriesLabel && <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">{k.seriesLabel}</p>}
    </>
  );
  const cls = 'group relative block bg-slate-950 px-5 py-4 transition-colors';
  return k.to
    ? <Link to={k.to} className={`${cls} hover:bg-slate-900`}>{body}</Link>
    : <div className={cls}>{body}</div>;
};

const DataHero = ({ homeLabel, trail = [], breadcrumb, title, subtitle, status = {}, kpis = [], spectrum, actions }) => {
  const total = spectrum ? spectrum.items.reduce((a, b) => a + (b.value || 0), 0) : 0;
  const heroRef = useRef(null);
  return (
    <section ref={heroRef} className="relative overflow-hidden border-b border-white/10 bg-slate-950 pt-[60px] text-white">
      {/* Grid halus dan garis pindai: kesan layar instrumen, tanpa cahaya besar ala hero statis. */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148,163,184,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.08) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 top-[60px] h-px bg-gradient-to-r from-transparent via-cyan-400/50 to-transparent" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Baris status */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-3 font-mono text-[11px] uppercase tracking-[0.18em]">
          <nav className="flex items-center gap-2 text-slate-500">
            <Link to="/" className="transition-colors hover:text-cyan-300">{homeLabel}</Link>
            <span className="text-slate-700">/</span>
            {trail.map((c) => (
              <React.Fragment key={c.to}>
                <Link to={c.to} className="transition-colors hover:text-cyan-300">{c.label}</Link>
                <span className="text-slate-700">/</span>
              </React.Fragment>
            ))}
            <span className="text-slate-300">{breadcrumb}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-4 text-slate-400">
            <span className="flex items-center gap-2"><StatusDot state={status.state} /> {status.label}</span>
            {status.updated && <span className="text-slate-500">{status.updated}</span>}
            {status.source && (
              <span className="flex items-center gap-1.5 text-slate-500"><Database className="h-3.5 w-3.5" /> {status.source}</span>
            )}
          </div>
        </div>

        {/* Judul */}
        <div className="flex flex-wrap items-end justify-between gap-6 pb-2 pt-8">
          <div className="max-w-3xl">
            {/* Ukuran judul dan pengantar sama dengan MetricHero (halaman lain). */}
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{title}</h1>
            {subtitle && <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-300">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
        </div>
      </div>

      {/* Pita sinyal selebar layar */}
      <div className="relative h-24 w-full sm:h-28">
        <SignalField hostRef={heroRef} />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

        {/* Strip KPI */}
        {kpis.length > 0 && (
          <Reveal className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 md:grid-cols-3 xl:grid-cols-6">
            {kpis.map((k, i) => (
              <div key={k.key} className="viz-fade bg-slate-950" style={at(i * 70, 500)}><KpiTile k={k} /></div>
            ))}
          </Reveal>
        )}

        {/* Spektrum */}
        {spectrum && total > 0 ? (
          <Reveal className="py-6">
            <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{spectrum.title}</p>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-white/5">
              {spectrum.items.map((it, i) => (
                <span key={it.key} title={`${it.label}: ${it.value}`} className="viz-grow-x"
                  style={{ width: `${(it.value / total) * 100}%`, backgroundColor: it.color, ...at(300 + i * 60, 800) }} />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-400">
              {spectrum.items.slice(0, 6).map((it) => (
                <span key={it.key} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: it.color }} />
                  {it.label} <span className="text-slate-500">{Math.round((it.value / total) * 100)}%</span>
                </span>
              ))}
            </div>
          </Reveal>
        ) : <div className="h-6" />}
      </div>
    </section>
  );
};

export default DataHero;
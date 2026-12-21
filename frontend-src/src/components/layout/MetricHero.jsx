import React from 'react';
import { Link } from 'react-router';
import { Activity } from 'lucide-react';

/**
 * Hero gelap ciri khas Sciecola (pertama dipakai di halaman Kontak): latar slate-950
 * dengan grid, cahaya gradien indigo/cyan, judul + aksen gradien, dan panel indikator.
 *
 * Props:
 *  - breadcrumb   teks halaman saat ini (tautan Beranda selalu ada)
 *  - homeLabel    teks tautan Beranda
 *  - trail        [{ to, label }] tautan antara Beranda dan halaman saat ini (opsional)
 *  - kicker       { Icon, text } label kecil di atas judul
 *  - title        judul halaman (h1)
 *  - accent       baris aksen bergradien, separuh ukuran judul
 *  - subtitle     paragraf pengantar
 *  - actions      elemen opsional (mis. tombol) di bawah paragraf pengantar
 *  - panelTitle   judul panel indikator di kanan
 *  - metrics      [{ label, value, live?, wide? }] — isi hanya dengan data yang benar-benar diketahui;
 *                 wide: true membuat kotak selebar dua kolom
 */
const MetricHero = ({ breadcrumb, homeLabel, trail = [], kicker, title, accent, subtitle, actions, panelTitle, metrics = [] }) => (
  <section className="relative overflow-hidden bg-slate-950 pt-[68px] text-white">
    <div
      className="pointer-events-none absolute inset-0 opacity-40"
      style={{
        backgroundImage:
          'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)',
        backgroundSize: '44px 44px',
        maskImage: 'radial-gradient(ellipse at 30% 0%, black 30%, transparent 75%)',
        WebkitMaskImage: 'radial-gradient(ellipse at 30% 0%, black 30%, transparent 75%)',
      }}
    />
    <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-600/30 blur-3xl" />
    <div className="pointer-events-none absolute right-0 top-10 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl" />

    <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <nav className="mb-10 flex items-center gap-2 font-mono text-[12px] uppercase tracking-widest text-slate-400">
        <Link to="/" className="transition-colors hover:text-cyan-300">{homeLabel}</Link>
        <span className="text-slate-600">/</span>
        {trail.map((c) => (
          <React.Fragment key={c.to}>
            <Link to={c.to} className="transition-colors hover:text-cyan-300">{c.label}</Link>
            <span className="text-slate-600">/</span>
          </React.Fragment>
        ))}
        <span className="text-slate-200">{breadcrumb}</span>
      </nav>

      <div className="grid items-end gap-10 lg:grid-cols-[1.3fr_1fr]">
        <div>
          {kicker && (
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300">
              {kicker.Icon && <kicker.Icon className="h-3.5 w-3.5" />} {kicker.text}
            </p>
          )}
          <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            {title}
            {accent && (
              /* Separuh ukuran judul, dengan jarak jelas ke judul dan ke paragraf di bawahnya. */
              <span className="mt-4 block bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text pb-1 text-lg font-medium leading-relaxed tracking-normal text-transparent sm:text-2xl">
                {accent}
              </span>
            )}
          </h1>
          {subtitle && <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-300">{subtitle}</p>}
          {actions && <div className="mt-8 flex flex-wrap gap-3">{actions}</div>}
        </div>

        {metrics.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
            <p className="mb-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-slate-400">
              <Activity className="h-3.5 w-3.5 text-emerald-400" /> {panelTitle}
            </p>
            <dl className="grid grid-cols-2 gap-3">
              {metrics.map((m) => (
                <div key={m.label} className={`rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3 ${m.wide ? 'col-span-2' : ''}`}>
                  <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{m.label}</dt>
                  <dd className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
                    {m.live && (
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                      </span>
                    )}
                    <span className="truncate">{m.value}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </div>
  </section>
);

/** Panel kartu putih bergaris tipis dengan aksen gradien di tepi atas. */
export const Panel = ({ children, className = '' }) => (
  <div className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
    <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent" />
    {children}
  </div>
);

/** Label kecil bergaya instrumen: kode + judul. */
export const Eyebrow = ({ code, children }) => (
  <p className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
    <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-cyan-300">{code}</span>
    {children}
  </p>
);

export default MetricHero;

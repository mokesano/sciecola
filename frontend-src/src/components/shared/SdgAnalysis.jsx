import React from 'react';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/*
 * Bahan bersama analisis SDG — dipakai panel samping SDG di profil peneliti
 * (researchers/SdgFocusDrawer.jsx) dan di profil artikel (articles/ArticleSdgDrawer.jsx), agar
 * keduanya memakai urutan bagian, label (common_ui: sdg_analysis.*), warna, dan ikon yang sama:
 *   1 Ringkasan + 4 angka (keyakinan · tingkat · tipe kontribusi · cakupan)
 *   2 Skor komponen mesin SDG · 3 Bukti (kata kunci, kutipan teks, jalur kontribusi)
 *   4 SDG yang menyertai · (profil peneliti: sebaran, per tahun, karya) · Catatan metode
 *
 * Gambar SDG: SdgLogo = logo resmi bernomor & berteks (/assets/sdgs/logos/Artboard_SDG{n}.svg)
 * untuk kartu dan kepala panel; SdgIcon = piktogram tanpa nomor (/assets/sdgs/icons/sdg-{n}.svg)
 * untuk daftar dan tanda kecil.
 */

export const LEVEL_COLORS = { high: '#0f766e', middle: '#14b8a6', low: '#99f6e4' };
export const TYPE_COLORS = { active: '#4f46e5', relevant: '#818cf8', discussant: '#c7d2fe', not_relevant: '#e2e8f0' };
export const COMPONENTS = ['keyword', 'similarity', 'substantive', 'causal'];

export const levelKey = (l) => {
  const k = String(l ?? '').toLowerCase();
  return k === 'high' ? 'high' : k === 'middle' || k === 'medium' ? 'middle' : k === 'low' ? 'low' : null;
};
export const contributorKey = (type) => ({
  'active contributor': 'active', 'relevant contributor': 'relevant', discutor: 'discussant', discussant: 'discussant', 'not relevant': 'not_relevant',
  active: 'active', relevant: 'relevant', not_relevant: 'not_relevant',
}[String(type ?? '').toLowerCase()] ?? null);

/** Piktogram SDG (tanpa nomor/teks) — untuk daftar & tanda kecil; nomor berwarna bila berkas gagal dimuat. */
export const SdgIcon = ({ n, className = 'h-7 w-7' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded font-mono text-[10px] font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] || '#6366f1' }}>
    {n}
    <img src={`/assets/sdgs/icons/sdg-${n}.svg`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </span>
);

/** Logo SDG resmi (bernomor & berteks) — untuk kartu SDG dan kepala panel. */
export const SdgLogo = ({ n, label, className = 'h-14 w-14' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg font-mono text-[14px] font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] || '#6366f1' }}>
    {n}
    <img src={`/assets/sdgs/logos/Artboard_SDG${n}.svg`} alt={label ?? `SDG ${n}`} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
  </span>
);

/** Konteks bukti dari mesin: bagian [[…]] = kata yang cocok, disorot. */
export const Evidence = ({ text, color }) => (
  <>
    {String(text).split(/(\[\[.*?\]\])/g).map((part, k) => (part.startsWith('[[')
      ? <mark key={k} className="rounded px-0.5 font-semibold text-slate-900" style={{ backgroundColor: `${color}33` }}>{part.slice(2, -2)}</mark>
      : <React.Fragment key={k}>{part}</React.Fragment>))}
  </>
);

export const Kpi = ({ label, value, hint }) => (
  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">{label}</p>
    <p className="mt-1 font-mono text-[17px] font-semibold leading-tight text-slate-900">{value}</p>
    {hint && <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{hint}</p>}
  </div>
);

export const Section = ({ title, lead, children }) => (
  <section className="border-t border-slate-100 pt-5">
    <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
    {lead && <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{lead}</p>}
    <div className="mt-3">{children}</div>
  </section>
);

const Tip = ({ active, payload, render }) => (active && payload?.length ? (
  <div className="max-w-xs rounded-lg border border-slate-200 bg-white p-2.5 text-[12px] shadow-lg">{render(payload[0].payload)}</div>
) : null);

/** Batang mendatar (Recharts) untuk distribusi berlabel. */
export const HBars = ({ rows, fmt, dec = 0, max }) => (
  <ResponsiveContainer width="100%" height={Math.max(60, rows.length * 34)}>
    <BarChart layout="vertical" data={rows} margin={{ top: 0, right: 44, bottom: 0, left: 0 }} barCategoryGap={8}>
      <XAxis type="number" hide domain={[0, max ?? 'auto']} />
      <YAxis type="category" dataKey="label" width={136} tick={{ fontSize: 12, fill: '#334155' }} tickLine={false} axisLine={false} />
      <Tooltip cursor={{ fill: 'rgba(15,23,42,0.04)' }} content={<Tip render={(r) => (<><p className="font-semibold text-slate-900">{r.label}</p>{r.desc && <p className="mt-0.5 text-slate-600">{r.desc}</p>}<p className="mt-1 font-mono text-slate-700">{fmt(r.value, dec)}</p></>)} />} />
      <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false} background={{ fill: '#f1f5f9', radius: 4 }}>
        {rows.map((r) => <Cell key={r.key} fill={r.color} />)}
        <LabelList dataKey="value" position="right" formatter={(v) => fmt(v, dec)} style={{ fontSize: 11, fill: '#475569' }} />
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);

/** Skor komponen mesin SDG (0–1) sebagai batang Recharts. components = { keyword, similarity, substantive, causal } */
export const ComponentBars = ({ components, color, t, fmt }) => {
  const rows = COMPONENTS.filter((k) => components?.[k] !== null && components?.[k] !== undefined)
    .map((k) => ({ key: k, label: t(`sdg_analysis.comp.${k}`), desc: t(`sdg_analysis.comp_desc.${k}`), value: Number(components[k]), color }));
  return rows.length ? <HBars rows={rows} fmt={fmt} dec={2} max={1} /> : <p className="text-[13px] text-slate-500">{t('sdg_analysis.no_detail')}</p>;
};

/** Kata kunci bukti (angka = jumlah karya/kemunculan). */
export const KeywordChips = ({ keywords, color, fmt }) => (
  <div className="flex flex-wrap gap-1.5">
    {keywords.map((k) => (
      <span key={k.keyword} className="rounded-full border px-2.5 py-1 text-[12px] text-slate-700" style={{ borderColor: `${color}55`, backgroundColor: `${color}10` }}>
        {k.keyword}{k.n !== undefined && <span className="ml-1 font-mono text-slate-400">{fmt(k.n)}</span>}
      </span>
    ))}
  </div>
);

/** SDG lain yang menyertai — klik untuk berpindah. items = [{ sdg, value }] */
export const CoSdgs = ({ items, onPick, t }) => (
  <div className="flex flex-wrap gap-2">
    {items.map((c) => (
      <button key={c.sdg} type="button" onClick={() => onPick?.(c.sdg)} title={`SDG ${c.sdg} · ${t(`sdg_analysis.names.${c.sdg}`)}`}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1 pr-3 text-[13px] text-slate-700 hover:border-slate-400">
        <SdgIcon n={c.sdg} className="h-8 w-8" /><span className="text-left leading-tight"><span className="block font-semibold text-slate-900">SDG {c.sdg}</span><span className="block text-[11px] text-slate-500">{c.value}</span></span>
      </button>
    ))}
  </div>
);

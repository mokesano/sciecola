import React from 'react';
import { useTranslation } from 'react-i18next';
import { Quote } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import SideDrawer from '../shared/SideDrawer';
import { HBars, Kpi, Section } from '../shared/SdgAnalysis';

/*
 * Panel samping "Sitasi" (klik angka Sitasi di kaki hero profil artikel): total kutipan,
 * posisinya dibanding artikel seangkatan di Sciecola, kutipan per tahun, dan jumlah per sumber.
 * Daftar artikel pengutip tetap di bagian AP-04 halaman (tombol di bawah panel menuju ke sana).
 */
export default function CitationsDrawer({ total, rank, byYear, sources, listTotal, onList, onClose }) {
  const { t, i18n } = useTranslation('article_profile');
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v, d = 0) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: d }));
  const years = byYear.length;
  const last = years ? byYear[years - 1] : null;
  const peak = byYear.reduce((m, r) => (r.n > (m?.n ?? -1) ? r : m), null);
  const srcRows = [...sources].sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ key: k, label: t(`sources.${k}`, { defaultValue: k }), value: v, color: '#8b5cf6' }));

  return (
    <SideDrawer labelId="citations-drawer" onClose={onClose} closeLabel={t('asd.close')} width="max-w-[620px]"
      eyebrow={t('cdr.eyebrow')} title={t('cdr.title', { n: fmt(total) })} subtitle={t('cdr.subtitle')}
      icon={<span className="mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700"><Quote className="h-5 w-5" /></span>}>
      <p className="text-[14px] leading-relaxed text-slate-700">
        {rank ? t('citations.rank', { pct: rank.percentile, n: fmt(rank.cohort), year: rank.year }) : t('citations.no_rank')}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label={t('citations.total')} value={fmt(total)} />
        <Kpi label={t('cdr.k_listed')} value={fmt(listTotal)} hint={t('cdr.k_listed_hint')} />
        <Kpi label={t('cdr.k_last')} value={last ? fmt(last.n) : '—'} hint={last ? String(last.year) : null} />
        <Kpi label={t('cdr.k_peak')} value={peak ? fmt(peak.n) : '—'} hint={peak ? String(peak.year) : null} />
      </div>

      <Section title={t('citations.by_year')} lead={t('cdr.year_lead')}>
        {years > 0 ? (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={byYear} margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="rgba(100,116,139,0.14)" />
              <XAxis dataKey="year" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} minTickGap={6} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} width={30} />
              <Tooltip cursor={{ fill: 'rgba(15,23,42,0.04)' }} formatter={(v) => [fmt(v), t('citations.total')]} />
              <Bar dataKey="n" fill="#8b5cf6" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        ) : <p className="text-[13px] text-slate-500">{t('citations.by_year_empty')}</p>}
      </Section>

      <Section title={t('citations.sources')} lead={t('cdr.source_lead')}>
        {srcRows.length ? <HBars rows={srcRows} fmt={fmt} /> : <p className="text-[13px] text-slate-500">—</p>}
      </Section>

      {listTotal > 0 && (
        <button type="button" onClick={onList}
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[14px] font-semibold text-slate-800 hover:border-violet-300 hover:bg-violet-50">
          {t('cdr.see_list', { n: fmt(listTotal) })}
        </button>
      )}
    </SideDrawer>
  );
}

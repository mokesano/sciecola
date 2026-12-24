import React from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import {
  ComposedChart, Area, Line, BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';

/**
 * Seksi "Data langsung" beranda publik: artikel terklasifikasi per tahun dan SDG teratas,
 * dari /api/platform_stats.php (data yang sama dengan pita angka di hero, tanpa permintaan
 * baru). Dimuat sebagai chunk terpisah (React.lazy di HomePage) agar Recharts tidak ikut
 * memperlambat tampilan pertama. Tidak dirender bila datanya kosong.
 */

const Tip = ({ active, payload, label, render }) => (active && payload?.length
  ? <div className="sc-live__tip"><strong>{label}</strong><span>{render(payload[0].payload)}</span></div>
  : null);

export default function LiveAnalytics({ stats }) {
  const { t, i18n } = useTranslation('homepage');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => new Intl.NumberFormat(locale).format(v ?? 0);

  // Tahun berjalan belum lengkap: digambar putus-putus agar tidak terbaca sebagai penurunan.
  const yearly = (stats?.yearly || []).map((row, i, arr) => {
    const lastPartial = arr.length > 1 && arr[arr.length - 1].partial;
    return { ...row, full: row.partial ? null : row.count, tail: lastPartial && i >= arr.length - 2 ? row.count : null };
  });
  const top = (stats?.top_sdgs || []).slice(0, 6).map((s) => ({ ...s, label: `SDG ${s.sdg}` }));
  const summary = stats?.summary || {};

  if (yearly.length < 2 && top.length === 0) return null;

  return (
    <section className="sc-section sc-surface_alt sc-rule_y sc-live">
      <div className="sc-shell">
        <div className="sc-live__head">
          <div>
            <p className="sc-eyebrow">{t('hx.live.eyebrow')}</p>
            <h2 className="sc-live__title">{t('hx.live.title')}</h2>
            <p className="sc-live__sub">{t('hx.live.subtitle')}</p>
          </div>
          <Link to="/analytics" className="sc-btn sc-btn_ghost">
            {t('hero_panel.cta_dashboard')} <ArrowRight className="sc-icon" />
          </Link>
        </div>

        <div className="sc-live__grid">
          {yearly.length > 1 && (
            <div className="sc-live__card sc-live__card_wide">
              <p className="sc-live__cardTitle">{t('hero_panel.chart_title')}</p>
              <div className="sc-live__chart">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={yearly} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="scLiveFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#EA580C" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="#EA580C" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                    <XAxis dataKey="year" tickLine={false} axisLine={false} tick={{ fill: '#78716C', fontSize: 12 }} interval="preserveStartEnd" />
                    <YAxis tickLine={false} axisLine={false} tick={{ fill: '#78716C', fontSize: 12 }} width={52} tickFormatter={(v) => fmt(v)} />
                    <Tooltip content={<Tip render={(r) => `${t('hero_panel.chart_tip', { count: fmt(r.count) })}${r.partial ? ` · ${t('hero_panel.partial')}` : ''}`} />}
                      cursor={{ stroke: '#FDBA74' }} />
                    <Area type="monotone" dataKey="full" stroke="#EA580C" strokeWidth={2.5} fill="url(#scLiveFill)" dot={false}
                      activeDot={{ r: 4, fill: '#EA580C', stroke: '#fff' }} animationDuration={900} />
                    <Line type="monotone" dataKey="tail" stroke="#EA580C" strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {top.length > 0 && (
            <div className="sc-live__card">
              <p className="sc-live__cardTitle">{t('hero_panel.top_sdgs')}</p>
              <div className="sc-live__chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={top} layout="vertical" margin={{ top: 4, right: 36, left: 0, bottom: 0 }} barCategoryGap={8}>
                    <XAxis type="number" hide domain={[0, 'dataMax']} />
                    <YAxis type="category" dataKey="label" width={64} tickLine={false} axisLine={false} tick={{ fill: '#44403C', fontSize: 12, fontWeight: 600 }} />
                    <Tooltip cursor={{ fill: 'rgba(234,88,12,.06)' }} content={<Tip render={(r) => `${r.name} · ${r.percentage}%`} />} />
                    <Bar dataKey="percentage" radius={[0, 6, 6, 0]} animationDuration={900}
                      label={{ position: 'right', fill: '#57534E', fontSize: 12, formatter: (v) => `${v}%` }}>
                      {top.map((s) => <Cell key={s.sdg} fill={s.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        {(summary.institutions || summary.sdgs) ? (
          <dl className="sc-live__facts">
            {['institutions', 'sdgs'].filter((k) => summary[k]).map((k) => (
              <div key={k} className="sc-live__fact">
                <dt>{t(`hero_panel.kpi.${k}`)}</dt>
                <dd>{fmt(summary[k])}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}

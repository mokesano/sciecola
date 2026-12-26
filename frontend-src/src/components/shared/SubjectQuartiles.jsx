import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutGrid, List } from 'lucide-react';

/*
 * Kuartil Scopus per kategori subjek jurnal.
 *
 * Scopus tidak memberi satu kuartil untuk sebuah jurnal: setiap kategori subjek (ASJC) punya
 * peringkat dan persentil CiteScore sendiri, dan kuartil ditetapkan per subjek (Q1 ≥75,
 * Q2 50–74, Q3 25–49, Q4 <25). Data dari sangia-apis /api/v1/journal/metrics atau
 * src/Journal/ScopusSerial.php — logika yang sama dengan api/scopus/journal-checker.php —
 * lalu disimpan di journals.scopus_subjects.
 *
 * subjects: [{ name, code, quartile, percentile, rank, total, year }] (urut: kuartil terbaik dulu)
 * Teks: namespace journal_profile, kunci subjects.*.
 */

export const QUARTILE_TONE = {
  Q1: 'from-emerald-400 to-teal-600', Q2: 'from-cyan-400 to-sky-600', Q3: 'from-amber-300 to-orange-500', Q4: 'from-rose-400 to-pink-600',
};

export const QuartileBadge = ({ q, className = '' }) => (q ? (
  <span className={`inline-flex shrink-0 items-center rounded-md bg-gradient-to-br px-2 py-0.5 font-mono text-[12px] font-bold text-white ${QUARTILE_TONE[q] ?? 'from-slate-500 to-slate-700'} ${className}`}>{q}</span>
) : (
  <span className={`inline-flex shrink-0 items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[12px] font-semibold text-slate-400 ${className}`}>—</span>
));

const Meta = ({ s, t, locale }) => {
  const parts = [];
  if (s.percentile != null) parts.push(t('subjects.percentile', { v: Number(s.percentile).toLocaleString(locale, { maximumFractionDigits: 1 }) }));
  if (s.rank != null) parts.push(s.total ? t('subjects.rank_of', { v: s.rank, total: s.total }) : t('subjects.rank', { v: s.rank }));
  if (s.year) parts.push(String(s.year));
  return <p className="mt-1 font-mono text-[12px] text-slate-500">{parts.length ? parts.join(' · ') : t('subjects.no_rank')}</p>;
};

export default function SubjectQuartiles({ subjects = [] }) {
  const { t, i18n } = useTranslation('journal_profile');
  const locale = i18n.language === 'en' ? 'en-US' : 'id-ID';
  const [view, setView] = useState('list');
  if (!subjects.length) return null;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[14px] text-slate-500">{t('subjects.showing', { n: subjects.length })}</p>
        <div className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('subjects.view')}>
          {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
              <Icon className="h-3.5 w-3.5" /> {t(`subjects.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {view === 'list' ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl ring-1 ring-slate-200">
          {subjects.map((s) => (
            <li key={`${s.code}-${s.name}`} className="flex items-start gap-3 bg-white px-4 py-3">
              <QuartileBadge q={s.quartile} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-slate-900">{s.name}</p>
                <Meta s={s} t={t} locale={locale} />
              </div>
              {s.code && <span className="shrink-0 font-mono text-[11px] text-slate-400">{t('subjects.code', { code: s.code })}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {subjects.map((s) => (
            <div key={`${s.code}-${s.name}`} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] font-medium text-slate-900">{s.name}</p>
                <QuartileBadge q={s.quartile} />
              </div>
              <Meta s={s} t={t} locale={locale} />
              {s.code && <p className="mt-2 font-mono text-[11px] text-slate-400">{t('subjects.code', { code: s.code })}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

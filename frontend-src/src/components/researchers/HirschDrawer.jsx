import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import HirschCurve from './HirschCurve';
import { doiPath } from '../../utils/doi';
import RichText from '../shared/RichText';

/*
 * Panel samping kurva Hirsch. Klik nilai h-index / i10-index di halaman mana pun (komponen
 * <HirschValue>) → panel muncul dari kanan layar dan menjelaskan mengapa nilainya demikian:
 *   · kurva Hirsch (sitasi mentah) dan versi TERNORMALISASI umur & bidang (indeks sitasi relatif
 *     terhadap karya seangkatan sebidang di database Sciecola)
 *   · arah waktu: h-index, i10-index, dan sitasi yang diterima per tahun
 *   · jumlah sitasi beserta jumlah dokumen pengutip, karya yang hampir menaikkan h / masuk i10
 * Data: /api/researcher_hirsch.php (src/Researcher/HirschAnalysis.php), disimpan di memori per ID.
 * <HirschProvider> dipasang sekali di App.jsx.
 */

const HirschCtx = createContext(null);
const cache = new Map();

/** Buka panel: open({ orcid } | { institution }, { name, focus: 'h' | 'i10', shown }) */
export const useHirsch = () => useContext(HirschCtx);

/**
 * Nilai h-index / i10-index yang bisa diklik. Di dalam kartu bertaut (Link) klik tidak ikut membuka
 * tautannya. Tanpa ORCID/kode institusi atau tanpa provider → tampil sebagai teks biasa.
 */
export const HirschValue = ({ orcid, institution, name, focus = 'h', shown, children, className = '' }) => {
  const ctx = useHirsch();
  const { t } = useTranslation('researcher');
  const valid = (orcid && /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(orcid)) || institution;
  if (!ctx || !valid) return <span className={className}>{children}</span>;
  const open = (e) => {
    e.preventDefault();
    e.stopPropagation();
    ctx.open(orcid ? { orcid } : { institution }, { name, focus, shown });
  };
  return (
    <span role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') open(e); }}
      title={t(focus === 'i10' ? 'hirsch.trigger_i10' : 'hirsch.trigger_h')}
      className={`cursor-pointer underline decoration-dotted decoration-slate-400 underline-offset-4 hover:decoration-cyan-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 rounded-sm ${className}`}>
      {children}
    </span>
  );
};

const Kpi = ({ label, value, hint, accent }) => (
  <div className={`rounded-xl border px-3 py-2.5 ${accent ? 'border-cyan-200 bg-cyan-50' : 'border-slate-200 bg-white'}`}>
    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">{label}</p>
    <p className="mt-1 font-mono text-[18px] font-semibold text-slate-900">{value}</p>
    {hint && <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{hint}</p>}
  </div>
);

const Section = ({ title, lead, children }) => (
  <section className="border-t border-slate-100 pt-5">
    <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
    {lead && <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{lead}</p>}
    <div className="mt-3">{children}</div>
  </section>
);

const TipBox = ({ active, payload, label, render }) => (active && payload?.length ? (
  <div className="max-w-xs rounded-lg border border-slate-200 bg-white p-2.5 text-[12px] shadow-lg">{render(payload, label)}</div>
) : null);

function Drawer({ target, onClose }) {
  const { t, i18n } = useTranslation('researcher');
  const navigate = useNavigate();
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const fmt = useCallback((v, d = 0) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: d })), [locale]);
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [mode, setMode] = useState('raw');
  const closeRef = useRef(null);
  const key = target.id.orcid ? `o:${target.id.orcid}` : `i:${target.id.institution}`;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  useEffect(() => {
    if (cache.has(key)) { setState({ loading: false, data: cache.get(key), error: null }); return undefined; }
    const ctrl = new AbortController();
    setState({ loading: true, data: null, error: null });
    const qs = target.id.orcid ? `orcid=${encodeURIComponent(target.id.orcid)}` : `institution=${encodeURIComponent(target.id.institution)}`;
    fetch(`/api/researcher_hirsch.php?${qs}`, { signal: ctrl.signal, credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => {
        if (d.status === 'success' || d.status === 'empty') { cache.set(key, d); setState({ loading: false, data: d, error: null }); }
        else setState({ loading: false, data: null, error: d.message || 'error' });
      })
      .catch((e) => { if (e?.name !== 'AbortError') setState({ loading: false, data: null, error: 'error' }); });
    return () => ctrl.abort();
  }, [key, target.id]);

  const d = state.data;
  const s = d?.stats ?? {};
  const h = s.hIndex ?? 0;
  const focus = target.focus === 'i10' ? 'i10' : 'h';
  const name = target.name || d?.name || target.id.orcid || '';
  const computed = focus === 'i10' ? s.i10 : s.hIndex;
  const shown = target.shown !== undefined && target.shown !== null && target.shown !== '' ? Number(target.shown) : null;
  const differs = d?.status === 'success' && shown !== null && Number.isFinite(shown) && shown !== computed;

  const normalized = useMemo(() => (d?.curve ?? []).filter((c) => c.rci !== null && c.rci !== undefined)
    .sort((a, b) => b.rci - a.rci).slice(0, 80).map((c, i) => ({ ...c, pos: i + 1 })), [d]);
  const timeline = useMemo(() => (d?.timeline ?? []).map((r) => ({ ...r, label: r.partial ? `${r.year}*` : String(r.year) })), [d]);
  const fieldName = (f) => (f ? t(`hirsch.asjc.${f}`, { defaultValue: f }) : t('hirsch.field_unknown'));

  return (
    <div className="fixed inset-0 z-[80]" role="presentation">
      <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-labelledby="hirsch-drawer-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-[640px] flex-col bg-slate-50 shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-cyan-700">{t(focus === 'i10' ? 'hirsch.eyebrow_i10' : 'hirsch.eyebrow_h')}</p>
            <h2 id="hirsch-drawer-title" className="mt-1 truncate text-lg font-semibold text-slate-900">{name}</h2>
            {d?.kind && <p className="text-[12px] text-slate-500">{t(`hirsch.kind_${d.kind}`)}</p>}
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('hirsch.close')}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="h-5 w-5" /></button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {state.loading && <p className="py-16 text-center text-slate-500">{t('hirsch.loading')}</p>}
          {!state.loading && (state.error || d?.status === 'empty') && (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t(state.error ? 'hirsch.error' : 'hirsch.empty')}</p>
          )}

          {d?.status === 'success' && (
            <>
              <p className="text-[14px] leading-relaxed text-slate-700">
                {focus === 'i10'
                  ? t('hirsch.explain_i10', { i10: fmt(s.i10), n: fmt(s.works) })
                  : t('hirsch.explain_h', { h: fmt(h), n: fmt(s.works), next: fmt(h + 1) })}
              </p>
              {differs && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{t('hirsch.differs', { shown: fmt(shown), computed: fmt(computed), n: fmt(s.works) })}</p>}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Kpi label="h-index" value={fmt(s.hIndex)} accent={focus === 'h'} />
                <Kpi label="i10-index" value={fmt(s.i10)} accent={focus === 'i10'} />
                <Kpi label={t('hirsch.k_citations')} value={fmt(s.citations)}
                  hint={s.citingDocuments !== null && s.citingDocuments !== undefined ? t('hirsch.k_citing', { n: fmt(s.citingDocuments) }) : null} />
                <Kpi label={t('hirsch.k_works')} value={fmt(s.works)} hint={s.firstYear ? t('hirsch.k_since', { y: s.firstYear }) : null} />
                <Kpi label={t('hirsch.k_m')} value={fmt(s.mQuotient, 2)} hint={t('hirsch.k_m_hint')} />
                <Kpi label={t('hirsch.k_mncs')} value={s.mncs === null ? '—' : `${fmt(s.mncs, 2)}×`} hint={t('hirsch.k_mncs_hint')} />
                <Kpi label={t('hirsch.k_above')} value={s.aboveAverage === null ? '—' : `${fmt(s.aboveAverage, 1)}%`} hint={t('hirsch.k_above_hint')} />
                <Kpi label={t('hirsch.k_coverage')} value={s.yearCoverage === null ? '—' : `${fmt(s.yearCoverage, 1)}%`} hint={t('hirsch.k_coverage_hint')} />
              </div>
              {s.citingDocuments !== null && s.citingDocuments !== undefined && (
                <p className="text-[12px] text-slate-500">{t('hirsch.citing_note', { docs: fmt(s.citingDocuments), links: fmt(s.citationLinks), c: fmt(s.citations) })}</p>
              )}

              <Section title={t('hirsch.curve_title')} lead={t(mode === 'raw' ? 'hirsch.curve_lead_raw' : 'hirsch.curve_lead_norm')}>
                <div className="mb-3 inline-flex rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('hirsch.mode_label')}>
                  {['raw', 'normalized'].map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                      className={`rounded-lg px-3 py-1.5 text-[13px] font-medium ${mode === m ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
                      {t(`hirsch.mode_${m}`)}
                    </button>
                  ))}
                </div>
                {mode === 'raw' ? (
                  <HirschCurve tone="light" curve={(d.curve ?? []).slice(0, 120)} h={h} fmt={fmt} height={300}
                    onOpen={(c) => { onClose(); navigate(doiPath(c.doi)); }}
                    labels={{
                      aria: t('curve.aria', { h }), hint: t('curve.hint'), empty: t('curve.empty'),
                      x_axis: t('curve.x_axis'), y_axis: t('curve.y_axis'), i10_line: t('curve.i10_line'),
                      legend_core: t('curve.legend_core', { h }), legend_tail: t('curve.legend_tail'), legend_diag: t('curve.legend_diag'), legend_i10: t('curve.legend_i10'),
                      cites: (n) => t('curve.cites', { n }),
                    }} />
                ) : normalized.length ? (
                  <>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={normalized} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={normalized.length > 50 ? 0 : '12%'}
                        onClick={(st) => { const c = st?.activeTooltipIndex != null ? normalized[Number(st.activeTooltipIndex)] : null; if (c?.doi) { onClose(); navigate(doiPath(c.doi)); } }}>
                        <CartesianGrid vertical={false} stroke="rgba(100,116,139,0.14)" />
                        <XAxis dataKey="pos" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} ticks={[1, normalized.length]} tickFormatter={(v) => `#${v}`} />
                        <YAxis scale="sqrt" domain={[0, 'auto']} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} width={36} tickFormatter={(v) => `${fmt(v, 1)}×`} />
                        <Tooltip cursor={{ fill: 'rgba(15,23,42,0.04)' }} content={<TipBox render={(p) => {
                          const c = p[0].payload;
                          return (<>
                            {c.title && <p className="line-clamp-2 font-medium text-slate-900">{c.title}</p>}
                            <p className="mt-1 text-slate-600">{t('hirsch.tip_norm', { rci: fmt(c.rci, 2), c: fmt(c.citations), e: fmt(c.expected, 1), y: c.year ?? '—', f: fieldName(c.ref === 'field' ? c.field : null) })}</p>
                          </>);
                        }} />} />
                        <ReferenceLine y={1} stroke="#d97706" strokeDasharray="5 5" label={{ value: t('hirsch.avg_line'), position: 'insideTopRight', fill: '#d97706', fontSize: 10 }} />
                        <Bar dataKey="rci" isAnimationActive={false}>
                          {normalized.map((c) => <Cell key={c.doi ?? c.rank} cursor={c.doi ? 'pointer' : 'default'} fill={c.rci >= 1 ? '#0891b2' : '#cbd5e1'} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <p className="mt-2 text-[12px] text-slate-500">{t('hirsch.norm_note', { n: fmt(s.normalized), total: fmt(s.works) })}</p>
                  </>
                ) : <p className="text-[13px] text-slate-500">{t('hirsch.norm_empty')}</p>}
              </Section>

              {timeline.length > 1 && (
                <Section title={t('hirsch.time_title')} lead={t('hirsch.time_lead')}>
                  <ResponsiveContainer width="100%" height={260}>
                    <ComposedChart data={timeline} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                      <CartesianGrid vertical={false} stroke="rgba(100,116,139,0.14)" />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} minTickGap={8} />
                      <YAxis yAxisId="i" allowDecimals={false} tick={{ fontSize: 10, fill: '#0e7490' }} tickLine={false} axisLine={false} width={32} />
                      <YAxis yAxisId="c" orientation="right" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} width={40} tickFormatter={(v) => fmt(v)} />
                      <Tooltip content={<TipBox render={(p, label) => (<>
                        <p className="font-semibold text-slate-900">{label}</p>
                        {p.map((x) => <p key={x.dataKey} style={{ color: x.color }}>{x.name}: {fmt(x.value)}</p>)}
                      </>)} />} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="c" dataKey="citations" name={t('hirsch.t_citations')} fill="#e2e8f0" radius={[2, 2, 0, 0]} />
                      <Line yAxisId="i" type="stepAfter" dataKey="h" name="h-index" stroke="#0891b2" strokeWidth={2.2} dot={false} />
                      <Line yAxisId="i" type="stepAfter" dataKey="i10" name="i10-index" stroke="#d97706" strokeWidth={1.8} dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                  <p className="mt-2 text-[12px] text-slate-500">{t('hirsch.time_note', { cov: fmt(s.yearCoverage, 1) })}</p>
                </Section>
              )}

              {(s.nextH?.candidates?.length > 0 || s.nearI10?.length > 0) && (
                <Section title={t('hirsch.next_title')}>
                  {s.nextH?.candidates?.length > 0 && (
                    <>
                      <p className="text-[13px] text-slate-600">{t('hirsch.next_h', { next: fmt(h + 1), need: fmt(s.nextH.need) })}</p>
                      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                        {s.nextH.candidates.map((c) => (
                          <li key={`h${c.rank}`} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                            <span className="min-w-0 truncate text-slate-800">#{c.rank} · {c.title ? <RichText text={c.title} /> : '—'}</span>
                            <span className="shrink-0 font-mono text-slate-600">{fmt(c.citations)} <span className="text-cyan-700">+{fmt(c.gap)}</span></span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {s.nearI10?.length > 0 && (
                    <>
                      <p className="mt-4 text-[13px] text-slate-600">{t('hirsch.near_i10')}</p>
                      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                        {s.nearI10.map((c, i) => (
                          <li key={`i${i}`} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                            <span className="min-w-0 truncate text-slate-800">{c.title ? <RichText text={c.title} /> : '—'}</span>
                            <span className="shrink-0 font-mono text-slate-600">{fmt(c.citations)} <span className="text-amber-700">+{fmt(c.gap)}</span></span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </Section>
              )}

              {(d.fields ?? []).length > 0 && (
                <Section title={t('hirsch.fields_title')} lead={t('hirsch.fields_lead')}>
                  <ul className="space-y-1.5">
                    {d.fields.map((f) => (
                      <li key={f.field ?? 'none'} className="flex items-center justify-between gap-3 text-[13px]">
                        <span className="min-w-0 truncate text-slate-800">{fieldName(f.field)}</span>
                        <span className="shrink-0 font-mono text-slate-600">{t('hirsch.field_row', { n: fmt(f.works), m: f.mncs === null ? '—' : `${fmt(f.mncs, 2)}×` })}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              <Section title={t('hirsch.method_title')}>
                <ul className="list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-slate-500">
                  {['m1', 'm2', 'm3', 'm4'].map((k) => <li key={k}>{t(`hirsch.${k}`)}</li>)}
                </ul>
              </Section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

export function HirschProvider({ children }) {
  const [target, setTarget] = useState(null);
  const open = useCallback((id, opts = {}) => setTarget({ id, ...opts }), []);
  const close = useCallback(() => setTarget(null), []);
  const value = useMemo(() => ({ open, close }), [open, close]);
  return (
    <HirschCtx.Provider value={value}>
      {children}
      {target && <Drawer target={target} onClose={close} />}
    </HirschCtx.Provider>
  );
}

export default HirschProvider;

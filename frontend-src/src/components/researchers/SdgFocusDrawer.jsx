import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import SideDrawer from '../shared/SideDrawer';
import Pagination from '../shared/Pagination';
import RichText from '../shared/RichText';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';
import { doiPath } from '../../utils/doi';

/*
 * Panel samping satu SDG pada profil peneliti: mengapa SDG ini tersemat — berapa karya yang
 * dipetakan mesin SDG Sciecola, seberapa yakin (tingkat keyakinan & skor komponen), peran
 * kontribusinya, jalur kontribusi, kata kunci bukti, perkembangan per tahun, SDG yang menyertai,
 * dan daftar karya beserta kutipan buktinya.
 * Data: /api/researcher_sdg.php (src/Researcher/SdgFocus.php), disimpan di memori per ORCID+SDG.
 */

const cache = new Map();
const PER_PAGE = 10;
const LEVEL_COLORS = { high: '#0f766e', middle: '#14b8a6', low: '#99f6e4' };
const TYPE_COLORS = { active: '#4f46e5', relevant: '#818cf8', discussant: '#c7d2fe', not_relevant: '#e2e8f0' };

/** Ikon SDG resmi (SVG yang sudah ada); nomor berwarna bila berkas tidak termuat. */
export const SdgIcon = ({ n, className = 'h-7 w-7' }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded font-mono text-[10px] font-bold text-white ${className}`} style={{ backgroundColor: SDG_COLORS[n] || '#6366f1' }}>
    {n}
    <img src={`/assets/sdgs/icons/sdg-${n}.svg`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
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
    <p className="mt-1 font-mono text-[18px] font-semibold text-slate-900">{value}</p>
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

export default function SdgFocusDrawer({ orcid, name, sdg, onClose, onPickSdg }) {
  const { t, i18n } = useTranslation(['researcher', 'article_profile']);
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const fmt = useCallback((v, d = 0) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: d })), [locale]);
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [page, setPage] = useState(1);
  const key = `${orcid}:${sdg}`;
  const color = SDG_COLORS[sdg] || '#6366f1';

  useEffect(() => {
    setPage(1);
    if (cache.has(key)) { setState({ loading: false, data: cache.get(key), error: null }); return undefined; }
    const ctrl = new AbortController();
    setState({ loading: true, data: null, error: null });
    fetch(`/api/researcher_sdg.php?orcid=${encodeURIComponent(orcid)}&sdg=${sdg}`, { signal: ctrl.signal, credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => {
        if (d.status === 'success' || d.status === 'empty') { cache.set(key, d); setState({ loading: false, data: d, error: null }); }
        else setState({ loading: false, data: null, error: 'error' });
      })
      .catch((e) => { if (e?.name !== 'AbortError') setState({ loading: false, data: null, error: 'error' }); });
    return () => ctrl.abort();
  }, [key, orcid, sdg]);

  const d = state.data;
  const s = d?.stats ?? {};
  const typeLabel = (k) => t(`article_profile:contributor.${k}.label`);
  const levelLabel = (k) => t(`article_profile:levels.${k}`);

  const levels = ['high', 'middle', 'low'].map((k) => ({ key: k, label: levelLabel(k), value: s.levels?.[k] ?? 0, color: LEVEL_COLORS[k] }));
  const types = ['active', 'relevant', 'discussant', 'not_relevant'].map((k) => ({ key: k, label: typeLabel(k), desc: t(`article_profile:contributor.${k}.desc`), value: s.types?.[k] ?? 0, color: TYPE_COLORS[k] })).filter((r) => r.value > 0);
  const comps = ['keyword', 'similarity', 'substantive', 'causal']
    .filter((k) => d?.components?.[k] !== null && d?.components?.[k] !== undefined)
    .map((k) => ({ key: k, label: t(`sdgd.comp_${k}`), desc: t(`sdgd.comp_${k}_desc`), value: Number(d.components[k]), color }));
  const works = d?.works ?? [];
  const pages = Math.max(1, Math.ceil(works.length / PER_PAGE));
  const shown = works.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const period = s.firstYear ? (s.firstYear === s.lastYear ? String(s.firstYear) : `${s.firstYear}–${s.lastYear}`) : '—';

  return (
    <SideDrawer labelId="sdg-drawer-title" onClose={onClose} closeLabel={t('hirsch.close')} width="max-w-[680px]"
      eyebrow={t('sdgd.eyebrow', { n: sdg })} title={t(`sdg_names.${sdg}`)} subtitle={name}
      icon={<SdgIcon n={sdg} className="h-12 w-12 text-[14px]" />}>
      {state.loading && <p className="py-16 text-center text-slate-500">{t('hirsch.loading')}</p>}
      {!state.loading && (state.error || d?.status === 'empty') && (
        <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t(state.error ? 'hirsch.error' : 'sdgd.empty')}</p>
      )}

      {d?.status === 'success' && (
        <>
          <p className="text-[14px] leading-relaxed text-slate-700">
            {t('sdgd.explain', { n: fmt(s.works), total: fmt(s.allWorks), pct: fmt(s.share, 1), sdg, name: t(`sdg_names.${sdg}`) })}
            {s.dominant && <> {t('sdgd.explain_role', { role: typeLabel(s.dominant).toLowerCase(), desc: t(`article_profile:contributor.${s.dominant}.desc`) })}</>}
          </p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi label={t('sdgd.k_works')} value={fmt(s.works)} hint={t('sdgd.k_works_hint', { pct: fmt(s.share, 1) })} />
            <Kpi label={t('sdgd.k_citations')} value={fmt(s.citations)} />
            <Kpi label={t('sdgd.k_conf')} value={s.avgConfidence === null ? '—' : `${fmt(s.avgConfidence * 100, 1)}%`} hint={t('sdgd.k_conf_hint')} />
            <Kpi label={t('sdgd.k_period')} value={period} />
          </div>

          <Section title={t('sdgd.level_title')} lead={t('sdgd.level_lead')}>
            <HBars rows={levels} fmt={fmt} />
          </Section>

          {types.length > 0 && (
            <Section title={t('sdgd.type_title')} lead={t('sdgd.type_lead')}>
              <HBars rows={types} fmt={fmt} />
            </Section>
          )}

          {comps.length > 0 && (
            <Section title={t('sdgd.comp_title')} lead={t('sdgd.comp_lead')}>
              <HBars rows={comps} fmt={fmt} dec={2} max={1} />
            </Section>
          )}

          {(d.years ?? []).length > 1 && (
            <Section title={t('sdgd.year_title')}>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={d.years} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="rgba(100,116,139,0.14)" />
                  <XAxis dataKey="year" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} minTickGap={6} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} width={28} />
                  <Tooltip cursor={{ fill: 'rgba(15,23,42,0.04)' }} content={<Tip render={(r) => <p><span className="font-semibold text-slate-900">{r.year}</span> · {t('sdgd.year_tip', { n: fmt(r.works) })}</p>} />} />
                  <Bar dataKey="works" fill={color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </Section>
          )}

          {((d.keywords ?? []).length > 0 || (d.pathways ?? []).length > 0) && (
            <Section title={t('sdgd.evidence_title')} lead={t('sdgd.evidence_lead')}>
              {(d.keywords ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {d.keywords.map((k) => (
                    <span key={k.keyword} className="rounded-full border px-2.5 py-1 text-[12px] text-slate-700" style={{ borderColor: `${color}55`, backgroundColor: `${color}10` }}>
                      {k.keyword} <span className="font-mono text-slate-400">{fmt(k.works)}</span>
                    </span>
                  ))}
                </div>
              )}
              {(d.pathways ?? []).length > 0 && (
                <ul className="mt-3 space-y-1 text-[13px] text-slate-700">
                  {d.pathways.map((p) => (
                    <li key={p.text} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate"><span className="text-slate-500">{t('sdgd.pathway')}:</span> {String(p.text).replace(/_/g, ' ')}</span>
                      <span className="shrink-0 font-mono text-slate-500">{t('sdgd.n_works', { n: fmt(p.works) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {(d.coSdgs ?? []).length > 0 && (
            <Section title={t('sdgd.co_title')} lead={t('sdgd.co_lead')}>
              <div className="flex flex-wrap gap-2">
                {d.coSdgs.map((c) => (
                  <button key={c.sdg} type="button" onClick={() => onPickSdg?.(c.sdg)} title={t(`sdg_names.${c.sdg}`)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1 pr-3 text-[13px] text-slate-700 hover:border-slate-400">
                    <SdgIcon n={c.sdg} className="h-8 w-8" />{t('sdgd.n_works', { n: fmt(c.works) })}
                  </button>
                ))}
              </div>
            </Section>
          )}

          <Section title={t('sdgd.works_title')} lead={d.hidden ? t('sdgd.works_hidden') : t('sdgd.works_lead')}>
            <ol className="space-y-2.5">
              {shown.map((w, i) => (
                <li key={w.doi ?? `${page}-${i}`} className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {w.title ? (w.doi
                        ? <Link to={doiPath(w.doi)} onClick={onClose} className="line-clamp-2 text-[14px] font-medium leading-snug text-slate-900 hover:text-indigo-700"><RichText text={w.title} /></Link>
                        : <p className="line-clamp-2 text-[14px] font-medium text-slate-900"><RichText text={w.title} /></p>)
                        : <p className="text-[14px] text-slate-400">{t('sdgd.title_hidden')}</p>}
                      <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[12px] text-slate-500">
                        {w.year && <span>{w.year}</span>}
                        <span>{t('sdgd.cites', { n: fmt(w.citations) })}</span>
                        {w.type && <span className="rounded px-1.5 py-px font-medium" style={{ backgroundColor: `${TYPE_COLORS[w.type]}55`, color: '#312e81' }}>{typeLabel(w.type)}</span>}
                        {w.level && <span className="rounded px-1.5 py-px font-medium" style={{ backgroundColor: `${LEVEL_COLORS[w.level]}40`, color: '#134e4a' }}>{t('sdgd.level_chip', { l: levelLabel(w.level) })}</span>}
                      </p>
                    </div>
                    <p className="shrink-0 text-right font-mono text-[16px] font-semibold text-slate-900" title={t('sdgd.k_conf')}>
                      {w.confidence === null ? '—' : `${fmt(w.confidence * 100, 0)}%`}
                      <span className="block text-[9px] font-normal uppercase tracking-[0.12em] text-slate-400">{t('sdgd.conf_short')}</span>
                    </p>
                  </div>
                  {w.evidence && <p className="mt-2 border-l-2 pl-2.5 text-[12px] leading-relaxed text-slate-600" style={{ borderColor: color }}>…<Evidence text={w.evidence} color={color} />…</p>}
                </li>
              ))}
            </ol>
            {pages > 1 && <Pagination variant="nav" page={page} totalPages={pages} total={works.length} pageSize={PER_PAGE} onPageChange={setPage} className="mt-3" />}
          </Section>

          <Section title={t('hirsch.method_title')}>
            <ul className="list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-slate-500">
              {['m1', 'm2', 'm3'].map((k) => <li key={k}>{t(`sdgd.${k}`)}</li>)}
            </ul>
          </Section>
        </>
      )}
    </SideDrawer>
  );
}

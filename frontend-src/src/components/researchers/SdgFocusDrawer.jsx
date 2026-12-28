import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import SideDrawer from '../shared/SideDrawer';
import Pagination from '../shared/Pagination';
import RichText from '../shared/RichText';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';
import {
  ComponentBars, CoSdgs, Evidence, HBars, KeywordChips, Kpi, LEVEL_COLORS, Section, SdgLogo, TYPE_COLORS,
} from '../shared/SdgAnalysis';
import { doiPath } from '../../utils/doi';

export { SdgIcon, SdgLogo, Evidence, HBars, Kpi, Section } from '../shared/SdgAnalysis';

/*
 * Panel samping satu SDG pada profil peneliti. Urutan bagian sama dengan panel SDG profil artikel
 * (shared/SdgAnalysis.jsx): ringkasan & 4 angka → skor komponen → bukti → SDG yang menyertai,
 * lalu bagian khusus kumpulan karya: sebaran tingkat & tipe kontribusi, karya per tahun, daftar karya.
 * Data: /api/researcher_sdg.php (src/Researcher/SdgFocus.php), disimpan di memori per ORCID+SDG.
 */

const cache = new Map();
const PER_PAGE = 10;
const argmax = (obj) => Object.entries(obj ?? {}).reduce((m, [k, v]) => (v > (m?.[1] ?? 0) ? [k, v] : m), null)?.[0] ?? null;

export default function SdgFocusDrawer({ orcid, name, sdg, onClose, onPickSdg }) {
  const { t, i18n } = useTranslation(['researcher', 'common_ui']);
  const tc = (k, o) => t(`common_ui:${k}`, o);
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
  const typeLabel = (k) => tc(`sdg_analysis.contributor.${k}.label`);
  const levelLabel = (k) => tc(`sdg_analysis.levels.${k}`);
  const domLevel = argmax(s.levels);
  const levels = ['high', 'middle', 'low'].map((k) => ({ key: k, label: levelLabel(k), value: s.levels?.[k] ?? 0, color: LEVEL_COLORS[k] }));
  const types = ['active', 'relevant', 'discussant', 'not_relevant'].map((k) => ({ key: k, label: typeLabel(k), desc: tc(`sdg_analysis.contributor.${k}.desc`), value: s.types?.[k] ?? 0, color: TYPE_COLORS[k] })).filter((r) => r.value > 0);
  const works = d?.works ?? [];
  const pages = Math.max(1, Math.ceil(works.length / PER_PAGE));
  const shown = works.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const period = s.firstYear ? (s.firstYear === s.lastYear ? String(s.firstYear) : `${s.firstYear}–${s.lastYear}`) : null;

  return (
    <SideDrawer labelId="sdg-drawer-title" onClose={onClose} closeLabel={tc('sdg_analysis.close')} width="max-w-[680px]"
      eyebrow={tc('sdg_analysis.eyebrow', { n: sdg })} title={tc(`sdg_analysis.names.${sdg}`)} subtitle={name}
      icon={<SdgLogo n={sdg} className="h-14 w-14" />}>
      {state.loading && <p className="py-16 text-center text-slate-500">{t('hirsch.loading')}</p>}
      {!state.loading && (state.error || d?.status === 'empty') && (
        <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t(state.error ? 'hirsch.error' : 'sdgd.empty')}</p>
      )}

      {d?.status === 'success' && (
        <>
          {/* 1 Ringkasan */}
          <p className="text-[14px] leading-relaxed text-slate-700">
            {t('sdgd.explain', { n: fmt(s.works), total: fmt(s.allWorks), pct: fmt(s.share, 1), sdg, name: tc(`sdg_analysis.names.${sdg}`) })}
            {s.dominant && <> {t('sdgd.explain_role', { role: typeLabel(s.dominant).toLowerCase(), desc: tc(`sdg_analysis.contributor.${s.dominant}.desc`) })}</>}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi label={tc('sdg_analysis.k_conf_avg')} value={s.avgConfidence === null || s.avgConfidence === undefined ? '—' : `${fmt(s.avgConfidence * 100, 1)}%`} />
            <Kpi label={tc('sdg_analysis.k_level_dominant')} value={domLevel ? levelLabel(domLevel) : '—'} />
            <Kpi label={tc('sdg_analysis.k_type_dominant')} value={s.dominant ? typeLabel(s.dominant) : '—'} />
            <Kpi label={t('sdgd.k_works')} value={fmt(s.works)} hint={t('sdgd.k_works_hint2', { pct: fmt(s.share, 1), c: fmt(s.citations), p: period ?? '—' })} />
          </div>

          {/* 2 Skor komponen */}
          <Section title={tc('sdg_analysis.comp_title')} lead={t('sdgd.comp_lead_avg')}>
            <ComponentBars components={d.components} color={color} t={tc} fmt={fmt} />
          </Section>

          {/* 3 Bukti */}
          {((d.keywords ?? []).length > 0 || (d.pathways ?? []).length > 0) && (
            <Section title={tc('sdg_analysis.evidence_title')} lead={t('sdgd.evidence_lead')}>
              {(d.keywords ?? []).length > 0 && <KeywordChips keywords={d.keywords.map((k) => ({ keyword: k.keyword, n: k.works }))} color={color} fmt={fmt} />}
              {(d.pathways ?? []).length > 0 && (
                <ul className="mt-3 space-y-1 text-[13px] text-slate-700">
                  {d.pathways.map((p) => (
                    <li key={p.text} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate"><span className="text-slate-500">{tc('sdg_analysis.pathway')}:</span> {String(p.text).replace(/_/g, ' ')}</span>
                      <span className="shrink-0 font-mono text-slate-500">{t('sdgd.n_works', { n: fmt(p.works) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {/* 4 SDG yang menyertai */}
          {(d.coSdgs ?? []).length > 0 && (
            <Section title={tc('sdg_analysis.co_title')} lead={t('sdgd.co_lead')}>
              <CoSdgs items={d.coSdgs.map((c) => ({ sdg: c.sdg, value: t('sdgd.n_works', { n: fmt(c.works) }) }))} onPick={onPickSdg} t={tc} />
            </Section>
          )}

          {/* Khusus kumpulan karya */}
          <Section title={tc('sdg_analysis.dist_title')} lead={t('sdgd.dist_lead')}>
            <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{tc('sdg_analysis.k_level')}</p>
            <HBars rows={levels} fmt={fmt} />
            {types.length > 0 && (
              <>
                <p className="mb-1 mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{tc('sdg_analysis.k_type')}</p>
                <HBars rows={types} fmt={fmt} />
              </>
            )}
          </Section>

          {(d.years ?? []).length > 1 && (
            <Section title={t('sdgd.year_title')}>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={d.years} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="rgba(100,116,139,0.14)" />
                  <XAxis dataKey="year" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} minTickGap={6} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} width={28} />
                  <Tooltip cursor={{ fill: 'rgba(15,23,42,0.04)' }} formatter={(v) => [t('sdgd.year_tip', { n: fmt(v) }), '']} />
                  <Bar dataKey="works" fill={color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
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
                        {w.level && <span className="rounded px-1.5 py-px font-medium" style={{ backgroundColor: `${LEVEL_COLORS[w.level]}40`, color: '#134e4a' }}>{tc('sdg_analysis.level_chip', { l: levelLabel(w.level) })}</span>}
                      </p>
                    </div>
                    <p className="shrink-0 text-right font-mono text-[16px] font-semibold text-slate-900" title={tc('sdg_analysis.k_conf')}>
                      {w.confidence === null ? '—' : `${fmt(w.confidence * 100, 0)}%`}
                      <span className="block text-[9px] font-normal uppercase tracking-[0.12em] text-slate-400">{tc('sdg_analysis.conf_short')}</span>
                    </p>
                  </div>
                  {w.evidence && <p className="mt-2 border-l-2 pl-2.5 text-[12px] leading-relaxed text-slate-600" style={{ borderColor: color }}>…<Evidence text={w.evidence} color={color} />…</p>}
                </li>
              ))}
            </ol>
            {pages > 1 && <Pagination variant="nav" page={page} totalPages={pages} total={works.length} pageSize={PER_PAGE} onPageChange={setPage} className="mt-3" />}
          </Section>

          <Section title={tc('sdg_analysis.method_title')}>
            <ul className="list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-slate-500">
              <li>{tc('sdg_analysis.m1')}</li><li>{tc('sdg_analysis.m2')}</li><li>{t('sdgd.m_scope')}</li>
            </ul>
          </Section>
        </>
      )}
    </SideDrawer>
  );
}

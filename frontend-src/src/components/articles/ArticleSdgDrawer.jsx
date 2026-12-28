import React from 'react';
import { useTranslation } from 'react-i18next';
import SideDrawer from '../shared/SideDrawer';
import SdgRadar from './SdgRadar';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';
import {
  COMPONENTS, ComponentBars, CoSdgs, Evidence, KeywordChips, Kpi, Section, SdgLogo, contributorKey, levelKey,
} from '../shared/SdgAnalysis';

export { contributorKey, levelKey } from '../shared/SdgAnalysis';

/*
 * Panel samping satu SDG pada profil artikel. Urutan bagian sama dengan panel SDG profil peneliti
 * (shared/SdgAnalysis.jsx): ringkasan & 4 angka → skor komponen (+ radar komponen semua SDG
 * artikel ini) → bukti (kata kunci, kutipan teks, pernyataan sebab-akibat, jalur kontribusi)
 * → SDG yang menyertai → catatan metode.
 * Data sudah ada di respons article_profile.php (sdgs[]), tanpa permintaan tambahan.
 */

export default function ArticleSdgDrawer({ sdg: s, all, onPick, onClose }) {
  const { t, i18n } = useTranslation(['article_profile', 'common_ui']);
  const tc = (k, o) => t(`common_ui:${k}`, o);
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v, d = 0) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: d }));
  const col = SDG_COLORS[s.sdg] || '#6366f1';
  const lv = levelKey(s.level);
  const ck = contributorKey(s.contributorType);
  const evidence = s.evidence ?? [];
  const kw = [...new Map(evidence.filter((e) => e.keyword).map((e) => [e.keyword.toLowerCase(), e.keyword])).values()].map((k) => ({ keyword: k }));
  const others = all.filter((x) => x.sdg !== s.sdg);

  return (
    <SideDrawer labelId="article-sdg-drawer" onClose={onClose} closeLabel={tc('sdg_analysis.close')} width="max-w-[680px]"
      eyebrow={tc('sdg_analysis.eyebrow', { n: s.sdg })} title={tc(`sdg_analysis.names.${s.sdg}`)} subtitle={t('asd.subtitle')}
      icon={<SdgLogo n={s.sdg} className="h-14 w-14" />}>
      {/* 1 Ringkasan */}
      <p className="text-[14px] leading-relaxed text-slate-700">
        {t('asd.explain', { n: s.sdg, name: tc(`sdg_analysis.names.${s.sdg}`), conf: s.confidence !== null && s.confidence !== undefined ? fmt(s.confidence * 100) : '—' })}
        {lv && <> {t('asd.explain_level', { level: tc(`sdg_analysis.levels.${lv}`) })}</>}
        {ck && <> {t('asd.explain_type', { type: tc(`sdg_analysis.contributor.${ck}.label`).toLowerCase(), desc: tc(`sdg_analysis.contributor.${ck}.desc`) })}</>}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label={tc('sdg_analysis.k_conf')} value={s.confidence !== null && s.confidence !== undefined ? `${fmt(s.confidence * 100)}%` : '—'} />
        <Kpi label={tc('sdg_analysis.k_level')} value={lv ? tc(`sdg_analysis.levels.${lv}`) : '—'} />
        <Kpi label={tc('sdg_analysis.k_type')} value={ck ? tc(`sdg_analysis.contributor.${ck}.label`) : '—'} />
        <Kpi label={t('asd.k_evidence')} value={fmt(evidence.length)} hint={t('asd.k_evidence_hint', { n: fmt(kw.length) })} />
      </div>

      {/* 2 Skor komponen */}
      <Section title={tc('sdg_analysis.comp_title')} lead={t('asd.comp_lead')}>
        <ComponentBars components={s.components} color={col} t={tc} fmt={fmt} />
      </Section>

      {/* Radar: empat komponen setiap SDG yang ditetapkan; SDG ini disorot, klik SDG lain untuk berpindah */}
      {all.some((x) => x.components) && (
        <Section title={t('asd.radar_title')} lead={t('asd.radar_lead')}>
          <div className="mx-auto max-w-[380px] rounded-2xl bg-[#0a0718] p-4">
            <SdgRadar items={all.filter((x) => x.components)} selected={s.sdg} onSelect={(n) => onPick?.(n)} className="w-full"
              labels={{
                aria: t('radar.aria'), confidence: t('radar.confidence'),
                level: (l) => tc(`sdg_analysis.levels.${levelKey(l) ?? 'low'}`),
                axes: Object.fromEntries(COMPONENTS.map((k) => [k, tc(`sdg_analysis.comp.${k}`)])),
              }} />
          </div>
        </Section>
      )}

      {/* 3 Bukti */}
      <Section title={tc('sdg_analysis.evidence_title')} lead={t('asd.evidence_lead')}>
        {kw.length > 0 && <KeywordChips keywords={kw} color={col} fmt={fmt} />}
        {evidence.length === 0 ? <p className="text-[13px] text-slate-500">{tc('sdg_analysis.no_detail')}</p> : (
          <ul className="mt-3 space-y-2">
            {evidence.filter((e) => e.context).map((e, k) => (
              <li key={k} className="border-l-2 pl-3 text-[13px] leading-relaxed text-slate-700" style={{ borderColor: col }}><Evidence text={e.context} color={col} /></li>
            ))}
          </ul>
        )}
        {(s.causal ?? []).length > 0 && (
          <>
            <p className="mb-2 mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{tc('sdg_analysis.causal')}</p>
            <ul className="space-y-2">
              {s.causal.map((c, k) => <li key={k} className="border-l-2 border-dashed pl-3 text-[13px] leading-relaxed text-slate-600" style={{ borderColor: col }}><Evidence text={c} color={col} /></li>)}
            </ul>
          </>
        )}
        {s.pathway && <p className="mt-4 text-[13px] text-slate-700"><span className="text-slate-500">{tc('sdg_analysis.pathway')}:</span> {String(s.pathway).replace(/_/g, ' ')}</p>}
      </Section>

      {/* 4 SDG yang menyertai */}
      {others.length > 0 && (
        <Section title={tc('sdg_analysis.co_title')} lead={t('asd.co_lead')}>
          <CoSdgs items={others.map((x) => ({ sdg: x.sdg, value: x.confidence !== null && x.confidence !== undefined ? `${fmt(x.confidence * 100)}%` : '—' }))} onPick={onPick} t={tc} />
        </Section>
      )}

      <Section title={tc('sdg_analysis.method_title')}>
        <ul className="list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-slate-500">
          <li>{tc('sdg_analysis.m1')}</li><li>{tc('sdg_analysis.m2')}</li><li>{t('asd.m_scope')}</li>
        </ul>
      </Section>
    </SideDrawer>
  );
}

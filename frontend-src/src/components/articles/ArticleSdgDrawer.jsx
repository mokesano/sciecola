import React from 'react';
import { useTranslation } from 'react-i18next';
import SideDrawer from '../shared/SideDrawer';
import SdgRadar from './SdgRadar';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';
import { Evidence, HBars, Kpi, Section, SdgIcon } from '../researchers/SdgFocusDrawer';

/*
 * Panel samping satu SDG pada profil artikel: mengapa artikel ini dipetakan ke SDG tersebut —
 * keyakinan & tingkatnya, tipe kontribusi, jalur kontribusi, empat skor komponen mesin SDG
 * (radar + batang), dan kutipan teks yang menjadi bukti. Data sudah ada di respons
 * article_profile.php (sdgs[]), jadi tidak ada permintaan tambahan.
 */

const COMPONENTS = ['keyword', 'similarity', 'substantive', 'causal'];
export const levelKey = (l) => {
  const k = String(l ?? '').toLowerCase();
  return k === 'high' ? 'high' : k === 'middle' || k === 'medium' ? 'middle' : k === 'low' ? 'low' : null;
};
export const contributorKey = (type) => ({
  'active contributor': 'active', 'relevant contributor': 'relevant', discutor: 'discussant', discussant: 'discussant', 'not relevant': 'not_relevant',
}[String(type ?? '').toLowerCase()] ?? null);

export default function ArticleSdgDrawer({ sdg: s, all, onPick, onClose }) {
  const { t, i18n } = useTranslation(['article_profile', 'researcher']);
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v, d = 0) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: d }));
  const col = SDG_COLORS[s.sdg] || '#6366f1';
  const lv = levelKey(s.level);
  const ck = contributorKey(s.contributorType);
  const radarItems = all.filter((x) => x.components);
  const comps = s.components ? COMPONENTS.filter((k) => s.components[k] !== null && s.components[k] !== undefined)
    .map((k) => ({ key: k, label: t(`components.${k}`), desc: t(`asd.comp_${k}_desc`), value: Number(s.components[k]), color: col })) : [];

  return (
    <SideDrawer labelId="article-sdg-drawer" onClose={onClose} closeLabel={t('asd.close')} width="max-w-[640px]"
      eyebrow={t('asd.eyebrow', { n: s.sdg })} title={t(`sdg_names.${s.sdg}`)} subtitle={t('asd.subtitle')}
      icon={<SdgIcon n={s.sdg} className="h-12 w-12 text-[14px]" />}>
      <p className="text-[14px] leading-relaxed text-slate-700">
        {t('asd.explain', { n: s.sdg, name: t(`sdg_names.${s.sdg}`), conf: s.confidence !== null && s.confidence !== undefined ? fmt(s.confidence * 100) : '—' })}
        {lv && <> {t('asd.explain_level', { level: t(`levels.${lv}`) })}</>}
        {ck && <> {t('asd.explain_type', { type: t(`contributor.${ck}.label`).toLowerCase(), desc: t(`contributor.${ck}.desc`) })}</>}
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label={t('asd.k_conf')} value={s.confidence !== null && s.confidence !== undefined ? `${fmt(s.confidence * 100)}%` : '—'} />
        <Kpi label={t('asd.k_level')} value={lv ? t(`levels.${lv}`) : '—'} />
        <Kpi label={t('asd.k_type')} value={ck ? t(`contributor.${ck}.label`) : '—'} />
        <Kpi label={t('asd.k_evidence')} value={fmt((s.evidence ?? []).length)} />
      </div>

      {s.pathway && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-[14px] text-slate-700">
          <span className="font-semibold text-slate-900">{t('analysis.pathway')}:</span> {String(s.pathway).replace(/_/g, ' ')}
        </p>
      )}

      {comps.length > 0 && (
        <Section title={t('asd.comp_title')} lead={t('asd.comp_lead')}>
          <HBars rows={comps} fmt={fmt} dec={2} max={1} />
        </Section>
      )}

      {radarItems.length > 1 && (
        <Section title={t('asd.radar_title')} lead={t('asd.radar_lead')}>
          <div className="mx-auto max-w-[360px] rounded-2xl bg-[#0a0718] p-4">
            <SdgRadar items={radarItems} selected={s.sdg} onSelect={(n) => onPick?.(n)} className="w-full"
              labels={{
                aria: t('radar.aria'), confidence: t('radar.confidence'),
                level: (l) => t(`levels.${String(l).toLowerCase()}`, { defaultValue: l }),
                axes: Object.fromEntries(COMPONENTS.map((k) => [k, t(`components.${k}`)])),
              }} />
          </div>
        </Section>
      )}

      <Section title={t('analysis.evidence')} lead={t('asd.evidence_lead')}>
        {(s.evidence ?? []).length === 0 ? <p className="text-[13px] text-slate-500">{t('analysis.no_detail')}</p> : (
          <ul className="space-y-2">
            {s.evidence.map((e, k) => (
              <li key={k} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-700">
                {e.keyword && <span className="mr-2 inline-block rounded px-1.5 py-px font-mono text-[11px] font-semibold" style={{ backgroundColor: `${col}22`, color: '#0f172a' }}>{e.keyword}</span>}
                {e.context ? <Evidence text={e.context} color={col} /> : null}
              </li>
            ))}
          </ul>
        )}
        {(s.causal ?? []).length > 0 && (
          <>
            <p className="mb-2 mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t('asd.causal')}</p>
            <ul className="space-y-2">
              {s.causal.map((c, k) => (
                <li key={k} className="border-l-2 pl-3 text-[13px] leading-relaxed text-slate-600" style={{ borderColor: col }}><Evidence text={c} color={col} /></li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title={t('asd.method_title')}>
        <ul className="list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-slate-500">
          {['m1', 'm2', 'm3'].map((k) => <li key={k}>{t(`asd.${k}`)}</li>)}
        </ul>
      </Section>
    </SideDrawer>
  );
}

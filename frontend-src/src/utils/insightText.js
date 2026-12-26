import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Kalimat wawasan dari /api/insights.php dalam bahasa pengguna.
 * API hanya mengirim jenis (kind) + angka mentah (params, metric); judul, teks, dan label angka
 * disusun di sini dengan namespace i18n 'insights_page' dan format angka sesuai bahasa.
 * Dipakai /insights, beranda (HomePage, PublicHomePage), dan InsightsAI.
 *
 * @returns {Array} wawasan + { title, text, metricLabel, trend (= metricLabel), link }
 */
export const useInsightTexts = (raw) => {
  const { t, i18n } = useTranslation('insights_page');
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const nf = useCallback((v, d = 1) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: d })), [locale]);

  return useMemo(() => (Array.isArray(raw) ? raw : []).map((x) => {
    const p = x.params || {};
    const v = {};
    // tahun (a1, a2, b1, b2) dan nomor SDG (p1, p2) tidak diberi pemisah ribuan
    Object.entries(p).forEach(([k, val]) => { v[k] = typeof val === 'number' && !/^(a1|a2|b1|b2|p1|p2)$/.test(k) ? nf(val, k === 'index' ? 2 : 1) : val; });
    if (typeof p.pct === 'number') v.pctAbs = nf(Math.abs(p.pct));
    if (typeof p.pp === 'number') v.ppAbs = nf(Math.abs(p.pp));
    const sdgName = (n) => t(`sdg_names.${n}`);
    const vars = { ...v, sdg: x.sdg, name: x.sdg ? sdgName(x.sdg) : '', name1: p.p1 ? sdgName(p.p1) : '', name2: p.p2 ? sdgName(p.p2) : '' };
    const m = x.metric || {};
    const signedNum = (n) => `${n > 0 ? '+' : ''}${nf(n)}`;
    const metricLabel = m.type === 'pct' ? `${signedNum(m.value)}%`
      : m.type === 'pp' ? t('metric.pp', { v: signedNum(m.value) })
        : m.type === 'times' ? `${nf(m.value, 2)}×`
          : m.type === 'share' ? `${nf(m.value)}%` : '';
    const dir = x.kind === 'overall' ? (p.pct > 0 ? '_up' : p.pct < 0 ? '_down' : '_flat') : '';
    return {
      ...x,
      title: t(`card.${x.kind}${dir}.title`, vars),
      text: t(`card.${x.kind}${dir}.text`, vars),
      metricLabel,
      trend: metricLabel,
      categoryLabel: t(`filter.${x.category}`),
      link: x.sdg && x.kind !== 'overall' ? `/trends-analysis?sdg=${x.sdg}` : '/trends-analysis',
    };
  }), [raw, t, nf]);
};

export default useInsightTexts;

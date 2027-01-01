import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Formulir Pilar Sosial & Ekonomi Sangia Wizdam Score (Profil Saya).
 *
 * Peneliti mengisi JUMLAH; server (src/Support/ImpactInputs.php) mengubahnya ke nilai
 * 0–100 dan mengirimkannya ke Sangia APIs saat skor dihitung ulang.
 */
const PILLARS = {
  social:   ['media_mentions', 'policy_citations', 'social_shares', 'news_coverage'],
  economic: ['industry_adoption', 'patents', 'tech_transfer', 'startup_spinoffs'],
};
const ENDPOINT = '/api/my_impact_inputs.php';

const ImpactInputsCard = ({ onSaved, onRecalculate, recalculating = false, eyebrow = null, className = 'mb-8' }) => {
  const { t } = useTranslation('my_profile');
  const [data, setData]       = useState(null);   // respons GET .inputs
  const [form, setForm]       = useState({});     // key -> string
  const [notes, setNotes]     = useState({});     // key -> string
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [message, setMessage] = useState(null);   // {type, text}

  const fill = (inputs) => {
    const f = {}; const n = {};
    Object.entries(PILLARS).forEach(([type, keys]) => keys.forEach((k) => {
      const row = inputs?.[type]?.[k];
      f[k] = row?.count ?? '';
      n[k] = row?.note ?? '';
    }));
    setData(inputs); setForm(f); setNotes(n);
  };

  useEffect(() => {
    let alive = true;
    fetch(ENDPOINT, { credentials: 'same-origin' })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!alive) return;
        if (r.ok && j?.status === 'success') fill(j.inputs);
        else setMessage({ type: 'error', text: j?.message || t('impact_inputs.load_error') });
      })
      .catch(() => alive && setMessage({ type: 'error', text: t('impact_inputs.load_error') }))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [t]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true); setMessage(null);
    const body = { social: {}, economic: {}, notes };
    Object.entries(PILLARS).forEach(([type, keys]) => keys.forEach((k) => {
      const v = String(form[k] ?? '').trim();
      body[type][k] = v === '' ? null : Number(v);
    }));
    try {
      const r = await fetch(ENDPOINT, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || j?.status !== 'success') throw new Error(j?.message || `HTTP ${r.status}`);
      fill(j.inputs);
      setMessage({ type: 'success', text: t('impact_inputs.saved') });
      onSaved?.();
    } catch (err) {
      setMessage({ type: 'error', text: `${t('impact_inputs.save_error')} ${err.message}` });
    } finally {
      setSaving(false);
    }
  };

  const valueOf = (type, k) => data?.[type]?.[k]?.value;

  return (
    <div className={`bg-white rounded-2xl border border-gray-200 shadow-sm p-6 ${className}`}>
      <div className="mb-4">
        {eyebrow}
        <h2 className="text-lg font-bold text-gray-900">{t('impact_inputs.title')}</h2>
        <p className="text-[15px] text-gray-500 mt-1">{t('impact_inputs.subtitle')}</p>
      </div>

      {loading ? (
        <p className="text-[15px] text-gray-500">{t('impact_inputs.loading')}</p>
      ) : (
        <form onSubmit={handleSave}>
          <div className="grid md:grid-cols-2 gap-6">
            {Object.entries(PILLARS).map(([type, keys]) => (
              <fieldset key={type} className="border border-gray-100 rounded-xl p-4">
                <legend className="px-2 text-[15px] font-semibold text-gray-700">{t(`impact_inputs.pillars.${type}`)}</legend>
                <div className="space-y-4">
                  {keys.map((k) => {
                    const row = data?.[type]?.[k];
                    const v = valueOf(type, k);
                    return (
                      <div key={k}>
                        <label htmlFor={`ii-${k}`} className="block text-[15px] font-medium text-gray-800">
                          {t(`impact_inputs.fields.${k}.label`)}
                        </label>
                        <p className="text-[14px] text-gray-500 mb-1">{t(`impact_inputs.fields.${k}.help`)}</p>
                        <div className="flex items-center gap-2">
                          <input
                            id={`ii-${k}`} type="number" min="0" step="1" inputMode="numeric"
                            value={form[k] ?? ''}
                            onChange={(e) => setForm((p) => ({ ...p, [k]: e.target.value }))}
                            className="w-28 px-3 py-2 border border-gray-300 rounded-lg text-[15px] focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                            placeholder="0"
                          />
                          <span className="text-[14px] text-gray-500">
                            {v != null
                              ? t('impact_inputs.score', { value: Number(v).toFixed(1), cap: row?.cap })
                              : t('impact_inputs.cap', { cap: row?.cap })}
                          </span>
                          {row?.source && (
                            <span className={`text-[12px] px-2 py-0.5 rounded-full border ${row.verified ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                              {row.verified ? t('impact_inputs.verified') : t('impact_inputs.self_reported')}
                            </span>
                          )}
                        </div>
                        <input
                          type="text" maxLength={500}
                          value={notes[k] ?? ''}
                          onChange={(e) => setNotes((p) => ({ ...p, [k]: e.target.value }))}
                          className="mt-2 w-full px-3 py-1.5 border border-gray-200 rounded-lg text-[14px]"
                          placeholder={t('impact_inputs.note_placeholder')}
                        />
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          <p className="text-[14px] text-gray-500 mt-4">{t('impact_inputs.formula_note')}</p>

          {message && (
            <div className={`mt-4 text-[15px] rounded-lg px-3 py-2 ${message.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
              {message.text}
            </div>
          )}

          <div className="flex flex-wrap gap-3 mt-4">
            <button type="submit" disabled={saving}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-[15px] font-medium hover:bg-indigo-700 disabled:opacity-60">
              {saving ? t('impact_inputs.saving') : t('impact_inputs.save')}
            </button>
            {onRecalculate && (
              <button type="button" onClick={onRecalculate} disabled={recalculating || saving}
                className="px-4 py-2 border border-indigo-200 text-indigo-700 rounded-lg text-[15px] font-medium hover:bg-indigo-50 disabled:opacity-60">
                {recalculating ? t('footer.analyzing') : t('footer.refresh')}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
};

export default ImpactInputsCard;

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WorkspaceMain } from '../components/dashboard/WorkspaceLayout';
import { THEMES, getThemePref, setThemePref, systemTheme, onThemeChange } from '../utils/theme';

/*
 * Pengaturan → Tampilan (/dashboard/settings/appearance). Seperti pengaturan modern (GitHub, OS):
 * bawaan "Sinkron dengan sistem" mengikuti mode terang/gelap perangkat secara otomatis; pengguna
 * tetap bisa memilih Terang atau Gelap. Logika di utils/theme.js.
 */

/** Pratinjau mini halaman dalam mode terang/gelap (bukan grafik data). */
const Preview = ({ mode }) => {
  const dark = mode === 'dark';
  const bg = dark ? 'bg-[#0d1117]' : 'bg-white';
  const bar = dark ? 'bg-[#30363d]' : 'bg-slate-200';
  const side = dark ? 'bg-[#161b22]' : 'bg-slate-50';
  const accent = dark ? 'bg-[#2f81f7]' : 'bg-[#0969da]';
  return (
    <div className={`flex h-full w-full overflow-hidden ${bg}`} aria-hidden="true">
      <div className={`w-1/3 space-y-1.5 p-2 ${side}`}>
        <div className={`h-1.5 w-3/4 rounded ${accent}`} />
        <div className={`h-1.5 w-2/3 rounded ${bar}`} />
        <div className={`h-1.5 w-1/2 rounded ${bar}`} />
      </div>
      <div className="flex-1 space-y-1.5 p-2">
        <div className={`h-2 w-1/2 rounded ${dark ? 'bg-[#e6edf3]' : 'bg-slate-700'}`} />
        <div className={`h-1.5 w-5/6 rounded ${bar}`} />
        <div className={`h-1.5 w-4/6 rounded ${bar}`} />
        <div className={`mt-2 h-4 w-1/3 rounded ${dark ? 'bg-[#238636]' : 'bg-[#1f883d]'}`} />
      </div>
    </div>
  );
};

const AppearanceSettings = () => {
  const { t } = useTranslation('account');
  const [pref, setPref] = useState(getThemePref);
  const [sys, setSys] = useState(systemTheme);
  useEffect(() => onThemeChange((p) => { setPref(p); setSys(systemTheme()); }), []);

  const choose = (p) => { setThemePref(p); setPref(p); };

  return (
    <WorkspaceMain>
      <div className="mb-6 border-b border-slate-200 pb-2">
        <h1 className="text-[24px] font-normal text-slate-900">{t('settings.sections.appearance.title')}</h1>
      </div>
      <section className="max-w-3xl" aria-labelledby="theme-mode">
        <h2 id="theme-mode" className="text-[16px] font-semibold text-slate-900">{t('settings.appearance.mode_title')}</h2>
        <p className="mt-1 text-[14px] text-slate-600">{t('settings.appearance.mode_desc')}</p>

        <div role="radiogroup" aria-labelledby="theme-mode" className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {THEMES.map((p) => {
            const on = pref === p;
            return (
              <button key={p} type="button" role="radio" aria-checked={on} onClick={() => choose(p)}
                className={`overflow-hidden rounded-md border text-left transition-shadow ${on ? 'border-[#0969da] ring-2 ring-[#0969da]/30' : 'border-slate-300 hover:border-slate-400'}`}>
                <div className="h-24 border-b border-slate-200">
                  {p === 'system' ? (
                    <div className="flex h-full">
                      <div className="w-1/2 overflow-hidden"><Preview mode="light" /></div>
                      <div className="w-1/2 overflow-hidden"><Preview mode="dark" /></div>
                    </div>
                  ) : <Preview mode={p} />}
                </div>
                <div className="flex items-start gap-2 px-3 py-2.5">
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? 'border-[#0969da]' : 'border-slate-400'}`}>
                    {on && <span className="h-2 w-2 rounded-full bg-[#0969da]" />}
                  </span>
                  <span>
                    <span className="block text-[14px] font-semibold text-slate-900">{t(`settings.appearance.${p}`)}</span>
                    <span className="block text-[12px] text-slate-500">{t(`settings.appearance.${p}_desc`)}</span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <p className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-600" aria-live="polite">
          {t('settings.appearance.current', { mode: t(`settings.appearance.${sys}`) })}
          {pref === 'system' && ` ${t('settings.appearance.following')}`}
        </p>
        <p className="mt-2 text-[12px] text-slate-500">{t('settings.appearance.device_note')}</p>
      </section>
    </WorkspaceMain>
  );
};

export default AppearanceSettings;

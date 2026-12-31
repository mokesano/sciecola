import React from 'react';
import { useTranslation } from 'react-i18next';
import { WorkspaceMain } from '../components/dashboard/WorkspaceLayout';

/* Pengaturan → Aksesibilitas (/dashboard/settings/accessibility). Menu disiapkan; isi menyusul. */
const AccessibilitySettings = () => {
  const { t } = useTranslation('account');
  return (
    <WorkspaceMain>
      <div className="mb-6 border-b border-slate-200 pb-2">
        <h1 className="text-[24px] font-normal text-slate-900">{t('settings.sections.accessibility.title')}</h1>
      </div>
      <div className="max-w-3xl rounded-md border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
        <p className="text-[15px] font-semibold text-slate-800">{t('settings.accessibility.soon_title')}</p>
        <p className="mx-auto mt-1 max-w-md text-[14px] text-slate-600">{t('settings.accessibility.soon_desc')}</p>
      </div>
    </WorkspaceMain>
  );
};

export default AccessibilitySettings;

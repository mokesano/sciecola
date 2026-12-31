import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Tiga keadaan standar untuk grafik/tabel data (dipakai lintas halaman):
 *   status="loading" → kerangka berdenyut + pemutar, saat data sedang diambil
 *   status="empty"   → saat data memang belum ada. Bila `children` diberikan (grafik yang sama
 *                      dengan data kosong/nol), grafik tetap digambar — sumbu X/Y & kisi terlihat —
 *                      tetapi dibuat buram, dengan pesan di tengahnya. Tanpa `children`: kotak
 *                      ikon + judul + petunjuk.
 *   status="error"   → ikon peringatan + pesan + tombol "Coba lagi", saat pemuatan gagal
 * Mengisi tinggi yang sama dengan grafiknya (prop `height`) agar tata letak tidak melompat.
 * Teks bawaan dari namespace i18n `common_ui` (data_states); bisa ditimpa lewat `title` / `hint` / `message`.
 */
const ChartState = ({ status, height = 300, title, hint, message, onRetry, compact = false, children }) => {
  const { t } = useTranslation('common_ui');
  const box = `flex w-full flex-col items-center justify-center rounded-xl text-center ${compact ? 'px-4 py-8' : 'px-6'}`;
  const style = compact ? undefined : { minHeight: height };

  if (status === 'loading') {
    return (
      <div className={`${box} relative overflow-hidden bg-slate-50`} style={style} role="status" aria-live="polite">
        <div className="absolute inset-x-6 bottom-6 top-16 flex items-end gap-2 opacity-60" aria-hidden="true">
          {[40, 65, 50, 80, 55, 70, 45, 60].map((h, i) => (
            <div key={i} className="flex-1 animate-pulse rounded-t bg-slate-200" style={{ height: `${h}%` }} />
          ))}
        </div>
        <div className="relative flex items-center gap-3 rounded-full bg-white/90 px-4 py-2 shadow-sm">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" aria-hidden="true" />
          <span className="text-sm font-medium text-slate-600">{t('data_states.loading')}</span>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className={`${box} border border-red-100 bg-red-50/60`} style={style} role="alert">
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-600" aria-hidden="true">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          </svg>
        </span>
        <p className="font-semibold text-slate-900">{title || t('data_states.error.title')}</p>
        <p className="mt-1 max-w-sm text-sm text-slate-600">{message || t('data_states.error.hint')}</p>
        {onRetry && (
          <button type="button" onClick={onRetry}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.58m15.36 2A8 8 0 0 0 4.58 9M4.58 9H9m11 11v-5h-.58m0 0a8 8 0 0 1-15.36-2m15.36 2H15" />
            </svg>
            {t('data_states.retry')}
          </button>
        )}
      </div>
    );
  }

  const emptyIcon = (
    <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400" aria-hidden="true">
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3v18h18M7 15l3-3 3 3 5-6" />
      </svg>
    </span>
  );
  const emptyHint = hint ?? t('data_states.empty.hint');

  // empty + grafik hantu: kerangka grafik asli (sumbu, kisi, label) tanpa data, dibuat buram
  if (children) {
    return (
      <div className="relative w-full" style={{ minHeight: height }}>
        <div className="pointer-events-none select-none opacity-55 grayscale" aria-hidden="true" inert>{children}</div>
        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="flex max-w-xs flex-col items-center rounded-xl border border-slate-200 bg-white/85 px-4 py-3 text-center shadow-sm">
            <span className="mb-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-400" aria-hidden="true">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3v18h18M7 15l3-3 3 3 5-6" />
              </svg>
            </span>
            <p className="text-sm font-semibold text-slate-700">{title || t('data_states.empty.title')}</p>
            {emptyHint && <p className="mt-0.5 text-[13px] leading-snug text-slate-500">{emptyHint}</p>}
          </div>
        </div>
      </div>
    );
  }

  // empty tanpa grafik
  return (
    <div className={`${box} border border-dashed border-slate-200 bg-slate-50/60`} style={style}>
      <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400" aria-hidden="true">
        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3v18h18M7 15l3-3 3 3 5-6" />
        </svg>
      </span>
      <p className="font-semibold text-slate-700">{title || t('data_states.empty.title')}</p>
      {(hint ?? t('data_states.empty.hint')) && <p className="mt-1 max-w-sm text-sm text-slate-500">{hint ?? t('data_states.empty.hint')}</p>}
    </div>
  );
};

export default ChartState;

import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Tiga keadaan standar untuk DAFTAR / TABEL / KARTU (pasangan ChartState untuk grafik):
 *   status="loading" → kerangka berbentuk daftar yang sama (tabel/daftar/kartu), berdenyut,
 *                      dengan penanda "Memuat data…"
 *   status="empty"   → kerangka daftar yang sama tetap digambar tetapi buram (tanpa data), dengan
 *                      pesan di tengahnya + tombol aksi opsional (`action`)
 *   status="error"   → ikon peringatan + pesan + tombol "Coba lagi" (`onRetry`)
 * variant: 'table' (baris berkolom) · 'list' (ikon bulat + dua baris teks) · 'cards' (kisi kartu).
 * Di dalam <table>, bungkus dengan <tr><td colSpan={n} className="p-0">…</td></tr> agar kepala
 * kolom tetap terlihat. Teks bawaan dari common_ui.data_states; bisa ditimpa title/hint/message.
 */
const Ghost = ({ variant, rows, cols, pulse }) => {
  const bar = `rounded bg-slate-200 ${pulse ? 'animate-pulse' : ''}`;
  const soft = `rounded bg-slate-100 ${pulse ? 'animate-pulse' : ''}`;
  if (variant === 'cards') {
    return (
      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className={`h-24 w-full ${soft}`} />
            <div className={`h-4 w-3/4 ${bar}`} />
            <div className={`h-3 w-1/2 ${soft}`} />
            <div className="flex gap-2 pt-1"><div className={`h-6 w-16 ${soft}`} /><div className={`h-6 w-12 ${soft}`} /></div>
          </div>
        ))}
      </div>
    );
  }
  if (variant === 'list') {
    return (
      <ul className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-start gap-3 px-4 py-4">
            <div className={`h-9 w-9 shrink-0 rounded-full ${pulse ? 'animate-pulse' : ''} bg-slate-200`} />
            <div className="min-w-0 flex-1 space-y-2">
              <div className={`h-3.5 ${bar}`} style={{ width: `${45 + ((i * 19) % 40)}%` }} />
              <div className={`h-3 ${soft}`} style={{ width: `${60 + ((i * 13) % 30)}%` }} />
            </div>
            <div className={`h-3 w-14 shrink-0 ${soft}`} />
          </li>
        ))}
      </ul>
    );
  }
  // table
  return (
    <div className="divide-y divide-slate-100">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-4">
          <div className="min-w-0 flex-[3] space-y-2">
            <div className={`h-3.5 ${bar}`} style={{ width: `${55 + ((i * 17) % 40)}%` }} />
            <div className={`h-3 w-2/5 ${soft}`} />
          </div>
          {Array.from({ length: Math.max(0, cols - 1) }, (_, j) => (
            <div key={j} className={`hidden flex-1 sm:block ${j === cols - 2 ? '' : ''}`}>
              <div className={`mx-auto h-3 w-3/5 ${soft}`} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

const ListState = ({ status, variant = 'table', rows = 5, cols = 4, minHeight = 240, title, hint, message, onRetry, action, className = '' }) => {
  const { t } = useTranslation('common_ui');

  if (status === 'error') {
    return (
      <div className={`flex w-full flex-col items-center justify-center rounded-xl border border-red-100 bg-red-50/60 px-6 py-10 text-center ${className}`} style={{ minHeight }} role="alert">
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-600" aria-hidden="true">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          </svg>
        </span>
        <p className="font-semibold text-slate-900">{title || t('data_states.error.title')}</p>
        <p className="mt-1 max-w-md text-[15px] text-slate-600">{message || t('data_states.error.hint')}</p>
        {onRetry && (
          <button type="button" onClick={onRetry}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-[15px] font-semibold text-red-700 transition-colors hover:bg-red-50">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.58m15.36 2A8 8 0 0 0 4.58 9M4.58 9H9m11 11v-5h-.58m0 0a8 8 0 0 1-15.36-2m15.36 2H15" />
            </svg>
            {t('data_states.retry')}
          </button>
        )}
      </div>
    );
  }

  if (status === 'loading') {
    return (
      <div className={`relative w-full ${className}`} style={{ minHeight }} role="status" aria-live="polite" aria-busy="true">
        <div aria-hidden="true"><Ghost variant={variant} rows={rows} cols={cols} pulse /></div>
        <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
          <div className="flex items-center gap-3 rounded-full border border-slate-200 bg-white/95 px-4 py-2 shadow-sm">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" aria-hidden="true" />
            <span className="text-[14px] font-medium text-slate-600">{t('data_states.loading')}</span>
          </div>
        </div>
      </div>
    );
  }

  // empty: kerangka daftar yang sama, buram, dengan pesan di tengah
  const emptyHint = hint ?? t('data_states.empty.hint');
  return (
    <div className={`relative w-full ${className}`} style={{ minHeight }}>
      <div className="pointer-events-none select-none opacity-55 grayscale" aria-hidden="true" inert>
        <Ghost variant={variant} rows={rows} cols={cols} pulse={false} />
      </div>
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="flex max-w-sm flex-col items-center rounded-xl border border-slate-200 bg-white/90 px-5 py-4 text-center shadow-sm">
          <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-400" aria-hidden="true">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
            </svg>
          </span>
          <p className="text-[15px] font-semibold text-slate-800">{title || t('data_states.empty.title')}</p>
          {emptyHint && <p className="mt-1 text-[14px] leading-snug text-slate-500">{emptyHint}</p>}
          {action && <div className="mt-3">{action}</div>}
        </div>
      </div>
    </div>
  );
};

export default ListState;

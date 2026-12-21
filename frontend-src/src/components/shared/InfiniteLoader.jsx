import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** Ukuran setiap kelompok data yang dimuat saat menggulir. */
export const INFINITE_BATCH = 25;

/**
 * Pemicu infinite loading: memanggil onLoadMore saat penanda di ujung daftar mendekati layar.
 * Observer dibuat ulang setiap jumlah butir berubah, sehingga bila daftar masih terlalu pendek
 * untuk menggulir, kelompok berikutnya langsung dimuat. Tombol "Muat lebih banyak" tetap ada
 * sebagai cadangan (mis. browser tanpa IntersectionObserver atau navigasi papan ketik).
 */
export default function InfiniteLoader({ hasMore, loading, onLoadMore, count = 0, total = null, className = '' }) {
  const { t, i18n } = useTranslation('common_ui');
  const ref = useRef(null);
  const cb = useRef(onLoadMore);
  cb.current = onLoadMore;

  useEffect(() => {
    const el = ref.current;
    if (!el || !hasMore || loading || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) cb.current();
    }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, count]);

  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';

  return (
    <div ref={ref} className={`flex flex-col items-center gap-2 py-6 text-[14px] text-slate-500 ${className}`}>
      {loading && (
        <span className="inline-flex items-center gap-2" role="status">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-sky-700" />
          {t('infinite.loading')}
        </span>
      )}
      {!loading && hasMore && (
        <button
          type="button"
          onClick={() => cb.current()}
          className="rounded border border-sky-700 px-4 py-2 text-sky-700 transition-colors hover:bg-sky-50"
        >
          {t('infinite.more')}
        </button>
      )}
      {!loading && !hasMore && count > 0 && (
        <span>
          {total
            ? t('infinite.end', { n: Number(total).toLocaleString(locale) })
            : t('infinite.end_plain')}
        </span>
      )}
    </div>
  );
}

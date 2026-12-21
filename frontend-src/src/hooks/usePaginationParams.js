import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { PAGE_SIZES, DEFAULT_PAGE_SIZE } from '../components/shared/Pagination';

/**
 * Posisi halaman dan baris per halaman disimpan di URL (?page=3&per_page=50), sehingga
 * muat ulang, tombol Back, dan tautan yang dibagikan membuka halaman yang sama.
 * Nilai bawaan tidak ditulis ke URL agar alamatnya tetap bersih.
 */
export default function usePaginationParams(defaultSize = DEFAULT_PAGE_SIZE) {
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
  const rawSize = parseInt(searchParams.get('per_page'), 10);
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : defaultSize;

  const update = useCallback((changes, replace = false) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([k, v]) => {
        if (v === null || v === undefined || v === '') next.delete(k);
        else next.set(k, String(v));
      });
      return next;
    }, { replace });
  }, [setSearchParams]);

  /** Pindah halaman (masuk riwayat browser) lalu gulir ke atas. */
  const setPage = useCallback((n) => {
    update({ page: n > 1 ? n : null });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [update]);

  /** Ganti baris per halaman; kembali ke halaman 1. */
  const setPageSize = useCallback((n) => {
    update({ per_page: n === defaultSize ? null : n, page: null });
  }, [update, defaultSize]);

  /** Kembali ke halaman 1 tanpa menambah riwayat (dipakai saat filter berubah). */
  const resetPage = useCallback(() => update({ page: null }, true), [update]);

  /** Koreksi halaman yang melebihi jumlah halaman (mis. setelah data berkurang). */
  const clampPage = useCallback((totalPages) => {
    if (totalPages >= 1 && page > totalPages) update({ page: totalPages > 1 ? totalPages : null }, true);
  }, [page, update]);

  return { page, pageSize, setPage, setPageSize, resetPage, clampPage };
}

/**
 * Panggil fn (mis. resetPage) setiap kali `value` berubah, kecuali pada render pertama —
 * dipakai agar mengganti filter/urutan/pencarian selalu kembali ke halaman 1.
 */
export function useOnChange(value, fn) {
  const key = typeof value === 'string' ? value : JSON.stringify(value);
  const prev = useRef(key);
  useEffect(() => {
    if (prev.current !== key) {
      prev.current = key;
      fn();
    }
  }, [key, fn]);
}

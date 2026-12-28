import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Pagination bersama untuk semua halaman daftar.
 *
 *   ← Sebelumnya  [1] … [3] [4] [5] [6] [7] … [1766]  Berikutnya →
 *
 * Halaman pertama dan terakhir selalu tampil, ditambah dua halaman di kiri-kanan halaman aktif;
 * celah di antaranya ditandai "…". Di sebelahnya: ringkasan "Menampilkan 26–50 dari 1.234"
 * dan pilihan baris per halaman (10, 25, 50, 100, 150, 200; bawaan 25).
 * `lockedSizes` (opsional): ukuran yang tampil terkunci (fitur premium) — tetap terlihat di pilihan,
 * tetapi memilihnya memanggil `onLockedSize(n)` alih-alih mengganti ukuran halaman.
 */

export const PAGE_SIZES = [10, 25, 50, 100, 150, 200];
export const DEFAULT_PAGE_SIZE = 25;

/** Daftar butir navigasi: angka halaman atau 'gap-l' / 'gap-r' untuk "…". */
export function pageItems(page, totalPages, siblings = 2) {
  if (totalPages <= 1) return [1];
  const start = Math.max(1, page - siblings);
  const end = Math.min(totalPages, page + siblings);
  const items = [];
  if (start > 1) {
    items.push(1);
    if (start > 2) items.push('gap-l');
  }
  for (let i = start; i <= end; i += 1) items.push(i);
  if (end < totalPages) {
    if (end < totalPages - 1) items.push('gap-r');
    items.push(totalPages);
  }
  return items;
}

const box = 'inline-flex h-10 min-w-10 items-center justify-center rounded border px-3 text-[15px] transition-colors';

export default function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizes = PAGE_SIZES,
  lockedSizes = [],
  onLockedSize,
  className = '',
}) {
  const { t, i18n } = useTranslation('common_ui');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  if (!total || total <= 0) return null;

  const pages = Math.max(1, totalPages || Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);
  const fmt = (n) => Number(n).toLocaleString(locale);
  const go = (n) => { if (n >= 1 && n <= pages && n !== current) onPageChange(n); };

  return (
    <div className={`flex flex-col items-center gap-4 lg:flex-row lg:justify-between ${className}`}>
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[14px] text-slate-600">
        <span>{t('pagination.showing', { from: fmt(from), to: fmt(to), total: fmt(total) })}</span>
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-2">
            <span>{t('pagination.per_page')}</span>
            <select
              value={pageSize}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (lockedSizes.includes(n)) onLockedSize?.(n); else onPageSizeChange(n);
              }}
              className="h-9 rounded border border-slate-300 bg-white px-2 text-[14px] text-slate-800 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/30"
            >
              {pageSizes.map((n) => <option key={n} value={n}>{lockedSizes.includes(n) ? `${n} · ${t('pagination.premium')}` : n}</option>)}
            </select>
          </label>
        )}
      </div>

      {pages > 1 && (
        <nav aria-label={t('pagination.nav')} className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => go(current - 1)}
            disabled={current <= 1}
            className={`${box} gap-2 ${current <= 1
              ? 'cursor-not-allowed border-slate-200 text-slate-400'
              : 'border-sky-700 text-sky-700 hover:bg-sky-50'}`}
          >
            <span aria-hidden="true">←</span>
            <span className="hidden sm:inline">{t('pagination.previous')}</span>
          </button>

          {pageItems(current, pages).map((it) => (typeof it === 'number' ? (
            <button
              key={it}
              type="button"
              onClick={() => go(it)}
              aria-current={it === current ? 'page' : undefined}
              aria-label={t('pagination.page', { n: it })}
              className={`${box} tabular-nums ${it === current
                ? 'border-sky-700 bg-sky-700 text-white'
                : 'border-sky-700 text-sky-700 hover:bg-sky-50'}`}
            >
              {fmt(it)}
            </button>
          ) : (
            <span key={it} aria-hidden="true" className={`${box} border-slate-100 text-slate-400`}>…</span>
          )))}

          <button
            type="button"
            onClick={() => go(current + 1)}
            disabled={current >= pages}
            className={`${box} gap-2 ${current >= pages
              ? 'cursor-not-allowed border-slate-200 text-slate-400'
              : 'border-sky-700 text-sky-700 hover:bg-sky-50'}`}
          >
            <span className="hidden sm:inline">{t('pagination.next')}</span>
            <span aria-hidden="true">→</span>
          </button>
        </nav>
      )}
    </div>
  );
}

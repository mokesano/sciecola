import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { adminFetch } from '../../utils/adminFetch';

/**
 * Admin → Sistem: daftar pelanggan newsletter (api/admin/newsletter.php) dan ekspor CSV.
 * Pelanggan berasal dari popup newsletter dan centang newsletter di halaman Kontak.
 */

const PAGE_SIZE = 50;
const FILTERS = ['subscribed', 'unsubscribed', ''];

const NewsletterAdmin = () => {
  const { t } = useTranslation('admin');
  const [data, setData]       = useState({ items: [], total: 0, counts: {} });
  const [filter, setFilter]   = useState('subscribed');
  const [query, setQuery]     = useState('');
  const [search, setSearch]   = useState('');
  const [page, setPage]       = useState(0);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError]     = useState('');

  const params = useCallback((extra = {}) => {
    const p = new URLSearchParams({ status: filter, q: search, ...extra });
    return p.toString();
  }, [filter, search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminFetch(`/api/admin/newsletter.php?${params({ limit: PAGE_SIZE, offset: page * PAGE_SIZE })}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.status !== 'success') throw new Error(d.message || `HTTP ${res.status}`);
      setData(d);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [params, page]);

  useEffect(() => { load(); }, [load]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await adminFetch(`/api/admin/newsletter.php?${params({ format: 'csv' })}`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const name = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'sciecola-newsletter.csv';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setExporting(false);
    }
  };

  const setStatus = async (id, status) => {
    try {
      const res = await adminFetch('/api/admin/newsletter.php', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.status !== 'success') throw new Error(d.message || `HTTP ${res.status}`);
      await load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const pages = Math.max(1, Math.ceil((data.total || 0) / PAGE_SIZE));
  const countOf = (f) => (f === '' ? (data.counts?.subscribed ?? 0) + (data.counts?.unsubscribed ?? 0) : data.counts?.[f] ?? 0);

  return (
    <div className="space-y-4 mt-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">{t('newsletter_admin.title')}</h2>
          <p className="text-[15px] text-gray-600 mt-1">{t('newsletter_admin.description')}</p>
        </div>
        <button onClick={exportCsv} disabled={exporting || !data.total}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-[15px] font-medium hover:bg-indigo-700 disabled:opacity-60">
          {exporting ? t('newsletter_admin.exporting') : t('newsletter_admin.export')}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button key={f || 'all'} onClick={() => { setFilter(f); setPage(0); }}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium ${filter === f ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                {t(`newsletter_admin.filter.${f || 'all'}`)} ({countOf(f)})
              </button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); setSearch(query); setPage(0); }} className="flex gap-2">
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('newsletter_admin.search')}
              className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-sm w-56" />
            <button type="submit" className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-sm hover:bg-gray-200">{t('newsletter_admin.search_btn')}</button>
          </form>
        </div>

        {error && <p className="px-6 pt-4 text-sm text-red-600">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-6 py-3 text-left font-medium">{t('newsletter_admin.col.email')}</th>
                <th className="px-4 py-3 text-left font-medium">{t('newsletter_admin.col.source')}</th>
                <th className="px-4 py-3 text-left font-medium">{t('newsletter_admin.col.date')}</th>
                <th className="px-4 py-3 text-left font-medium">{t('newsletter_admin.col.status')}</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {!loading && data.items.length === 0 && (
                <tr><td colSpan={5} className="px-6 py-6 text-center text-gray-500">{t('newsletter_admin.empty')}</td></tr>
              )}
              {data.items.map((s) => (
                <tr key={s.id}>
                  <td className="px-6 py-3 text-gray-900 break-all">{s.email}</td>
                  <td className="px-4 py-3 text-gray-600">{t(`newsletter_admin.source.${s.source}`, { defaultValue: s.source })}</td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{s.created_at}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-sm font-medium ${s.status === 'subscribed' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                      {t(`newsletter_admin.filter.${s.status}`)}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-right">
                    <button onClick={() => setStatus(s.id, s.status === 'subscribed' ? 'unsubscribed' : 'subscribed')}
                      className="text-sm text-indigo-600 hover:underline">
                      {s.status === 'subscribed' ? t('newsletter_admin.unsubscribe') : t('newsletter_admin.resubscribe')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="px-6 py-3 border-t border-gray-100 flex items-center justify-between text-sm text-gray-600">
            <span>{t('newsletter_admin.page', { page: page + 1, pages, total: data.total })}</span>
            <div className="flex gap-2">
              <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded bg-gray-100 disabled:opacity-50">‹</button>
              <button disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded bg-gray-100 disabled:opacity-50">›</button>
            </div>
          </div>
        )}
      </div>
      <p className="text-sm text-gray-500">{t('newsletter_admin.note')}</p>
    </div>
  );
};

export default NewsletterAdmin;

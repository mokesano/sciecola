import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { adminFetch } from '../../utils/adminFetch';

/**
 * Admin → Sistem: pengajuan dari halaman /become-sponsor (api/admin/sponsor_applications.php).
 * Menyetujui pengajuan hanya mengubah statusnya; sponsor aktif tetap ditambahkan di tabel sponsors.
 */

const STATUSES = ['pending', 'reviewing', 'approved', 'rejected'];

async function api(url, body = null) {
  const res = await adminFetch(url, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {});
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.status !== 'success') throw new Error(d.message || `HTTP ${res.status}`);
  return d;
}

const SponsorApplicationsAdmin = () => {
  const { t } = useTranslation('admin');
  const [data, setData]     = useState({ items: [], counts: {}, recipient_set: true });
  const [filter, setFilter] = useState('pending');
  const [openId, setOpenId] = useState(null);
  const [error, setError]   = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setData(await api(`/api/admin/sponsor_applications.php?status=${filter}`)); }
    catch (e) { setError(e.message); }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (id, status) => {
    try { await api('/api/admin/sponsor_applications.php', { id, status }); await load(); }
    catch (e) { toast.error(e.message); }
  };

  return (
    <div className="space-y-4 mt-8">
      <div>
        <h2 className="text-xl font-bold text-gray-900">{t('sponsor_admin.title')}</h2>
        <p className="text-[15px] text-gray-600 mt-1">{t('sponsor_admin.description')}</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <button key={s} onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium ${filter === s ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
              {t(`sponsor_admin.status.${s}`)} ({data.counts?.[s] ?? 0})
            </button>
          ))}
        </div>
        {error && <p className="px-6 pt-4 text-sm text-red-600">{error}</p>}
        {!data.recipient_set && (
          <p className="mx-6 mt-4 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">{t('sponsor_admin.no_recipient')}</p>
        )}
        <ul className="divide-y divide-gray-100">
          {data.items.length === 0 && <li className="px-6 py-6 text-center text-gray-500 text-[15px]">{t('sponsor_admin.empty')}</li>}
          {data.items.map((a) => (
            <li key={a.id} className="px-6 py-4">
              <button className="w-full text-left" onClick={() => setOpenId(openId === a.id ? null : a.id)}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-gray-900">{a.organization}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 capitalize">{a.tier}</span>
                </div>
                <p className="text-sm text-gray-500 mt-0.5">{a.contact_name} · {a.contact_email} · {a.submitted_at}</p>
              </button>
              {openId === a.id && (
                <div className="mt-3 space-y-3">
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
                    {a.contact_phone && <div><dt className="inline text-gray-500">{t('sponsor_admin.phone')}: </dt><dd className="inline text-gray-800">{a.contact_phone}</dd></div>}
                    {a.website && <div><dt className="inline text-gray-500">Website: </dt><dd className="inline"><a href={a.website} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline break-all">{a.website}</a></dd></div>}
                    {a.description && <div className="sm:col-span-2"><dd className="text-gray-600">{a.description}</dd></div>}
                  </dl>
                  <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-[15px] text-gray-800">{a.motivation}</p>
                  <div className="flex flex-wrap gap-2">
                    <a href={`mailto:${a.contact_email}?subject=${encodeURIComponent(`Sponsorship Sciecola — ${a.organization}`)}`}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">{t('sponsor_admin.reply')}</a>
                    {STATUSES.filter((s) => s !== a.status).map((s) => (
                      <button key={s} onClick={() => setStatus(a.id, s)} className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-sm hover:bg-gray-200">
                        {t('sponsor_admin.mark_as', { status: t(`sponsor_admin.status.${s}`) })}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-sm text-gray-500">{t('sponsor_admin.note')}</p>
    </div>
  );
};

export default SponsorApplicationsAdmin;

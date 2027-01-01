import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useMediaQuery from '../../hooks/useMediaQuery';

/*
 * Pengelola ID eksternal (Scopus, ResearcherID, Loop, SINTA, Google Scholar) — dipindahkan dari
 * Profil Saya ke /dashboard/manage-profile (tab "ID eksternal"). Logika sama seperti sebelumnya:
 * satu sumber kebenaran = ID simpanan pemilik → ID dari ORCID → "Belum diatur"; simpan lewat
 * POST /api/my_profile.php {action:"external_ids"}; kosongkan lalu Simpan untuk menghapus.
 *
 * Props: orcidIds {scopusId, researcherId} dari profil ORCID · saved (externalIds dari server) ·
 *        onSaved(savedIds, changedKey) · onToast(pesan, 'success'|'error')
 */

export const EXTERNAL_ID_DEFS = [
  { type: 'Scopus Author ID',  key: 'scopusId'     },
  { type: 'ResearcherID',      key: 'researcherId' },
  { type: 'Loop Profile',      key: 'loopId'       },
  { type: 'SINTA ID',          key: 'sintaId'      },
  { type: 'Google Scholar ID', key: 'scholarId'    },
];

export const STATUS_CLASS = {
  synced:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  not_set: 'bg-slate-50 text-slate-500 border-slate-200',
};

/** Gabungkan ID simpanan pemilik dengan ID dari ORCID menjadi baris tabel. */
export function buildIdRows(saved, orcidIds, t, locale) {
  const fmtDate = (s) => {
    if (!s) return '-';
    const d = new Date(String(s).replace(' ', 'T'));
    return Number.isNaN(d.getTime()) ? String(s) : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };
  const fromOrcid = orcidIds || {};
  return EXTERNAL_ID_DEFS.map((d) => {
    const base = { ...d, value: '', status: 'not_set', lastSync: '-', source: null };
    const row = (saved || {})[d.key];
    if (row?.value) {
      return row.status === 'synced'
        ? { ...base, value: row.value, status: 'synced', lastSync: fmtDate(row.lastSync), source: 'saved' }
        : { ...base, value: row.value, status: 'pending', lastSync: t('external_ids.saved_at', { at: fmtDate(row.updatedAt) }), source: 'saved' };
    }
    if (fromOrcid[d.key]) return { ...base, value: fromOrcid[d.key], status: 'synced', lastSync: t('external_ids.via_orcid'), source: 'orcid' };
    return base;
  });
}

const ExternalIdsCard = ({ orcidIds, saved, onSaved, onToast = () => {} }) => {
  const { t, i18n } = useTranslation('my_profile');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const tableView = useMediaQuery('(min-width: 768px)');
  const [savedIds, setSavedIds] = useState(saved || {});
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = buildIdRows(savedIds, orcidIds, t, locale);

  const handleSave = async () => {
    const value = editValue.trim();
    const current = rows.find((r) => r.key === editingId);
    if (!value && current?.source !== 'saved') { onToast(t('toasts.id_empty'), 'error'); return; }
    if (value && value === current?.value && current?.source === 'saved') { setEditingId(null); setEditValue(''); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/my_profile.php', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'external_ids', ids: { [editingId]: value } }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.status !== 'success') throw new Error(json?.message || `HTTP ${res.status}`);
      setSavedIds(json.externalIds || {});
      onSaved?.(json.externalIds || {}, editingId);
      setEditingId(null); setEditValue('');
      onToast(value ? t('toasts.id_updated') : t('toasts.id_removed'));
    } catch (err) {
      onToast(`${t('toasts.id_save_error')} ${err.message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const input = (id, cls) => (
    <>
      <input type="text" value={editValue} onChange={(e) => setEditValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') setEditingId(null); }}
        placeholder={t(`external_ids.placeholder.${id.key}`)} disabled={busy} autoFocus
        className={`rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-[15px] focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${cls}`} />
      {id.source === 'saved' && <p className="mt-1 text-[14px] text-slate-500">{t('external_ids.clear_hint')}</p>}
    </>
  );
  const actions = (id) => (editingId === id.key ? (
    <span className="inline-flex gap-2">
      <button type="button" onClick={() => setEditingId(null)} disabled={busy} className="rounded-md px-2.5 py-1 text-[14px] text-slate-600 hover:bg-slate-100">{t('external_ids.cancel')}</button>
      <button type="button" onClick={handleSave} disabled={busy} className="rounded-md bg-[#1f883d] px-2.5 py-1 text-[14px] font-semibold text-white hover:bg-[#1a7f37] disabled:opacity-60">{busy ? t('external_ids.saving') : t('external_ids.save')}</button>
    </span>
  ) : (
    <button type="button" onClick={() => { setEditingId(id.key); setEditValue(id.value); }}
      className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-[14px] font-medium text-slate-700 hover:bg-slate-100">
      {id.value ? t('external_ids.edit') : t('external_ids.add')}
    </button>
  ));
  const badge = (id) => (
    <span className={`rounded-full border px-2 py-0.5 text-[13px] font-medium ${STATUS_CLASS[id.status] ?? STATUS_CLASS.not_set}`}>
      {id.source === 'orcid' ? t('status.from_orcid') : t(`status.${id.status}`)}
    </span>
  );

  return tableView ? (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="w-full text-[15px]">
        <thead className="bg-slate-50">
          <tr className="border-b border-slate-200 text-left text-[14px] font-semibold text-slate-600">
            <th className="px-4 py-2.5">{t('external_ids.platform')}</th>
            <th className="px-4 py-2.5">{t('external_ids.value')}</th>
            <th className="px-4 py-2.5">{t('external_ids.status')}</th>
            <th className="px-4 py-2.5">{t('external_ids.last_sync')}</th>
            <th className="px-4 py-2.5 text-right">{t('external_ids.actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((id) => (
            <tr key={id.key}>
              <td className="px-4 py-3 font-medium text-slate-900">{id.type}</td>
              <td className="px-4 py-3">{editingId === id.key ? input(id, 'w-full max-w-xs') : (
                <span className={id.value ? 'font-mono text-slate-700' : 'italic text-slate-400'}>{id.value || t('external_ids.not_set')}</span>
              )}</td>
              <td className="px-4 py-3">{badge(id)}</td>
              <td className="px-4 py-3 text-slate-500">{id.lastSync}</td>
              <td className="px-4 py-3 text-right">{actions(id)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
      {rows.map((id) => (
        <li key={id.key} className="p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-slate-900">{id.type}</p>
              {editingId !== id.key && <p className={id.value ? 'font-mono text-[15px] text-slate-700' : 'text-[15px] italic text-slate-400'}>{id.value || t('external_ids.not_set')}</p>}
            </div>
            {badge(id)}
          </div>
          {editingId === id.key ? <div className="mt-2">{input(id, 'w-full')}<div className="mt-2 flex justify-end">{actions(id)}</div></div> : (
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-[14px] text-slate-500">{id.lastSync}</p>
              {actions(id)}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};

export default ExternalIdsCard;

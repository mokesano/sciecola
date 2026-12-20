import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { adminFetch } from '../../utils/adminFetch';
import { useAppSettings } from '../../context/AppSettingsContext';

/**
 * Admin → Sistem: informasi yang tampil di halaman Kontak (grup pengaturan `contact`)
 * dan kotak masuk pesan formulir Kontak (api/admin/contact_messages.php).
 */

const TEXT_FIELDS = [
  { key: 'email',        type: 'email' },
  { key: 'notifyEmail',  type: 'email' },
  { key: 'phone',        type: 'tel' },
  { key: 'whatsapp',     type: 'tel' },
  { key: 'officeHours',  type: 'text' },
  { key: 'responseTime', type: 'text' },
];
const SOCIAL_FIELDS = ['linkedinUrl', 'xUrl', 'githubUrl', 'youtubeUrl', 'instagramUrl', 'facebookUrl', 'blueskyUrl', 'mastodonUrl'];
const STATUSES = ['new', 'read', 'replied', 'spam'];

const input = 'w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-[15px]';

async function api(url, body = null) {
  const res = await adminFetch(url, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {});
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.status !== 'success') throw new Error(d.message || `HTTP ${res.status}`);
  return d;
}

const ContactAdmin = () => {
  const { t } = useTranslation('admin');
  const { refresh: refreshAppSettings } = useAppSettings();
  const [cfg, setCfg]       = useState(null);
  const [saving, setSaving] = useState(false);
  const [inbox, setInbox]   = useState({ items: [], counts: {}, recipient_set: true });
  const [filter, setFilter] = useState('new');
  const [openId, setOpenId] = useState(null);
  const [error, setError]   = useState('');

  const loadSettings = useCallback(async () => {
    try { const d = await api('/api/admin/settings.php'); setCfg(d.settings?.contact || {}); }
    catch (e) { setError(e.message); }
  }, []);
  const loadInbox = useCallback(async () => {
    try { const d = await api(`/api/admin/contact_messages.php?status=${filter}`); setInbox(d); }
    catch (e) { setError(e.message); }
  }, [filter]);

  useEffect(() => { loadSettings(); }, [loadSettings]);
  useEffect(() => { loadInbox(); }, [loadInbox]);

  const save = async () => {
    setSaving(true);
    try {
      const d = await api('/api/admin/settings.php', { group: 'contact', values: cfg });
      setCfg(d.settings?.contact || cfg);
      refreshAppSettings?.();
      toast.success(t('contact_admin.saved'));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (id, status) => {
    try { await api('/api/admin/contact_messages.php', { id, status }); await loadInbox(); }
    catch (e) { toast.error(e.message); }
  };

  const field = (key, type = 'text') => (
    <div key={key}>
      <label className="block text-[14px] font-medium text-gray-700 mb-1">{t(`contact_admin.fields.${key}`)}</label>
      <input type={type} className={input} value={cfg?.[key] ?? ''} onChange={(e) => setCfg((p) => ({ ...p, [key]: e.target.value }))}
        placeholder={t(`contact_admin.placeholders.${key}`, { defaultValue: '' })} />
    </div>
  );

  return (
    <div className="space-y-6 mt-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">{t('contact_admin.title')}</h2>
          <p className="text-[15px] text-gray-600 mt-1">{t('contact_admin.description')}</p>
        </div>
        <button onClick={save} disabled={saving || !cfg}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-[15px] font-medium hover:bg-indigo-700 disabled:opacity-60">
          {saving ? t('content.saving') : t('content.save')}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {cfg && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
            <div>
              <p className="text-[15px] font-medium text-gray-900">{t('contact_admin.form_enabled')}</p>
              <p className="text-sm text-gray-500">{t('contact_admin.form_enabled_desc')}</p>
            </div>
            <button onClick={() => setCfg((p) => ({ ...p, formEnabled: !p.formEnabled }))}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${cfg.formEnabled ? 'bg-indigo-600' : 'bg-gray-300'}`}>
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${cfg.formEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {TEXT_FIELDS.map((f) => field(f.key, f.type))}
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-gray-700 mb-1">{t('contact_admin.fields.address')}</label>
              <textarea rows={2} maxLength={300} className={input} value={cfg.address ?? ''}
                onChange={(e) => setCfg((p) => ({ ...p, address: e.target.value }))} />
            </div>
          </div>
          <p className="text-sm text-gray-500">{t('contact_admin.notify_note')}</p>
          <div>
            <p className="text-[15px] font-medium text-gray-900 mb-2">{t('contact_admin.socials')}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SOCIAL_FIELDS.map((k) => field(k, 'url'))}
            </div>
            <p className="text-sm text-gray-500 mt-2">{t('contact_admin.socials_note')}</p>
          </div>
        </div>
      )}

      {/* Kotak masuk */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-gray-900">{t('contact_admin.inbox')}</h3>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <button key={s} onClick={() => setFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium ${filter === s ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                {t(`contact_admin.status.${s}`)} ({inbox.counts?.[s] ?? 0})
              </button>
            ))}
          </div>
        </div>
        {!inbox.recipient_set && (
          <p className="mx-6 mt-4 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">{t('contact_admin.no_recipient')}</p>
        )}
        <ul className="divide-y divide-gray-100">
          {inbox.items.length === 0 && <li className="px-6 py-6 text-center text-gray-500 text-[15px]">{t('contact_admin.empty')}</li>}
          {inbox.items.map((m) => (
            <li key={m.id} className="px-6 py-4">
              <button className="w-full text-left" onClick={() => setOpenId(openId === m.id ? null : m.id)}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-gray-900">{m.subject}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">{m.inquiry_type}</span>
                  {!m.mailed && <span className="text-xs px-2 py-0.5 rounded bg-amber-50 text-amber-700">{t('contact_admin.not_mailed')}</span>}
                </div>
                <p className="text-sm text-gray-500 mt-0.5">{m.name} · {m.email}{m.organization ? ` · ${m.organization}` : ''} · {m.created_at}</p>
              </button>
              {openId === m.id && (
                <div className="mt-3 space-y-3">
                  <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-[15px] text-gray-800">{m.message}</p>
                  <div className="flex flex-wrap gap-2">
                    <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`}
                      onClick={() => m.status !== 'replied' && setStatus(m.id, 'replied')}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">{t('contact_admin.reply')}</a>
                    {STATUSES.filter((s) => s !== m.status).map((s) => (
                      <button key={s} onClick={() => setStatus(m.id, s)} className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-sm hover:bg-gray-200">
                        {t('contact_admin.mark_as', { status: t(`contact_admin.status.${s}`) })}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default ContactAdmin;

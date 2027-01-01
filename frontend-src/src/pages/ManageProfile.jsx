import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import { WorkspaceMain } from '../components/dashboard/WorkspaceLayout';
import ChartState from '../components/shared/ChartState';
import ExternalIdsCard from '../components/profile/ExternalIdsCard';
import ImpactInputsCard from '../components/profile/ImpactInputsCard';
import { PreferencesSection } from './Settings';

/*
 * Kelola Profil (/dashboard/manage-profile) — satu-satunya halaman profil pribadi (/dashboard/my-profile
 * dinonaktifkan dan dialihkan ke sini; tampilan profil = halaman publik /orcid/:id). Dulu: /dashboard/my-profile
 * hanya MENAMPILKAN. Tata letak meniru GitHub Settings → Public profile:
 *   kepala akun (foto, nama, "akun pribadi Anda", tombol ke profil) · menu pengaturan di kiri ·
 *   isi di kanan (judul bergaris bawah, formulir, foto profil di kolom kanan, tombol hijau).
 * Tab (?tab=): public (Profil publik) · ids (ID eksternal) · impact (Dampak sosial & ekonomi).
 * Data: /api/manage_profile.php (PublicProfile), /api/my_profile.php (ID eksternal),
 *       ImpactInputsCard (/api/my_impact_inputs.php). Setiap pemuatan punya keadaan
 *       loading / error (+ coba lagi); isian kosong memakai data ORCID (placeholder).
 */

const TABS = ['public', 'ids', 'impact'];
const STATUSES = ['open', 'limited', 'busy'];
const BIO_MAX = 500;
const AVATAR_SIZE = 400;

const ICONS = {
  public: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  ids: 'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2',
  impact: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  account: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z',
  password: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  view: 'M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z',
  link: 'M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1',
  pencil: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z',
};
const Icon = ({ d, className = 'h-4 w-4' }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={d} />
  </svg>
);

/** Ambil JSON; galat HTTP / bukan JSON / status error → Error dengan pesan server. */
async function api(url, opts = {}, fallback = 'Request failed') {
  const res = await fetch(url, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, ...opts });
  let body = null;
  try { body = await res.json(); } catch { /* bukan JSON */ }
  if (!res.ok || !body || (body.status && body.status !== 'success')) {
    throw new Error((body && body.message) || `${fallback} (HTTP ${res.status})`);
  }
  return body;
}

/** Perkecil & pangkas foto di browser (persegi, AVATAR_SIZE px) → data URL WebP/JPEG. */
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { reject(new Error('type')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = Math.min(AVATAR_SIZE, side);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let out = canvas.toDataURL('image/webp', 0.86);
      if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', 0.88);
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
}

/* ── Bagian formulir bergaya GitHub ─────────────────────────────────────── */
const Field = ({ id, label, hint, children }) => (
  <div className="mb-5">
    <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold text-slate-900">{label}</label>
    {children}
    {hint && <p className="mt-1.5 text-[14px] leading-snug text-slate-500">{hint}</p>}
  </div>
);
const inputCls = 'w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-[5px] text-[15px] leading-5 text-slate-900 shadow-[inset_0_1px_0_rgba(208,215,222,0.2)] placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30';
const Flash = ({ flash, onClose }) => flash && (
  <div role={flash.type === 'error' ? 'alert' : 'status'}
    className={`mb-5 flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-[15px] ${flash.type === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
    <span>{flash.message}</span>
    <button type="button" onClick={onClose} className="text-current opacity-60 hover:opacity-100" aria-label="×">×</button>
  </div>
);

/* ── Kerangka saat memuat formulir ─────────────────────────────────────── */
const FormSkeleton = () => (
  <div className="flex flex-col-reverse gap-8 md:flex-row" role="status" aria-live="polite">
    <div className="min-w-0 flex-1 space-y-5 md:max-w-[440px]">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i}>
          <div className="mb-2 h-3.5 w-28 animate-pulse rounded bg-slate-200" />
          <div className={`${i === 3 ? 'h-20' : 'h-8'} animate-pulse rounded-md bg-slate-100`} />
        </div>
      ))}
    </div>
    <div className="shrink-0">
      <div className="mb-2 h-3.5 w-24 animate-pulse rounded bg-slate-200" />
      <div className="h-[200px] w-[200px] animate-pulse rounded-full bg-slate-100" />
    </div>
  </div>
);

/* Isian yang bisa diisi awal dari data ORCID/artikel (GET ?part=source). Isian yang sama persis
 * dengan data sumber dikirim kosong saat disimpan, sehingga tetap mengikuti ORCID bila berubah;
 * hanya isian yang diubah pengguna yang menjadi isian Kelola Profil. */
const SOURCE_FIELDS = ['displayName', 'bio', 'position', 'department', 'company', 'location', 'website'];
const SRC_KEY = { displayName: 'name' };
const srcOf = (src, k) => String(src?.[SRC_KEY[k] || k] || '');
const sameList = (a, b) => a.filter(Boolean).join('\n') === b.filter(Boolean).join('\n');

/* ── Tab: Profil publik ──────────────────────────────────────────────────── */
const PublicProfileTab = ({ t, user, updateUser }) => {
  const [state, setState] = useState({ status: 'loading', error: '' });
  const [form, setForm] = useState(null);
  const [defaults, setDefaults] = useState({});
  const [avatar, setAvatar] = useState(null);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [flash, setFlash] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const fileRef = useRef(null);
  const menuRef = useRef(null);
  const savedRef = useRef({});      // isian tersimpan di database (sebelum diisi awal)
  const dirtyRef = useRef(new Set()); // isian yang sudah disentuh pengguna (tidak ditimpa isian awal)
  const [source, setSource] = useState({ status: 'loading', data: null });

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', error: '' });
    api('/api/manage_profile.php', {}, t('manage.errors.load'))
      .then((d) => {
        if (!alive) return;
        const p = d.profile || {};
        savedRef.current = p;
        setForm({
          displayName: p.displayName || '', publicEmail: p.publicEmail || '', bio: p.bio || '', website: p.website || '',
          socialLinks: [0, 1, 2, 3].map((i) => p.socialLinks?.[i] || ''), company: p.company || '', position: p.position || '',
          department: p.department || '', location: p.location || '', collaborationStatus: p.collaborationStatus || '',
        });
        setAvatar(p.avatar || null);
        setDefaults(d.defaults || {});
        setState({ status: 'ready', error: '' });
      })
      .catch((e) => alive && setState({ status: 'error', error: e.message }));
    return () => { alive = false; };
  }, [attempt, t]);

  // Data ORCID/artikel (dulu tampil di /dashboard/my-profile) untuk isian awal.
  useEffect(() => {
    let alive = true;
    api('/api/manage_profile.php?part=source', {}, t('manage.source.error'))
      .then((d) => alive && setSource({ status: 'ready', data: d.source || {} }))
      .catch(() => alive && setSource({ status: 'error', data: null }));
    return () => { alive = false; };
  }, [t]);
  useEffect(() => {
    if (!form || source.status !== 'ready') return;
    const s = source.data; const saved = savedRef.current;
    setForm((f) => {
      const n = { ...f };
      SOURCE_FIELDS.forEach((k) => { if (!saved[k] && !dirtyRef.current.has(k) && !n[k] && srcOf(s, k)) n[k] = srcOf(s, k); });
      const links = (s.socialLinks || []).slice(0, 4);
      if (links.length && !(saved.socialLinks || []).some(Boolean) && !dirtyRef.current.has('socialLinks') && !n.socialLinks.some(Boolean)) {
        n.socialLinks = [0, 1, 2, 3].map((i) => links[i] || '');
      }
      return n;
    });
  }, [source, form === null]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Isian ini masih sama dengan data ORCID (belum diubah) → tampil keterangan "Dari ORCID". */
  const fromSource = (k) => source.status === 'ready' && !savedRef.current[k] && srcOf(source.data, k) !== '' && form?.[k] === srcOf(source.data, k);
  const SourceTag = ({ k }) => fromSource(k) && (
    <span className="ml-2 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-px align-middle text-[12px] font-medium text-emerald-700">{t('manage.source.badge')}</span>
  );

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [menuOpen]);

  const set = (k) => (e) => { dirtyRef.current.add(k); setForm((f) => ({ ...f, [k]: e.target.value })); };
  const setSocial = (i) => (e) => { dirtyRef.current.add('socialLinks'); setForm((f) => ({ ...f, socialLinks: f.socialLinks.map((v, j) => (j === i ? e.target.value : v)) })); };
  const applyAffiliation = (a) => {
    ['company', 'department', 'position'].forEach((k) => dirtyRef.current.add(k));
    setForm((f) => ({ ...f, company: a.name || f.company, department: a.department || f.department, position: a.role || f.position }));
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setFlash(null);
    try {
      // Isian yang sama dengan data ORCID tidak disimpan sebagai isian sendiri (tetap mengikuti ORCID).
      const payload = { ...form };
      if (source.status === 'ready') {
        SOURCE_FIELDS.forEach((k) => { if (fromSource(k)) payload[k] = ''; });
        if (!(savedRef.current.socialLinks || []).some(Boolean) && sameList(form.socialLinks, source.data.socialLinks || [])) payload.socialLinks = [];
      }
      const d = await api('/api/manage_profile.php', { method: 'POST', body: JSON.stringify({ action: 'save', profile: payload }) }, t('manage.errors.save'));
      const p = d.profile || {};
      savedRef.current = p;
      setForm((f) => ({ ...f, website: p.website || (payload.website === '' ? f.website : ''),
        socialLinks: (p.socialLinks || []).some(Boolean) ? [0, 1, 2, 3].map((i) => p.socialLinks?.[i] || '') : f.socialLinks }));
      if (p.displayName && p.displayName !== user?.name) updateUser?.({ name: p.displayName });
      setFlash({ type: 'success', message: t('manage.flash.saved') });
    } catch (err) {
      setFlash({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const uploadAvatar = async (file) => {
    if (!file) return;
    setAvatarBusy(true); setFlash(null); setMenuOpen(false);
    try {
      const image = await resizeImage(file).catch(() => { throw new Error(t('manage.errors.image')); });
      const d = await api('/api/manage_profile.php', { method: 'POST', body: JSON.stringify({ action: 'avatar', image }) }, t('manage.errors.avatar'));
      setAvatar(d.profile?.avatar || image);
      setFlash({ type: 'success', message: t('manage.flash.avatar') });
    } catch (err) {
      setFlash({ type: 'error', message: err.message });
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const removeAvatar = async () => {
    setAvatarBusy(true); setFlash(null); setMenuOpen(false);
    try {
      await api('/api/manage_profile.php', { method: 'POST', body: JSON.stringify({ action: 'remove_avatar' }) }, t('manage.errors.avatar'));
      setAvatar(null);
      setFlash({ type: 'success', message: t('manage.flash.avatar_removed') });
    } catch (err) {
      setFlash({ type: 'error', message: err.message });
    } finally {
      setAvatarBusy(false);
    }
  };

  if (state.status === 'loading') return <FormSkeleton />;
  if (state.status === 'error') {
    return <ChartState status="error" height={320} title={t('manage.errors.load')} message={state.error} onRetry={() => setAttempt((n) => n + 1)} />;
  }

  return (
    <>
      <Flash flash={flash} onClose={() => setFlash(null)} />
      <div className="flex flex-col-reverse gap-8 md:flex-row">
        <form className="min-w-0 flex-1 md:max-w-[440px]" onSubmit={save} noValidate>
          {source.status === 'loading' && (
            <p className="mb-4 flex items-center gap-2 text-[14px] text-slate-500" aria-live="polite">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />{t('manage.source.loading')}
            </p>
          )}
          {source.status === 'error' && <p className="mb-4 text-[14px] text-amber-700">{t('manage.source.error')}</p>}
          {source.status === 'ready' && SOURCE_FIELDS.some(fromSource) && <p className="mb-4 text-[14px] leading-snug text-slate-500">{t('manage.source.note')}</p>}
          <Field id="mp-name" label={<>{t('manage.fields.name')}<SourceTag k="displayName" /></>} hint={t('manage.hints.name')}>
            <input id="mp-name" className={inputCls} value={form.displayName} onChange={set('displayName')} maxLength={120} placeholder={defaults.name || ''} />
          </Field>

          <Field id="mp-email" label={t('manage.fields.public_email')} hint={<>{t('manage.hints.public_email')} <Link to="/dashboard/settings/emails" className="text-blue-600 hover:underline">{t('manage.hints.account_settings')}</Link>.</>}>
            <select id="mp-email" className={`${inputCls} pr-8`} value={form.publicEmail} onChange={set('publicEmail')}>
              <option value="">{t('manage.fields.email_hidden')}</option>
              {defaults.accountEmail && <option value={defaults.accountEmail}>{defaults.accountEmail}</option>}
            </select>
          </Field>

          <Field id="mp-bio" label={<>{t('manage.fields.bio')}<SourceTag k="bio" /></>} hint={t('manage.hints.bio')}>
            <textarea id="mp-bio" rows={4} className={`${inputCls} resize-y`} value={form.bio} onChange={set('bio')} maxLength={BIO_MAX} placeholder={t('manage.placeholders.bio')} />
            <p className={`mt-1 text-right text-[14px] ${form.bio.length > BIO_MAX - 40 ? 'text-amber-600' : 'text-slate-400'}`}>{form.bio.length}/{BIO_MAX}</p>
          </Field>

          <Field id="mp-position" label={<>{t('manage.fields.position')}<SourceTag k="position" /></>}>
            <input id="mp-position" className={inputCls} value={form.position} onChange={set('position')} maxLength={120} placeholder={t('manage.placeholders.position')} />
          </Field>
          <Field id="mp-department" label={<>{t('manage.fields.department')}<SourceTag k="department" /></>}>
            <input id="mp-department" className={inputCls} value={form.department} onChange={set('department')} maxLength={150} placeholder={t('manage.placeholders.department')} />
          </Field>

          <Field id="mp-url" label={<>{t('manage.fields.website')}<SourceTag k="website" /></>}>
            <input id="mp-url" type="url" inputMode="url" className={inputCls} value={form.website} onChange={set('website')} maxLength={255} placeholder="https://" />
          </Field>

          <fieldset className="mb-5">
            <legend className="mb-1.5 block text-[15px] font-semibold text-slate-900">{t('manage.fields.social')}</legend>
            <div className="space-y-2">
              {form.socialLinks.map((v, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-slate-500"><Icon d={ICONS.link} /></span>
                  <input aria-label={t('manage.fields.social_n', { n: i + 1 })} type="url" inputMode="url" className={inputCls}
                    value={v} onChange={setSocial(i)} maxLength={255} placeholder={t('manage.placeholders.social')} />
                </div>
              ))}
            </div>
          </fieldset>

          {source.status === 'ready' && (source.data.researchInterests || []).length > 0 && (
            <div className="mb-5">
              <p className="mb-1.5 text-[15px] font-semibold text-slate-900">{t('manage.source.interests')}</p>
              <div className="flex flex-wrap gap-1.5">
                {source.data.researchInterests.slice(0, 20).map((k) => <span key={k} className="rounded-full bg-blue-50 px-2 py-0.5 text-[13px] font-medium text-blue-700">{k}</span>)}
              </div>
              <p className="mt-1 text-[14px] text-slate-500">{t('manage.source.interests_hint')}</p>
            </div>
          )}
          <Field id="mp-company" label={<>{t('manage.fields.company')}<SourceTag k="company" /></>} hint={t('manage.hints.company')}>
            <input id="mp-company" className={inputCls} value={form.company} onChange={set('company')} maxLength={150} placeholder={defaults.company || ''} />
          </Field>
          {source.status === 'ready' && (source.data.affiliations || []).length > 0 && (
            <div className="-mt-2 mb-5 rounded-md border border-slate-200">
              <p className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[14px] font-semibold text-slate-600">
                {t(source.data.affiliationSource === 'article' ? 'manage.source.aff_article' : 'manage.source.aff_orcid')}
              </p>
              <ul className="divide-y divide-slate-100">
                {source.data.affiliations.slice(0, 6).map((a, i) => (
                  <li key={`${a.name}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2 text-[14px]">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-800">{a.name}</span>
                      {(a.role || a.department) && <span className="block truncate text-[14px] text-slate-500">{[a.role, a.department].filter(Boolean).join(' · ')}</span>}
                    </span>
                    <button type="button" onClick={() => applyAffiliation(a)} className="shrink-0 rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 text-[14px] font-medium text-slate-700 hover:bg-slate-100">{t('manage.source.use')}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Field id="mp-location" label={<>{t('manage.fields.location')}<SourceTag k="location" /></>}>
            <input id="mp-location" className={inputCls} value={form.location} onChange={set('location')} maxLength={120} placeholder={defaults.location || ''} />
          </Field>
          <Field id="mp-collab" label={t('manage.fields.collaboration')} hint={t('manage.hints.collaboration')}>
            <select id="mp-collab" className={`${inputCls} pr-8`} value={form.collaborationStatus} onChange={set('collaborationStatus')}>
              <option value="">{t('manage.collab.unset')}</option>
              {STATUSES.map((s) => <option key={s} value={s}>{t(`manage.collab.${s}`)}</option>)}
            </select>
          </Field>

          <p className="mb-4 text-[14px] leading-snug text-slate-500">{t('manage.hints.orcid_data')}</p>
          <button type="submit" disabled={saving}
            className="rounded-md border border-[rgba(31,35,40,0.15)] bg-[#1f883d] px-4 py-[5px] text-[15px] font-semibold leading-5 text-white shadow-[0_1px_0_rgba(31,35,40,0.1)] hover:bg-[#1a7f37] disabled:cursor-not-allowed disabled:opacity-60">
            {saving ? t('manage.actions.saving') : t('manage.actions.update')}
          </button>
        </form>

        {/* Foto profil (kolom kanan, seperti GitHub) */}
        <div className="shrink-0">
          <p className="mb-2 text-[15px] font-semibold text-slate-900">{t('manage.fields.picture')}</p>
          <div className="relative h-[200px] w-[200px]" ref={menuRef}>
            <InitialsAvatar src={avatar} name={form.displayName || defaults.name || user?.name} seed={user?.orcid}
              className={`h-[200px] w-[200px] rounded-full ring-1 ring-slate-200 ${avatarBusy ? 'opacity-50' : ''}`} textClassName="text-6xl" />
            {avatarBusy && <span className="absolute inset-0 m-auto h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" aria-label={t('manage.actions.uploading')} />}
            <button type="button" onClick={() => setMenuOpen((v) => !v)} disabled={avatarBusy} aria-haspopup="menu" aria-expanded={menuOpen}
              className="absolute bottom-3 left-0 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 text-[14px] font-medium text-slate-800 shadow-sm hover:bg-slate-50">
              <Icon d={ICONS.pencil} className="h-3.5 w-3.5" /> {t('manage.actions.edit')}
            </button>
            {menuOpen && (
              <div role="menu" className="absolute left-0 top-[calc(100%-0.5rem)] z-20 w-44 overflow-hidden rounded-md border border-slate-200 bg-white py-1 text-[15px] shadow-lg">
                <button type="button" role="menuitem" onClick={() => fileRef.current?.click()} className="block w-full px-4 py-1.5 text-left text-slate-800 hover:bg-blue-600 hover:text-white">{t('manage.actions.upload')}</button>
                {avatar && <button type="button" role="menuitem" onClick={removeAvatar} className="block w-full px-4 py-1.5 text-left text-red-600 hover:bg-red-600 hover:text-white">{t('manage.actions.remove')}</button>}
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => uploadAvatar(e.target.files?.[0])} />
          </div>
          <p className="mt-3 max-w-[200px] text-[14px] text-slate-500">{t('manage.hints.picture')}</p>
        </div>
      </div>
    </>
  );
};

/* Kerangka pemuatan berbentuk TABEL (kolom sama dengan ExternalIdsCard), bukan kerangka grafik. */
const IdsTableSkeleton = ({ t, rows = 5 }) => (
  <div aria-busy="true" aria-live="polite">
    <span className="sr-only">{t('loading')}</span>
    <div className="mb-4 h-4 w-2/3 max-w-xl animate-pulse rounded bg-slate-200" />
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="w-full text-[15px]">
        <thead className="bg-slate-50">
          <tr className="border-b border-slate-200 text-left text-[14px] font-semibold text-slate-600">
            <th className="px-4 py-2.5">{t('external_ids.platform')}</th>
            <th className="px-4 py-2.5">{t('external_ids.value')}</th>
            <th className="hidden px-4 py-2.5 sm:table-cell">{t('external_ids.status')}</th>
            <th className="hidden px-4 py-2.5 md:table-cell">{t('external_ids.last_sync')}</th>
            <th className="px-4 py-2.5 text-right">{t('external_ids.actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              <td className="px-4 py-3.5"><div className="h-3.5 w-24 animate-pulse rounded bg-slate-200" /></td>
              <td className="px-4 py-3.5"><div className="h-3.5 animate-pulse rounded bg-slate-100" style={{ width: `${55 + ((i * 17) % 35)}%` }} /></td>
              <td className="hidden px-4 py-3.5 sm:table-cell"><div className="h-5 w-20 animate-pulse rounded-full bg-slate-100" /></td>
              <td className="hidden px-4 py-3.5 md:table-cell"><div className="h-3.5 w-16 animate-pulse rounded bg-slate-100" /></td>
              <td className="px-4 py-3.5"><div className="ml-auto h-7 w-14 animate-pulse rounded-md bg-slate-100" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

/* ── Tab: ID eksternal (data profil dari my_profile.php) ─────────────────── */
const ExternalIdsTab = ({ t, user }) => {
  const [state, setState] = useState({ status: 'loading', error: '', data: null });
  const [attempt, setAttempt] = useState(0);
  const [flash, setFlash] = useState(null);
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', error: '', data: null });
    api(`/api/my_profile.php?orcid=${encodeURIComponent(user.orcid)}`, {}, t('manage.errors.load'))
      .then((d) => alive && setState({ status: 'ready', error: '', data: d }))
      .catch((e) => alive && setState({ status: 'error', error: e.message, data: null }));
    return () => { alive = false; };
  }, [attempt, user.orcid, t]);

  if (state.status === 'loading') return <IdsTableSkeleton t={t} />;
  if (state.status === 'error') return <ChartState status="error" height={280} message={state.error} onRetry={() => setAttempt((n) => n + 1)} />;
  const p = state.data.profile || {};
  return (
    <>
      <Flash flash={flash} onClose={() => setFlash(null)} />
      <p className="mb-4 max-w-3xl text-[15px] text-slate-600">{t('external_ids.subtitle')}</p>
      <ExternalIdsCard orcidIds={{ scopusId: p.scopusId || null, researcherId: p.researcherId || null }} saved={state.data.externalIds || {}}
        onToast={(message, type = 'success') => setFlash({ message, type })} />
    </>
  );
};

/* ── Halaman ─────────────────────────────────────────────────────────────── */
/** tab: 'public' (/dashboard/settings/profile) · 'ids' (/dashboard/settings/external-ids) · 'impact' (/dashboard/settings/impact). */
const ManageProfile = ({ tab: tabProp = 'public' }) => {
  const { t } = useTranslation('my_profile');
  const { t: ta } = useTranslation('account');
  const { t: ts } = useTranslation('settings');
  const { user, updateUser } = useAuth();
  const tab = TABS.includes(tabProp) ? tabProp : 'public';

  if (!user?.orcid) {
    return (
      <WorkspaceMain>
        <div className="mx-auto max-w-md rounded-md border border-slate-200 p-8 text-center">
          <h1 className="text-xl font-semibold text-slate-900">{t('no_orcid.title')}</h1>
          <p className="mt-2 text-[15px] text-slate-600">{t('no_orcid.subtitle')}</p>
          <Link to="/dashboard/settings/account" className="mt-5 inline-flex rounded-md bg-[#1f883d] px-4 py-1.5 text-[15px] font-semibold text-white">{t('no_orcid.cta')}</Link>
        </div>
      </WorkspaceMain>
    );
  }

  // Kepala akun & menu samping (termasuk tab Profil publik / ID eksternal / Dampak) dari WorkspaceLayout.
  const titles = { public: t('manage.tabs.public'), ids: t('manage.tabs.ids'), impact: t('manage.tabs.impact') };
  return (
    <WorkspaceMain>
      <h1 className="mb-6 border-b border-slate-200 pb-2 text-[24px] font-normal text-slate-900">{titles[tab]}</h1>
      {tab === 'public' && (
        <>
          <PublicProfileTab t={t} user={user} updateUser={updateUser} />
          {/* Privasi profil publik (dulu di Pengaturan → Notifikasi & Privasi): mengatur apa yang tampil di /orcid/:id */}
          <div id="privacy" className="mt-10 max-w-3xl scroll-mt-24 space-y-6">
            <PreferencesSection section="privacy" user={user} ta={ta} t={ts} />
          </div>
        </>
      )}
      {tab === 'ids' && <ExternalIdsTab t={t} user={user} />}
      {tab === 'impact' && <ImpactInputsCard className="" />}
    </WorkspaceMain>
  );
};

export default ManageProfile;

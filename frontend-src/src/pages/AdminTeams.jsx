import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowUp, ExternalLink, GripVertical } from 'lucide-react';
import { adminFetch } from '../utils/adminFetch';
import { countryName } from '../utils/countryName';

/* ─── helpers ────────────────────────────────────────────────────────────── */

const EMPTY_FORM = {
  id: null,
  orcid: '',
  name: '',
  department_name: '',
  position: '',
  bio: '',
  long_bio: '',
  photo_url: '',
  slug: '',
  code: '',
  location: '',
  joined_year: new Date().getFullYear(),
  expertise: '',
  sdg_focus: '',
  is_visible: true,
};

function memberToForm(m) {
  return {
    id:             m.id,
    orcid:          m.orcid ?? '',
    name:           m.name ?? '',
    department_name: m.department ?? '',
    position:       m.position ?? '',
    bio:            m.bio ?? '',
    long_bio:       m.long_bio ?? '',
    photo_url:      m.photo_url ?? '',
    slug:           m.slug ?? '',
    code:           m.code ?? '',
    location:       m.location ?? '',
    joined_year:    m.joined_year || '',
    expertise:      (m.expertise ?? []).join(', '),
    sdg_focus:      (m.sdg_focus ?? []).join(', '),
    is_visible:     !!m.is_visible,
  };
}

function formToPayload(f) {
  const expertise = f.expertise.split(',').map(s => s.trim()).filter(Boolean);
  const sdg_focus = f.sdg_focus.split(',')
    .map(s => parseInt(s.trim(), 10))
    .filter(n => Number.isInteger(n) && n >= 1 && n <= 17);
  return {
    orcid:          f.orcid.trim(),
    department_name: f.department_name.trim(),
    position:       f.position.trim(),
    bio:            f.bio.trim() || null,
    long_bio:       f.long_bio.trim() || null,
    photo_url:      f.photo_url.trim() || null,
    slug:           f.slug.trim() || null,
    code:           f.code.trim() || null,
    location:       f.location.trim() || null,
    joined_year:    f.joined_year ? Number(f.joined_year) : null,
    expertise:      expertise.length ? expertise : null,
    sdg_focus:      sdg_focus.length ? sdg_focus : null,
    is_visible:     !!f.is_visible,
  };
}

/* ─── component ──────────────────────────────────────────────────────────── */

const AdminTeams = () => {
  const { t } = useTranslation('admin_teams');

  const [members,      setMembers]      = useState([]);
  const [departments,  setDepartments]  = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [saving,       setSaving]       = useState(false);
  const [showForm,     setShowForm]     = useState(false);
  const [form,         setForm]         = useState(EMPTY_FORM);
  const [errors,       setErrors]       = useState({});
  const [dragId,       setDragId]       = useState(null);
  const [overId,       setOverId]       = useState(null);

  /* ── data load ─────────────────────────────────────────────────────── */
  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, dRes] = await Promise.all([
        adminFetch('/api/wrapper/admin_teams.php?action=list'),
        adminFetch('/api/wrapper/admin_teams.php?action=departments'),
      ]);
      const mJson = await mRes.json();
      const dJson = await dRes.json();
      if (mJson.status === 'success') setMembers(mJson.members ?? []);
      if (dJson.status === 'success') setDepartments(dJson.departments ?? []);
    } catch (e) {
      toast.error(t('error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { loadAll(); }, [loadAll]);

  /* ── handlers ──────────────────────────────────────────────────────── */
  const openCreate = () => {
    setForm(EMPTY_FORM);
    setErrors({});
    setShowForm(true);
  };

  const openEdit = (member) => {
    setForm(memberToForm(member));
    setErrors({});
    setShowForm(true);
  };

  const closeForm = useCallback(() => { setShowForm(false); setForm(EMPTY_FORM); }, []);

  /* Peneliti dipilih dari hasil pencarian: isi Department/Jabatan dari data peneliti bila masih kosong. */
  const pickResearcher = (r) => {
    setForm(prev => ({
      ...prev,
      orcid: r.orcid,
      name: r.name ?? '',
      department_name: prev.department_name || r.department || '',
      position: prev.position || r.position || '',
      location: prev.location || countryName(r.country) || '',
    }));
    setErrors(prev => ({ ...prev, orcid: null, department_id: null }));
  };

  const handleField = (e) => {
    const { name, value, type, checked } = e.target;
    setForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: null }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const isEdit = !!form.id;
    const action = isEdit ? `update&id=${form.id}` : 'create';
    setSaving(true);
    try {
      const res = await adminFetch(`/api/wrapper/admin_teams.php?action=${action}`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(formToPayload(form)),
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        if (json.errors) setErrors(json.errors);
        toast.error(json.message ?? t('error'));
        return;
      }
      toast.success(isEdit ? 'Updated' : 'Created');
      closeForm();
      loadAll();
    } catch (e) {
      toast.error(t('error'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t('actions.confirm_delete'))) return;
    try {
      const res = await adminFetch(`/api/wrapper/admin_teams.php?action=delete&id=${id}`, { method: 'POST' });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message);
      toast.success('Deleted');
      loadAll();
    } catch (e) {
      toast.error(t('error'));
    }
  };

  /* Urutan tampil: seret-lepas (atau tombol naik/turun) → simpan seluruh urutan (action=reorder). */
  const saveOrder = async (next, prev) => {
    setMembers(next);
    try {
      const res = await adminFetch('/api/wrapper/admin_teams.php?action=reorder', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: next.map(m => m.id) }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') throw new Error(json.message);
      toast.success(t('order.saved'));
    } catch (e) {
      setMembers(prev);
      toast.error(t('error'));
    }
  };

  const moveTo = (fromId, toId) => {
    if (fromId == null || toId == null || fromId === toId) return;
    const prev = members;
    const from = prev.findIndex(m => m.id === fromId);
    const to = prev.findIndex(m => m.id === toId);
    if (from < 0 || to < 0) return;
    const next = [...prev];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    saveOrder(next, prev);
  };

  const moveBy = (id, delta) => {
    const i = members.findIndex(m => m.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= members.length) return;
    moveTo(id, members[j].id);
  };

  const handleToggle = async (id) => {
    try {
      const res = await adminFetch(`/api/wrapper/admin_teams.php?action=toggle_visibility&id=${id}`, { method: 'POST' });
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message);
      loadAll();
    } catch (e) {
      toast.error(t('error'));
    }
  };

  /* ── render ────────────────────────────────────────────────────────── */
  return (
    <main className="pt-[68px] pb-16 mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28">

      {/* Header */}
      <div className="mb-8 flex items-start justify-between flex-wrap gap-4">
        <div>
          <Link to="/admin" className="text-[15px] text-indigo-600 hover:text-indigo-700 mb-2 inline-block">
            {t('back_admin')}
          </Link>
          <h1 className="text-3xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-gray-600 mt-1 max-w-2xl">{t('subtitle')}</p>
        </div>
        <button onClick={openCreate}
          className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-[15px] font-semibold hover:bg-indigo-700 transition-colors flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
          </svg>
          {t('actions.add')}
        </button>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-16 gap-3 text-gray-500">
          <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          {t('loading')}
        </div>
      )}

      {/* Table */}
      {!loading && (
        members.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-2xl py-12 text-center">
            <p className="font-semibold text-gray-800 mb-1">{t('empty.title')}</p>
            <p className="text-[15px] text-gray-500">{t('empty.subtitle')}</p>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-8">
            <div className="overflow-x-auto">
              <table className="w-full text-[15px]">
                <thead className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider">
                  <tr>
                    <th className="w-24 px-3 py-3 text-left font-medium">{t('table.order')}</th>
                    <th className="px-4 py-3 text-left font-medium">{t('table.name')}</th>
                    <th className="px-4 py-3 text-left font-medium">{t('table.position')}</th>
                    <th className="px-4 py-3 text-left font-medium">{t('table.department')}</th>
                    <th className="px-4 py-3 text-center font-medium">{t('table.joined')}</th>
                    <th className="px-4 py-3 text-center font-medium">{t('table.visible')}</th>
                    <th className="px-4 py-3 text-right font-medium">{t('table.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {members.map((m, idx) => (
                    <tr key={m.id}
                      draggable
                      onDragStart={(e) => { setDragId(m.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(m.id)); }}
                      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overId !== m.id) setOverId(m.id); }}
                      onDrop={(e) => { e.preventDefault(); moveTo(dragId, m.id); setDragId(null); setOverId(null); }}
                      onDragEnd={() => { setDragId(null); setOverId(null); }}
                      className={`transition-colors ${dragId === m.id ? 'opacity-40' : 'hover:bg-gray-50'} ${overId === m.id && dragId !== m.id ? 'bg-indigo-50 outline outline-2 -outline-offset-2 outline-indigo-300' : ''}`}>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="cursor-grab text-gray-400 hover:text-gray-600 active:cursor-grabbing" title={t('order.drag')} aria-hidden="true">
                            <GripVertical className="h-5 w-5" />
                          </span>
                          <span className="w-5 text-center font-mono text-sm tabular-nums text-gray-500">{idx + 1}</span>
                          <span className="flex flex-col">
                            <button type="button" onClick={() => moveBy(m.id, -1)} disabled={idx === 0}
                              aria-label={t('order.up')} title={t('order.up')}
                              className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent">
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => moveBy(m.id, 1)} disabled={idx === members.length - 1}
                              aria-label={t('order.down')} title={t('order.down')}
                              className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent">
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-900">{m.name}</p>
                        {m.slug && (
                          <a href={`/about/teams/${encodeURIComponent(m.slug)}`} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-sm text-gray-400 hover:text-indigo-600">
                            /about/teams/{m.slug} <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-700">{m.position}</td>
                      <td className="px-4 py-3 text-gray-700">{m.department ?? '—'}</td>
                      <td className="px-4 py-3 text-center text-gray-600">{m.joined_year || '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <button onClick={() => handleToggle(m.id)}
                          title={m.is_visible ? t('actions.toggle_hide') : t('actions.toggle_show')}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            m.is_visible ? 'bg-indigo-600' : 'bg-gray-300'
                          }`}>
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            m.is_visible ? 'translate-x-6' : 'translate-x-1'
                          }`} />
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => openEdit(m)}
                            className="px-3 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors">
                            {t('actions.edit')}
                          </button>
                          <button onClick={() => handleDelete(m.id)}
                            className="px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                            {t('actions.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Form — kotak dialog */}
      {showForm && (
        <Dialog onClose={closeForm} labelledBy="admin-team-form-title">
        <form id="admin-team-form" onSubmit={handleSave} className="flex max-h-[90vh] flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4">
            <h2 id="admin-team-form-title" className="text-xl font-bold text-gray-900">
              {form.id ? t('form.title_edit') : t('form.title_create')}
            </h2>
            <button type="button" onClick={closeForm} aria-label={t('actions.cancel')}
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 overflow-y-auto px-6 py-5">
            {/* ORCID */}
            <div className="md:col-span-2">
              <label className="block text-[15px] font-medium text-gray-700 mb-1.5">{t('form.orcid')}</label>
              {form.id ? (
                <input name="orcid" value={form.name ? `${form.name} (${form.orcid})` : form.orcid} disabled
                  className="w-full px-4 py-2.5 bg-gray-100 border border-gray-200 rounded-xl text-[15px] font-mono" />
              ) : (
                <ResearcherSearch t={t} selected={form.orcid ? { orcid: form.orcid, name: form.name } : null}
                  onPick={pickResearcher}
                  onClear={() => setForm(prev => ({ ...prev, orcid: '', name: '' }))}
                  invalid={!!errors.orcid} />
              )}
              <p className="text-sm text-gray-400 mt-1">{t('form.orcid_help')}</p>
              {errors.orcid && <p className="text-sm text-red-600 mt-1">{errors.orcid}</p>}
            </div>

            <div>
              <label className="block text-[15px] font-medium text-gray-700 mb-1.5">{t('form.department')}</label>
              <input name="department_name" value={form.department_name} onChange={handleField}
                list="admin-team-departments" autoComplete="off" maxLength={100}
                placeholder={t('form.department_placeholder')}
                className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-[15px] ${
                  errors.department_id ? 'border-red-300' : 'border-gray-200'
                }`} />
              <datalist id="admin-team-departments">
                {departments.map(d => <option key={d.id} value={d.name} />)}
              </datalist>
              <p className="text-sm text-gray-400 mt-1">{t('form.department_help')}</p>
              {errors.department_id && <p className="text-sm text-red-600 mt-1">{errors.department_id}</p>}
            </div>

            <Field label={t('form.position')} name="position"
              value={form.position} onChange={handleField} error={errors.position} />

            <div>
              <label className="block text-[15px] font-medium text-gray-700 mb-1.5">{t('form.slug')}</label>
              <input name="slug" value={form.slug} onChange={handleField} autoComplete="off" maxLength={90}
                placeholder={t('form.slug_placeholder')}
                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-[15px] font-mono" />
              <p className="text-sm text-gray-400 mt-1">{t('form.slug_help')}</p>
            </div>

            <Field label={t('form.code')} name="code"
              value={form.code} onChange={handleField} />

            <Field label={t('form.location')} name="location"
              value={form.location} onChange={handleField} />

            <Field label={t('form.joined_year')} name="joined_year" type="number"
              value={form.joined_year} onChange={handleField} />

            <Field label={t('form.photo_url')} name="photo_url"
              value={form.photo_url} onChange={handleField} />

            <div className="md:col-span-2">
              <label className="block text-[15px] font-medium text-gray-700 mb-1.5">{t('form.bio')}</label>
              <input name="bio" value={form.bio} onChange={handleField}
                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-[15px]" />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[15px] font-medium text-gray-700 mb-1.5">{t('form.long_bio')}</label>
              <textarea name="long_bio" value={form.long_bio} onChange={handleField} rows={4}
                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-[15px] resize-none" />
            </div>

            <Field label={t('form.expertise')} name="expertise"
              value={form.expertise} onChange={handleField} />

            <Field label={t('form.sdg_focus')} name="sdg_focus"
              value={form.sdg_focus} onChange={handleField} placeholder={t('form.sdg_hint')} />


            <div className="flex items-center gap-2 mt-7">
              <input type="checkbox" id="is_visible" name="is_visible"
                checked={form.is_visible} onChange={handleField}
                className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500" />
              <label htmlFor="is_visible" className="text-[15px] text-gray-700">{t('form.is_visible')}</label>
            </div>
          </div>

          <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
            <button type="button" onClick={closeForm}
              className="px-5 py-2.5 text-gray-700 rounded-xl text-[15px] font-medium hover:bg-gray-100 transition-colors">
              {t('actions.cancel')}
            </button>
            <button type="submit" disabled={saving}
              className={`px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-[15px] font-semibold transition-colors flex items-center gap-2 ${
                saving ? 'opacity-70 cursor-not-allowed' : 'hover:bg-indigo-700'
              }`}>
              {saving && (
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              {saving ? t('saving') : t('actions.save')}
            </button>
          </div>
        </form>
        </Dialog>
      )}

    </main>
  );
};

/* ─── sub-component ──────────────────────────────────────────────────────── */

/* Kotak dialog: latar gelap, Esc / klik latar menutup, scroll halaman dikunci selama terbuka. */
const Dialog = ({ onClose, labelledBy, children }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="presentation">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={labelledBy}
        className="relative w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        {children}
      </div>
    </div>
  );
};

/* Pencarian peneliti di server: minimal 3 karakter nama atau ORCID (maks. 20 hasil). */
const ResearcherSearch = ({ t, selected, onPick, onClear, invalid }) => {
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);
  const term = q.trim();

  useEffect(() => {
    if (term.length < 3) { setItems([]); setBusy(false); return undefined; }
    const id = ++seq.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const res = await adminFetch(`/api/wrapper/admin_teams.php?action=search_researchers&q=${encodeURIComponent(term)}`);
        const json = await res.json();
        if (id === seq.current) setItems(json.status === 'success' ? (json.researchers ?? []) : []);
      } catch {
        if (id === seq.current) setItems([]);
      } finally {
        if (id === seq.current) setBusy(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [term]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold text-gray-900">{selected.name}</p>
          <p className="font-mono text-sm text-gray-500">{selected.orcid}</p>
        </div>
        <button type="button" onClick={() => { onClear(); setQ(''); }}
          className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-100">
          {t('form.change_researcher')}
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input type="search" value={q} autoComplete="off"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={t('form.search_placeholder')}
        className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-[15px] ${invalid ? 'border-red-300' : 'border-gray-200'}`} />
      {open && term.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
          {term.length < 3 ? (
            <p className="px-4 py-3 text-sm text-gray-500">{t('form.search_min', { n: 3 })}</p>
          ) : busy ? (
            <p className="px-4 py-3 text-sm text-gray-500">{t('form.searching')}</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-3 text-sm text-gray-500">{t('form.search_empty')}</p>
          ) : items.map(r => (
            <button type="button" key={r.orcid}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onPick(r); setQ(''); setOpen(false); }}
              className="block w-full px-4 py-2.5 text-left hover:bg-indigo-50">
              <p className="text-[15px] font-medium text-gray-900">{r.name}</p>
              <p className="text-sm text-gray-500">
                <span className="font-mono">{r.orcid}</span>
                {(r.department || r.institution) && <span> · {[r.department, r.institution].filter(Boolean).join(', ')}</span>}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const Field = ({ label, name, value, onChange, error, type = 'text', placeholder, as }) => (
  <div>
    <label className="block text-[15px] font-medium text-gray-700 mb-1.5">{label}</label>
    {as ?? (
      <input name={name} value={value} onChange={onChange} type={type} placeholder={placeholder}
        className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-[15px] ${
          error ? 'border-red-300' : 'border-gray-200'
        }`} />
    )}
    {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
  </div>
);

export default AdminTeams;
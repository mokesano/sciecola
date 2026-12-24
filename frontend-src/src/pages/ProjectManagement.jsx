import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { FolderOpen, Users, Calendar, CheckCircle, Clock, AlertCircle, Plus,
  Search, Filter, Edit2, Trash2, Share2, Download, MessageSquare,
  FileText, BarChart3, Eye, Zap, Target, X, UserPlus, Flag,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import MetricHero, { Panel, Eyebrow } from '../components/layout/MetricHero';
import { doiPath } from '../utils/doi';
import RichText from '../components/shared/RichText';

/**
 * Proyek Bersama — data dari /api/projects.php.
 * Semua tombol berfungsi: buat proyek, detail, ubah, anggota, tonggak, hubungi pemimpin,
 * salin tautan, filter, dan ekspor CSV. Tidak ada data contoh.
 */

const STATUSES = ['planning', 'active', 'paused', 'completed', 'cancelled'];
const STATUS_DOT = { active: 'bg-emerald-500', planning: 'bg-sky-500', completed: 'bg-slate-400' };
const SDG_HEX = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942',
  9: '#fd6925', 10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};

async function api(query = '', body = null) {
  const res = await fetch(`/api/projects.php${query}`, body ? {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== 'success') {
    const err = new Error(data.message || `HTTP ${res.status}`);
    err.status = res.status;
    err.serverMessage = Boolean(data.message);
    throw err;
  }
  return data;
}

const fmtNum = (v, locale) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 0 }));
const fmtDate = (v, locale) => (v ? new Date(`${v}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 pt-20 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`relative w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/70 to-transparent" />
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Tutup">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
  </label>
);
const inputCls = 'w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-400/40';

function SdgPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => {
        const on = value.includes(n);
        return (
          <button key={n} type="button" onClick={() => onChange(on ? value.filter((x) => x !== n) : [...value, n].sort((a, b) => a - b))}
            className={`h-8 w-8 rounded-full text-sm font-bold transition ${on ? 'text-white ring-2 ring-offset-1 ring-slate-300' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
            style={on ? { backgroundColor: SDG_HEX[n] } : undefined} title={`SDG ${n}`}>
            {n}
          </button>
        );
      })}
    </div>
  );
}

/** Form buat / ubah proyek. */
function ProjectForm({ initial, onSubmit, submitting, t }) {
  const [f, setF] = useState(() => ({
    title: initial?.title || '', description: initial?.description || '', status: initial?.status || 'planning',
    visibility: initial?.visibility || 'public', start_date: initial?.start_date || '', end_date: initial?.end_date || '',
    budget: initial?.budget ?? '', spent: initial?.spent ?? '', progress: initial?.progress ?? 0, sdg_focus: initial?.sdg_focus || [],
  }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const editing = Boolean(initial);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(f); }}>
      <Field label={t('form.title')}><input className={inputCls} value={f.title} onChange={set('title')} required minLength={5} maxLength={255} /></Field>
      <Field label={t('form.description')}><textarea className={inputCls} rows={4} value={f.description} onChange={set('description')} maxLength={20000} /></Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('form.status')}>
          <select className={inputCls} value={f.status} onChange={set('status')}>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </select>
        </Field>
        <Field label={t('form.visibility')} hint={t(`form.visibility_hint.${f.visibility}`)}>
          <select className={inputCls} value={f.visibility} onChange={set('visibility')}>
            {['public', 'private', ...(initial?.visibility === 'restricted' ? ['restricted'] : [])].map((v) => <option key={v} value={v}>{t(`visibility.${v}`)}</option>)}
          </select>
        </Field>
        <Field label={t('form.start_date')}><input type="date" className={inputCls} value={f.start_date || ''} onChange={set('start_date')} /></Field>
        <Field label={t('form.end_date')}><input type="date" className={inputCls} value={f.end_date || ''} onChange={set('end_date')} min={f.start_date || undefined} /></Field>
        <Field label={t('form.budget')}><input type="number" min="0" step="any" className={inputCls} value={f.budget} onChange={set('budget')} /></Field>
        {editing && <Field label={t('form.spent')}><input type="number" min="0" step="any" className={inputCls} value={f.spent} onChange={set('spent')} /></Field>}
      </div>
      {editing && (
        <Field label={`${t('form.progress')}: ${f.progress}%`}>
          <input type="range" min="0" max="100" step="5" value={f.progress} onChange={set('progress')} className="w-full accent-indigo-600" />
        </Field>
      )}
      <Field label={t('form.sdg')}><SdgPicker value={f.sdg_focus} onChange={(v) => setF((x) => ({ ...x, sdg_focus: v }))} /></Field>
      <div className="flex justify-end gap-2 pt-2">
        <button type="submit" disabled={submitting} className="rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600 disabled:opacity-60">
          {submitting ? t('common.saving') : editing ? t('common.save') : t('form.create')}
        </button>
      </div>
    </form>
  );
}

/** Detail proyek: ringkasan, anggota, tonggak, pengaturan. */
function ProjectDetail({ id, initialTab, onClose, onChanged, t, locale }) {
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  const [tab, setTab] = useState(initialTab || 'overview');
  const [busy, setBusy] = useState(false);
  const [member, setMember] = useState({ orcid: '', role: '' });
  const [milestone, setMilestone] = useState({ title: '', target_date: '' });

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const load = useCallback(async () => {
    try { setP((await api(`?action=get&id=${id}`)).project); }
    catch (e) { toast.error(e.message); closeRef.current(); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const run = async (body, okMsg) => {
    setBusy(true);
    try { await api('', body); if (okMsg) toast.success(okMsg); await load(); onChanged(); return true; }
    catch (e) { toast.error(e.message); return false; }
    finally { setBusy(false); }
  };

  if (!p) return <Modal title={t('detail.loading')} onClose={onClose}><p className="text-slate-500">{t('detail.loading')}</p></Modal>;

  const lead = p.my_role === 'lead';
  const member_ = p.my_role === 'member';
  const tabs = ['overview', 'members', 'milestones', ...(lead ? ['settings'] : [])];

  return (
    <Modal title={<RichText text={p.title} />} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap gap-2 border-b border-slate-100 pb-3">
        {tabs.map((k) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`rounded-xl px-3 py-1.5 text-sm font-medium transition-colors ${tab === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
            {t(`detail.tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4 text-[15px]">
          <p className="whitespace-pre-wrap text-slate-700">{p.description || t('detail.no_description')}</p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['status', t(`status.${p.status}`)],
              ['visibility', t(`visibility.${p.visibility}`)],
              ['period', `${fmtDate(p.start_date, locale)} – ${fmtDate(p.end_date, locale)}`],
              ['lead', p.lead_name || p.lead_orcid],
              ['budget', `${fmtNum(p.spent, locale)} / ${fmtNum(p.budget, locale)}`],
              ['progress', `${p.progress}%`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">{t(`detail.fields.${k}`)}</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          {p.sdg_focus.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {p.sdg_focus.map((n) => (
                <span key={n} className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white" style={{ backgroundColor: SDG_HEX[n] }}>{n}</span>
              ))}
            </div>
          )}
          {p.publication_list?.length > 0 && (
            <div>
              <h3 className="mb-2 font-semibold text-slate-900">{t('detail.publications')}</h3>
              <ul className="space-y-1">
                {p.publication_list.map((x) => (
                  <li key={x.doi}><button type="button" className="text-left text-indigo-600 hover:underline" onClick={() => navigate(doiPath(x.doi))}>{x.title ? <RichText text={x.title} /> : x.doi}</button></li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            {!lead && p.lead_orcid && (
              <button type="button" onClick={() => navigate(`/dashboard/messages?to=${encodeURIComponent(p.lead_orcid)}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-white transition-colors hover:bg-indigo-600">
                <MessageSquare className="h-4 w-4" /> {t('detail.contact_lead')}
              </button>
            )}
            {p.lead_orcid && (
              <button type="button" onClick={() => navigate(`/orcid/${p.lead_orcid}`)} className="rounded-lg border border-slate-200 px-4 py-2 text-slate-700 hover:bg-slate-50">
                {t('detail.lead_profile')}
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'members' && (
        <div className="space-y-4">
          <ul className="divide-y divide-slate-100">
            <li className="flex items-center gap-3 py-2">
              <InitialsAvatar name={p.lead_name || p.lead_orcid} seed={p.lead_orcid} className="h-9 w-9 rounded-full" textClassName="text-sm" />
              <div className="flex-1"><p className="font-medium text-slate-900">{p.lead_name || p.lead_orcid}</p><p className="text-xs text-slate-500">{t('detail.lead_role')}</p></div>
            </li>
            {p.members.map((m) => (
              <li key={m.orcid} className="flex items-center gap-3 py-2">
                <InitialsAvatar name={m.name} seed={m.orcid} className="h-9 w-9 rounded-full" textClassName="text-sm" />
                <div className="flex-1">
                  <button type="button" onClick={() => navigate(`/orcid/${m.orcid}`)} className="font-medium text-slate-900 hover:text-indigo-600">{m.name}</button>
                  <p className="text-xs text-slate-500">{m.role} · {m.orcid}</p>
                </div>
                {(lead || (member_ && m.is_me)) && (
                  <button type="button" disabled={busy} onClick={() => window.confirm(t('detail.confirm_remove_member')) && run({ action: 'remove_member', project_id: p.id, orcid: m.orcid }, t('toast.member_removed'))}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title={t('detail.remove')}><Trash2 className="h-4 w-4" /></button>
                )}
              </li>
            ))}
          </ul>
          {p.members.length === 0 && <p className="text-sm text-slate-500">{t('detail.no_members')}</p>}
          {lead ? (
            <form className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-[1fr_1fr_auto]"
              onSubmit={async (e) => { e.preventDefault(); if (await run({ action: 'add_member', project_id: p.id, ...member }, t('toast.member_added'))) setMember({ orcid: '', role: '' }); }}>
              <input className={inputCls} placeholder="0000-0000-0000-0000" value={member.orcid} onChange={(e) => setMember((x) => ({ ...x, orcid: e.target.value }))} required />
              <input className={inputCls} placeholder={t('detail.role_ph')} value={member.role} onChange={(e) => setMember((x) => ({ ...x, role: e.target.value }))} maxLength={100} />
              <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-white transition-colors hover:bg-indigo-600 disabled:opacity-60">
                <UserPlus className="h-4 w-4" /> {t('detail.add_member')}
              </button>
              <p className="text-xs text-slate-500 sm:col-span-3">{t('detail.member_hint')}</p>
            </form>
          ) : member_ ? (
            <button type="button" disabled={busy} onClick={() => window.confirm(t('detail.confirm_leave')) && run({ action: 'remove_member', project_id: p.id, orcid: p.members.find((x) => x.is_me)?.orcid || '' }, t('toast.left'))}
              className="rounded-lg border border-red-200 px-4 py-2 text-sm text-red-600 hover:bg-red-50">{t('detail.leave')}</button>
          ) : null}
        </div>
      )}

      {tab === 'milestones' && (
        <div className="space-y-4">
          {p.milestones.length === 0 && <p className="text-sm text-slate-500">{t('detail.no_milestones')}</p>}
          <ul className="space-y-2">
            {p.milestones.map((m) => (
              <li key={m.id} className="flex items-start gap-3 rounded-lg border border-slate-100 p-3">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-indigo-600" checked={m.status === 'completed'} disabled={busy || !(lead || member_)}
                  onChange={() => run({ action: 'milestone_status', id: m.id, status: m.status === 'completed' ? 'in-progress' : 'completed' })} />
                <div className="flex-1">
                  <p className={`font-medium ${m.status === 'completed' ? 'text-slate-400 line-through' : 'text-slate-900'}`}><RichText text={m.title} /></p>
                  <p className={`text-xs ${m.status === 'overdue' ? 'text-red-600' : 'text-slate-500'}`}>
                    {t('detail.target')}: {fmtDate(m.target_date, locale)} · {t(`milestone.${m.status}`)}
                  </p>
                </div>
                {lead && (
                  <button type="button" disabled={busy} onClick={() => window.confirm(t('detail.confirm_delete_milestone')) && run({ action: 'delete_milestone', id: m.id })}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                )}
              </li>
            ))}
          </ul>
          {(lead || member_) && (
            <form className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-[1fr_auto_auto]"
              onSubmit={async (e) => { e.preventDefault(); if (await run({ action: 'add_milestone', project_id: p.id, ...milestone }, t('toast.milestone_added'))) setMilestone({ title: '', target_date: '' }); }}>
              <input className={inputCls} placeholder={t('detail.milestone_ph')} value={milestone.title} onChange={(e) => setMilestone((x) => ({ ...x, title: e.target.value }))} required maxLength={255} />
              <input type="date" className={inputCls} value={milestone.target_date} onChange={(e) => setMilestone((x) => ({ ...x, target_date: e.target.value }))} required />
              <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-white transition-colors hover:bg-indigo-600 disabled:opacity-60">
                <Flag className="h-4 w-4" /> {t('detail.add_milestone')}
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'settings' && lead && (
        <div className="space-y-6">
          <ProjectForm initial={p} t={t} submitting={busy}
            onSubmit={(f) => run({ action: 'update', id: p.id, ...f }, t('toast.saved'))} />
          <div className="rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="mb-2 text-sm text-red-800">{t('detail.delete_warning')}</p>
            <button type="button" disabled={busy}
              onClick={async () => { if (window.confirm(t('detail.confirm_delete'))) { if (await run({ action: 'delete', id: p.id }, t('toast.deleted'))) onClose(); } }}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700">
              <Trash2 className="h-4 w-4" /> {t('detail.delete')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

const ProjectManagement = () => {
  const { t, i18n } = useTranslation('project_management');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);   // { status, message } bila daftar gagal dimuat
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({ mine: false, sdg: '', sort: 'updated' });
  const [creating, setCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [detail, setDetail] = useState(null);        // { id, tab }
  const [picker, setPicker] = useState(null);        // tab tujuan setelah memilih proyek

  // Kegagalan memuat daftar ditampilkan di tempat (dengan tombol coba lagi), bukan toast
  // berulang. 502/503/504 berarti server PHP/proxy tidak menjawab — bukan kesalahan data.
  const fetchProjects = useCallback(async () => {
    try {
      setProjects((await api('?action=list')).projects || []);
      setLoadError(null);
    } catch (e) {
      setProjects([]);
      setLoadError({ status: e.status || 0, message: e.serverMessage ? e.message : '' });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { fetchProjects(); }, [fetchProjects]);

  // Tautan langsung: /projects?project=12 (dari notifikasi / tombol salin tautan).
  useEffect(() => {
    const id = Number(new URLSearchParams(location.search).get('project'));
    if (id) setDetail({ id, tab: 'overview' });
  }, [location.search]);

  const requireOrcid = () => {
    if (!user) { navigate(`/login?next=${encodeURIComponent('/projects')}`); return false; }
    if (!user.orcid) { toast(t('toast.need_orcid')); navigate('/dashboard/settings'); return false; }
    return true;
  };

  const createProject = async (f) => {
    setSubmitting(true);
    try {
      const d = await api('', { action: 'create', ...f });
      toast.success(t('toast.created'));
      setCreating(false);
      await fetchProjects();
      setDetail({ id: d.project_id, tab: 'members' });
    } catch (e) { toast.error(e.message); }
    finally { setSubmitting(false); }
  };

  const copyLink = async (p) => {
    const url = `${window.location.origin}/projects?project=${p.id}`;
    try {
      if (navigator.share) await navigator.share({ title: p.title, url });
      else { await navigator.clipboard.writeText(url); toast.success(t('toast.link_copied')); }
    } catch { /* dibatalkan */ }
  };

  const stats = useMemo(() => ({
    total: projects.length,
    active: projects.filter((p) => p.status === 'active').length,
    planning: projects.filter((p) => p.status === 'planning').length,
    completed: projects.filter((p) => p.status === 'completed').length,
    totalBudget: projects.reduce((s, p) => s + (p.budget || 0), 0),
    totalPublications: projects.reduce((s, p) => s + (p.publications || 0), 0),
    collaborators: projects.reduce((s, p) => s + (p.collaborators || 0), 0),
    milestonesDone: projects.reduce((s, p) => s + (p.milestones_done || 0), 0),
    milestonesTotal: projects.reduce((s, p) => s + (p.milestones_total || 0), 0),
    avgProgress: projects.length ? Math.round(projects.reduce((s, p) => s + (Number(p.progress) || 0), 0) / projects.length) : 0,
  }), [projects]);

  const myProjects = projects.filter((p) => p.can_edit);

  const filteredProjects = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (q && !(`${p.title} ${p.description}`.toLowerCase().includes(q))) return false;
      if (activeTab !== 'all' && p.status !== activeTab) return false;
      if (filters.mine && !(p.can_edit || p.is_member)) return false;
      if (filters.sdg && !p.sdg_focus.includes(Number(filters.sdg))) return false;
      return true;
    });
    const by = {
      updated: (a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')),
      progress: (a, b) => b.progress - a.progress,
      end: (a, b) => String(a.end_date || '9999').localeCompare(String(b.end_date || '9999')),
      title: (a, b) => a.title.localeCompare(b.title),
    };
    return [...list].sort(by[filters.sort] || by.updated);
  }, [projects, searchTerm, activeTab, filters]);

  const exportCsv = (list = filteredProjects, name = 'proyek') => {
    if (!list.length) { toast(t('toast.nothing_to_export')); return; }
    const cols = ['id', 'title', 'status', 'progress', 'start_date', 'end_date', 'lead_name', 'lead_orcid', 'collaborators',
      'milestones_done', 'milestones_total', 'publications', 'budget', 'spent', 'sdg_focus', 'visibility', 'updated_at'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = list.map((p) => cols.map((c) => esc(c === 'sdg_focus' ? p.sdg_focus.join(' ') : p[c])).join(','));
    const blob = new Blob([`﻿${cols.join(',')}\n${rows.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* Ikon dan warna tetap di kode; judul dan keterangannya dari locale. */
  const quickText = t('quick.items', { returnObjects: true });
  const quickActions = [
    { icon: Plus,      run: () => requireOrcid() && setCreating(true) },
    { icon: Users,     run: () => requireOrcid() && setPicker('members') },
    { icon: BarChart3, run: () => requireOrcid() && exportCsv(projects.filter((p) => p.can_edit || p.is_member), 'laporan-proyek-saya') },
    { icon: Target,    run: () => requireOrcid() && setPicker('milestones') },
  ].map((card, i) => ({
    ...card,
    title: Array.isArray(quickText) ? quickText[i]?.title ?? '' : '',
    desc:  Array.isArray(quickText) ? quickText[i]?.desc  ?? '' : '',
  }));

  const getStatusColor = (status) => ({
    active: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    planning: 'bg-sky-50 text-sky-700 ring-sky-200',
    completed: 'bg-slate-100 text-slate-700 ring-slate-200',
    paused: 'bg-amber-50 text-amber-700 ring-amber-200',
    cancelled: 'bg-rose-50 text-rose-700 ring-rose-200',
  }[status] || 'bg-slate-100 text-slate-700 ring-slate-200');
  const getStatusIcon = (status) => ({ active: Zap, planning: Clock, completed: CheckCircle, paused: AlertCircle, cancelled: X }[status] || Clock);

  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

  const portfolio = [
    { code: 'P-01', label: t('stats.budget'), value: stats.totalBudget ? Number(stats.totalBudget).toLocaleString(locale, { notation: 'compact', maximumFractionDigits: 1 }) : '—', Icon: BarChart3 },
    { code: 'P-02', label: t('stats.publications'), value: fmtNum(stats.totalPublications, locale), Icon: FileText },
    { code: 'P-03', label: t('stats.collaborators'), value: fmtNum(stats.collaborators, locale), Icon: Users },
    { code: 'P-04', label: t('stats.milestones'), value: stats.milestonesTotal ? `${stats.milestonesDone}/${stats.milestonesTotal}` : '—', Icon: Flag },
  ];

  const pending = loading ? '…' : loadError ? '—' : null;
  const heroMetrics = [
    { label: t('stats.total'),     value: pending ?? String(stats.total), wide: true, live: !loading && !loadError },
    { label: t('stats.active'),    value: pending ?? String(stats.active) },
    { label: t('stats.planning'),  value: pending ?? String(stats.planning) },
    { label: t('stats.completed'), value: pending ?? String(stats.completed) },
    { label: t('stats.avg_progress'), value: pending ?? `${stats.avgProgress}%` },
  ];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: FolderOpen, text: t('hero.badge') }}
        title={t('hero.title')}
        accent={t('hero.accent')}
        subtitle={t('hero.subtitle')}
        panelTitle={t('hero.panel')}
        metrics={heroMetrics}
        actions={(
          <button type="button" onClick={() => requireOrcid() && setCreating(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 hover:bg-cyan-50">
            <Plus className="h-5 w-5" /> {t('hero.new_project')}
          </button>
        )}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">

        {/* Ringkasan portofolio (dihitung dari daftar proyek yang bisa Anda lihat) */}
        <Panel className="p-5 sm:p-6">
          <Eyebrow code="PRT">{t('portfolio.title')}</Eyebrow>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {portfolio.map((m) => (
              <div key={m.code} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-cyan-300"><m.Icon className="h-5 w-5" /></div>
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{m.code} · {m.label}</p>
                  <p className="truncate text-xl font-semibold text-slate-900">{loading ? '…' : m.value}</p>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        {/* Tab, pencarian, saring, ekspor */}
        <Panel className="p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:pb-0">
              {[
                { id: 'all', label: t('tabs.all'), count: stats.total },
                { id: 'active', label: t('tabs.active'), count: stats.active },
                { id: 'planning', label: t('tabs.planning'), count: stats.planning },
                { id: 'completed', label: t('tabs.completed'), count: stats.completed },
              ].map((tab) => {
                const on = activeTab === tab.id;
                return (
                  <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)}
                    className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[15px] font-medium transition-colors ${
                      on ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
                    }`}>
                    {STATUS_DOT[tab.id] && <span className={`h-2 w-2 rounded-full ${STATUS_DOT[tab.id]}`} />}
                    {tab.label}
                    <span className={`font-mono text-xs tabular-nums ${on ? 'text-cyan-300' : 'text-slate-400'}`}>{tab.count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex w-full gap-2 lg:w-auto">
              <div className="relative flex-1 lg:w-80">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input type="text" placeholder={t('filter.search_placeholder')} value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400/40" />
              </div>
              <button type="button" onClick={() => setShowFilters((v) => !v)}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-[15px] font-medium transition-colors ${
                  showFilters || filters.mine || filters.sdg ? 'bg-slate-900 text-cyan-300' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}>
                <Filter className="h-4 w-4" /> <span className="hidden sm:inline">{t('filter.filters')}</span>
              </button>
              <button type="button" onClick={() => exportCsv()}
                className="flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-[15px] font-medium text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50">
                <Download className="h-4 w-4" /> <span className="hidden sm:inline">{t('filter.export')}</span>
              </button>
            </div>
          </div>

          {showFilters && (
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
              <label className="flex items-center gap-2 text-[15px] text-slate-700">
                <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={filters.mine}
                  onChange={() => (user ? setFilters((f) => ({ ...f, mine: !f.mine })) : requireOrcid())} />
                {t('filter.mine')}
              </label>
              <select className={inputCls} value={filters.sdg} onChange={(e) => setFilters((f) => ({ ...f, sdg: e.target.value }))}>
                <option value="">{t('filter.all_sdgs')}</option>
                {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>SDG {n}</option>)}
              </select>
              <select className={inputCls} value={filters.sort} onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value }))}>
                {['updated', 'progress', 'end', 'title'].map((s) => <option key={s} value={s}>{t(`filter.sort.${s}`)}</option>)}
              </select>
            </div>
          )}
        </Panel>

        {/* Daftar proyek */}
        <section>
          {!loading && !loadError && filteredProjects.length > 0 && (
            <div className="mb-5 flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <Eyebrow code="LST">{t('list.eyebrow')}</Eyebrow>
                <h2 className="text-2xl font-semibold text-slate-900">{t('list.title')}</h2>
              </div>
              <span className="font-mono text-[13px] tabular-nums text-slate-500">{t('list.count', { shown: filteredProjects.length, total: projects.length })}</span>
            </div>
          )}

          <div className="space-y-4">
            {loading ? (
              <Panel className="flex items-center justify-center gap-3 py-16 text-[15px] text-slate-500">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
                {t('list.loading')}
              </Panel>
            ) : loadError ? (
              <Panel className="p-6 text-center">
                <AlertCircle className="mx-auto mb-2 h-8 w-8 text-rose-500" />
                <p className="font-semibold text-slate-900">{t('list.load_error_title')}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {loadError.message || ([502, 503, 504].includes(loadError.status) || loadError.status === 0
                    ? t('list.load_error_gateway', { status: loadError.status || '—' })
                    : t('list.load_error_generic', { status: loadError.status }))}
                </p>
                <button type="button" onClick={() => { setLoading(true); fetchProjects(); }}
                  className="mt-4 rounded-xl bg-slate-900 px-5 py-2.5 text-white transition-colors hover:bg-indigo-600">{t('list.retry')}</button>
              </Panel>
            ) : filteredProjects.length === 0 ? (
              <Panel className="flex flex-col items-center gap-3 px-6 py-14 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-900 text-cyan-300"><FolderOpen className="h-7 w-7" /></div>
                <p className="text-slate-600">{projects.length ? t('list.empty') : t('list.none')}</p>
                {!projects.length && (
                  <button type="button" onClick={() => requireOrcid() && setCreating(true)}
                    className="mt-1 rounded-xl bg-slate-900 px-5 py-2.5 text-white transition-colors hover:bg-indigo-600">
                    {t('hero.new_project')}
                  </button>
                )}
              </Panel>
            ) : (filteredProjects.map((project) => {
              const StatusIcon = getStatusIcon(project.status);
              const msPct = project.milestones_total ? Math.round((project.milestones_done / project.milestones_total) * 100) : null;
              return (
                <div
                  key={project.id}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') setDetail({ id: project.id, tab: 'overview' }); }}
                  onClick={() => setDetail({ id: project.id, tab: 'overview' })}
                  className="group relative cursor-pointer overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-500/10 sm:p-6"
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent" />
                  <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
                    {/* Kiri: identitas proyek */}
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{`PRJ-${String(project.id).padStart(3, '0')}`}</span>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${getStatusColor(project.status)}`}>
                          <StatusIcon className="h-3 w-3" /> {t(`status.${project.status}`)}
                        </span>
                        {project.visibility !== 'public' && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{t(`visibility.${project.visibility}`)}</span>
                        )}
                        {project.can_edit && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs text-cyan-300">{t('card.yours')}</span>}
                      </div>
                      <h3 className="text-xl font-semibold text-slate-900 transition-colors group-hover:text-indigo-700"><RichText text={project.title} /></h3>
                      {project.description && <p className="mt-1 line-clamp-2 text-[15px] text-slate-600">{project.description}</p>}

                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[12px] text-slate-500">
                        <span className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />{fmtDate(project.start_date, locale)} – {fmtDate(project.end_date, locale)}</span>
                        <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" />{t('card.collaborators', { count: project.collaborators })}</span>
                        <span className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" />{t('card.publications', { count: project.publications })}</span>
                        {project.institution && <span className="flex items-center gap-1.5 font-sans text-[13px]">{project.institution}</span>}
                      </div>

                      {project.sdg_focus.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {project.sdg_focus.map((sdg) => (
                            <span key={sdg} className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-white" style={{ backgroundColor: SDG_HEX[sdg] }} title={`SDG ${sdg}`}>{sdg}</span>
                          ))}
                        </div>
                      )}

                      <div className="mt-4 flex items-center gap-3">
                        <div className="flex -space-x-2">
                          <InitialsAvatar name={project.lead_name || project.lead_orcid} seed={project.lead_orcid}
                            className="h-8 w-8 rounded-full border-2 border-white" textClassName="text-xs" alt={t('detail.lead_role')} />
                          {project.members.slice(0, 4).map((m) => (
                            <InitialsAvatar key={m.orcid} name={m.name} seed={m.orcid} className="h-8 w-8 rounded-full border-2 border-white" textClassName="text-xs" />
                          ))}
                        </div>
                        <span className="truncate text-sm text-slate-500">{project.lead_name || project.lead_orcid}</span>
                      </div>
                    </div>

                    {/* Kanan: panel metrik proyek */}
                    <div className="rounded-xl bg-slate-950 p-4 text-white">
                      <div className="flex items-baseline justify-between">
                        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{t('card.progress')}</span>
                        <span className="font-mono text-2xl font-semibold text-cyan-300">{project.progress}%</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-all duration-500" style={{ width: `${project.progress}%` }} />
                      </div>
                      <dl className="mt-4 space-y-2 text-[13px]">
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">{t('card.milestones_label')}</dt>
                          <dd className="font-mono text-slate-100">{project.milestones_total ? `${project.milestones_done}/${project.milestones_total} · ${msPct}%` : '—'}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">{t('card.budget_used')}</dt>
                          <dd className="font-mono text-slate-100">{project.budget ? `${fmtNum(project.spent, locale)} / ${fmtNum(project.budget, locale)}` : '—'}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">{t('card.updated_label')}</dt>
                          <dd className="font-mono text-slate-100">{project.updated_at ? new Date(project.updated_at.replace(' ', 'T')).toLocaleDateString(locale) : t('card.recently')}</dd>
                        </div>
                      </dl>
                      <div className="mt-4 flex justify-end gap-1 border-t border-white/10 pt-3">
                        <button type="button" onClick={stop(() => copyLink(project))} className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-cyan-300" title={t('card.share')}>
                          <Share2 className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={stop(() => setDetail({ id: project.id, tab: 'overview' }))} className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-cyan-300" title={t('card.view')}>
                          <Eye className="h-4 w-4" />
                        </button>
                        {project.can_edit && (
                          <button type="button" onClick={stop(() => setDetail({ id: project.id, tab: 'settings' }))} className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-cyan-300" title={t('card.edit')}>
                            <Edit2 className="h-4 w-4" />
                          </button>
                        )}
                        {!project.can_edit && project.lead_orcid && (
                          <button type="button" onClick={stop(() => (user ? navigate(`/dashboard/messages?to=${encodeURIComponent(project.lead_orcid)}`) : requireOrcid()))}
                            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-cyan-300" title={t('detail.contact_lead')}>
                            <MessageSquare className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }))}
          </div>
        </section>

        {/* Aksi cepat */}
        <section>
          <Eyebrow code="ACT">{t('quick.title')}</Eyebrow>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {quickActions.map((action, index) => (
              <button key={index} type="button" onClick={action.run}
                className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg">
                <span className="absolute right-4 top-4 font-mono text-[10px] text-slate-300">{`A-${String(index + 1).padStart(2, '0')}`}</span>
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-900 text-cyan-300 transition-colors group-hover:bg-indigo-600 group-hover:text-white">
                  <action.icon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-slate-900">{action.title}</h3>
                <p className="mt-1 text-[15px] text-slate-600">{action.desc}</p>
              </button>
            ))}
          </div>
        </section>
      </div>

      {creating && (
        <Modal title={t('form.new_title')} onClose={() => setCreating(false)}>
          <ProjectForm t={t} submitting={submitting} onSubmit={createProject} />
        </Modal>
      )}

      {picker && (
        <Modal title={t('picker.title')} onClose={() => setPicker(null)}>
          {myProjects.length === 0 ? (
            <div className="text-center">
              <p className="mb-4 text-slate-600">{t('picker.empty')}</p>
              <button type="button" onClick={() => { setPicker(null); setCreating(true); }} className="rounded-xl bg-slate-900 px-5 py-2.5 text-white transition-colors hover:bg-indigo-600">{t('hero.new_project')}</button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {myProjects.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => { setDetail({ id: p.id, tab: picker }); setPicker(null); }}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left hover:text-indigo-600">
                    <span className="font-medium"><RichText text={p.title} /></span>
                    <span className="text-sm text-slate-500">{t(`status.${p.status}`)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {detail && (
        <ProjectDetail
          key={`${detail.id}-${detail.tab}`}
          id={detail.id}
          initialTab={detail.tab}
          t={t}
          locale={locale}
          onClose={() => {
            setDetail(null);
            if (new URLSearchParams(location.search).get('project')) navigate('/projects', { replace: true });
          }}
          onChanged={fetchProjects}
        />
      )}
    </main>
  );
};

export default ProjectManagement;

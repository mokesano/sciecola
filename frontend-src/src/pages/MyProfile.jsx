import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, ExternalLink, RefreshCw, Settings as SettingsIcon, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { CountUp, Reveal, at } from '../components/shared/Viz';
import RichText from '../components/shared/RichText';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import DashboardNav from '../components/dashboard/DashboardNav';
import ImpactInputsCard from '../components/profile/ImpactInputsCard';
import { doiPath } from '../utils/doi';
import useMediaQuery from '../hooks/useMediaQuery';

/*
 * Profil Saya (/dashboard/my-profile) — api/wrapper/my_profile.php (ResearcherProfileService +
 * ID eksternal milik pemilik).
 *   Hero : identitas, ORCID (terverifikasi bila ditautkan lewat ORCID OAuth), Sangia Wizdam Score
 *          dengan empat pilar; baris angka dari profil.
 *   Bagian (kode M-xx diberi berurutan; bagian tanpa data tidak dirender):
 *     Biografi (ORCID) · Afiliasi & bidang riset (ORCID, Scopus, SINTA, kata kunci karya) · ID eksternal ·
 *     Pilar sosial & ekonomi · Fokus SDG · Publikasi · Kolaborator · Sumber & status data.
 * Lebar isi = lebar navbar/footer (padding yang sama), bukan max-w-7xl.
 */

const CONTAINER = 'mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28';

const EXTERNAL_ID_DEFS = [
  { type: 'Scopus Author ID',    key: 'scopusId'     },
  { type: 'ResearcherID',        key: 'researcherId' },
  { type: 'Loop Profile',        key: 'loopId'       },
  { type: 'SINTA ID',            key: 'sintaId'      },
  { type: 'Google Scholar ID',   key: 'scholarId'    },
];

const PILLARS = [
  { k: 'academic', color: '#22d3ee' },
  { k: 'social',   color: '#818cf8' },
  { k: 'economic', color: '#f59e0b' },
  { k: 'sdg',      color: '#34d399' },
];
const pillarValue = (v) => (typeof v === 'number' ? v : typeof v?.score === 'number' ? v.score : null);
const weightPct = (w) => (w == null ? null : Number(w) <= 1 ? Math.round(Number(w) * 100) : Math.round(Number(w)));

const SDG_COLORS = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942', 9: '#fd6925',
  10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};

const STATUS_CLASS = {
  synced:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  not_set: 'bg-slate-50 text-slate-500 border-slate-200',
};

/* ─── Sangia Wizdam Score (hero) ─────────────────────────────────────────── */

const WizdamPanel = ({ w, t, fmt2, locale }) => {
  if (!w || w.composite == null) {
    return (
      <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-200">{t('wizdam.title')}</p>
        <p className="mt-4 text-[14px] text-slate-400">{t('wizdam.none')}</p>
      </div>
    );
  }
  const est = w.source === 'estimate';
  const v = Math.max(0, Math.min(100, Number(w.composite) || 0));
  const r = 54;
  const len = 2 * Math.PI * r;
  const when = w.calculatedAt ? new Date(String(w.calculatedAt).replace(' ', 'T')).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  const missing = (w.missing ?? []).filter((k) => k === 'social' || k === 'economic');
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-200">{t('wizdam.title')}</p>
        <p className="text-right text-[12px] text-slate-400">{est ? t('wizdam.estimate') : t('wizdam.api', { d: when ?? '—' })}</p>
      </div>
      <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <div className="relative h-[136px] w-[136px] shrink-0">
          <svg viewBox="0 0 136 136" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="68" cy="68" r={r} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="10" />
            <circle cx="68" cy="68" r={r} fill="none" stroke="#22d3ee" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * len} ${len}`} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-[27px] font-semibold leading-none text-white">{fmt2(w.composite)}</span>
            <span className="mt-1 font-mono text-[10px] text-slate-500">{est ? t('wizdam.approx') : '/ 100'}</span>
          </div>
        </div>
        <dl className="grid w-full grid-cols-2 gap-2">
          {PILLARS.map((p) => {
            const val = pillarValue(w.pillars?.[p.k]);
            const wt = weightPct(w.weights?.[p.k]);
            const miss = (w.missing ?? []).includes(p.k);
            return (
              <div key={p.k} className="rounded-xl bg-white/[0.04] px-3 py-2.5">
                <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">
                  <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: p.color }} />{t(`wizdam.parts.${p.k}`)}
                  {wt != null && <span className="ml-auto normal-case tracking-normal text-slate-500">×{wt}%</span>}
                </dt>
                <dd className="mt-1 font-mono text-[17px] font-semibold text-white">{miss ? <span className="text-amber-300">—</span> : val != null ? fmt2(val) : '—'}</dd>
                <span className="mt-1.5 block h-1 rounded-full bg-white/10"><span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, val ?? 0))}%`, backgroundColor: p.color }} /></span>
              </div>
            );
          })}
        </dl>
      </div>
      {missing.length > 0 && (
        <p className="mt-4 text-[13px] text-amber-200/90">
          {t('wizdam.missing', { p: missing.map((k) => t(`wizdam.parts.${k}`)).join(' & ') })}{' '}
          <a href="#pillars" className="font-semibold underline decoration-amber-200/50 underline-offset-2 hover:text-amber-100">{t('wizdam.fill')}</a>
        </p>
      )}
    </div>
  );
};

/* Kerangka halaman (lebar sama dengan navbar/footer). Didefinisikan di luar komponen halaman:
 * komponen yang dibuat ulang setiap render akan memasang ulang seluruh isi dan menghapus fokus
 * isian yang sedang diketik. */
const Shell = ({ children, hero }) => {
  const wide = useMediaQuery('(min-width: 1024px)');
  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {hero}
      <div className={`${CONTAINER} pt-8 lg:pt-10`}>
        {wide ? (
          <div className="grid items-start gap-8 lg:grid-cols-[250px_1fr]">
            <aside><DashboardNav className="sticky top-24" /></aside>
            <div className="min-w-0 space-y-8">{children}</div>
          </div>
        ) : (
          <div className="space-y-6">
            <DashboardNav compact />
            {children}
          </div>
        )}
      </div>
    </main>
  );
};
const Breadcrumb = ({ t }) => (
  <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
    <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
    <span className="text-slate-700">/</span>
    <Link to="/dashboard" className="hover:text-cyan-300">{t('breadcrumb.dashboard')}</Link>
    <span className="text-slate-700">/</span>
    <span className="text-slate-300">{t('breadcrumb.current')}</span>
  </nav>
);

/* ─── Halaman ────────────────────────────────────────────────────────────── */

const MyProfile = () => {
  const { t, i18n } = useTranslation('my_profile');
  const { t: ts } = useTranslation('article_impact'); // nama 17 SDG (id/en)
  const { user, updateUser } = useAuth();
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt1 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { maximumFractionDigits: 1 }));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [savingId, setSavingId] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null); // respons my_profile.php (profile, analysis, data_source)
  const [sources, setSources] = useState([]); // Scopus / SINTA (my_profile.php?action=sources)
  const [externalIds, setExternalIds] = useState(
    EXTERNAL_ID_DEFS.map(d => ({ ...d, value: '', status: 'not_set', lastSync: '-', source: null }))
  );

  // Profil hanya dimuat ulang bila ORCID berganti (nama/avatar akun diperbarui lewat ref,
  // tanpa memicu muat ulang yang menghapus isian yang sedang diketik).
  const userRef = useRef(user);
  userRef.current = user;
  const updateUserRef = useRef(updateUser);
  updateUserRef.current = updateUser;
  const orcidRef = useRef(null); // ID dari ORCID, dipakai saat ID simpanan dihapus

  const fmtDate = (s) => {
    if (!s) return '-';
    const d = new Date(String(s).replace(' ', 'T'));
    return Number.isNaN(d.getTime()) ? String(s) : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };
  function fromSaved(id, row) {
    return row.status === 'synced'
      ? { ...id, value: row.value, status: 'synced',  lastSync: fmtDate(row.lastSync) }
      : { ...id, value: row.value, status: 'pending', lastSync: t('external_ids.saved_at', { at: fmtDate(row.updatedAt) }) };
  }
  /** Satu sumber kebenaran: ID simpanan pemilik → ID dari ORCID → "Belum diatur". */
  function applyIds(saved) {
    const fromOrcid = orcidRef.current || {};
    return EXTERNAL_ID_DEFS.map((d) => {
      const base = { ...d, value: '', status: 'not_set', lastSync: '-', source: null };
      if (saved[d.key]?.value) return { ...fromSaved(base, saved[d.key]), source: 'saved' };
      if (fromOrcid[d.key]) return { ...base, value: fromOrcid[d.key], status: 'synced', lastSync: t('external_ids.via_orcid'), source: 'orcid' };
      return base;
    });
  }
  const accept = (json) => {
    const p = json.profile;
    setData(json);
    orcidRef.current = { scopusId: p.scopusId || null, researcherId: p.researcherId || null };
    setExternalIds(applyIds(json.externalIds || {}));
    const u = userRef.current;
    if (p.name && (!u?.name || u.name !== p.name)) updateUserRef.current({ name: p.name });
  };

  useEffect(() => {
    if (!user?.orcid) { setLoading(false); return; }
    let alive = true;
    setLoading(true);
    setError(null);
    fetch(`/api/my_profile.php?orcid=${encodeURIComponent(user.orcid)}`, { credentials: 'same-origin' })
      .then(r => r.json())
      .then(json => {
        if (!alive) return;
        if (json.status === 'success' && json.profile) accept(json);
        else setError(json.message || t('profile_not_found'));
      })
      .catch(err => alive && setError(`${t('load_error_prefix')} ${err.message}`))
      .finally(() => alive && setLoading(false));
    // Afiliasi & bidang riset dari Scopus/SINTA dimuat terpisah (bisa lambat; di-cache di server).
    fetch(`/api/my_profile.php?orcid=${encodeURIComponent(user.orcid)}&action=sources`, { credentials: 'same-origin' })
      .then(r => r.json())
      .then(json => { if (alive && Array.isArray(json.sources)) setSources(json.sources); })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.orcid]);

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3500);
  };

  /** Ambil ulang dari ORCID & analisis ulang SDG (refresh=true), lalu tampilkan hasil server. */
  const handleRefresh = async () => {
    if (!user?.orcid || refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/my_profile.php?orcid=${encodeURIComponent(user.orcid)}&refresh=true`, { credentials: 'same-origin' });
      const json = await res.json();
      if (json.status !== 'success' || !json.profile) throw new Error(json.message);
      accept(json);
      showToast(json.analysis?.complete === false ? t('toasts.refresh_partial') : t('toasts.analyze_done'));
    } catch {
      showToast(t('toasts.analyze_error'), 'error');
    } finally {
      setRefreshing(false);
    }
  };

  /** Simpan ID ke server (action=external_ids) dan pakai jawaban server sebagai state. */
  const persistIds = async (ids) => {
    const res = await fetch('/api/my_profile.php', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'external_ids', ids }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.status !== 'success') throw new Error(json?.message || `HTTP ${res.status}`);
    setExternalIds(applyIds(json.externalIds || {}));
  };

  const handleSaveId = async () => {
    const value = editValue.trim();
    const current = externalIds.find(id => id.key === editingId);
    // kosong = hapus ID yang tersimpan (ID dari ORCID tidak bisa dihapus di sini)
    if (!value && current?.source !== 'saved') { showToast(t('toasts.id_empty'), 'error'); return; }
    if (value && value === current?.value && current?.source === 'saved') { setEditingId(null); setEditValue(''); return; }
    setSavingId(true);
    try {
      await persistIds({ [editingId]: value });
      setEditingId(null); setEditValue('');
      if (editingId === 'scopusId' || editingId === 'sintaId') {
        // afiliasi & bidang riset dari ID yang baru disimpan
        fetch(`/api/my_profile.php?orcid=${encodeURIComponent(user.orcid)}&action=sources`, { credentials: 'same-origin' })
          .then(r => r.json()).then(json => { if (Array.isArray(json.sources)) setSources(json.sources); }).catch(() => {});
      }
      showToast(value ? t('toasts.id_updated') : t('toasts.id_removed'));
    } catch (err) {
      showToast(`${t('toasts.id_save_error')} ${err.message}`, 'error');
    } finally {
      setSavingId(false);
    }
  };

  const tableView = useMediaQuery('(min-width: 768px)');
  const profile = data?.profile;
  const analysis = data?.analysis;
  const analyzed = analysis?.analyzed ?? profile?.recentPublications?.length ?? 0;

  const sdgRows = useMemo(() => (profile?.sdgFocus ?? []).map((s) => ({
    ...s, share: analyzed > 0 ? (s.count / analyzed) * 100 : null,
  })), [profile, analyzed]);
  const sdgMax = Math.max(1, ...sdgRows.map((s) => s.count));
  const trend = profile?.publicationTrend ?? [];
  const trendMax = Math.max(1, ...trend.map((y) => y.count));
  const recent = useMemo(() => [...(profile?.recentPublications ?? [])]
    .sort((a, b) => (b.year || 0) - (a.year || 0) || (b.citations || 0) - (a.citations || 0)).slice(0, 6), [profile]);
  const collaborators = (profile?.collaborators ?? []).slice(0, 9);

  const plainHero = (
    <section className="relative overflow-hidden bg-[#050b16] pt-[60px] text-white">
      <div className={`${CONTAINER} relative py-12`}>
        <Breadcrumb t={t} />
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{t('breadcrumb.current')}</h1>
      </div>
    </section>
  );

  if (!user?.orcid && !loading) {
    return (
      <Shell hero={plainHero}>
        <Panel className="p-8 text-center">
          <UserRound className="mx-auto h-10 w-10 text-indigo-500" />
          <h2 className="mt-4 text-xl font-semibold text-slate-900">{t('no_orcid.title')}</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-slate-600">{t('no_orcid.subtitle')}</p>
          <Link to="/dashboard/settings" className="mt-6 inline-flex rounded-xl bg-slate-900 px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-slate-800">{t('no_orcid.cta')}</Link>
        </Panel>
      </Shell>
    );
  }
  if (loading) {
    return (
      <Shell hero={plainHero}>
        <Panel className="flex items-center gap-3 p-10 text-slate-500"><div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /> {t('loading')}</Panel>
      </Shell>
    );
  }
  if (error || !profile) {
    return (
      <Shell hero={plainHero}>
        <Panel className="p-8 text-center">
          <p className="text-rose-700">{error || t('load_error')}</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-xl bg-slate-900 px-5 py-2.5 text-[14px] font-semibold text-white">{t('retry')}</button>
        </Panel>
      </Shell>
    );
  }

  const w = profile.sangiaWizdamScore;
  const affiliation = [profile.department, profile.univ].filter(Boolean).join(' · ');
  const readout = [
    { k: 'works', v: profile.publications },
    { k: 'analyzed', v: analyzed, suffix: profile.publications ? `/${fmt(Math.min(profile.publications, analysis?.total ?? profile.publications))}` : '' },
    { k: 'citations', v: profile.citations },
    { k: 'h_index', v: profile.hIndex },
    { k: 'i10', v: profile.i10Index },
    { k: 'sdgs', v: profile.sdgsInvolved, suffix: '/17' },
    { k: 'collaborators', v: profile.collaboratorsCount },
  ];
  // Bagian yang punya data saja yang dirender; kode M-01, M-02, … mengikuti urutan tampil.
  const bio = String(profile.bio ?? '').trim();
  const affiliations = (profile.affiliations ?? []).filter((x) => x?.name);
  const interests = (profile.researchInterests ?? []).map((x) => String(x).trim()).filter(Boolean);
  const keywords = (profile.topKeywords ?? []).map((k) => k.text).filter(Boolean)
    .filter((k) => !interests.some((i) => i.toLowerCase() === k.toLowerCase())).slice(0, 20);
  const hasResearch = affiliations.length > 0 || interests.length > 0 || keywords.length > 0 || sources.length > 0;
  const visible = [bio && 'bio', hasResearch && 'research', 'ids', 'pillars', sdgRows.length > 0 && 'sdg',
    (trend.length > 0 || recent.length > 0) && 'pubs', collaborators.length > 0 && 'collab', 'data'].filter(Boolean);
  const code = (k) => `M-${String(visible.indexOf(k) + 1).padStart(2, '0')}`;

  const hero = (
    <section className="relative overflow-hidden bg-[#050b16] pt-[60px] text-white">
      <div className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at 80% 30%, rgba(34,211,238,0.14), transparent 50%), radial-gradient(ellipse at 5% 10%, rgba(129,140,248,0.16), transparent 45%)' }} />
      <div className={`${CONTAINER} relative grid gap-10 py-12 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:py-14`}>
        <div className="min-w-0">
          <Breadcrumb t={t} />
          <div className="flex items-start gap-5">
            <InitialsAvatar src={profile.avatar} name={profile.name} seed={profile.orcid} className="h-20 w-20 shrink-0 rounded-2xl ring-1 ring-white/15" textClassName="text-2xl" />
            <div className="min-w-0">
              <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-200">{t('hero.kicker')}</p>
              <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{profile.name || user.name}</h1>
              {affiliation && <p className="mt-2 text-[15px] text-slate-300">{affiliation}</p>}
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 font-mono text-[12px]">
            <a href={`https://orcid.org/${user.orcid}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-slate-200 hover:border-emerald-400/40">
              ORCID {user.orcid}
              {user.orcid_verified && <span className="inline-flex items-center gap-1 text-emerald-300" title={t('hero.verified_hint')}><BadgeCheck className="h-3.5 w-3.5" />{t('hero.verified')}</span>}
            </a>
            {profile.scopusId && <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-slate-300">Scopus {profile.scopusId}</span>}
            {profile.location && profile.location !== 'Unknown' && <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-slate-300">{profile.location}</span>}
            {profile.firstPublication ? <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-slate-300">{t('hero.active_since', { y: profile.firstPublication })}</span> : null}
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={`/orcid/${user.orcid}`} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[14px] font-semibold text-slate-900 hover:bg-cyan-50">
              <ExternalLink className="h-4 w-4" /> {t('header.view_public')}
            </Link>
            <button type="button" onClick={handleRefresh} disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-white/10 disabled:opacity-60">
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> {refreshing ? t('footer.analyzing') : t('footer.refresh')}
            </button>
            <Link to="/dashboard/settings" className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-[14px] font-semibold text-slate-200 hover:bg-white/10">
              <SettingsIcon className="h-4 w-4" /> {t('header.edit')}
            </Link>
          </div>
        </div>
        <WizdamPanel w={w} t={t} fmt2={fmt2} locale={locale} />
      </div>
      <div className="relative border-t border-white/10">
        <Reveal className={`${CONTAINER} grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7`}>
          {readout.map((r, i) => (
            <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)} title={t(`readout_desc.${r.k}`)}>
              <p className="font-mono text-[24px] font-semibold leading-none text-white">
                {r.v === null || r.v === undefined ? '—' : <CountUp value={r.v} format={fmt} />}
                {r.suffix && <span className="text-[14px] text-slate-500">{r.suffix}</span>}
              </p>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`readout.${r.k}`)}</p>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );

  return (
    <Shell hero={hero}>
      {analysis && analysis.complete === false && (
        <Panel className="border-amber-200 bg-amber-50/60 p-4">
          <p className="text-[14px] text-amber-800">{t('data.partial', { a: fmt(analysis.analyzed), b: fmt(analysis.total) })}{analysis.queued ? ` ${t('data.queued')}` : ''}</p>
        </Panel>
      )}

      {/* Biografi (ORCID) */}
      {bio && (
        <Panel className="p-6 sm:p-8">
          <Eyebrow code={code('bio')}>{t('eyebrow.bio')}</Eyebrow>
          <h2 className="text-xl font-semibold text-slate-900">{t('bio.title')}</h2>
          <p className="mt-3 max-w-4xl whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{bio}</p>
          <p className="mt-3 font-mono text-[11px] text-slate-400">{t('bio.source')}</p>
        </Panel>
      )}

      {/* Afiliasi & bidang riset: ORCID, Scopus, SINTA, kata kunci karya — blok kosong tidak dirender */}
      {hasResearch && (
        <Panel className="p-6 sm:p-8">
          <Eyebrow code={code('research')}>{t('eyebrow.research')}</Eyebrow>
          <h2 className="text-xl font-semibold text-slate-900">{t('research.title')}</h2>
          <p className="mt-1 text-[14px] text-slate-500">{t('research.lead')}</p>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {(affiliations.length > 0 || interests.length > 0) && (
              <div className="rounded-xl border border-slate-200 p-5">
                <p className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />ORCID
                </p>
                {affiliations.length > 0 && (
                  <>
                    <h3 className="text-[13px] font-semibold text-slate-900">{t('research.affiliations')}</h3>
                    <ul className="mt-2 space-y-2">
                      {affiliations.map((a, i) => (
                        <li key={`${a.name}-${i}`} className="text-[14px]">
                          <span className="font-medium text-slate-800">{a.name}</span>
                          {a.is_current && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">{t('research.current')}</span>}
                          {(a.department || a.role) && <span className="block text-[13px] text-slate-500">{[a.role, a.department].filter(Boolean).join(' · ')}</span>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {interests.length > 0 && (
                  <>
                    <h3 className={`text-[13px] font-semibold text-slate-900 ${affiliations.length ? 'mt-5' : ''}`}>{t('research.interests')}</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {interests.map((k) => <span key={k} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] text-slate-700">{k}</span>)}
                    </div>
                  </>
                )}
              </div>
            )}
            {sources.map((src) => (
              <div key={src.source} className="rounded-xl border border-slate-200 p-5">
                <p className="mb-3 flex items-center justify-between gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em]">
                  <span className={`flex items-center gap-2 ${src.source === 'sinta' ? 'text-amber-700' : 'text-orange-700'}`}>
                    <span className={`h-2 w-2 rounded-full ${src.source === 'sinta' ? 'bg-amber-500' : 'bg-orange-500'}`} />{src.source === 'sinta' ? 'SINTA' : 'Scopus'} · {src.id}
                  </span>
                  {src.url && <a href={src.url} target="_blank" rel="noopener noreferrer" className="normal-case tracking-normal text-indigo-600 hover:text-indigo-700">{t('research.open')}</a>}
                </p>
                {src.affiliation && (
                  <>
                    <h3 className="text-[13px] font-semibold text-slate-900">{t('research.affiliation')}</h3>
                    <p className="mt-1 text-[14px] text-slate-700">{src.affiliation}</p>
                  </>
                )}
                {src.subjects?.length > 0 && (
                  <>
                    <h3 className={`text-[13px] font-semibold text-slate-900 ${src.affiliation ? 'mt-4' : ''}`}>{t('research.subjects')}</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {src.subjects.map((k) => <span key={k} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] text-slate-700">{k}</span>)}
                    </div>
                  </>
                )}
                {(Object.keys(src.metrics ?? {}).length > 0 || src.sinta_score != null) && (
                  <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-100 pt-3">
                    {[['documents', src.metrics?.documents], ['citations', src.metrics?.citations], ['h_index', src.metrics?.h_index], ['sinta_score', src.sinta_score]]
                      .filter(([, v]) => v != null).map(([k, v]) => (
                        <div key={k}><dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t(`research.metric.${k}`)}</dt><dd className="font-mono text-[15px] font-semibold text-slate-900">{fmt(v)}</dd></div>
                      ))}
                  </dl>
                )}
              </div>
            ))}
            {keywords.length > 0 && (
              <div className={`rounded-xl border border-slate-200 p-5 ${(sources.length + (affiliations.length || interests.length ? 1 : 0)) % 2 === 0 ? 'lg:col-span-2' : ''}`}>
                <p className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-indigo-700">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" />{t('research.keywords_source')}
                </p>
                <h3 className="text-[13px] font-semibold text-slate-900">{t('research.keywords')}</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {keywords.map((k) => <span key={k} className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-2.5 py-1 text-[13px] text-indigo-800">{k}</span>)}
                </div>
              </div>
            )}
          </div>
        </Panel>
      )}

      {/* ID eksternal */}
      <Panel className="p-6 sm:p-8">
        <Eyebrow code={code('ids')}>{t('eyebrow.ids')}</Eyebrow>
        <h2 className="text-xl font-semibold text-slate-900">{t('external_ids.title')}</h2>
        <p className="mt-1 max-w-3xl text-[14px] text-slate-500">{t('external_ids.subtitle')}</p>
        {tableView ? (
        <div className="mt-5 overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">
                  <th className="py-2 pr-4 text-left font-medium">{t('external_ids.platform')}</th>
                  <th className="py-2 pr-4 text-left font-medium">{t('external_ids.value')}</th>
                  <th className="py-2 pr-4 text-left font-medium">{t('external_ids.status')}</th>
                  <th className="py-2 pr-4 text-left font-medium">{t('external_ids.last_sync')}</th>
                  <th className="py-2 text-right font-medium">{t('external_ids.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {externalIds.map((id) => (
                  <tr key={id.key}>
                    <td className="py-3 pr-4 font-medium text-slate-900">{id.type}</td>
                    <td className="py-3 pr-4">
                      {editingId === id.key ? (
                        <>
                          <input type="text" value={editValue} onChange={e => setEditValue(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') handleSaveId(); if (e.key === 'Escape') setEditingId(null); }}
                            placeholder={t(`external_ids.placeholder.${id.key}`)} disabled={savingId} autoFocus
                            className="w-full max-w-xs rounded-lg border border-indigo-300 px-3 py-1.5 font-mono text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                          {id.source === 'saved' && <p className="mt-1 text-xs text-slate-500">{t('external_ids.clear_hint')}</p>}
                        </>
                      ) : (
                        <span className={id.value ? 'font-mono text-slate-700' : 'italic text-slate-400'}>{id.value || t('external_ids.not_set')}</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`rounded-full border px-2 py-0.5 text-[12px] font-medium ${STATUS_CLASS[id.status] ?? STATUS_CLASS.not_set}`}>
                        {id.source === 'orcid' ? t('status.from_orcid') : t(`status.${id.status}`)}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-500">{id.lastSync}</td>
                    <td className="py-3 text-right">
                      {editingId === id.key ? (
                        <span className="inline-flex gap-2">
                          <button type="button" onClick={() => setEditingId(null)} disabled={savingId} className="rounded-lg px-2.5 py-1 text-[13px] text-slate-600 hover:bg-slate-100">{t('external_ids.cancel')}</button>
                          <button type="button" onClick={handleSaveId} disabled={savingId} className="rounded-lg bg-slate-900 px-2.5 py-1 text-[13px] font-semibold text-white hover:bg-slate-800 disabled:opacity-60">{savingId ? t('external_ids.saving') : t('external_ids.save')}</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => { setEditingId(id.key); setEditValue(id.value); }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[13px] font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50">
                          {id.value ? t('external_ids.edit') : t('external_ids.add')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-slate-100">
            {externalIds.map((id) => (
              <li key={id.key} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{id.type}</p>
                    {editingId !== id.key && <p className={id.value ? 'font-mono text-[14px] text-slate-700' : 'text-[14px] italic text-slate-400'}>{id.value || t('external_ids.not_set')}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[12px] font-medium ${STATUS_CLASS[id.status] ?? STATUS_CLASS.not_set}`}>
                    {id.source === 'orcid' ? t('status.from_orcid') : t(`status.${id.status}`)}
                  </span>
                </div>
                {editingId === id.key ? (
                  <div className="mt-2">
                    <input type="text" value={editValue} onChange={e => setEditValue(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleSaveId(); if (e.key === 'Escape') setEditingId(null); }}
                      placeholder={t(`external_ids.placeholder.${id.key}`)} disabled={savingId} autoFocus
                      className="w-full rounded-lg border border-indigo-300 px-3 py-2 font-mono text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    {id.source === 'saved' && <p className="mt-1 text-xs text-slate-500">{t('external_ids.clear_hint')}</p>}
                    <div className="mt-2 flex justify-end gap-2">
                      <button type="button" onClick={() => setEditingId(null)} disabled={savingId} className="rounded-lg px-3 py-1.5 text-[13px] text-slate-600 hover:bg-slate-100">{t('external_ids.cancel')}</button>
                      <button type="button" onClick={handleSaveId} disabled={savingId} className="rounded-lg bg-slate-900 px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-60">{savingId ? t('external_ids.saving') : t('external_ids.save')}</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <p className="text-[12px] text-slate-500">{id.lastSync}</p>
                    <button type="button" onClick={() => { setEditingId(id.key); setEditValue(id.value); }}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-[13px] font-medium text-slate-700">{id.value ? t('external_ids.edit') : t('external_ids.add')}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* Pilar sosial & ekonomi */}
      <div id="pillars" className="scroll-mt-24">
        <ImpactInputsCard onSaved={() => showToast(t('toasts.inputs_saved'))} onRecalculate={handleRefresh} recalculating={refreshing}
          className="sm:p-8" eyebrow={<Eyebrow code={code('pillars')}>{t('eyebrow.pillars')}</Eyebrow>} />
      </div>

      {/* Fokus SDG */}
      {sdgRows.length > 0 && (
        <Panel className="p-6 sm:p-8">
          <Eyebrow code={code('sdg')}>{t('eyebrow.sdg')}</Eyebrow>
          <h2 className="text-xl font-semibold text-slate-900">{t('sdg.title')}</h2>
          <p className="mt-1 text-[14px] text-slate-500">{t('sdg.lead', { n: fmt(analyzed) })}</p>
          <ol className="mt-5 grid gap-x-10 gap-y-2 lg:grid-cols-2">
              {sdgRows.map((s) => (
                <li key={s.sdg} className="grid items-center gap-3" style={{ gridTemplateColumns: '32px minmax(0, 1fr) 92px' }}>
                  <span className="relative inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded font-mono text-[11px] font-bold text-white" style={{ backgroundColor: SDG_COLORS[s.sdg] }}>
                    {s.sdg}
                    <img src={`/assets/sdgs/icons/sdg-${s.sdg}.svg`} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-slate-800">{ts(`sdg_names.${s.sdg}`)}</span>
                    <span className="mt-1 block h-1.5 rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${(s.count / sdgMax) * 100}%`, backgroundColor: SDG_COLORS[s.sdg] }} /></span>
                  </span>
                  <span className="text-right font-mono text-[13px]">
                    <span className="font-semibold text-slate-900">{fmt(s.count)}</span>
                    <span className="block text-[11px] text-slate-400">{s.share != null ? t('sdg.share', { p: fmt1(s.share) }) : ''}</span>
                  </span>
                </li>
              ))}
          </ol>
          <p className="mt-4 text-[13px] text-slate-500">{t('sdg.note')}</p>
        </Panel>
      )}

      {/* Publikasi */}
      {(trend.length > 0 || recent.length > 0) && (
        <Panel className="p-6 sm:p-8">
          <Eyebrow code={code('pubs')}>{t('eyebrow.pubs')}</Eyebrow>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t('pubs.title')}</h2>
              <p className="mt-1 text-[14px] text-slate-500">{t('pubs.lead')}</p>
            </div>
            <Link to="/dashboard/my-articles" className="text-[14px] font-semibold text-indigo-600 hover:text-indigo-700">{t('content.manage_articles')}</Link>
          </div>
          {trend.length > 0 && (
            <div className="mt-6 flex h-32 items-end gap-1 overflow-x-auto">
              {trend.map((y) => (
                <div key={y.year} className="group relative flex h-full min-w-[16px] flex-1 flex-col items-center justify-end" title={t('pubs.tip', { y: y.year, n: y.count })}>
                  <span className="w-full rounded-t bg-slate-800 transition-colors group-hover:bg-cyan-600" style={{ height: `${Math.max(3, (y.count / trendMax) * 100)}%` }} />
                  <span className="mt-1 font-mono text-[9px] text-slate-400">{String(y.year).slice(2)}</span>
                </div>
              ))}
            </div>
          )}
          {recent.length > 0 && (
            <ol className="mt-6 grid gap-x-10 divide-y divide-slate-100 lg:grid-cols-2 lg:divide-y-0">
              {recent.map((a) => (
                <li key={a.doi || a.id} className="py-2.5 lg:border-b lg:border-slate-100">
                  {a.doi ? (
                    <Link to={doiPath(a.doi)} className="line-clamp-2 text-[14px] font-semibold text-slate-900 hover:text-indigo-600"><RichText text={a.title} /></Link>
                  ) : <p className="line-clamp-2 text-[14px] font-semibold text-slate-900"><RichText text={a.title} /></p>}
                  <p className="mt-0.5 truncate text-[12px] text-slate-500">
                    {[a.journal, a.year || null, t('pubs.citations', { n: fmt(a.citations || 0) })].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      )}

      {/* Kolaborator */}
      {collaborators.length > 0 && (
      <Panel className="p-6 sm:p-8">
        <Eyebrow code={code('collab')}>{t('eyebrow.collab')}</Eyebrow>
        <h2 className="text-xl font-semibold text-slate-900">{t('collab.title')}</h2>
        <p className="mt-1 text-[14px] text-slate-500">{t('collab.lead', { n: fmt(profile.collaboratorsCount) })}</p>
        {(
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {collaborators.map((c) => (
              <li key={`${c.name}-${c.orcid ?? ''}`} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <InitialsAvatar src={c.avatar} name={c.name} seed={c.orcid || c.name} className="h-10 w-10 rounded-full" textClassName="text-sm" />
                <div className="min-w-0 flex-1">
                  {c.orcid ? (
                    <Link to={`/orcid/${c.orcid}`} className="block truncate text-[14px] font-semibold text-slate-900 hover:text-indigo-600">{c.name}</Link>
                  ) : <p className="truncate text-[14px] font-semibold text-slate-900">{c.name}</p>}
                  <p className="text-[12px] text-slate-500">{t('content.collab_count', { count: c.collaborations })}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      )}

      {/* Sumber data */}
      <Panel className="p-6 sm:p-8">
        <Eyebrow code={code('data')}>{t('eyebrow.data')}</Eyebrow>
        <dl className="grid gap-4 text-[14px] sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['source', data.data_source === 'database' ? t('data.from_db') : t('data.from_engine')],
            ['analysis', analysis?.complete === false ? t('data.analysis_partial', { a: fmt(analysis.analyzed), b: fmt(analysis.total) }) : t('data.analysis_done', { a: fmt(analyzed) })],
            ['wizdam', !w ? '—' : w.source === 'estimate' ? t('wizdam.estimate_short') : t('wizdam.api', { d: w.calculatedAt ? fmtDate(w.calculatedAt) : '—' })],
            ['ids', t('data.ids', { n: externalIds.filter((x) => x.value).length, total: externalIds.length })],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t(`data.labels.${k}`)}</dt>
              <dd className="mt-1 text-slate-800">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 border-t border-slate-100 pt-4 text-[13px] text-slate-500">{t('data.note')}</p>
      </Panel>

      {toast.show && (
        <div role="status" className={`fixed bottom-6 right-6 z-50 rounded-xl px-5 py-3 text-[14px] font-medium shadow-lg ${
          toast.type === 'error' ? 'bg-rose-600 text-white' : toast.type === 'info' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-white'}`}>
          {toast.message}
        </div>
      )}
    </Shell>
  );
};

export default MyProfile;
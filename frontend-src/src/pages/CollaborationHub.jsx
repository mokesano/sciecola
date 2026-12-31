import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HirschValue } from '../components/researchers/HirschDrawer';
import {
  ArrowRight, ArrowUpRight, Check, FolderKanban, LayoutGrid, List, MapPin, Network, Search, Send, Sparkles, UserSearch, X,
} from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import NetworkCanvas, { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, Segmented, at } from '../components/shared/Viz';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import { useAuth } from '../context/AuthContext';
import useMediaQuery from '../hooks/useMediaQuery';

/*
 * Pusat Kolaborasi (/collaboration). Data dari api/wrapper/collaboration.php:
 *   ?action=researchers&status=all → maks. 50 peneliti dengan kolaborasi terbanyak (semua status)
 *   ?action=stats                  → angka jaringan (null = belum dapat dihitung → "—")
 *   POST ?action=request           → kirim permintaan kolaborasi (wajib login + ORCID tertaut)
 */

const STATUSES = ['open', 'busy', 'limited']; // sesuai CHECK researchers.collaboration_status
const STATUS_STYLE = {
  open:    { dot: 'bg-emerald-400', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  busy:    { dot: 'bg-amber-400',   chip: 'bg-amber-50 text-amber-700 ring-amber-200' },
  limited: { dot: 'bg-violet-400',  chip: 'bg-violet-50 text-violet-700 ring-violet-200' },
};
// API mengisi 'Unknown' bila institusi/negara kosong; jangan tampilkan sebagai data.
const known = (v) => (v && v !== 'Unknown' ? v : null);

const SdgChip = ({ n, size = 'h-7 w-7 text-[11px]' }) => (
  <span className={`inline-flex ${size} items-center justify-center rounded-md font-bold text-white`} style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>
    {n}
  </span>
);

/* ─── dialog permintaan kolaborasi ───────────────────────────────────────── */

const RequestDialog = ({ researcher, onClose, t }) => {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [state, setState] = useState({ phase: 'idle', error: null }); // idle | sending | sent | failed
  const boxRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    boxRef.current?.querySelector('textarea, a, button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const send = async () => {
    setState({ phase: 'sending', error: null });
    try {
      const res = await fetch('/api/collaboration.php?action=request', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to_orcid: researcher.orcid, message: message.trim() || null }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.status === 'success') setState({ phase: 'sent', error: null });
      else setState({ phase: 'failed', error: json.code === 'ORCID_REQUIRED' ? 'orcid' : (json.message || t('request.failed')) });
    } catch {
      setState({ phase: 'failed', error: t('request.failed') });
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="collab-dialog-title"
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6">
          <div className="flex min-w-0 items-center gap-4">
            <InitialsAvatar src={researcher.avatar} name={researcher.name} seed={researcher.orcid} className="h-12 w-12 shrink-0 rounded-xl" textClassName="text-base" />
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('request.eyebrow')}</p>
              <h2 id="collab-dialog-title" className="truncate text-lg font-semibold text-slate-900">{researcher.name}</h2>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={t('request.close')} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {!user ? (
            <div className="space-y-4">
              <p className="text-[15px] text-slate-600">{t('request.login_needed')}</p>
              <Link to="/login" className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-800">
                {t('request.login')} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : state.phase === 'sent' ? (
            <div className="flex items-start gap-3 rounded-xl bg-emerald-50 p-4 text-emerald-800 ring-1 ring-emerald-200">
              <Check className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="text-[15px]">{t('request.sent', { name: researcher.name })}</p>
            </div>
          ) : (
            <>
              <label htmlFor="collab-msg" className="mb-2 block text-[14px] font-medium text-slate-700">{t('request.message_label')}</label>
              <textarea id="collab-msg" rows={5} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)}
                placeholder={t('request.placeholder')}
                className="w-full resize-none rounded-xl border border-slate-200 px-4 py-3 text-[15px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
              <p className="mt-1 text-right font-mono text-[11px] text-slate-400">{message.length}/1000</p>
              {state.phase === 'failed' && (
                <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[14px] text-rose-700 ring-1 ring-rose-200">
                  {state.error === 'orcid'
                    ? <>{t('request.orcid_needed')} <Link to="/dashboard/settings" className="font-semibold underline">{t('request.settings')}</Link></>
                    : state.error}
                </p>
              )}
              <p className="mt-4 text-[13px] text-slate-500">{t('request.note')}</p>
            </>
          )}
        </div>

        {user && state.phase !== 'sent' && (
          <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
            <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 font-medium text-slate-600 hover:bg-slate-100">{t('request.cancel')}</button>
            <button type="button" onClick={send} disabled={state.phase === 'sending'}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
              <Send className="h-4 w-4" /> {state.phase === 'sending' ? t('request.sending') : t('request.send')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ─── kartu peneliti ─────────────────────────────────────────────────────── */

/** Status ketersediaan sebagai pil kecil. */
const StatusPill = ({ status, t }) => {
  const st = STATUS_STYLE[status] ?? STATUS_STYLE.open;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ${st.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} /> {t(`status.${status}`, { defaultValue: status })}
    </span>
  );
};

/**
 * Kartu peneliti: kepala (identitas kiri, status kanan) · SDG (kiri) + peringkat (kanan) ·
 * strip metrik selebar kartu + batang kolaborasi relatif · dua aksi sama tinggi.
 * rank = urutan di respons API (sudah diurutkan menurut jumlah kolaborasi, terbanyak dulu).
 */
const ResearcherCard = ({ r, t, fmt, onInvite, i, rank, maxCollab }) => {
  const where = [known(r.institution), known(r.location)].filter(Boolean).join(' · ');
  const rel = maxCollab > 0 ? Math.round(((r.collaborations ?? 0) / maxCollab) * 100) : 0;
  return (
    <article className="viz-fade group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
      style={at(Math.min(i, 12) * 45, 450)}>
      {/* Kepala */}
      <div className="flex items-start gap-3">
        <InitialsAvatar src={r.avatar} name={r.name} seed={r.orcid} className="h-11 w-11 shrink-0 rounded-xl" textClassName="text-[15px]" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[16px] font-semibold leading-tight text-slate-900">
            <Link to={`/orcid/${r.orcid}`} className="hover:text-indigo-700">{r.name}</Link>
          </h3>
          <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-slate-500">
            {where ? <><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{where}</span></> : <span className="text-slate-400">{t('card.no_affiliation')}</span>}
          </p>
        </div>
        <StatusPill status={r.status} t={t} />
      </div>

      {/* SDG + peringkat */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap gap-1">
          {(r.sdgFocus ?? []).length > 0
            ? r.sdgFocus.map((n) => <SdgChip key={n} n={n} size="h-6 w-6 text-[10px]" />)
            : <span className="text-[12px] text-slate-400">{t('card.no_sdg')}</span>}
        </div>
        <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400" title={t('card.rank_title')}>
          {t('card.rank')} <span className="text-[13px] font-semibold text-slate-900">#{rank}</span>
        </span>
      </div>

      {/* Metrik */}
      <div className="mt-3 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-inset ring-slate-100">
        <div className="grid grid-cols-3 divide-x divide-slate-200/70">
          {[
            { k: 'collabs', v: r.collaborations },
            { k: 'h', v: r.hIndex },
            { k: 'citations', v: r.citations },
          ].map((m) => (
            <div key={m.k} className="px-2 py-2.5 text-center">
              <p className="font-mono text-[17px] font-semibold leading-none text-slate-900">{m.k === 'h' ? <HirschValue orcid={r.orcid} name={r.name} shown={m.v}>{fmt(m.v)}</HirschValue> : fmt(m.v)}</p>
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${m.k}`)}</p>
            </div>
          ))}
        </div>
        <div className="h-1 bg-slate-200/60" title={t('card.rel_title', { pct: rel })}>
          <div className="viz-grow-x h-full bg-gradient-to-r from-indigo-500 to-cyan-400" style={{ width: `${rel}%`, ...at(250 + Math.min(i, 12) * 45, 800) }} />
        </div>
      </div>

      {/* Aksi */}
      <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
        <button type="button" onClick={() => onInvite(r)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-indigo-700">
          <Send className="h-4 w-4" /> {t('card.invite')}
        </button>
        <Link to={`/orcid/${r.orcid}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-[14px] font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700">
          {t('card.profile')} <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
};

/**
 * Baris daftar. `wide` (≥1024 px, dari useMediaQuery) menentukan susunan yang dirender:
 * kolom sejajar di layar lebar, bertumpuk di layar sempit — hanya satu versi yang masuk DOM.
 */
const ResearcherRow = ({ r, t, fmt, onInvite, i, rank, wide }) => (
  <li className={`viz-fade grid items-center gap-x-4 gap-y-2 py-3.5 ${wide ? 'grid-cols-[2.2fr_110px_1fr_88px_70px_88px_auto]' : 'grid-cols-[1fr_auto]'}`}
    style={at(Math.min(i, 12) * 35, 400)}>
    <div className="flex min-w-0 items-center gap-3">
      <span className="w-7 shrink-0 text-right font-mono text-[12px] font-semibold text-slate-400">#{rank}</span>
      <InitialsAvatar src={r.avatar} name={r.name} seed={r.orcid} className="h-10 w-10 shrink-0 rounded-xl" textClassName="text-sm" />
      <div className="min-w-0">
        <Link to={`/orcid/${r.orcid}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{r.name}</Link>
        <p className="truncate text-[13px] text-slate-500">{[known(r.institution), known(r.location)].filter(Boolean).join(' · ') || t('card.no_affiliation')}</p>
      </div>
    </div>
    <div className={wide ? '' : 'justify-self-end'}><StatusPill status={r.status} t={t} /></div>
    <div className={`flex min-w-0 flex-wrap gap-1 ${wide ? '' : 'col-span-2 pl-[92px]'}`}>
      {(r.sdgFocus ?? []).map((n) => <SdgChip key={n} n={n} size="h-6 w-6 text-[10px]" />)}
    </div>
    {wide ? [{ k: 'collabs', v: r.collaborations }, { k: 'h', v: r.hIndex }, { k: 'citations', v: r.citations }].map((m) => (
      <div key={m.k} className="text-right">
        <p className="font-mono text-[14px] font-semibold text-slate-900">{m.k === 'h' ? <HirschValue orcid={r.orcid} name={r.name} shown={m.v}>{fmt(m.v)}</HirschValue> : fmt(m.v)}</p>
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`card.${m.k}`)}</p>
      </div>
    )) : (
      <p className="pl-[92px] font-mono text-[12px] text-slate-500">
        {fmt(r.collaborations)} {t('card.collabs').toLowerCase()} · h <HirschValue orcid={r.orcid} name={r.name} shown={r.hIndex}>{fmt(r.hIndex)}</HirschValue> · {fmt(r.citations)} {t('card.citations').toLowerCase()}
      </p>
    )}
    <button type="button" onClick={() => onInvite(r)}
      className="inline-flex items-center justify-center gap-2 justify-self-end rounded-xl bg-slate-900 px-4 py-2 text-[14px] font-semibold text-white hover:bg-indigo-700">
      <Send className="h-4 w-4" /> <span>{t('card.invite_short')}</span>
    </button>
  </li>
);

/* ─── halaman ────────────────────────────────────────────────────────────── */

const CollaborationHub = () => {
  const { t, i18n } = useTranslation('collaboration_hub');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));

  const [researchers, setResearchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [stats, setStats] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [sdg, setSdg] = useState(0);
  const [view, setView] = useState('grid');
  const [invite, setInvite] = useState(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  const dirRef = useRef(null);

  useEffect(() => {
    let alive = true;
    // Satu permintaan untuk semua status: hitungan per status dan saringan dihitung di sini.
    fetch('/api/collaboration.php?action=researchers&status=all')
      .then((r) => r.json())
      .then((j) => { if (!alive) return; if (j.status === 'success') setResearchers(j.data ?? []); else setFailed(true); })
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false));
    fetch('/api/collaboration.php?action=stats')
      .then((r) => r.json())
      .then((j) => { if (alive && j.status === 'success') setStats(j.data); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const counts = useMemo(() => {
    const c = { all: researchers.length };
    STATUSES.forEach((s) => { c[s] = researchers.filter((r) => r.status === s).length; });
    return c;
  }, [researchers]);

  const sdgCounts = useMemo(() => {
    const m = {};
    researchers.forEach((r) => (r.sdgFocus ?? []).forEach((n) => { m[n] = (m[n] ?? 0) + 1; }));
    return Object.entries(m).map(([n, c]) => ({ n: Number(n), c })).sort((a, b) => b.c - a.c || a.n - b.n);
  }, [researchers]);

  // Peringkat = urutan respons API (ORDER BY collaboration_count DESC); tetap sama saat disaring.
  const rankOf = useMemo(() => new Map(researchers.map((r, idx) => [r.orcid, idx + 1])), [researchers]);
  const maxCollab = useMemo(() => Math.max(0, ...researchers.map((r) => r.collaborations ?? 0)), [researchers]);

  const q = search.trim().toLowerCase();
  const shown = researchers.filter((r) =>
    (status === 'all' || r.status === status)
    && (!sdg || (r.sdgFocus ?? []).includes(sdg))
    && (!q || [r.name, known(r.institution), known(r.location), r.bio, ...(r.expertise ?? [])].some((v) => (v || '').toLowerCase().includes(q))));

  const scrollToDir = () => dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const readout = [
    { k: 'researchers',   v: stats?.totalResearchers },
    { k: 'collaborations', v: stats?.activeCollaborations },
    { k: 'countries',     v: stats?.countries },
    { k: 'institutions',  v: stats?.institutions },
    { k: 'projects',      v: stats?.projectsCompleted },
    { k: 'avg',           v: stats?.avgCollaborations, dec: true },
  ];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: rasi jaringan kolaborasi ── */}
      <section className="relative overflow-hidden bg-slate-950 pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 70% 40%, rgba(34,211,238,0.12), transparent 55%), radial-gradient(ellipse at 15% 80%, rgba(99,102,241,0.18), transparent 50%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:px-8 lg:py-16">
          <div>
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[13px] font-medium text-cyan-200">
              <Network className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>

            <ul className="mt-8 space-y-2.5 text-[14px] text-slate-400">
              <li className="flex items-center gap-3"><span className="h-3 w-3 shrink-0 rounded-full bg-gradient-to-br from-cyan-400 to-indigo-500" />{t('hero.legend_node')}</li>
              <li className="flex items-center gap-3"><span className="h-px w-3 shrink-0 bg-slate-400" />{t('hero.legend_edge')}</li>
              <li className="flex items-center gap-3"><Sparkles className="h-3 w-3 shrink-0 text-cyan-300" />{t('hero.legend_click')}</li>
            </ul>

            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={scrollToDir}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-cyan-500/10 transition-colors hover:bg-cyan-50">
                <UserSearch className="h-5 w-5" /> {t('hero.cta_find')}
              </button>
              <Link to="/research-matching"
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">
                {t('hero.cta_match')} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="relative h-[360px] overflow-hidden rounded-2xl border border-white/10 bg-slate-900/40 sm:h-[440px]">
            <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-slate-950/75 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 backdrop-blur">
              {loading ? t('hero.loading') : t('hero.network_label', { n: fmt(researchers.length) })}
            </div>
            {!loading && researchers.length > 0 && (
              <NetworkCanvas researchers={researchers} onSelect={setInvite} ariaLabel={t('hero.canvas_label')} className="h-full w-full" />
            )}
            {!loading && researchers.length === 0 && (
              <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-slate-400">{failed ? t('list.failed') : t('list.empty_all')}</p>
            )}
          </div>
        </div>

        {/* Pembacaan jaringan */}
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((s, i) => (
              <div key={s.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {typeof s.v === 'number'
                    ? (s.dec ? s.v.toLocaleString(locale, { maximumFractionDigits: 1 }) : <CountUp value={s.v} format={fmt} />)
                    : '—'}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${s.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* C-01 Direktori kolaborator */}
        <Panel className="p-6 sm:p-8">
          <div ref={dirRef} className="scroll-mt-24" />
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow code="C-01">{t('eyebrow.directory')}</Eyebrow>
              <h2 className="text-2xl font-semibold text-slate-900">{t('directory.title')}</h2>
              <p className="mt-1 text-[15px] text-slate-500">{t('directory.lead')}</p>
            </div>
          </div>

          <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('filter.search_placeholder')}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-11 pr-4 text-[15px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
            </div>
            <Segmented label={t('filter.status_label')} value={status} onChange={setStatus}
              options={['all', ...STATUSES].map((s) => ({ value: s, label: `${t(s === 'all' ? 'filter.all' : `status.${s}`)} · ${counts[s] ?? 0}` }))} />
            <select value={sdg} onChange={(e) => setSdg(Number(e.target.value))} aria-label={t('filter.sdg_label')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-700 outline-none focus:border-indigo-400">
              <option value={0}>{t('filter.sdg_all')}</option>
              {sdgCounts.map(({ n, c }) => <option key={n} value={n}>{`SDG ${n} · ${c}`}</option>)}
            </select>
          </div>

          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
              {t('directory.showing', { n: fmt(shown.length), total: fmt(researchers.length) })}
            </p>
            {/* Pilihan tampilan: kartu (grid) atau daftar */}
            <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('directory.view_label')}>
              {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${
                    view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
                  <Icon className="h-4 w-4" /> {t(`directory.view_${v}`)}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-3 py-16 text-slate-500">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /> {t('list.loading')}
            </div>
          ) : failed ? (
            <p className="rounded-xl border border-dashed border-rose-200 bg-rose-50/50 py-10 text-center text-rose-700">{t('list.failed')}</p>
          ) : shown.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t('list.empty')}</p>
          ) : view === 'grid' ? (
            <Reveal key="grid" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((r, i) => <ResearcherCard key={r.orcid} r={r} t={t} fmt={fmt} onInvite={setInvite} i={i} rank={rankOf.get(r.orcid)} maxCollab={maxCollab} />)}
            </Reveal>
          ) : (
            <Reveal key="list" as="ul" className="divide-y divide-slate-100">
              {shown.map((r, i) => <ResearcherRow key={r.orcid} r={r} t={t} fmt={fmt} onInvite={setInvite} i={i} rank={rankOf.get(r.orcid)} wide={wide} />)}
            </Reveal>
          )}
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* C-02 Komposisi SDG jaringan */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="C-02">{t('eyebrow.composition')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('composition.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('composition.lead', { n: fmt(researchers.length) })}</p>
            {sdgCounts.length === 0
              ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{loading ? t('list.loading') : t('composition.empty')}</p>
              : (
                <Lollipop
                  rows={sdgCounts.slice(0, 8).map(({ n, c }) => ({
                    key: n, value: c, display: fmt(c), color: SDG_COLORS[n],
                    label: <button type="button" onClick={() => { setSdg(n); scrollToDir(); }} className="hover:text-indigo-700">SDG {n}</button>,
                    sub: t('composition.row', { n: fmt(c) }),
                  }))}
                />
              )}
          </Panel>

          {/* C-03 Cara kerja */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="C-03">{t('eyebrow.how')}</Eyebrow>
            <h2 className="mb-6 text-xl font-semibold text-slate-900">{t('how.title')}</h2>
            <ol className="space-y-3">
              {[
                { k: 'browse', Icon: UserSearch, action: scrollToDir },
                { k: 'request', Icon: Send, action: scrollToDir },
                { k: 'match', Icon: Sparkles, to: '/research-matching' },
                { k: 'project', Icon: FolderKanban, to: '/projects' },
              ].map(({ k, Icon, to, action }, i) => {
                const body = (
                  <>
                    <span className="font-mono text-[12px] font-semibold text-slate-400">{String(i + 1).padStart(2, '0')}</span>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-cyan-300"><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block text-[15px] font-semibold text-slate-900">{t(`how.${k}.title`)}</span>
                      <span className="block text-[14px] text-slate-500">{t(`how.${k}.desc`)}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" />
                  </>
                );
                const cls = 'group flex w-full items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3.5 transition-colors hover:border-indigo-300';
                return <li key={k}>{to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={action} className={cls}>{body}</button>}</li>;
              })}
            </ol>
          </Panel>
        </div>

        {/* CTA */}
        <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-8 text-white">
          <div className="pointer-events-none absolute inset-0 opacity-30"
            style={{ backgroundImage: 'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)', backgroundSize: '44px 44px' }} />
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-500/20 blur-3xl" />
          <div className="relative flex flex-col items-center justify-between gap-6 lg:flex-row">
            <div>
              <h2 className="text-2xl font-semibold">{t('cta.title')}</h2>
              <p className="mt-2 max-w-xl text-slate-300">{t('cta.subtitle')}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Link to="/dashboard/settings/profile" className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-cyan-50">{t('cta.primary')}</Link>
              <Link to="/projects" className="rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">{t('cta.secondary')}</Link>
            </div>
          </div>
        </section>
      </div>

      {invite && <RequestDialog researcher={invite} onClose={() => setInvite(null)} t={t} />}
    </main>
  );
};

export default CollaborationHub;
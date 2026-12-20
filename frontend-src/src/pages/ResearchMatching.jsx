import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Search, MapPin, Building2, SlidersHorizontal, Share2, MessageSquare, ExternalLink, Link2,
  Sparkles, Target, ListChecks, Users, BookOpen, Award, X, RotateCcw, CheckCircle2, UserSearch,
} from 'lucide-react';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import PremiumBadge from '../components/premium/PremiumBadge';
import { useAuth } from '../context/AuthContext';

/**
 * Pencocokan Riset (/research-matching).
 *
 * Gaya mengikuti beranda: hero navy gelap (#0B1120) dengan panel pencarian, kartu putih
 * berbingkai tipis, aksen indigo, dan warna resmi SDG. Skor dihitung server dari data nyata
 * (irisan SDG karya peneliti 70% + kata kunci keahlian 30%; lihat api/wrapper/research_matching.php).
 * Kriteria disimpan di URL sehingga hasil bisa dibagikan dan dibuka ulang.
 */

const SDG_HEX = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942',
  9: '#fd6925', 10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
const LEVELS = { leading: [41, Infinity], established: [20, 40], emerging: [0, 19] };
const EMPTY = { keywords: '', sdgGoals: [], institution: '', location: '', level: '' };
const field = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200';

function scoreTone(score) {
  if (score === null || score === undefined) return { ring: '#94a3b8', text: 'text-slate-500' };
  if (score >= 80) return { ring: '#10b981', text: 'text-emerald-600' };
  if (score >= 50) return { ring: '#6366f1', text: 'text-indigo-600' };
  return { ring: '#f59e0b', text: 'text-amber-600' };
}

/** Cincin skor kecocokan (SVG). */
function ScoreRing({ score, label }) {
  const tone = scoreTone(score);
  const r = 26;
  const c = 2 * Math.PI * r;
  const pct = score === null || score === undefined ? 0 : Math.max(0, Math.min(100, score));
  return (
    <div className="relative h-16 w-16 shrink-0" title={label}>
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={tone.ring} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: 'stroke-dashoffset .6s ease' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={`text-base font-bold tabular-nums ${tone.text}`}>{score === null || score === undefined ? '—' : `${score}%`}</span>
        <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wide text-slate-400">{label}</span>
      </div>
    </div>
  );
}

function SdgChip({ n, active, onClick, size = 'md' }) {
  const dim = size === 'sm' ? 'h-7 w-7 text-xs' : 'h-9 w-9 text-sm';
  const off = active === false;
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} title={`SDG ${n}`} aria-pressed={onClick ? !off : undefined}
      // Belum dipilih: rona warna resmi SDG yang samar agar tetap mudah dikenali.
      style={off ? { backgroundColor: `${SDG_HEX[n]}2e`, boxShadow: `inset 0 0 0 1px ${SDG_HEX[n]}66` } : { backgroundColor: SDG_HEX[n] }}
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-lg font-bold transition ${off
        ? 'text-slate-200 hover:brightness-150'
        : `text-white ${active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0B1120]' : ''}`}`}>
      {n}
    </Tag>
  );
}

function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex gap-4">
        <div className="h-14 w-14 rounded-xl bg-slate-200" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-2/3 rounded bg-slate-200" />
          <div className="h-3 w-1/2 rounded bg-slate-100" />
          <div className="h-3 w-1/3 rounded bg-slate-100" />
        </div>
        <div className="h-16 w-16 rounded-full bg-slate-100" />
      </div>
      <div className="mt-4 h-16 rounded-xl bg-slate-50" />
    </div>
  );
}

function MatchCard({ m, rank, t, onProfile, onMessage, onCopy }) {
  const sdgs = m.sdg_focus || [];
  const shown = sdgs.slice(0, 8);
  const open = m.collaboration_status === 'open';
  const role = (Array.isArray(m.expertise) && m.expertise.length ? m.expertise.join(', ') : m.title) || t('card.role_fallback');
  return (
    <article className={`group relative flex flex-col rounded-2xl border bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${m.priority ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200 hover:border-indigo-200'}`}>
      <div className="flex items-start gap-4">
        <div className="relative">
          <InitialsAvatar src={m.avatar} name={m.name} seed={String(m.orcid || m.id || m.name)} className="h-14 w-14 rounded-xl" textClassName="text-lg" />
          <span className="absolute -left-2 -top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-slate-900 px-1.5 text-[11px] font-bold text-white ring-2 ring-white">
            {rank}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={onProfile} className="truncate text-left text-lg font-semibold text-slate-900 hover:text-indigo-600">{m.name}</button>
            <PremiumBadge tier={m.premium_tier} />
            {m.priority && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">★ {t('premium:priority')}</span>}
          </div>
          <p className="mt-0.5 line-clamp-1 text-sm text-slate-600" title={role}>{role}</p>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate-500">
            {m.institution && <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{m.institution}</span>}
            {m.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{m.location}</span>}
          </div>
        </div>
        <ScoreRing score={m.match_score} label={t('card.match')} />
      </div>

      {shown.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {shown.map((n) => <SdgChip key={n} n={n} size="sm" />)}
          {sdgs.length > shown.length && <span className="text-xs font-medium text-slate-500">+{sdgs.length - shown.length}</span>}
        </div>
      )}

      {(m.match_reasons || []).length > 0 && (
        <ul className="mt-4 space-y-1.5 rounded-xl bg-indigo-50/70 p-3">
          {m.match_reasons.map((r) => (
            <li key={r} className="flex items-start gap-2 text-sm text-indigo-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" /> {r}
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-4 grid grid-cols-3 divide-x divide-slate-100 rounded-xl border border-slate-100 text-center">
        {[['h_index', m.h_index, Award], ['publications', m.publications, BookOpen], ['collaborations', m.collaborations, Users]].map(([k, v, Icon]) => (
          <div key={k} className="flex flex-col-reverse px-2 py-2.5">
            <dt className="text-[11px] uppercase tracking-wide text-slate-500">{t(`card.${k}`)}</dt>
            <dd className="flex items-center justify-center gap-1 text-base font-bold tabular-nums text-slate-900"><Icon className="h-3.5 w-3.5 text-slate-400" />{v ?? 0}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <span className={`mr-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${open ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${open ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          {t(open ? 'card.status_open' : 'card.status_limited')}
        </span>
        <button type="button" onClick={onCopy} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title={t('card.copy_link')} aria-label={t('card.copy_link')}>
          <Link2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={onMessage} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <MessageSquare className="h-4 w-4" /> {t('card.message')}
        </button>
        <button type="button" onClick={onProfile} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700">
          <ExternalLink className="h-4 w-4" /> {t('card.view_profile')}
        </button>
      </div>
    </article>
  );
}

// ── Kriteria ⇄ URL (agar hasil bisa dibagikan) ─────────────────────────────
function criteriaFromSearch(search) {
  const q = new URLSearchParams(search);
  return {
    keywords: q.get('q') || '',
    sdgGoals: (q.get('sdg') || '').split(',').map(Number).filter((n) => n >= 1 && n <= 17),
    institution: q.get('inst') || '',
    location: q.get('loc') || '',
    level: LEVELS[q.get('level')] ? q.get('level') : '',
  };
}
function criteriaToSearch(c) {
  const q = new URLSearchParams();
  if (c.keywords.trim()) q.set('q', c.keywords.trim());
  if (c.sdgGoals.length) q.set('sdg', c.sdgGoals.join(','));
  if (c.institution.trim()) q.set('inst', c.institution.trim());
  if (c.location.trim()) q.set('loc', c.location.trim());
  if (c.level) q.set('level', c.level);
  return q.toString();
}

const ResearchMatching = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation('research_matching');
  const { user } = useAuth();

  const [criteria, setCriteria] = useState(() => criteriaFromSearch(location.search));
  const [showFilters, setShowFilters] = useState(() => {
    const c = criteriaFromSearch(location.search);
    return !!(c.institution || c.location || c.level);
  });
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [matches, setMatches] = useState([]);
  const [sort, setSort] = useState('score');
  const [ranWith, setRanWith] = useState(null);
  const resultsRef = useRef(null);
  const formRef = useRef(null);

  const hasCriteria = criteria.keywords.trim() !== '' || criteria.sdgGoals.length > 0;

  const run = useCallback(async (c) => {
    setStatus('loading');
    setRanWith(c);
    const qs = criteriaToSearch(c);
    navigate({ pathname: '/research-matching', search: qs ? `?${qs}` : '' }, { replace: true });
    setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    try {
      const res = await fetch('/api/research_matching.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: c.keywords, sdgGoals: c.sdgGoals, institution: c.institution, location: c.location }),
      });
      const d = await res.json();
      if (!res.ok || d.status !== 'success') throw new Error(d.message || `HTTP ${res.status}`);
      setMatches(Array.isArray(d.matches) ? d.matches : []);
      setStatus('done');
    } catch {
      setMatches([]);
      setStatus('error');
    }
  }, [navigate]);

  // Tautan yang dibagikan langsung menjalankan pencarian.
  useEffect(() => {
    const c = criteriaFromSearch(location.search);
    if (c.keywords || c.sdgGoals.length) run(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e) => {
    e?.preventDefault();
    if (!hasCriteria) { toast(t('form.need_criteria')); return; }
    run(criteria);
  };

  const toggleSdg = (n) => setCriteria((c) => ({
    ...c, sdgGoals: c.sdgGoals.includes(n) ? c.sdgGoals.filter((x) => x !== n) : [...c.sdgGoals, n].sort((a, b) => a - b),
  }));

  const reset = () => {
    setCriteria(EMPTY); setMatches([]); setStatus('idle'); setRanWith(null);
    navigate('/research-matching', { replace: true });
  };

  // Tingkat keahlian disaring di sini (berdasarkan h-index); urutan juga di sisi klien.
  const visible = useMemo(() => {
    let list = matches;
    const lv = LEVELS[ranWith?.level];
    if (lv) list = list.filter((m) => (m.h_index || 0) >= lv[0] && (m.h_index || 0) <= lv[1]);
    const by = {
      score: (a, b) => (Number(!!b.priority) - Number(!!a.priority)) || ((b.match_score ?? -1) - (a.match_score ?? -1)),
      h_index: (a, b) => (b.h_index || 0) - (a.h_index || 0),
      publications: (a, b) => (b.publications || 0) - (a.publications || 0),
    };
    return [...list].sort(by[sort] || by.score);
  }, [matches, sort, ranWith]);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: t('hero.title'), url });
      else { await navigator.clipboard.writeText(url); toast.success(t('results.link_copied')); }
    } catch { /* dibatalkan pengguna */ }
  };

  const profileUrl = (m) => `/orcid/${encodeURIComponent(m.orcid)}`;
  const copyProfile = async (m) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/#${profileUrl(m)}`);
      toast.success(t('results.link_copied'));
    } catch { /* clipboard tidak tersedia */ }
  };
  const message = (m) => {
    const target = `/messages?to=${encodeURIComponent(m.orcid)}`;
    navigate(user ? target : `/login?next=${encodeURIComponent(target)}`);
  };

  const steps = t('how.steps', { returnObjects: true });
  const stepIcons = [ListChecks, Target, Sparkles];
  const chip = 'rounded-full bg-white px-2.5 py-1 text-xs text-slate-700 ring-1 ring-slate-200';

  return (
    <main className="min-h-screen bg-slate-50 pt-[60px]">
      {/* Hero + panel pencarian */}
      <section className="relative isolate overflow-hidden bg-[#0B1120] text-white">
        <div aria-hidden="true" className="absolute inset-0 -z-10 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '44px 44px' }} />
        <div aria-hidden="true" className="absolute -top-32 left-1/2 -z-10 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-indigo-600/25 blur-[120px]" />
        <div className="mx-auto max-w-6xl px-6 pb-14 pt-14 md:pt-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
              <UserSearch className="h-3.5 w-3.5 text-indigo-300" /> {t('hero.badge')}
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight md:text-5xl">{t('hero.title')}</h1>
            <p className="mt-4 text-lg text-slate-300">{t('hero.subtitle')}</p>
          </div>

          <form ref={formRef} onSubmit={submit} className="mt-10 scroll-mt-24">
            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input value={criteria.keywords} onChange={(e) => setCriteria({ ...criteria, keywords: e.target.value })}
                  placeholder={t('form.keywords_placeholder')} aria-label={t('form.keywords_label')}
                  className="w-full rounded-xl border border-white/10 bg-white py-3.5 pl-12 pr-4 text-[15px] text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-400" />
              </div>
              <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition ${showFilters ? 'border-indigo-400 bg-indigo-500/20 text-white' : 'border-white/15 text-slate-200 hover:bg-white/10'}`}>
                <SlidersHorizontal className="h-4 w-4" /> {t('form.filters')}
              </button>
              <button type="submit" disabled={status === 'loading'}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-6 py-3 font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:bg-indigo-400 disabled:opacity-70">
                {status === 'loading'
                  ? <><img src="/assets/icon/icon/git-running.svg" alt="" aria-hidden="true" className="h-5 w-5" /> {t('form.searching')}</>
                  : <><Sparkles className="h-5 w-5" /> {t('form.submit')}</>}
              </button>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('form.sdg_label')}</span>
                {criteria.sdgGoals.length > 0 && (
                  <button type="button" onClick={() => setCriteria({ ...criteria, sdgGoals: [] })} className="text-xs text-slate-400 hover:text-white">{t('form.clear')}</button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => (
                  <SdgChip key={n} n={n} active={criteria.sdgGoals.includes(n)} onClick={() => toggleSdg(n)} />
                ))}
              </div>
            </div>

            {showFilters && (
              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/10 pt-5 md:grid-cols-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">{t('form.institution_label')}</span>
                  <span className="relative block">
                    <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input className={`${field} pl-9`} value={criteria.institution} placeholder={t('form.institution_placeholder')}
                      onChange={(e) => setCriteria({ ...criteria, institution: e.target.value })} />
                  </span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">{t('form.location_label')}</span>
                  <span className="relative block">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input className={`${field} pl-9`} value={criteria.location} placeholder={t('form.location_placeholder')}
                      onChange={(e) => setCriteria({ ...criteria, location: e.target.value })} />
                  </span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">{t('form.expertise_label')}</span>
                  <select className={field} value={criteria.level} onChange={(e) => setCriteria({ ...criteria, level: e.target.value })}>
                    <option value="">{t('expertise.any')}</option>
                    {Object.keys(LEVELS).map((k) => <option key={k} value={k}>{t(`expertise.${k}`)}</option>)}
                  </select>
                </label>
              </div>
            )}
            <p className="mt-4 text-xs text-slate-400">{t('form.scoring_note')}</p>
          </form>
        </div>
      </section>

      {/* Hasil */}
      <section ref={resultsRef} className="mx-auto max-w-6xl scroll-mt-20 px-6 py-12">
        {status === 'idle' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(Array.isArray(steps) ? steps : []).map((s, i) => {
              const Icon = stepIcons[i] || Sparkles;
              return (
                <div key={s.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><Icon className="h-5 w-5" /></span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('how.step', { n: i + 1 })}</span>
                  </div>
                  <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{s.desc}</p>
                </div>
              );
            })}
          </div>
        )}

        {status !== 'idle' && (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">{t('results.title')}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {status === 'loading' ? t('form.searching') : status === 'done' ? t('results.count', { count: visible.length }) : ''}
                </p>
                {ranWith && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {ranWith.keywords && <span className={chip}>“{ranWith.keywords}”</span>}
                    {ranWith.sdgGoals.map((n) => (
                      <span key={n} className="rounded-full px-2.5 py-1 text-xs font-semibold text-white" style={{ backgroundColor: SDG_HEX[n] }}>SDG {n}</span>
                    ))}
                    {ranWith.institution && <span className={chip}>{ranWith.institution}</span>}
                    {ranWith.location && <span className={chip}>{ranWith.location}</span>}
                    {ranWith.level && <span className={chip}>{t(`expertise.${ranWith.level}`)}</span>}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('results.sort')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                  {['score', 'h_index', 'publications'].map((k) => <option key={k} value={k}>{t(`results.sort_${k}`)}</option>)}
                </select>
                <button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                  <SlidersHorizontal className="h-4 w-4" /> {t('results.refine')}
                </button>
                <button type="button" onClick={share} disabled={status !== 'done'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  <Share2 className="h-4 w-4" /> {t('results.share')}
                </button>
                <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-500 hover:text-slate-800">
                  <RotateCcw className="h-4 w-4" /> {t('results.reset')}
                </button>
              </div>
            </div>

            {status === 'loading' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}</div>
            )}

            {status === 'error' && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
                <p className="font-semibold text-red-800">{t('results.error')}</p>
                <button type="button" onClick={() => run(ranWith || criteria)} className="mt-4 rounded-lg bg-red-600 px-5 py-2 text-white hover:bg-red-700">{t('results.retry')}</button>
              </div>
            )}

            {status === 'done' && visible.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <UserSearch className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 font-semibold text-slate-800">{t('results.empty_title')}</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{t('results.empty_hint')}</p>
                <button type="button" onClick={() => { setShowFilters(true); formRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
                  <X className="h-4 w-4" /> {t('results.loosen')}
                </button>
              </div>
            )}

            {status === 'done' && visible.length > 0 && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {visible.map((m, i) => (
                  <MatchCard key={m.id || m.orcid} m={m} rank={i + 1} t={t}
                    onProfile={() => navigate(profileUrl(m))}
                    onMessage={() => message(m)}
                    onCopy={() => copyProfile(m)} />
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
};

export default ResearchMatching;

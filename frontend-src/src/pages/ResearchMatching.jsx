import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HirschValue } from '../components/researchers/HirschDrawer';
import toast from 'react-hot-toast';
import {
  Search, MapPin, Building2, SlidersHorizontal, Share2, MessageSquare, ExternalLink, Link2,
  Sparkles, Target, ListChecks, Users, BookOpen, Award, X, RotateCcw, CheckCircle2, UserSearch, AlertCircle,
} from 'lucide-react';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import PremiumBadge from '../components/premium/PremiumBadge';
import MetricHero, { Panel, Eyebrow } from '../components/layout/MetricHero';
import { useAuth } from '../context/AuthContext';

/**
 * Pencocokan Riset (/research-matching).
 *
 * Tampilan mengikuti halaman metrik Sciecola (MetricHero gelap + panel putih berkode).
 * Skor dihitung server dari data nyata (irisan SDG karya peneliti 70% + kata kunci keahlian 30%;
 * lihat api/wrapper/research_matching.php). Angka di hero berasal dari ?action=stats.
 * Kriteria disimpan di URL sehingga hasil bisa dibagikan dan dibuka ulang.
 */

const SDG_HEX = {
  1: '#e5243b', 2: '#dda63a', 3: '#4c9f38', 4: '#c5192d', 5: '#ff3a21', 6: '#26bde2', 7: '#fcc30b', 8: '#a21942',
  9: '#fd6925', 10: '#dd1367', 11: '#fd9d24', 12: '#bf8b2e', 13: '#3f7e44', 14: '#0a97d9', 15: '#56c02b', 16: '#00689d', 17: '#19486a',
};
const LEVELS = ['leading', 'established', 'emerging']; // rentang h-index ditetapkan di server
const EMPTY = { keywords: '', sdgGoals: [], institution: '', location: '', level: '' };
const field = 'w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-400/40';
const label = 'mb-1.5 block font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500';

function scoreTone(score) {
  if (score === null || score === undefined) return { ring: '#94a3b8', text: 'text-slate-500' };
  if (score >= 80) return { ring: '#10b981', text: 'text-emerald-600' };
  if (score >= 50) return { ring: '#6366f1', text: 'text-indigo-600' };
  return { ring: '#f59e0b', text: 'text-amber-600' };
}

/** Cincin skor kecocokan (SVG). */
function ScoreRing({ score, label: caption }) {
  const tone = scoreTone(score);
  const r = 26;
  const c = 2 * Math.PI * r;
  const pct = score === null || score === undefined ? 0 : Math.max(0, Math.min(100, score));
  return (
    <div className="relative h-16 w-16 shrink-0" title={caption}>
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={tone.ring} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: 'stroke-dashoffset .6s ease' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={`font-mono text-base font-bold tabular-nums ${tone.text}`}>{score === null || score === undefined ? '—' : `${score}%`}</span>
        <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wide text-slate-400">{caption}</span>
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
      style={off ? { backgroundColor: `${SDG_HEX[n]}1a`, boxShadow: `inset 0 0 0 1px ${SDG_HEX[n]}55`, color: SDG_HEX[n] } : { backgroundColor: SDG_HEX[n] }}
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-lg font-bold transition ${off
        ? 'hover:brightness-90'
        : `text-white ${active ? 'ring-2 ring-slate-900 ring-offset-2 ring-offset-white' : ''}`}`}>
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
  const role = Array.isArray(m.expertise) && m.expertise.length ? m.expertise.join(', ') : t('card.role_fallback');
  const parts = m.score_parts || {};
  const matchedSdgs = m.matched_sdgs || [];
  const matchedKw = m.matched_keywords || [];
  return (
    <article className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-indigo-500/10 ${m.priority ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200 hover:border-indigo-300'}`}>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent" />
      <div className="flex items-start gap-4">
        <div className="relative">
          <InitialsAvatar src={m.avatar} name={m.name} seed={String(m.orcid || m.id || m.name)} className="h-14 w-14 rounded-xl" textClassName="text-lg" />
          <span className="absolute -left-2 -top-2 flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-900 px-1.5 font-mono text-[11px] font-bold text-cyan-300 ring-2 ring-white">
            {String(rank).padStart(2, '0')}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={onProfile} className="truncate text-left text-lg font-semibold text-slate-900 hover:text-indigo-700">{m.name}</button>
            <PremiumBadge tier={m.premium_tier} />
            {m.priority && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">★ {t('premium:priority')}</span>}
          </div>
          <p className="mt-0.5 line-clamp-1 text-sm text-slate-600" title={role}>{role}</p>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate-500">
            {m.institution && <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{m.institution}</span>}
            {m.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{m.location}</span>}
            <span className="font-mono text-[12px] text-slate-400">{m.orcid}</span>
          </div>
        </div>
        <ScoreRing score={m.match_score} label={t('card.match')} />
      </div>

      {/* Rincian skor: bagian SDG + bagian kata kunci = skor total */}
      <div className="mt-4">
        <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100">
          {parts.sdg > 0 && <div className="h-full bg-gradient-to-r from-indigo-500 to-indigo-400" style={{ width: `${parts.sdg}%` }} />}
          {parts.keyword > 0 && <div className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400" style={{ width: `${parts.keyword}%` }} />}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-4 font-mono text-[11px] text-slate-500">
          {parts.sdg !== null && parts.sdg !== undefined && (
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-indigo-500" />{t('card.score_sdg', { n: parts.sdg })}</span>
          )}
          {parts.keyword !== null && parts.keyword !== undefined && (
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-cyan-400" />{t('card.score_keyword', { n: parts.keyword })}</span>
          )}
        </div>
      </div>

      {(matchedSdgs.length > 0 || matchedKw.length > 0) && (
        <ul className="mt-4 space-y-1.5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
          {matchedSdgs.length > 0 && (
            <li className="flex items-start gap-2 text-sm text-indigo-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
              {t('card.reason_sdg', { list: matchedSdgs.map((n) => `SDG ${n}`).join(', ') })}
            </li>
          )}
          {matchedKw.length > 0 && (
            <li className="flex items-start gap-2 text-sm text-indigo-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
              {t('card.reason_keyword', { list: matchedKw.join(', ') })}
            </li>
          )}
        </ul>
      )}

      {shown.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">{t('card.sdg_profile')}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {shown.map((n) => <SdgChip key={n} n={n} size="sm" />)}
            {sdgs.length > shown.length && <span className="text-xs font-medium text-slate-500">+{sdgs.length - shown.length}</span>}
          </div>
        </div>
      )}

      <dl className="mt-4 grid grid-cols-3 divide-x divide-white/10 rounded-xl bg-slate-950 text-center">
        {[['h_index', m.h_index, Award], ['publications', m.publications, BookOpen], ['collaborations', m.collaborations, Users]].map(([k, v, Icon]) => (
          <div key={k} className="flex flex-col-reverse px-2 py-3">
            <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t(`card.${k}`)}</dt>
            <dd className="flex items-center justify-center gap-1.5 font-mono text-lg font-semibold tabular-nums text-white"><Icon className="h-3.5 w-3.5 text-cyan-300" />{k === 'h_index' ? <HirschValue orcid={m.orcid} name={m.name} shown={v ?? 0}>{v ?? 0}</HirschValue> : (v ?? 0)}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <span className={`mr-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${open ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${open ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'}`} />
          {t(open ? 'card.status_open' : m.collaboration_status === 'limited' ? 'card.status_limited' : 'card.status_unknown')}
        </span>
        <button type="button" onClick={onCopy} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title={t('card.copy_link')} aria-label={t('card.copy_link')}>
          <Link2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={onMessage} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <MessageSquare className="h-4 w-4" /> {t('card.message')}
        </button>
        <button type="button" onClick={onProfile} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-600">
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
    sdgGoals: [...new Set((q.get('sdg') || '').split(',').map(Number).filter((n) => n >= 1 && n <= 17))].sort((a, b) => a - b),
    institution: q.get('inst') || '',
    location: q.get('loc') || '',
    level: LEVELS.includes(q.get('level')) ? q.get('level') : '',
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
// Server hanya memakai kata ≥ 3 huruf; samakan agar pesan "isi kriteria" tidak menyesatkan.
const usableKeywords = (s) => s.split(/[\s,;]+/).some((w) => w.trim().length >= 3);

const ResearchMatching = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation('research_matching');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const { user } = useAuth();

  const [criteria, setCriteria] = useState(() => criteriaFromSearch(location.search));
  const [showFilters, setShowFilters] = useState(() => {
    const c = criteriaFromSearch(location.search);
    return !!(c.institution || c.location || c.level);
  });
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState({ matches: [], total: 0, shown: 0, candidates: null, limit: 20 });
  const [sort, setSort] = useState('score');
  const [ranWith, setRanWith] = useState(null);
  const [stats, setStats] = useState(null);           // null = memuat, false = gagal
  const resultsRef = useRef(null);
  const formRef = useRef(null);

  const hasCriteria = usableKeywords(criteria.keywords) || criteria.sdgGoals.length > 0;

  // Ringkasan kumpulan peneliti untuk panel hero.
  useEffect(() => {
    let alive = true;
    fetch('/api/research_matching.php?action=stats', { credentials: 'same-origin' })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok || d.status !== 'success') throw new Error(); return d.data; })
      .then((d) => { if (alive) setStats(d); })
      .catch(() => { if (alive) setStats(false); });
    return () => { alive = false; };
  }, []);

  const run = useCallback(async (c) => {
    setStatus('loading');
    setErrorMsg('');
    setRanWith(c);
    const qs = criteriaToSearch(c);
    navigate({ pathname: '/research-matching', search: qs ? `?${qs}` : '' }, { replace: true });
    setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    try {
      const res = await fetch('/api/research_matching.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: c.keywords, sdgGoals: c.sdgGoals, institution: c.institution, location: c.location, level: c.level }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.status !== 'success') {
        const err = new Error(d.message || '');
        err.status = res.status;
        throw err;
      }
      const matches = Array.isArray(d.matches) ? d.matches : [];
      setResult({
        matches,
        total: Number.isFinite(d.total) ? d.total : matches.length,
        shown: matches.length,
        candidates: Number.isFinite(d.candidates) ? d.candidates : null,
        limit: d.limit || 20,
      });
      setStatus('done');
    } catch (e) {
      setResult({ matches: [], total: 0, shown: 0, candidates: null, limit: 20 });
      setErrorMsg(e.status === 422 && e.message ? e.message : '');
      setStatus('error');
    }
  }, [navigate]);

  // Tautan yang dibagikan langsung menjalankan pencarian.
  useEffect(() => {
    const c = criteriaFromSearch(location.search);
    if (usableKeywords(c.keywords) || c.sdgGoals.length) run(c);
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
    setCriteria(EMPTY); setResult({ matches: [], total: 0, shown: 0, candidates: null, limit: 20 });
    setStatus('idle'); setRanWith(null); setErrorMsg('');
    navigate('/research-matching', { replace: true });
  };

  // Tingkat keahlian kini disaring di server (sebelum dibatasi 20 teratas); di sini hanya urutan.
  const visible = useMemo(() => {
    const by = {
      score: (a, b) => (Number(!!b.priority) - Number(!!a.priority)) || ((b.match_score ?? -1) - (a.match_score ?? -1)),
      h_index: (a, b) => (b.h_index || 0) - (a.h_index || 0),
      publications: (a, b) => (b.publications || 0) - (a.publications || 0),
    };
    return [...result.matches].sort(by[sort] || by.score);
  }, [result.matches, sort]);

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
      await navigator.clipboard.writeText(`${window.location.origin}${profileUrl(m)}`);
      toast.success(t('results.link_copied'));
    } catch { /* clipboard tidak tersedia */ }
  };
  const message = (m) => {
    const target = `/dashboard/messages?to=${encodeURIComponent(m.orcid)}`;
    navigate(user ? target : `/login?next=${encodeURIComponent(target)}`);
  };

  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const sv = (k) => (stats === null ? '…' : stats === false ? '—' : fmt(stats[k]));
  const heroMetrics = [
    { label: t('stats.researchers'), value: sv('researchers'), wide: true, live: !!stats },
    { label: t('stats.open'), value: sv('open') },
    { label: t('stats.with_sdg'), value: sv('with_sdg') },
    { label: t('stats.sdgs_covered'), value: stats && stats.sdgs_covered !== null ? `${stats.sdgs_covered}/17` : sv('sdgs_covered') },
    { label: t('stats.institutions'), value: sv('institutions') },
  ];

  const steps = t('how.steps', { returnObjects: true });
  const stepIcons = [ListChecks, Target, Sparkles];
  const chip = 'rounded-full bg-white px-2.5 py-1 text-xs text-slate-700 ring-1 ring-slate-200';

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: UserSearch, text: t('hero.badge') }}
        title={t('hero.title')}
        accent={t('hero.accent')}
        subtitle={t('hero.subtitle')}
        panelTitle={t('hero.panel')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">

        {/* Panel kriteria */}
        <Panel className="p-5 sm:p-6">
          <form ref={formRef} onSubmit={submit} className="scroll-mt-24">
            <Eyebrow code="Q-01">{t('form.eyebrow')}</Eyebrow>
            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input value={criteria.keywords} onChange={(e) => setCriteria({ ...criteria, keywords: e.target.value })}
                  placeholder={t('form.keywords_placeholder')} aria-label={t('form.keywords_label')} maxLength={300}
                  className={`${field} py-3.5 pl-12`} />
              </div>
              <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-colors ${showFilters || criteria.institution || criteria.location || criteria.level ? 'bg-slate-900 text-cyan-300' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
                <SlidersHorizontal className="h-4 w-4" /> {t('form.filters')}
              </button>
              <button type="submit" disabled={status === 'loading'}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white shadow-lg shadow-indigo-500/10 transition-colors hover:bg-indigo-600 disabled:opacity-70">
                {status === 'loading'
                  ? <><img src="/assets/icon/icon/git-running.svg" alt="" aria-hidden="true" className="h-5 w-5" /> {t('form.searching')}</>
                  : <><Sparkles className="h-5 w-5" /> {t('form.submit')}</>}
              </button>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <span className={label}>{t('form.sdg_label')}</span>
                {criteria.sdgGoals.length > 0 && (
                  <button type="button" onClick={() => setCriteria({ ...criteria, sdgGoals: [] })} className="text-xs text-slate-500 hover:text-slate-900">
                    {t('form.clear')} ({criteria.sdgGoals.length})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => (
                  <SdgChip key={n} n={n} active={criteria.sdgGoals.includes(n)} onClick={() => toggleSdg(n)} />
                ))}
              </div>
            </div>

            {showFilters && (
              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 md:grid-cols-3">
                <label className="block">
                  <span className={label}>{t('form.institution_label')}</span>
                  <span className="relative block">
                    <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input className={`${field} pl-9`} value={criteria.institution} placeholder={t('form.institution_placeholder')} maxLength={160}
                      onChange={(e) => setCriteria({ ...criteria, institution: e.target.value })} />
                  </span>
                </label>
                <label className="block">
                  <span className={label}>{t('form.location_label')}</span>
                  <span className="relative block">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input className={`${field} pl-9`} value={criteria.location} placeholder={t('form.location_placeholder')} maxLength={120}
                      onChange={(e) => setCriteria({ ...criteria, location: e.target.value })} />
                  </span>
                </label>
                <label className="block">
                  <span className={label}>{t('form.expertise_label')}</span>
                  <select className={field} value={criteria.level} onChange={(e) => setCriteria({ ...criteria, level: e.target.value })}>
                    <option value="">{t('expertise.any')}</option>
                    {LEVELS.map((k) => <option key={k} value={k}>{t(`expertise.${k}`)}</option>)}
                  </select>
                </label>
              </div>
            )}
            <p className="mt-4 border-t border-slate-100 pt-3 font-mono text-[12px] leading-relaxed text-slate-500">{t('form.scoring_note')}</p>
          </form>
        </Panel>

        {/* Hasil */}
        <section ref={resultsRef} className="scroll-mt-24">
          {status === 'idle' && (
            <>
              <Eyebrow code="HOW">{t('how.eyebrow')}</Eyebrow>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {(Array.isArray(steps) ? steps : []).map((s, i) => {
                  const Icon = stepIcons[i] || Sparkles;
                  return (
                    <Panel key={s.title} className="p-6">
                      <div className="flex items-center justify-between">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-cyan-300"><Icon className="h-5 w-5" /></span>
                        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{`S-${String(i + 1).padStart(2, '0')}`}</span>
                      </div>
                      <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{s.desc}</p>
                    </Panel>
                  );
                })}
              </div>
            </>
          )}

          {status !== 'idle' && (
            <>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <Eyebrow code="RES">{t('results.eyebrow')}</Eyebrow>
                  <h2 className="text-2xl font-semibold text-slate-900">{t('results.title')}</h2>
                  <p className="mt-1 font-mono text-[13px] text-slate-500">
                    {status === 'loading' && t('form.searching')}
                    {status === 'done' && (result.total > result.shown
                      ? t('results.count_top', { shown: result.shown, total: fmt(result.total) })
                      : t('results.count', { count: result.total }))}
                    {status === 'done' && result.candidates !== null && ` · ${t('results.candidates', { n: fmt(result.candidates) })}`}
                  </p>
                  {ranWith && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {ranWith.keywords.trim() && <span className={chip}>“{ranWith.keywords.trim()}”</span>}
                      {ranWith.sdgGoals.map((n) => (
                        <span key={n} className="rounded-full px-2.5 py-1 text-xs font-semibold text-white" style={{ backgroundColor: SDG_HEX[n] }}>SDG {n}</span>
                      ))}
                      {ranWith.institution && <span className={chip}><Building2 className="mr-1 inline h-3 w-3" />{ranWith.institution}</span>}
                      {ranWith.location && <span className={chip}><MapPin className="mr-1 inline h-3 w-3" />{ranWith.location}</span>}
                      {ranWith.level && <span className={chip}>{t(`expertise.${ranWith.level}`)}</span>}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('results.sort')}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                    {['score', 'h_index', 'publications'].map((k) => <option key={k} value={k}>{t(`results.sort_${k}`)}</option>)}
                  </select>
                  <button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                    <SlidersHorizontal className="h-4 w-4" /> {t('results.refine')}
                  </button>
                  <button type="button" onClick={share} disabled={status !== 'done'}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-50">
                    <Share2 className="h-4 w-4" /> {t('results.share')}
                  </button>
                  <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-slate-500 hover:text-slate-900">
                    <RotateCcw className="h-4 w-4" /> {t('results.reset')}
                  </button>
                </div>
              </div>

              {status === 'loading' && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}</div>
              )}

              {status === 'error' && (
                <Panel className="p-8 text-center">
                  <AlertCircle className="mx-auto mb-2 h-8 w-8 text-rose-500" />
                  <p className="font-semibold text-slate-900">{errorMsg || t('results.error')}</p>
                  <button type="button" onClick={() => run(ranWith || criteria)}
                    className="mt-4 rounded-xl bg-slate-900 px-5 py-2.5 text-white transition-colors hover:bg-indigo-600">{t('results.retry')}</button>
                </Panel>
              )}

              {status === 'done' && visible.length === 0 && (
                <Panel className="p-10 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-slate-900 text-cyan-300"><UserSearch className="h-7 w-7" /></div>
                  <p className="mt-4 font-semibold text-slate-900">{t('results.empty_title')}</p>
                  <p className="mx-auto mt-1 max-w-md text-[15px] text-slate-500">{t('results.empty_hint')}</p>
                  <button type="button" onClick={() => { setShowFilters(true); formRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-600">
                    <X className="h-4 w-4" /> {t('results.loosen')}
                  </button>
                </Panel>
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
      </div>
    </main>
  );
};

export default ResearchMatching;
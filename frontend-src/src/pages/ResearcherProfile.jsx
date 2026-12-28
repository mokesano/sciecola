import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, ArrowUpRight, BookOpen, Building2, Check, ExternalLink, Heart, LayoutGrid, Link2, List, Lock,
  MapPin, MessageSquare, Share2, UserRound, Users,
} from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import HirschCurve from '../components/researchers/HirschCurve';
import { HirschValue, useHirsch } from '../components/researchers/HirschDrawer';
import Pagination from '../components/shared/Pagination';
import { usePremium } from '../hooks/usePremium';
import { PARTS as WIZDAM_PARTS } from '../components/rankings/ImpactDecomposition';
import VerifiedBadge from '../components/researchers/VerifiedBadge';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, Segmented, StackedColumns, at } from '../components/shared/Viz';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import RichText from '../components/shared/RichText';
import { usePageTitleDetail } from '../components/shared/PageTitle';
import { LookupLoader } from '../components/shared/GitLoader';
import PremiumBadge from '../components/premium/PremiumBadge';
import { usePremiumTier } from '../hooks/usePremium';
import { useTrackView } from '../hooks/useTrackActivity';
import useMediaQuery from '../hooks/useMediaQuery';
import { doiPath } from '../utils/doi';
import { isValidOrcid, isOrcidTypo } from '../utils/orcid';
import AnalysisDialog, { AnalysisBadge, useProfileAnalysis } from '../components/researchers/AnalysisDialog';

/*
 * Profil peneliti. Satu halaman untuk semua jenis ID (api/wrapper/profile_lookup.php):
 *   /orcid/{orcid}           → profil ORCID + `insight` (tren, kurva Hirsch, SDG, karya, rekan, venue)
 *   /sangiaid/{sangiaid}     → sangiaid milik peneliti ber-ORCID diarahkan ke /orcid/{orcid};
 *                              milik akun tanpa ORCID → profil akun (aktivitas komunitas);
 *                              milik penulis tanpa ORCID (per nama) → profil penulis, tampilan sama
 *                              dengan profil ORCID; digabung ke /orcid/… bila namanya cocok
 * Sangia Wizdam Score dan sangiaid tampil paling depan di hero setiap profil.
 *   /scopus, /sinta, /researcherid → lewat sangia-apis bila aktif (tanpa `insight`; dihitung dari profil)
 * sangiaid = ID peneliti Sciecola, angka acak unik 8–11 digit.
 */

// ORCID dicek pola + digit pemeriksanya sebelum profil diminta (utils/orcid.js).
const isOrcid = (v) => isValidOrcid(v);
const isSangiaId = (v) => /^[1-9]\d{7,10}$/.test(String(v ?? ''));
const ID_LABELS = { orcid: 'ORCID', scopus: 'Scopus ID', sinta: 'SINTA ID', researcherid: 'ResearcherID', sangiaid: 'Sangia ID' };
/** Label ID eksternal yang dikenali (ExternalIds::merge, kunci id_type); tipe lain memakai label ORCID-nya. */
const EXT_LABELS = { google_scholar: 'Google Scholar', loop: 'Loop' };

const SdgChip = ({ n, size = 'h-6 w-6 text-[10px]' }) => (
  <span className={`inline-flex ${size} shrink-0 items-center justify-center rounded-md font-bold text-white`}
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

const ViewToggle = ({ view, setView, t }) => (
  <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('view.label')}>
    {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
      <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
        <Icon className="h-4 w-4" /> {t(`view.${v}`)}
      </button>
    ))}
  </div>
);

const Readout = ({ items, cols = 'lg:grid-cols-7', t, fmt, fmt2 }) => (
  <div className="relative border-t border-white/10">
    <Reveal className={`mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-4 ${cols} lg:px-8`}>
      {items.map((r, i) => (
        <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
          <p className="font-mono text-[24px] font-semibold leading-none text-white">
            {(() => {
              const node = r.v === null || r.v === undefined ? '—' : r.dec ? fmt2(r.v) : <CountUp value={r.v} format={fmt} />;
              return r.wrap && r.v !== null && r.v !== undefined ? r.wrap(node) : node;
            })()}
          </p>
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
          {r.sub && <p className="mt-1 text-[11px] leading-snug text-slate-400" title={r.subTitle}>{r.sub}</p>}
        </div>
      ))}
    </Reveal>
  </div>
);

const Empty = ({ children }) => <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{children}</p>;

/** Ukuran halaman kartu karya: 10 gratis; 25–200 = fitur premium works_pagination (bila premium aktif). */
const WORK_SIZES = [10, 25, 50, 100, 150, 200];

/** Daftar karya (paling disitasi / terbaru) dengan pilihan Kartu/Daftar dan pagination (10 per halaman). */
const WorkPanel = ({ code, eyebrow, title, lead, works: allWorks, t, fmt, empty, maxC }) => {
  const [view, setView] = useState('list');
  const premium = usePremium();
  // Premium mati, fitur tidak dicentang, anggota aktif, atau admin → semua ukuran boleh dipakai.
  const unlocked = !premium.enabled || !premium.features?.works_pagination || !!premium.me || !!premium.is_admin;
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);
  const [askPremium, setAskPremium] = useState(false);
  const total = allWorks.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(page, pages);
  const offset = (current - 1) * size;
  const works = allWorks.slice(offset, offset + size);
  useEffect(() => { if (!unlocked && size > 10) setSize(10); }, [unlocked, size]);
  const href = (w) => (w.doi ? doiPath(w.doi) : null);
  const Title = ({ w, className }) => (href(w)
    ? <Link to={href(w)} className={`${className} hover:text-indigo-700`}><RichText text={w.title} /></Link>
    : <span className={className}><RichText text={w.title} /></span>);
  return (
    <Panel className="p-6 sm:p-8">
      <Eyebrow code={code}>{eyebrow}</Eyebrow>
      <h2 className="mb-1 text-xl font-semibold text-slate-900">{title}</h2>
      <p className="mb-5 text-[14px] text-slate-500">{lead}</p>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
          {total > 0 ? t('works.showing_range', { from: fmt(offset + 1), to: fmt(offset + works.length), total: fmt(total) }) : t('works.showing', { n: fmt(0) })}
        </p>
        <ViewToggle view={view} setView={setView} t={t} />
      </div>
      {works.length === 0 ? <Empty>{empty}</Empty> : view === 'grid' ? (
        <Reveal key="g" className="grid gap-3 sm:grid-cols-2">
          {works.map((w, i) => (
            <article key={`${w.doi ?? i}`} className="viz-fade flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-indigo-300 hover:shadow-md" style={at(i * 40, 450)}>
              <p className="font-mono text-[11px] text-slate-400">{[w.year, w.journal].filter(Boolean).join(' · ') || '—'}</p>
              <Title w={w} className="mt-1.5 line-clamp-3 text-[15px] font-semibold leading-snug text-slate-900" />
              <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                <div className="flex flex-wrap gap-1">{w.sdgs.length ? w.sdgs.slice(0, 4).map((n) => <SdgChip key={n} n={n} />) : <span className="text-[12px] text-slate-400">{t('works.no_sdg')}</span>}</div>
                <p className="shrink-0 text-right"><span className="font-mono text-[18px] font-semibold text-slate-900">{fmt(w.citations)}</span>
                  <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t('works.cites')}</span></p>
              </div>
            </article>
          ))}
        </Reveal>
      ) : (
        <Reveal key="l" as="ol" className="divide-y divide-slate-100">
          {works.map((w, i) => (
            <li key={`${w.doi ?? i}`} className="viz-fade grid grid-cols-[28px_1fr_auto] gap-3 py-3.5" style={at(i * 30, 400)}>
              <span className="pt-0.5 font-mono text-[12px] text-slate-400">{offset + i + 1}</span>
              <div className="min-w-0">
                <Title w={w} className="line-clamp-2 text-[15px] font-medium leading-snug text-slate-900" />
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-500">
                  {[w.year, w.journal].filter(Boolean).join(' · ')}
                  {w.sdgs.slice(0, 4).map((n) => <SdgChip key={n} n={n} size="h-5 w-5 text-[9px]" />)}
                </p>
              </div>
              <div className="w-20 text-right">
                <p className="font-mono text-[15px] font-semibold text-slate-900">{fmt(w.citations)}</p>
                <div className="mt-1 h-1 rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-cyan-500" style={{ width: `${maxC > 0 ? Math.max(2, (w.citations / maxC) * 100) : 0}%` }} />
                </div>
              </div>
            </li>
          ))}
        </Reveal>
      )}
      {total > 10 && (
        <Pagination className="mt-5" page={current} totalPages={pages} total={total} pageSize={size}
          onPageChange={setPage} onPageSizeChange={(n) => { setSize(n); setPage(1); }} pageSizes={WORK_SIZES}
          lockedSizes={unlocked ? [] : WORK_SIZES.filter((n) => n > 10)} onLockedSize={() => setAskPremium(true)} />
      )}
      {askPremium && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4" role="status">
          <p className="flex items-center gap-2 font-semibold text-amber-900"><Lock className="h-4 w-4" />{t('works.premium_title')}</p>
          <p className="mt-1 text-[14px] text-amber-800">{t('works.premium_desc')}</p>
          <div className="mt-3 flex gap-2">
            <Link to="/premium" className="rounded-lg bg-amber-500 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-amber-600">{t('works.premium_cta')}</Link>
            <button type="button" onClick={() => setAskPremium(false)} className="rounded-lg px-3 py-1.5 text-[13px] text-amber-800 hover:bg-amber-100">{t('works.premium_close')}</button>
          </div>
        </div>
      )}
    </Panel>
  );
};

/* ─── turunan data bila `insight` tidak ada (Scopus/SINTA/ResearcherID) ───────── */

const normName = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

const fallbackInsight = (p) => {
  const pubs = (p.recentPublications ?? []).map((w) => ({
    doi: w.doi ?? null, title: w.title ?? '', year: w.year || null, journal: w.journal || null,
    citations: Number(w.citations ?? 0), sdgs: Array.isArray(w.sdgs) ? w.sdgs.map(Number).filter((n) => n >= 1 && n <= 17) : [],
  }));
  const byCites = [...pubs].sort((a, b) => b.citations - a.citations);
  const me = normName(p.name);
  return {
    sangiaId: null, institution: null, standing: null,
    stats: { analyzed: pubs.length, citations: p.citations ?? null, hIndex: p.hIndex ?? null, i10: p.i10Index ?? null, cpp: null, coauthors: null, sdgShare: null, firstYear: p.firstPublication || null, lastYear: null },
    yearly: (p.publicationTrend ?? []).map((r) => ({ year: Number(r.year), publications: Number(r.count ?? 0), withSdg: 0, citations: 0 })),
    curve: byCites.map((w, i) => ({ rank: i + 1, citations: w.citations, year: w.year, title: w.title, doi: w.doi })),
    sdgs: (p.sdgFocus ?? []).map((s) => ({ sdg: Number(s.sdg), works: Number(s.count ?? 0), share: Number(s.percentage ?? 0) })),
    topCited: byCites.slice(0, 10),
    recent: [...pubs].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 10),
    coauthors: (p.collaborators ?? []).filter((c) => normName(c.name) !== me).map((c) => ({ name: c.name, orcid: c.orcid ?? null, works: Number(c.collaborations ?? 0), sangiaId: null })),
    venues: [],
    hidden: {},
    derived: true,
  };
};

/* ─── Sangia Wizdam Score (hero profil) ────────────────────────────────────── */

const pillarValue = (v) => (typeof v === 'number' ? v : typeof v?.score === 'number' ? v.score : null);
const pct = (w) => (w == null ? null : Number(w) <= 1 ? Math.round(Number(w) * 100) : Math.round(Number(w)));

const WizdamCard = ({ w, t, locale, fmt2, author = false, className = 'mt-6 max-w-xl rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5' }) => {
  const est = w.source === 'estimate';
  const parts = WIZDAM_PARTS.map((p) => {
    const value = pillarValue(w.pillars?.[p.k]);
    const weight = pct(w.weights?.[p.k]);
    return { ...p, value, weight, contrib: value != null && weight != null ? (value * weight) / 100 : 0 };
  });
  const when = w.calculatedAt ? new Date(String(w.calculatedAt).replace(' ', 'T')).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return (
    <div className={className}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-200">{t('wizdam.title')}</p>
          <p className="mt-2 font-mono text-[44px] font-semibold leading-none text-white" title={est ? t('wizdam.source_estimate') : undefined}>
            {est && <span className="mr-1 text-[28px] text-slate-400">≈</span>}{fmt2(w.composite)}<span className="ml-1 text-[16px] font-normal text-slate-500">/100</span>
          </p>
        </div>
        <p className="max-w-[16rem] text-right text-[12px] leading-snug text-slate-400">{est ? t('wizdam.source_estimate') : t('wizdam.source_api', { d: when ?? '—' })}</p>
      </div>
      {/* komposisi skor: kontribusi berbobot tiap pilar pada skala 0–100 (Recharts) */}
      <div className="mt-4">
        <ResponsiveContainer width="100%" height={12}>
          <BarChart layout="vertical" data={[Object.fromEntries(parts.map((p) => [p.k, Math.max(0, p.contrib || 0)]))]} margin={{ top: 0, right: 0, bottom: 0, left: 0 }} barCategoryGap={0}>
            <XAxis type="number" hide domain={[0, 100]} />
            <YAxis type="category" hide />
            {parts.map((p, i) => <Bar key={p.k} dataKey={p.k} stackId="w" fill={p.color} background={i === 0 ? { fill: 'rgba(255,255,255,0.10)', radius: 6 } : undefined}
              radius={i === 0 ? [6, 0, 0, 6] : i === parts.length - 1 ? [0, 6, 6, 0] : 0} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {parts.map((p) => (
          <div key={p.k} className="rounded-lg bg-white/[0.04] px-3 py-2">
            <dt className="flex items-center gap-1.5 truncate font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400"><span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: p.color }} />{t(`wizdam.parts.${p.k}`)}</dt>
            <dd className="mt-1 font-mono text-[16px] font-semibold text-white">{p.value != null ? fmt2(p.value) : '—'}{p.weight != null && <span className="ml-1 text-[10px] font-normal text-slate-500">×{p.weight}%</span>}</dd>
          </div>
        ))}
      </dl>
      {w.missing?.length > 0 && <p className="mt-3 text-[12px] text-amber-200/80">{t(author ? 'wizdam.missing_author' : 'wizdam.missing', { p: w.missing.map((k) => t(`wizdam.parts.${k}`)).join(', ') })}</p>}
    </div>
  );
};

/* ─── profil peneliti ber-ORCID / ID eksternal / penulis tanpa ORCID ───────── */

const ResearcherView = ({ profile, insight: rawInsight, sourceType, idValue, t, locale, fmt, fmt2, author = false, analysis = null }) => {
  const wide = useMediaQuery('(min-width: 1024px)');
  const navigate = useNavigate();
  const worksRef = useRef(null);
  const [trendMode, setTrendMode] = useState('total');
  const [coView, setCoView] = useState('grid');
  const [copied, setCopied] = useState(false);
  const premiumTier = usePremiumTier(profile.orcid || '');
  const hirsch = useHirsch();
  const hirschWrap = (focus, shownV) => (profile.orcid
    ? (node) => <HirschValue orcid={profile.orcid} name={profile.name} focus={focus} shown={shownV}>{node}</HirschValue>
    : null);

  const ins = useMemo(() => rawInsight ?? fallbackInsight(profile), [rawInsight, profile]);
  const st = ins.stats ?? {};
  const h = Number(st.hIndex ?? profile.hIndex ?? 0);
  const yearly = ins.yearly ?? [];
  const yearly12 = yearly.slice(-12);
  const thisYear = new Date().getFullYear();
  const years = st.firstYear && st.lastYear ? (st.firstYear === st.lastYear ? String(st.firstYear) : `${st.firstYear}–${st.lastYear}`) : (profile.yearsActive && profile.yearsActive !== 'N/A' ? profile.yearsActive : null);
  const totalWorks = Number(profile.publications ?? st.analyzed ?? 0);
  const citations = Number(profile.citations ?? st.citations ?? 0);
  const maxC = Math.max(0, ...(ins.topCited ?? []).map((w) => w.citations));
  const name = profile.name || idValue;
  const role = profile.title && profile.title !== 'Researcher' ? profile.title : null;
  const place = profile.location && profile.location !== 'Unknown' ? profile.location : null;
  const wizdam = profile.sangiaWizdamScore && typeof profile.sangiaWizdamScore.composite === 'number' ? profile.sangiaWizdamScore : null;

  const readout = [
    { k: 'wizdam', v: wizdam ? wizdam.composite : null, dec: true },
    { k: 'works', v: totalWorks },
    { k: 'citations', v: citations,
      // jumlah sitasi berasal dari sekian dokumen pengutip berbeda (citation_links)
      sub: st.citingDocuments != null ? t('stats_sub.citing', { n: fmt(st.citingDocuments) }) : null, subTitle: t('stats_sub.citing_title') },
    { k: 'hindex', v: h, wrap: hirschWrap('h', h) },
    { k: 'i10', v: st.i10 ?? profile.i10Index ?? null, wrap: hirschWrap('i10', st.i10 ?? profile.i10Index ?? null) },
    { k: 'cpp', v: st.cpp, dec: true },
    { k: 'sdgs', v: (ins.sdgs ?? []).length },
    { k: 'coauthors', v: st.coauthors ?? null },
  ];

  const externalUrl = (key) => (profile.externalIds ?? []).find((e) => e.key === key && e.url)?.url ?? null;
  const ids = [
    profile.orcid && { k: 'orcid', v: profile.orcid, href: `https://orcid.org/${profile.orcid}` },
    ins.sangiaId && { k: 'sangiaid', v: ins.sangiaId, to: `/sangiaid/${ins.sangiaId}` },
    profile.scopusId && { k: 'scopus', v: profile.scopusId, href: profile.socialLinks?.scopus || `https://www.scopus.com/authid/detail.uri?authorId=${profile.scopusId}` },
    profile.sintaId && { k: 'sinta', v: profile.sintaId, href: `https://sinta.kemdikbud.go.id/authors/profile/${profile.sintaId}` },
    profile.researcherId && { k: 'researcherid', v: profile.researcherId, href: externalUrl('researcher_id') || `https://www.webofscience.com/wos/author/record/${profile.researcherId}` },
    // ID lain dari ORCID (external-identifiers: Loop, ISNI, SciProfiles, …) atau dari /my-profile
    ...(profile.externalIds ?? [])
      .filter((e) => !['scopus', 'sinta', 'researcher_id'].includes(e.key))
      .map((e) => ({ k: `ext-${e.type}-${e.value}`, label: EXT_LABELS[e.key] ?? e.type, v: e.value, href: e.url || undefined, src: e.source })),
    sourceType !== 'orcid' && sourceType !== 'sangiaid' && !profile.orcid && { k: sourceType, v: idValue },
  ].filter(Boolean);

  const facts = [
    { k: 'institution', v: ins.institution?.name ?? profile.univ ?? null, to: ins.institution?.code ? `/institutions/${ins.institution.code}` : null },
    { k: 'department', v: profile.department || null },
    { k: 'location', v: place },
    { k: 'years', v: years },
    { k: 'analyzed', v: st.analyzed != null && totalWorks ? t('facts.analyzed_v', { a: fmt(st.analyzed), n: fmt(totalWorks) }) : null },
    { k: 'sdg_share', v: st.sdgShare != null ? `${Number(st.sdgShare).toLocaleString(locale, { maximumFractionDigits: 1 })}%` : null },
    { k: 'first_author', v: st.firstAuthorShare != null ? `${Number(st.firstAuthorShare).toLocaleString(locale, { maximumFractionDigits: 1 })}%` : null },
    { k: 'max_cited', v: st.maxCited ? fmt(st.maxCited) : null },
    { k: 'uncited', v: st.uncited != null && st.analyzed ? t('facts.uncited_v', { n: fmt(st.uncited), pct: Math.round((st.uncited / st.analyzed) * 100) }) : null },
    { k: 'standing', v: ins.standing?.of > 1 ? t('facts.standing_v', { r: fmt(ins.standing.rank), of: fmt(ins.standing.of) }) : null },
  ].filter((f) => f.v);

  const keywords = [...new Set([...(profile.researchInterests ?? []), ...(profile.topKeywords ?? []).map((k) => k.text)].map((k) => String(k).trim()).filter(Boolean))].slice(0, 18);
  const affiliations = Array.isArray(profile.affiliations) ? profile.affiliations : [];

  const share = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard tidak tersedia */ }
  };

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: identitas + Sangia Wizdam Score (kurva Hirsch ada di bagian pertama di bawah hero) ── */}
      <section className="relative overflow-hidden bg-[#06091a] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 80% 70%, rgba(34,211,238,0.14), transparent 50%), radial-gradient(ellipse at 15% 10%, rgba(139,92,246,0.16), transparent 50%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-40"
          style={{ backgroundImage: 'linear-gradient(135deg, rgba(148,163,184,0.08) 1px, transparent 1px)', backgroundSize: '28px 28px', maskImage: 'linear-gradient(90deg, transparent, black 60%)', WebkitMaskImage: 'linear-gradient(90deg, transparent, black 60%)' }} />

        <div className={`relative mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:items-center lg:px-8 lg:py-14 ${wizdam ? 'lg:grid-cols-[1fr_1.05fr]' : ''}`}>
          <div className="min-w-0">
            <nav className="mb-8 flex min-w-0 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="shrink-0 hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <Link to="/researchers" className="shrink-0 hover:text-cyan-300">{t('breadcrumb.researchers')}</Link>
              <span className="text-slate-700">/</span>
              <span className="truncate text-slate-300">{profile.orcid || idValue}</span>
            </nav>
            <div className="mb-5 flex flex-wrap items-center gap-2">
              {ins.sangiaId && (
                <span className="inline-flex items-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-400/10 px-3 py-1 font-mono text-[13px] text-cyan-100" title={t('ids.sangiaid_title')}>
                  <span className="text-[10px] uppercase tracking-[0.14em] text-cyan-300">Sangia ID</span>{ins.sangiaId}
                </span>
              )}
              {author && <span className="rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-[12px] text-amber-100" title={t('author.kicker_title')}>{t('author.kicker')}</span>}
              {profile.orcid && (
                <a href={`https://orcid.org/${profile.orcid}`} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-lime-400/30 bg-lime-400/10 py-1 pl-1 pr-3 font-mono text-[12px] text-lime-200 hover:bg-lime-400/20">
                  <span className="rounded-full bg-lime-500 px-1.5 py-0.5 text-[10px] font-bold text-white">iD</span>{profile.orcid}
                </a>
              )}
              {/* hanya peneliti terverifikasi yang diberi tanda; yang belum tidak diberi label apa pun */}
              {!ins.derived && !author && ins.verified && <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-[12px] text-sky-200">{t('hero.verified_chip')}</span>}
              {premiumTier && <PremiumBadge tier={premiumTier} size="md" />}
              {analysis?.active
                ? <AnalysisBadge an={analysis} t={t} />
                : !analysis && profile.analysisComplete === false && <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[12px] text-amber-200">{t('hero.analysis_running')}</span>}
            </div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              {name}{' '}<VerifiedBadge verified={!!ins.verified} title={t('hero.verified')} className="h-8 w-8 sm:h-9 sm:w-9" tone="text-sky-400" />
            </h1>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-slate-400">
              {role && <li className="flex items-center gap-2"><UserRound className="h-4 w-4 text-slate-500" />{role}</li>}
              {(ins.institution?.name || profile.univ) && (
                <li className="flex min-w-0 items-center gap-2"><Building2 className="h-4 w-4 shrink-0 text-slate-500" />
                  {ins.institution?.code ? <Link to={`/institutions/${ins.institution.code}`} className="truncate hover:text-white">{ins.institution.name}</Link> : <span className="truncate">{ins.institution?.name ?? profile.univ}</span>}
                </li>
              )}
              {place && <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-slate-500" />{place}</li>}
            </ul>
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-300">
              {totalWorks > 0
                ? t('hero.summary', { n: fmt(totalWorks), years: years ?? '—', c: fmt(citations), h: fmt(h), sdg: st.sdgShare != null ? Number(st.sdgShare).toLocaleString(locale, { maximumFractionDigits: 1 }) : '—' })
                : t('hero.summary_empty')}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => worksRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-cyan-500/10 hover:bg-cyan-50">
                <BookOpen className="h-4 w-4" /> {t('hero.cta_works')}
              </button>
              <button type="button" onClick={share}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />} {copied ? t('hero.copied') : t('hero.cta_share')}
              </button>
            </div>
          </div>

          {/* Hero kanan: Sangia Wizdam Score */}
          {wizdam && <WizdamCard w={wizdam} t={t} locale={locale} fmt2={fmt2} author={author}
            className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-6" />}
        </div>
        <Readout items={readout} cols="lg:grid-cols-8" t={t} fmt={fmt} fmt2={fmt2} />
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        <p className="text-[13px] text-slate-500">
          {author ? t('author.note', { v: (profile.nameVariants ?? [profile.name]).join(' · ') }) : ins.derived ? t('note.derived') : t('note.main', { a: fmt(st.analyzed ?? 0), n: fmt(totalWorks) })}
          {profile.privacyFiltered && <span className="ml-2 inline-flex items-center gap-1 text-amber-700"><Lock className="h-3.5 w-3.5" />{t('note.privacy')}</span>}
        </p>

        {/* P-00 Kurva Hirsch · sitasi per karya — Panel putih seperti bagian lain */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="P-00">{t('eyebrow.curve')}</Eyebrow>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t('curve.title')}</h2>
              <p className="mt-1 text-[14px] text-slate-500">{t('curve.lead', { h: fmt(h) })}</p>
            </div>
            <div className="flex flex-col items-end gap-2">
              {ins.curve?.length > 0 && <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('curve.count', { n: fmt(ins.curve.length), total: fmt(st.analyzed ?? ins.curve.length) })}</p>}
              {profile.orcid && hirsch && (
                <button type="button" onClick={() => hirsch.open({ orcid: profile.orcid }, { name: profile.name, focus: 'h', shown: h })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-1.5 text-[13px] font-medium text-cyan-800 hover:bg-cyan-100">
                  {t('curve.open_drawer')} <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <HirschCurve tone="light" curve={ins.curve ?? []} h={h} fmt={fmt} height={wide ? 340 : 280}
            onOpen={(c) => navigate(doiPath(c.doi))}
            labels={{
              aria: t('curve.aria', { h }), hint: t('curve.hint'), empty: t('curve.empty'),
              x_axis: t('curve.x_axis'), y_axis: t('curve.y_axis'), i10_line: t('curve.i10_line'),
              legend_core: t('curve.legend_core', { h }), legend_tail: t('curve.legend_tail'), legend_diag: t('curve.legend_diag'), legend_i10: t('curve.legend_i10'),
              cites: (n) => t('curve.cites', { n }),
            }} />
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
          {/* P-01 Produktivitas */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="P-01">{t('eyebrow.trend')}</Eyebrow>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">{t('trend.title')}</h2>
                <p className="mt-1 text-[14px] text-slate-500">{t('trend.lead')}</p>
              </div>
              <Segmented label={t('trend.mode_label')} value={trendMode} onChange={setTrendMode}
                options={[{ value: 'total', label: t('trend.total') }, { value: 'pct', label: t('trend.pct') }]} />
            </div>
            {yearly12.length === 0 ? <Empty>{t('trend.empty')}</Empty> : (
              <StackedColumns mode={trendMode} height={240} colors={{ a: '#8b5cf6', track: '#e2e8f0' }} hatchLabel={t('trend.partial')}
                cols={yearly12.map((r) => ({ key: r.year, label: yearly12.length > 10 ? `'${String(r.year).slice(2)}` : String(r.year), a: r.withSdg, b: Math.max(0, r.publications - r.withSdg), partial: r.year === thisYear, row: r }))}
                renderTip={(c) => (
                  <>
                    <p className="font-mono text-[12px] text-slate-400">{c.row.year}</p>
                    <p className="mt-1"><span className="font-semibold text-white">{fmt(c.row.publications)}</span> {t('trend.tip_works')}</p>
                    <p><span className="font-semibold text-violet-300">{fmt(c.row.withSdg)}</span> {t('trend.tip_sdg')}</p>
                    {!ins.derived && <p><span className="font-semibold text-amber-300">{fmt(c.row.citations)}</span> {t('trend.tip_cites')}</p>}
                  </>
                )} />
            )}
          </Panel>

          {/* P-02 SDG */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="P-02">{t('eyebrow.sdg')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('sdg.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('sdg.lead', { n: fmt(st.analyzed ?? 0) })}</p>
            {(ins.sdgs ?? []).length === 0 ? <Empty>{t('sdg.empty')}</Empty> : (
              <Lollipop max={ins.derived ? 100 : (st.analyzed || undefined)}
                rows={ins.sdgs.slice(0, 10).map((x) => ({
                  key: x.sdg, value: ins.derived ? x.share : x.works, color: SDG_COLORS[x.sdg],
                  display: ins.derived ? `${x.share}%` : `${fmt(x.works)} · ${Number(x.share).toLocaleString(locale, { maximumFractionDigits: 1 })}%`,
                  label: <span className="block truncate">SDG {x.sdg} <span className="font-normal text-slate-500">· {t(`sdg_names.${x.sdg}`)}</span></span>,
                }))} />
            )}
          </Panel>
        </div>

        {/* P-03 / P-04 Karya */}
        <div ref={worksRef} className="scroll-mt-24" />
        {ins.hidden?.publications ? (
          <Panel className="p-6 sm:p-8"><Empty><Lock className="mx-auto mb-2 h-5 w-5" />{t('works.hidden')}</Empty></Panel>
        ) : (
          <div className="grid items-start gap-8 xl:grid-cols-2">
            <WorkPanel code="P-03" eyebrow={t('eyebrow.top')} title={t('works.top_title')} lead={t('works.top_lead')}
              works={ins.topCited ?? []} t={t} fmt={fmt} empty={t('works.empty')} maxC={maxC} />
            <WorkPanel code="P-04" eyebrow={t('eyebrow.recent')} title={t('works.recent_title')} lead={t('works.recent_lead')}
              works={ins.recent ?? []} t={t} fmt={fmt} empty={t('works.empty')} maxC={maxC} />
          </div>
        )}

        <div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
          {/* P-05 Rekan penulis */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="P-05">{t('eyebrow.coauthors')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('coauthors.title')}</h2>
            <p className="mb-5 text-[14px] text-slate-500">{t('coauthors.lead')}</p>
            {ins.hidden?.collaborations ? <Empty><Lock className="mx-auto mb-2 h-5 w-5" />{t('coauthors.hidden')}</Empty> : (
              <>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
                    {t('coauthors.showing', { n: fmt((ins.coauthors ?? []).length), total: fmt(st.coauthors ?? (ins.coauthors ?? []).length) })}
                  </p>
                  <ViewToggle view={coView} setView={setCoView} t={t} />
                </div>
                {(ins.coauthors ?? []).length === 0 ? <Empty>{t('coauthors.empty')}</Empty> : coView === 'grid' ? (
                  <Reveal key="cg" className="grid gap-3 sm:grid-cols-2">
                    {ins.coauthors.map((c, i) => {
                      const to = c.orcid ? `/orcid/${c.orcid}` : c.sangiaId ? `/sangiaid/${c.sangiaId}` : null;
                      return (
                        <article key={`${c.orcid ?? c.name}`} className="viz-fade flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5" style={at(i * 35, 420)}>
                          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 font-mono text-[12px] font-bold text-white">
                            {c.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            {to ? <Link to={to} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{c.name}</Link> : <p className="truncate font-semibold text-slate-900">{c.name}</p>}
                            <p className="truncate font-mono text-[11px] text-slate-400">{c.orcid ?? (c.sangiaId ? `SID ${c.sangiaId}` : t('coauthors.no_orcid'))}</p>
                          </div>
                          <p className="shrink-0 text-right"><span className="font-mono text-[16px] font-semibold text-slate-900">{fmt(c.works)}</span>
                            <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t('coauthors.joint')}</span></p>
                        </article>
                      );
                    })}
                  </Reveal>
                ) : (
                  <Reveal key="cl" as="ol" className="divide-y divide-slate-100">
                    {ins.coauthors.map((c, i) => (
                      <li key={`${c.orcid ?? c.name}`} className="viz-fade grid grid-cols-[28px_1fr_auto] items-center gap-3 py-3" style={at(i * 30, 400)}>
                        <span className="font-mono text-[12px] text-slate-400">{i + 1}</span>
                        <div className="min-w-0">
                          {c.orcid || c.sangiaId ? <Link to={c.orcid ? `/orcid/${c.orcid}` : `/sangiaid/${c.sangiaId}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{c.name}</Link> : <p className="truncate font-semibold text-slate-900">{c.name}</p>}
                          <p className="truncate font-mono text-[11px] text-slate-400">{c.orcid ?? (c.sangiaId ? `SID ${c.sangiaId}` : t('coauthors.no_orcid'))}</p>
                        </div>
                        <p className="font-mono text-[13px] text-slate-600"><span className="font-semibold text-slate-900">{fmt(c.works)}</span> {t('coauthors.joint').toLowerCase()}</p>
                      </li>
                    ))}
                  </Reveal>
                )}
              </>
            )}
          </Panel>

          {/* P-06 Venue */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="P-06">{t('eyebrow.venues')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('venues.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('venues.lead', { n: fmt(st.venues ?? (ins.venues ?? []).length) })}</p>
            {(ins.venues ?? []).length === 0 ? <Empty>{ins.hidden?.publications ? t('works.hidden') : t('venues.empty')}</Empty> : (
              <Lollipop color="#6366f1"
                rows={ins.venues.map((v) => ({
                  key: v.title, value: v.works, display: fmt(v.works),
                  label: v.issn ? <Link to={`/journals/${v.issn}`} className="block truncate hover:text-indigo-700">{v.title}</Link> : <span className="block truncate">{v.title}</span>,
                  sub: [v.issn ? `ISSN ${v.issn}` : null, t('venues.meta', { w: fmt(v.works), c: fmt(v.citations) })].filter(Boolean).join(' · '),
                }))} />
            )}
          </Panel>
        </div>

        {/* P-07 Identitas */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="P-07">{t('eyebrow.identity')}</Eyebrow>
          <h2 className="mb-6 text-xl font-semibold text-slate-900">{t('identity.title')}</h2>
          <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
            <div>
              <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('identity.ids')}</p>
              <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {ids.map((r) => (
                  <div key={r.k} className="grid grid-cols-[130px_1fr] gap-3 px-4 py-2.5 text-[14px]">
                    <dt className="truncate text-slate-500" title={r.src === 'sciecola' ? t('ids.from_owner') : undefined}>{r.label ?? t(`ids.${r.k}`, { defaultValue: ID_LABELS[r.k] ?? r.k })}</dt>
                    <dd className="min-w-0 truncate font-mono text-slate-900">
                      {r.href ? <a href={r.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-indigo-700">{r.v}<ExternalLink className="h-3 w-3" /></a>
                        : r.to ? <Link to={r.to} className="hover:text-indigo-700">{r.v}</Link> : r.v}
                    </dd>
                  </div>
                ))}
              </dl>
              {facts.length > 0 && (
                <>
                  <p className="mb-3 mt-8 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('identity.facts')}</p>
                  <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {facts.map((f) => (
                      <div key={f.k} className="grid grid-cols-[170px_1fr] gap-3 px-4 py-2.5 text-[14px]">
                        <dt className="text-slate-500">{t(`facts.${f.k}`)}</dt>
                        <dd className="min-w-0 text-slate-900">{f.to ? <Link to={f.to} className="hover:text-indigo-700">{f.v}</Link> : f.v}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </div>
            <div className="min-w-0 space-y-8">
              {profile.bio && (
                <div>
                  <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('identity.bio')}</p>
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{profile.bio}</p>
                </div>
              )}
              {keywords.length > 0 && (
                <div>
                  <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('identity.keywords')}</p>
                  <div className="flex flex-wrap gap-2">{keywords.map((k) => <span key={k} className="rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700">{k}</span>)}</div>
                </div>
              )}
              {affiliations.length > 0 && (
                <div>
                  <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">
                    {t(profile.affiliationSource === 'article' ? 'identity.affiliations_article' : 'identity.affiliations')}
                  </p>
                  <ul className="space-y-2">
                    {affiliations.map((a, i) => (
                      <li key={`${a.name}-${i}`} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3">
                        <div className="min-w-0">
                          {a.code
                            ? <Link to={`/institutions/${a.code}`} className="font-medium text-slate-900 hover:text-emerald-700">{a.name}</Link>
                            : <p className="font-medium text-slate-900">{a.name}</p>}
                          <p className="text-[13px] text-slate-500">
                            {(profile.affiliationSource === 'article' ? [a.city, a.country] : [a.role, a.department]).filter(Boolean).join(' · ') || '—'}
                          </p>
                        </div>
                        {a.is_current && <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700">{t('identity.current')}</span>}
                        {a.rorId && (
                          <a href={a.rorId} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] text-slate-600 hover:bg-slate-200">ROR</a>
                        )}
                      </li>
                    ))}
                  </ul>
                  {profile.affiliationSource === 'article' && profile.affiliationDoi && (
                    <p className="mt-2 text-[12px] text-slate-500">
                      {t('identity.affiliation_from', { year: profile.affiliationYear ?? '—' })}{' '}
                      <Link to={`/doi/${profile.affiliationDoi}`} className="font-mono text-slate-600 underline-offset-2 hover:underline">{profile.affiliationDoi}</Link>
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </Panel>
      </div>
    </main>
  );
};

/* ─── profil akun tanpa ORCID (/sangiaid/…) ────────────────────────────────── */

/** Kiriman & komentar per bulan, 12 bulan (Recharts BarChart bertumpuk). */
const ActivityStrip = ({ activity, t, locale }) => {
  const [hover, setHover] = useState(null);
  const label = (k) => new Date(`${k}-01T00:00:00`).toLocaleDateString(locale, { month: 'short' });
  const hv = hover != null ? activity[hover] : null;
  const data = activity.map((m) => ({ ...m, tick: label(m.month) }));
  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 44, right: 0, left: 0, bottom: 0 }} barCategoryGap="20%"
          onMouseMove={(st) => setHover(st?.activeTooltipIndex != null ? Number(st.activeTooltipIndex) : null)}>
          <XAxis dataKey="tick" tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.1)' }} interval={0}
            tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'ui-monospace, monospace' }} />
          <YAxis hide allowDecimals={false} />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} content={() => null} />
          <Bar dataKey="posts" stackId="a" fill="#a78bfa" />
          <Bar dataKey="comments" stackId="a" fill="rgba(52,211,153,0.8)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute left-2 top-1 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-2 backdrop-blur">
        {hv ? (
          <p className="font-mono text-[12px] text-slate-200">{new Date(`${hv.month}-01T00:00:00`).toLocaleDateString(locale, { month: 'long', year: 'numeric' })} · {t('account.strip_readout', { p: hv.posts, c: hv.comments })}</p>
        ) : <p className="font-mono text-[11px] text-slate-400">{t('account.strip_hint')}</p>}
      </div>
      <div className="mt-3 flex gap-4 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-violet-400" />{t('account.legend_posts')}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400" />{t('account.legend_comments')}</span>
      </div>
    </div>
  );
};

const AccountView = ({ profile: p, t, locale, fmt }) => {
  const c = p.community ?? {};
  const joined = p.memberSince ? new Date(`${p.memberSince}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const active = (p.activity ?? []).filter((m) => m.posts + m.comments > 0).length;
  const readout = [
    { k: 'posts', v: c.posts }, { k: 'comments', v: c.comments }, { k: 'likes', v: c.likesReceived },
    { k: 'replies', v: c.commentsReceived }, { k: 'votes', v: c.curationVotes }, { k: 'active_months', v: active },
  ];
  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <section className="relative overflow-hidden bg-[#070b12] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 78% 60%, rgba(16,185,129,0.12), transparent 50%), radial-gradient(ellipse at 15% 0%, rgba(139,92,246,0.14), transparent 50%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
            <nav className="mb-8 flex min-w-0 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="shrink-0 hover:text-emerald-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <Link to="/researchers" className="shrink-0 hover:text-emerald-300">{t('breadcrumb.researchers')}</Link>
              <span className="text-slate-700">/</span>
              <span className="truncate text-slate-300">{p.sangiaId}</span>
            </nav>
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[13px] font-medium text-emerald-200">{t('account.kicker')}</span>
              <span className="rounded-full border border-white/15 px-3 py-1 font-mono text-[12px] text-slate-300" title={t('ids.sangiaid_title')}>Sangia ID {p.sangiaId}</span>
            </div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{p.name}</h1>
            {joined && <p className="mt-4 text-[14px] text-slate-400">{t('account.joined', { d: joined })}</p>}
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-300">{t('account.summary')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              {p.isOwner ? (
                <Link to="/dashboard/settings" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-emerald-50">
                  <Link2 className="h-4 w-4" /> {t('account.cta_link')}
                </Link>
              ) : (
                <Link to="/feeds" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-emerald-50">
                  <MessageSquare className="h-4 w-4" /> {t('account.cta_feeds')}
                </Link>
              )}
              <Link to="/researchers" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                <Users className="h-4 w-4" /> {t('account.cta_directory')}
              </Link>
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
            <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('account.strip_title')}</p>
            <ActivityStrip activity={p.activity ?? []} t={t} locale={locale} />
          </div>
        </div>
        <Readout items={readout} cols="lg:grid-cols-6" t={(k) => t(k.replace(/^stats\./, 'account.'))} fmt={fmt} fmt2={fmt} />
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        <div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-01">{t('account.eyebrow_posts')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('account.posts_title')}</h2>
            <p className="mb-5 text-[14px] text-slate-500">{t('account.posts_lead')}</p>
            {(p.recentPosts ?? []).length === 0 ? <Empty>{p.postsHidden ? <><Lock className="mx-auto mb-2 h-5 w-5" />{t('account.posts_hidden')}</> : t('account.posts_empty')}</Empty> : (
              <Reveal as="ul" className="divide-y divide-slate-100">
                {p.recentPosts.map((x, i) => (
                  <li key={x.id} className="viz-fade py-4" style={at(i * 40, 420)}>
                    <p className="font-mono text-[11px] text-slate-400">{new Date(x.date.replace(' ', 'T')).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    {x.title && <p className="mt-1 font-semibold text-slate-900"><RichText text={x.title} /></p>}
                    {x.excerpt && <p className="mt-1 line-clamp-2 text-[14px] text-slate-600">{x.excerpt}</p>}
                    <p className="mt-2 flex gap-4 font-mono text-[12px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><Heart className="h-3.5 w-3.5" />{fmt(x.likes)}</span>
                      <span className="inline-flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" />{fmt(x.comments)}</span>
                    </p>
                  </li>
                ))}
              </Reveal>
            )}
          </Panel>
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="A-02">{t('account.eyebrow_about')}</Eyebrow>
            <h2 className="mb-4 text-xl font-semibold text-slate-900">{t('account.about_title')}</h2>
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {[
                { k: 'sangiaid', v: p.sangiaId, mono: true },
                { k: 'orcid', v: t('account.no_orcid') },
                { k: 'joined', v: joined ?? '—' },
              ].map((r) => (
                <div key={r.k} className="grid grid-cols-[120px_1fr] gap-3 px-4 py-2.5 text-[14px]">
                  <dt className="text-slate-500">{t(`ids.${r.k}`, { defaultValue: r.k })}</dt>
                  <dd className={`min-w-0 text-slate-900 ${r.mono ? 'font-mono' : ''}`}>{r.v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-[14px] leading-relaxed text-slate-600">{t('account.about_text')}</p>
          </Panel>
        </div>
      </div>
    </main>
  );
};

/* ─── halaman ────────────────────────────────────────────────────────────── */

const ResearcherProfile = ({ sourceType = 'orcid' }) => {
  const params = useParams();
  const navigate = useNavigate();
  // ref: identitas fungsi navigate bisa berubah; jangan sampai memicu muat ulang profil
  const navRef = useRef(navigate);
  navRef.current = navigate;
  const idValue = params.orcidCode ?? params.sangiaId ?? params.id ?? '';
  const { t, i18n } = useTranslation('researcher');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null); // { kind, message }
  usePageTitleDetail(data?.profile?.name);
  const [startedAt, setStartedAt] = useState(() => Date.now());

  const trackId = data?.kind === 'account' ? data.profile.sangiaId : (data?.profile?.orcid || (data ? idValue : ''));
  useTrackView('researcher', trackId, data?.profile?.name);

  const fetchProfile = useCallback(async () => {
    setStartedAt(Date.now()); setLoading(true); setError(null); setData(null);
    if (sourceType === 'orcid' && isOrcidTypo(idValue)) {
      setError({ kind: 'orcid_typo' }); setLoading(false); return;
    }
    if ((sourceType === 'orcid' && !isOrcid(idValue)) || (sourceType === 'sangiaid' && !isSangiaId(idValue))) {
      setError({ kind: 'invalid' }); setLoading(false); return;
    }
    try {
      const res = await fetch(`/api/profile_lookup.php?type=${encodeURIComponent(sourceType)}&id=${encodeURIComponent(idValue)}`);
      // Baca sebagai teks dulu: halaman HTML (mis. error server) tidak boleh memunculkan pesan JSON.parse.
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch { throw new Error(`HTTP ${res.status}`); }
      if (json.status === 'redirect' && json.orcid) { navRef.current(`/orcid/${json.orcid}`, { replace: true }); return; }
      if (json.status === 'success' && json.profile) setData(json);
      else if (json.status === 'unsupported') setError({ kind: 'unsupported', message: json.message });
      else if (json.status === 'not_found' || res.status === 404) setError({ kind: 'not_found', message: json.message });
      else if (json.code === 'PROFILE_PRIVATE') setError({ kind: 'private' });
      else if (json.code === 'PROFILE_LOGIN_REQUIRED') setError({ kind: 'login' });
      else if (res.status === 400) setError({ kind: 'invalid', message: json.message });
      else setError({ kind: 'failed', message: json.message });
    } catch (err) {
      setError({ kind: 'failed', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [sourceType, idValue]);
  useEffect(() => { fetchProfile(); }, [fetchProfile]);

  // Muat ulang tanpa layar pemuatan setelah analisis latar selesai.
  const refreshQuiet = useCallback(async () => {
    try {
      const res = await fetch(`/api/profile_lookup.php?type=${encodeURIComponent(sourceType)}&id=${encodeURIComponent(idValue)}`);
      const json = await res.json();
      if (json.status === 'success' && json.profile) setData(json);
    } catch { /* tampilan lama tetap dipakai */ }
  }, [sourceType, idValue]);
  const analysisOrcid = data && data.kind !== 'account' && data.kind !== 'author' ? (data.profile?.orcid || (sourceType === 'orcid' ? idValue : '')) : '';
  const analysis = useProfileAnalysis(analysisOrcid, analysisOrcid ? data?.analysis ?? null : null, refreshQuiet);

  if (loading) return <LookupLoader kind={sourceType} id={idValue} startedAt={startedAt} />;

  if (error || !data) {
    const kind = error?.kind ?? 'failed';
    return (
      <main className="w-full bg-slate-50/50 pb-16">
        <section className="bg-[#06091a] pt-[60px] text-white">
          <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
            {kind === 'private' || kind === 'login' ? <Lock className="mx-auto mb-6 h-12 w-12 text-slate-600" /> : <UserRound className="mx-auto mb-6 h-12 w-12 text-slate-600" />}
            <h1 className="text-3xl font-semibold">{t(`error.${kind}.title`)}</h1>
            <p className="mx-auto mt-4 max-w-xl text-[17px] text-slate-400">{t(`error.${kind}.message`, { id: idValue, type: ID_LABELS[sourceType] ?? 'ID' })}</p>
            {error?.message && kind !== 'not_found' && <p className="mx-auto mt-3 max-w-xl font-mono text-[13px] text-slate-500">{error.message}</p>}
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {kind === 'failed' && <button type="button" onClick={fetchProfile} className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-cyan-50">{t('error.retry')}</button>}
              {kind === 'login' && <Link to="/login" className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-cyan-50">{t('error.login')}</Link>}
              <Link to="/researchers" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                <ArrowLeft className="h-4 w-4" /> {t('error.back')}
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (data.kind === 'account') return <AccountView profile={data.profile} t={t} locale={locale} fmt={fmt} />;
  if (data.kind === 'author') {
    return <ResearcherView profile={data.profile} insight={data.insight ?? null} sourceType={sourceType} idValue={idValue} t={t} locale={locale} fmt={fmt} fmt2={fmt2} author />;
  }
  return (
    <>
      <ResearcherView profile={data.profile} insight={data.insight ?? null} sourceType={sourceType} idValue={idValue} t={t} locale={locale} fmt={fmt} fmt2={fmt2} analysis={analysis} />
      <AnalysisDialog an={analysis} t={t} locale={locale} />
    </>
  );
};

export default ResearcherProfile;
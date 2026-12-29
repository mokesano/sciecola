import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, ArrowUpRight, BookOpen, Building2, Database, ExternalLink, FileText, Globe2, Info, LayoutGrid, List, Quote,
} from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import SdgRing from '../components/journals/SdgRing';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, Segmented, StackedColumns, at } from '../components/shared/Viz';
import useMediaQuery from '../hooks/useMediaQuery';
import { useTrackView } from '../hooks/useTrackActivity';
import { doiPath } from '../utils/doi';
import { countryName } from '../utils/countryName';
import RichText from '../components/shared/RichText';
import SubjectQuartiles, { QUARTILE_TONE } from '../components/shared/SubjectQuartiles';
import { usePageTitleDetail } from '../components/shared/PageTitle';

/*
 * Profil jurnal (/journals/:issn). Data dari api/wrapper/journal_profile.php?issn=…
 *
 *  - Metrik Scopus (CiteScore, kuartil, SJR, SNIP, cakupan, bidang) hanya bila sources.scopus.
 *  - Angka lain dihitung dari artikel jurnal yang tersimpan di Sciecola: artikel, sitasi,
 *    sitasi/artikel, h-index, penulis, tren per tahun, SDG, artikel & penulis teratas.
 *  - Field yang tidak diketahui bernilai null dan ditampilkan "—" atau disembunyikan.
 */

const extractISSNFromId = (journalId) => {
  if (!journalId) return null;
  // Digit pemeriksa ISSN boleh "X" (mis. 1758-678X).
  if (/^\d{4}-\d{3}[\dXx]$/.test(journalId)) return journalId.toUpperCase();
  if (/^\d{7}[\dXx]$/.test(journalId)) return (journalId.slice(0, 4) + '-' + journalId.slice(4)).toUpperCase();
  return null;
};

const SdgChip = ({ n }) => (
  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white"
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

const AuthorLine = ({ authors }) => (
  <>
    {authors.slice(0, 3).map((a, k) => (
      <React.Fragment key={`${a.name}-${k}`}>
        {k > 0 && ', '}
        {a.orcid ? <Link to={`/orcid/${a.orcid}`} className="hover:text-indigo-700">{a.name}</Link> : a.name}
      </React.Fragment>
    ))}
    {authors.length > 3 && ' et al.'}
  </>
);

/* ─── halaman ────────────────────────────────────────────────────────────── */

const JournalProfile = () => {
  const { t, i18n } = useTranslation('journal_profile');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const { journalId } = useParams();
  const wide = useMediaQuery('(min-width: 1024px)');
  const sdgRef = useRef(null);
  const articlesRef = useRef(null);

  const [journal, setJournal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null); // 'invalid' | 'not_found' | 'failed'
  usePageTitleDetail(journal?.name);
  const [trendMode, setTrendMode] = useState('total');
  const [trendRange, setTrendRange] = useState('recent');
  const [view, setView] = useState('list');
  const [focusSdg, setFocusSdg] = useState(0);
  useTrackView('journal', journal?.issn || '', journal?.name);

  const fetchProfile = useCallback(async () => {
    const issn = extractISSNFromId(journalId);
    setLoading(true); setError(null);
    if (!issn) { setError('invalid'); setLoading(false); return; }
    try {
      const res = await fetch(`/api/journal_profile.php?issn=${encodeURIComponent(issn)}`);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status === 'success') setJournal(data);
      else setError(res.status === 404 || res.status === 400 ? 'not_found' : 'failed');
    } catch (err) {
      console.error('[JournalProfile] fetch failed:', err);
      setError('failed');
    } finally {
      setLoading(false);
    }
  }, [journalId]);

  useEffect(() => { fetchProfile(); }, [fetchProfile]);

  const j = journal ?? {};
  const sdgs = useMemo(() => (Array.isArray(j.sdgDistribution) ? j.sdgDistribution : []), [j.sdgDistribution]);
  const topArticles = Array.isArray(j.topArticles) ? j.topArticles : [];
  const topAuthors = Array.isArray(j.topAuthors) ? j.topAuthors : [];

  // Tahun tanpa artikel diisi 0 agar jarak waktu tampil apa adanya.
  const trendAll = useMemo(() => {
    const rows = Array.isArray(j.publicationTrend) ? j.publicationTrend : [];
    if (rows.length === 0) return [];
    const by = new Map(rows.map((r) => [Number(r.year), r]));
    const ys = rows.map((r) => Number(r.year));
    const out = [];
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      const r = by.get(y) ?? { articles: 0, withSdg: 0, citations: 0 };
      out.push({ year: y, articles: r.articles ?? 0, withSdg: r.withSdg ?? 0, citations: r.citations ?? 0 });
    }
    return out;
  }, [j.publicationTrend]);
  const trend = trendRange === 'recent' ? trendAll.slice(-12) : trendAll;
  const thisYear = new Date().getFullYear();

  const shownArticles = focusSdg ? topArticles.filter((a) => (a.sdgs ?? []).includes(focusSdg)) : topArticles;

  const selectSdg = (n) => { setFocusSdg((cur) => (cur === n ? 0 : n)); articlesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  if (loading) {
    return (
      <main className="w-full bg-slate-50/50">
        <section className="bg-[#04101a] pt-[60px]">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-24 text-slate-400 sm:px-6 lg:px-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-teal-400 border-t-transparent" /> {t('loading')}
          </div>
        </section>
      </main>
    );
  }

  if (error || !journal) {
    return (
      <main className="w-full bg-slate-50/50 pb-16">
        <section className="bg-[#04101a] pt-[60px] text-white">
          <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
            <BookOpen className="mx-auto mb-6 h-12 w-12 text-slate-600" />
            <h1 className="text-3xl font-semibold">{t(`error.${error ?? 'failed'}.title`)}</h1>
            <p className="mx-auto mt-4 max-w-xl text-[17px] text-slate-400">{t(`error.${error ?? 'failed'}.message`, { id: journalId })}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {error === 'failed' && (
                <button type="button" onClick={fetchProfile} className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-teal-50">{t('error.retry')}</button>
              )}
              <Link to="/journals" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                <ArrowLeft className="h-4 w-4" /> {t('error.back')}
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const scopus = !!j.sources?.scopus;
  const years = j.firstYear && j.lastYear ? (j.firstYear === j.lastYear ? String(j.firstYear) : `${j.firstYear}–${j.lastYear}`) : null;
  const readout = [
    { k: 'articles', v: j.totalArticles },
    { k: 'citations', v: j.totalCitations },
    { k: 'cpa', v: j.citationsPerArticle, dec: true },
    { k: 'hindex', v: j.hIndex },
    { k: 'authors', v: j.totalAuthors },
    { k: 'years', v: years, text: true },
  ];
  const scopusTiles = [
    { k: 'citescore', v: fmt2(j.citescore), sub: j.citeScoreYear },
    // Kuartil Scopus ditetapkan per subjek; ubin ini menampilkan kuartil terbaik + subjeknya.
    { k: 'quartile', v: j.quartile ?? '—', sub: [j.quartileSubject, j.quartileYear].filter(Boolean).join(' · ') || null },
    { k: 'sjr', v: j.sjr != null ? Number(j.sjr).toLocaleString(locale, { maximumFractionDigits: 3 }) : '—' },
    { k: 'snip', v: j.snip != null ? Number(j.snip).toLocaleString(locale, { maximumFractionDigits: 3 }) : '—' },
    { k: 'coverage', v: j.coverageStart ? `${j.coverageStart}–${j.coverageEnd ?? t('scopus.now')}` : '—' },
    { k: 'open_access', v: j.openAccess == null ? '—' : t(j.openAccess ? 'scopus.yes' : 'scopus.no') },
  ];
  const info = [
    { k: 'pissn', v: j.pissn, mono: true },
    { k: 'eissn', v: j.eissn, mono: true },
    { k: 'publisher', v: j.publisher },
    { k: 'country', v: j.country },
    { k: 'type', v: j.publicationType },
    { k: 'scopus_id', v: j.scopusId, mono: true },
    { k: 'sinta', v: j.sintaGrade },
    { k: 'sources', v: [scopus && 'Scopus', j.sources?.local && 'Sciecola'].filter(Boolean).join(' + ') || null },
  ];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: identitas jurnal + cincin SDG ── */}
      <section className="relative overflow-hidden bg-[#04101a] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 78% 45%, rgba(45,212,191,0.13), transparent 50%), radial-gradient(ellipse at 10% 100%, rgba(14,165,233,0.12), transparent 55%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-40"
          style={{ backgroundImage: 'repeating-linear-gradient(0deg, rgba(148,163,184,0.07) 0 1px, transparent 1px 34px)', maskImage: 'linear-gradient(90deg, black 0%, transparent 65%)', WebkitMaskImage: 'linear-gradient(90deg, black 0%, transparent 65%)' }} />

        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
            <nav className="mb-8 flex min-w-0 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="shrink-0 hover:text-teal-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <Link to="/journals" className="shrink-0 hover:text-teal-300">{t('breadcrumb.journals')}</Link>
              <span className="text-slate-700">/</span>
              <span className="truncate text-slate-300">{j.issn}</span>
            </nav>

            <div className="mb-5 flex flex-wrap items-center gap-2">
              {j.quartile && (
                <span title={j.quartileSubject ? t('subjects.best_in', { name: j.quartileSubject }) : undefined}
                  className={`rounded-md bg-gradient-to-br px-2.5 py-1 font-mono text-[12px] font-bold text-white ${QUARTILE_TONE[j.quartile] ?? 'from-slate-500 to-slate-700'}`}>
                  {j.quartile}{j.quartileYear ? ` · ${j.quartileYear}` : ''}
                </span>
              )}
              {(j.indexing ?? []).map((ix) => (
                <span key={ix} className="rounded-full border border-teal-400/30 bg-teal-400/10 px-3 py-1 text-[13px] font-medium text-teal-200">{t('hero.indexed', { name: ix })}</span>
              ))}
              {j.sintaGrade && <span className="rounded-full border border-white/15 px-3 py-1 text-[13px] text-slate-300">SINTA {j.sintaGrade}</span>}
              {j.openAccess && <span className="rounded-full border border-white/15 px-3 py-1 text-[13px] text-slate-300">{t('hero.open_access')}</span>}
            </div>

            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{j.name}</h1>

            <div className="mt-5 flex flex-wrap gap-2 font-mono text-[13px]">
              {j.pissn && <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300 ring-1 ring-white/10"><span className="text-slate-500">ISSN </span>{j.pissn}</span>}
              {j.eissn && <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300 ring-1 ring-white/10"><span className="text-slate-500">e-ISSN </span>{j.eissn}</span>}
            </div>

            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-300">
              {j.totalArticles > 0
                ? t('hero.summary', { n: fmt(j.totalArticles), years: years ?? '—', sdgs: fmt(j.sdgsCovered) })
                : t('hero.summary_empty')}
            </p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-slate-400">
              {j.publisher && <li className="flex items-center gap-2"><Building2 className="h-4 w-4 text-slate-500" />{j.publisher}</li>}
              {j.country && <li className="flex items-center gap-2"><Globe2 className="h-4 w-4 text-slate-500" />{countryName(j.country)}</li>}
              {j.subject && <li className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-slate-500" />{j.subject}</li>}
            </ul>

            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => articlesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-teal-500/10 transition-colors hover:bg-teal-50">
                <FileText className="h-5 w-5" /> {t('hero.cta_articles')}
              </button>
              {j.issn && (
                <a href={`https://portal.issn.org/resource/ISSN/${j.issn}`} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">
                  {t('hero.cta_issn')} <ExternalLink className="h-4 w-4" />
                </a>
              )}
              {j.scopusId && (
                <a href={`https://www.scopus.com/sourceid/${encodeURIComponent(j.scopusId)}`} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-3 font-semibold text-teal-200 hover:text-white">
                  Scopus <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </div>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[440px]">
            {sdgs.length > 0 ? (
              <SdgRing items={sdgs} totalArticles={j.totalArticles ?? 0} mappedArticles={j.articlesWithSdg ?? 0} onSelect={selectSdg}
                className="h-full w-full"
                labels={{
                  aria: t('ring.aria'),
                  articles: t('ring.articles'),
                  center_kicker: t('ring.center_kicker'),
                  mapped: (pct) => t('ring.mapped', { pct }),
                  share: (h) => t('ring.share', { pct: Number(h.share ?? 0).toLocaleString(locale, { maximumFractionDigits: 1 }) }),
                }} />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-full border border-dashed border-white/15 p-10 text-center text-slate-400">{t('ring.empty')}</div>
            )}
          </div>
        </div>

        {/* Pembacaan data Sciecola */}
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((s, i) => (
              <div key={s.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {s.v === null || s.v === undefined ? '—'
                    : s.text ? s.v
                      : s.dec ? fmt2(s.v) : <CountUp value={s.v} format={fmt} />}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${s.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        <p className="flex items-start gap-2 text-[13px] text-slate-500">
          <Info className="mt-0.5 h-4 w-4 shrink-0" /> {t('note.local')}
        </p>

        {/* JP-01 Metrik Scopus */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="JP-01">{t('eyebrow.scopus')}</Eyebrow>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-xl font-semibold text-slate-900">{t('scopus.title')}</h2>
            {!scopus && <span className="rounded-full bg-amber-50 px-3 py-1 text-[13px] font-medium text-amber-700 ring-1 ring-amber-200">{t('scopus.unavailable_badge')}</span>}
          </div>
          {!scopus && <p className="mb-6 rounded-xl bg-slate-50 p-4 text-[14px] text-slate-600 ring-1 ring-slate-100">{t('scopus.unavailable')}</p>}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-200 ring-1 ring-slate-200 md:grid-cols-3 lg:grid-cols-6">
            {scopusTiles.map((m) => (
              <div key={m.k} className="bg-white px-4 py-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t(`scopus.${m.k}`)}</p>
                <p className="mt-2 font-mono text-[22px] font-semibold leading-none text-slate-900">{m.v}</p>
                {m.sub && <p className="mt-1.5 font-mono text-[11px] text-slate-400">{m.sub}</p>}
              </div>
            ))}
          </div>
          {(j.subjectQuartiles ?? []).length > 0 ? (
            <div className="mt-8">
              <h3 className="text-[16px] font-semibold text-slate-900">{t('subjects.title')}</h3>
              <p className="mb-4 mt-1 text-[14px] text-slate-500">{t('subjects.note')}</p>
              <SubjectQuartiles subjects={j.subjectQuartiles} />
            </div>
          ) : (j.subjectAreas ?? []).length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('scopus.subjects')}</span>
              {j.subjectAreas.map((s) => <span key={s} className="rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700">{s}</span>)}
            </div>
          )}
        </Panel>

        {/* JP-02 Tren publikasi */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="JP-02">{t('eyebrow.trend')}</Eyebrow>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t('trend.title')}</h2>
              <p className="mt-1 text-[14px] text-slate-500">{t('trend.lead')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {trendAll.length > 12 && (
                <Segmented label={t('trend.range_label')} value={trendRange} onChange={setTrendRange}
                  options={[{ value: 'recent', label: t('trend.recent') }, { value: 'all', label: t('trend.all') }]} />
              )}
              <Segmented label={t('trend.mode_label')} value={trendMode} onChange={setTrendMode}
                options={[{ value: 'total', label: t('trend.total') }, { value: 'pct', label: t('trend.pct') }]} />
            </div>
          </div>
          {trend.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t('trend.empty')}</p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap gap-5 text-[13px] text-slate-600">
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-[3px] bg-teal-500" />{t('trend.legend_sdg')}</span>
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-[3px] bg-slate-200" />{t('trend.legend_other')}</span>
              </div>
              <StackedColumns
                key={trendRange}
                mode={trendMode}
                height={280}
                colors={{ a: '#14b8a6', track: '#e2e8f0' }}
                hatchLabel={t('trend.partial')}
                cols={trend.map((r) => ({
                  key: r.year,
                  label: trend.length > 14 ? `'${String(r.year).slice(2)}` : String(r.year),
                  a: r.withSdg, b: Math.max(0, r.articles - r.withSdg), partial: r.year === thisYear, row: r,
                }))}
                renderTip={(c) => (
                  <>
                    <p className="font-mono text-[12px] text-slate-400">{c.row.year}</p>
                    <p className="mt-1"><span className="font-semibold text-white">{fmt(c.row.articles)}</span> {t('trend.tip_articles')}</p>
                    <p><span className="font-semibold text-teal-300">{fmt(c.row.withSdg)}</span> {t('trend.tip_sdg')}{c.row.articles > 0 ? ` (${Math.round((c.row.withSdg / c.row.articles) * 100)}%)` : ''}</p>
                    <p><span className="font-semibold text-white">{fmt(c.row.citations)}</span> {t('trend.tip_citations')}</p>
                  </>
                )}
              />
            </>
          )}
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* JP-03 SDG */}
          <Panel className="p-6 sm:p-8">
            <div ref={sdgRef} />
            <Eyebrow code="JP-03">{t('eyebrow.sdg')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('sdg.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('sdg.lead', { n: fmt(j.totalArticles) })}</p>
            {sdgs.length === 0
              ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('sdg.empty')}</p>
              : (
                <Lollipop
                  max={j.totalArticles || undefined}
                  rows={sdgs.map((s) => ({
                    key: s.sdg, value: s.count, color: SDG_COLORS[s.sdg],
                    display: `${fmt(s.count)} · ${Number(s.share ?? 0).toLocaleString(locale, { maximumFractionDigits: 1 })}%`,
                    // tanpa `sub`: label nilai di atas penanda tidak bertumpuk dengan teks kedua
                    label: (
                      <button type="button" onClick={() => selectSdg(s.sdg)} className="max-w-full truncate text-left hover:text-indigo-700">
                        SDG {s.sdg} <span className="font-normal text-slate-500">· {t(`sdg_names.${s.sdg}`, { defaultValue: '' })}</span>
                      </button>
                    ),
                  }))}
                />
              )}
          </Panel>

          {/* JP-04 Penulis */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="JP-04">{t('eyebrow.authors')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('authors.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('authors.lead', { n: fmt(j.totalAuthors) })}</p>
            {topAuthors.length === 0
              ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('authors.empty')}</p>
              : (
                <Lollipop
                  color="#6366f1"
                  rows={topAuthors.map((a, k) => ({
                    key: `${a.name}-${k}`, value: a.articles, display: fmt(a.articles),
                    label: (
                      <span className="flex min-w-0 items-baseline gap-2">
                        {a.orcid ? <Link to={`/orcid/${a.orcid}`} className="truncate hover:text-indigo-700">{a.name}</Link> : <span className="truncate">{a.name}</span>}
                        <span className="shrink-0 font-mono text-[11px] font-normal text-slate-400">{a.orcid ? `ORCID ${a.orcid}` : t('authors.no_orcid')}</span>
                      </span>
                    ),
                  }))}
                />
              )}
          </Panel>
        </div>

        {/* JP-05 Artikel paling banyak disitasi */}
        <Panel className="p-6 sm:p-8">
          <div ref={articlesRef} className="scroll-mt-24" />
          <Eyebrow code="JP-05">{t('eyebrow.articles')}</Eyebrow>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t('articles.title')}</h2>
              <p className="mt-1 text-[14px] text-slate-500">{t('articles.lead')}</p>
            </div>
            {focusSdg > 0 && (
              <button type="button" onClick={() => setFocusSdg(0)}
                className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-200">
                <SdgChip n={focusSdg} /> {t('articles.clear_filter')} ✕
              </button>
            )}
          </div>

          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">
              {t('articles.showing', { n: fmt(shownArticles.length), total: fmt(j.totalArticles) })}
            </p>
            {/* Pilihan tampilan: kartu (grid) atau daftar */}
            <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('articles.view_label')}>
              {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${
                    view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
                  <Icon className="h-4 w-4" /> {t(`articles.view_${v}`)}
                </button>
              ))}
            </div>
          </div>

          {shownArticles.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t(focusSdg ? 'articles.empty_sdg' : 'articles.empty')}</p>
          ) : view === 'grid' ? (
            <Reveal key={`grid-${focusSdg}`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {shownArticles.map((a, i) => (
                <article key={a.doi} className="viz-fade flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
                  style={at(Math.min(i, 12) * 45, 450)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] text-slate-400">#{topArticles.indexOf(a) + 1} · {a.year ?? '—'}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold text-slate-900"><Quote className="h-3.5 w-3.5 text-slate-400" />{fmt(a.citations)}</span>
                  </div>
                  <h3 className="mt-2 line-clamp-3 text-[15px] font-semibold leading-snug text-slate-900">
                    <Link to={doiPath(a.doi)} className="hover:text-indigo-700"><RichText text={a.title} /></Link>
                  </h3>
                  {(a.authors ?? []).length > 0 && <p className="mt-2 line-clamp-2 text-[13px] text-slate-500"><AuthorLine authors={a.authors} /></p>}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                    <div className="flex flex-wrap gap-1">{(a.sdgs ?? []).map((n) => <SdgChip key={n} n={n} />)}</div>
                    <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer" className="shrink-0 font-mono text-[11px] text-slate-400 hover:text-indigo-700">DOI ↗</a>
                  </div>
                </article>
              ))}
            </Reveal>
          ) : (
            <Reveal key={`list-${focusSdg}`} as="ol" className="divide-y divide-slate-100">
              {shownArticles.map((a, i) => (
                <li key={a.doi} className={`viz-fade grid items-center gap-x-4 gap-y-2 py-4 ${wide ? 'grid-cols-[40px_1fr_auto_80px_auto]' : 'grid-cols-[32px_1fr_auto]'}`}
                  style={at(Math.min(i, 12) * 35, 400)}>
                  <span className="font-mono text-[12px] font-semibold text-slate-400">#{topArticles.indexOf(a) + 1}</span>
                  <div className="min-w-0">
                    <Link to={doiPath(a.doi)} className="line-clamp-2 font-semibold leading-snug text-slate-900 hover:text-indigo-700"><RichText text={a.title} /></Link>
                    <p className="mt-1 truncate text-[13px] text-slate-500">
                      {a.year ?? '—'}{(a.authors ?? []).length > 0 && <> · <AuthorLine authors={a.authors} /></>}
                    </p>
                    {!wide && (a.sdgs ?? []).length > 0 && <div className="mt-2 flex flex-wrap gap-1">{a.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>}
                  </div>
                  {wide && <div className="flex flex-wrap justify-end gap-1">{(a.sdgs ?? []).map((n) => <SdgChip key={n} n={n} />)}</div>}
                  <div className="text-right">
                    <p className="font-mono text-[15px] font-semibold text-slate-900">{fmt(a.citations)}</p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t('articles.citations')}</p>
                  </div>
                  {wide && (
                    <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer" aria-label="DOI"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-700">
                      <ArrowUpRight className="h-4 w-4" />
                    </a>
                  )}
                </li>
              ))}
            </Reveal>
          )}
        </Panel>

        {/* JP-06 Informasi jurnal */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="JP-06">{t('eyebrow.info')}</Eyebrow>
          <h2 className="mb-6 text-xl font-semibold text-slate-900">{t('info.title')}</h2>
          <dl className="grid gap-px overflow-hidden rounded-xl bg-slate-200 ring-1 ring-slate-200 sm:grid-cols-2 lg:grid-cols-4">
            {info.map((r) => (
              <div key={r.k} className="bg-white px-4 py-3.5">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t(`info.${r.k}`)}</dt>
                <dd className={`mt-1.5 text-[15px] ${r.v ? 'text-slate-900' : 'text-slate-400'} ${r.mono ? 'font-mono' : ''}`}>{r.v || '—'}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/journals" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-[14px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">
              <ArrowLeft className="h-4 w-4" /> {t('info.back')}
            </Link>
            <span className="inline-flex items-center gap-2 text-[13px] text-slate-400"><Database className="h-4 w-4" />{t('info.updated', { time: j.timestamp ? new Date(j.timestamp).toLocaleString(locale) : '—' })}</span>
          </div>
        </Panel>
      </div>
    </main>
  );
};

export default JournalProfile;
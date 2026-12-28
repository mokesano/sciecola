import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronDown, Copy, ExternalLink, FileText, Info, Mail, Quote, RefreshCw,
} from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Reveal, at } from '../components/shared/Viz';
import ViewToggle from '../components/shared/ViewToggle';
import Pagination from '../components/shared/Pagination';
import ArticleSdgDrawer from '../components/articles/ArticleSdgDrawer';
import CitationsDrawer from '../components/articles/CitationsDrawer';
import { SdgIcon, SdgLogo, contributorKey, levelKey } from '../components/shared/SdgAnalysis';
import useMediaQuery from '../hooks/useMediaQuery';
import { useTrackView } from '../hooks/useTrackActivity';
import { LookupLoader } from '../components/shared/GitLoader';
import { usePageTitleDetail } from '../components/shared/PageTitle';
import { doiFromPath, doiPath } from '../utils/doi';
import RichText, { plainText } from '../components/shared/RichText';
import SubjectQuartiles, { QUARTILE_TONE } from '../components/shared/SubjectQuartiles';

/*
 * Profil artikel (/doi/10.xxxx/…). Data dari api/wrapper/article_profile.php?doi=…
 *
 * Urutan bagian mengikuti tujuan halaman (identitas artikel lebih dulu):
 *   Hero   judul · penulis (> 3 penulis: ke-1, ke-2, …, terakhir) · jurnal · DOI
 *          kaki hero: sitasi (klik = panel samping: per tahun & per sumber), referensi, SDG,
 *          kepercayaan tertinggi, peringkat sitasi, penulis, kuartil jurnal, tahun (klik = ke bagiannya)
 *   AP-00  Penulis lengkap (Kartu/Daftar) + indeks afiliasi bernomor — tidak dirender bila artikel
 *          belum punya data afiliasi
 *   AP-01  Abstrak · AP-02 Jurnal dan bibliografi (+ cara mengutip, kuartil per subjek)
 *   AP-03  SDG — kartu logo SDG (gradasi = tingkat keyakinan, ikon tingkat & tipe kontribusi);
 *          sorot = keterangan, klik = panel samping analisis lengkap (ArticleSdgDrawer)
 *   AP-04  Referensi · AP-05 Kutipan (daftar artikel pengutip) — tiap butir: judul lalu penulis ·
 *          jurnal, volume(nomor), halaman · DOI — 10 per halaman, pilihan 25–200, Kartu/Daftar.
 *          Data bibliografi: src/Citation/CitationMeta.php
 *   AP-06  Artikel terkait
 * Pengutip & referensi dimuat sesudah profil tampil (…&citations=1); halaman berikutnya
 * lewat …&citations=1&kind=…&offset=N&limit=M.
 */

const LINK_SIZES = [10, 25, 50, 100, 150, 200];

/* Tingkat keyakinan → kekuatan gradasi warna SDG; ikon batang sinyal. Tipe kontributor → ikon SVG. */
const LEVEL_ALPHA = { low: null, middle: '24', high: '4d' };
const levelBg = (level, col) => {
  const a = LEVEL_ALPHA[levelKey(level)];
  return a ? { backgroundImage: `linear-gradient(135deg, ${col}${a} 0%, ${col}0f 45%, #ffffff 85%)` } : undefined;
};
const LevelIcon = ({ level, color, className = 'h-4 w-4' }) => {
  const n = { low: 1, middle: 2, high: 3 }[levelKey(level)] ?? 0;
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      {[0, 1, 2].map((i) => <rect key={i} x={2 + i * 5} y={11 - i * 4} width="3.2" height={3 + i * 4} rx="0.8" fill={i < n ? color : '#cbd5e1'} />)}
    </svg>
  );
};
const CONTRIBUTOR_PATH = {
  active: 'M9 1.5 3 9h4.5L7 14.5 13 7H8.5L9 1.5z',
  relevant: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zm0 2.6a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4zm0 2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z',
  discussant: 'M3 3h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5V11H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm2 3v1.2h6V6H5zm0 2.2v1.2h4V8.2H5z',
  not_relevant: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM4.8 7.4h6.4v1.2H4.8V7.4z',
};
const ContributorIcon = ({ type, color, t }) => {
  const k = contributorKey(type);
  if (!k) return null;
  const label = t(`contributor.${k}.label`);
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full ring-1 ring-inset" style={{ backgroundColor: `${color}14`, '--tw-ring-color': `${color}55` }}
      title={`${label} — ${t(`contributor.${k}.desc`)}`}>
      <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d={CONTRIBUTOR_PATH[k]} fill={color} fillRule="evenodd" /></svg>
      <span className="sr-only">{label}</span>
    </span>
  );
};

const SdgChip = ({ n, size = 'h-6 w-6 text-[10px]' }) => (
  <span className={`inline-flex shrink-0 items-center justify-center rounded-md font-bold text-white ${size}`}
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

const Empty = ({ children }) => <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{children}</p>;
const viewLabels = (t) => ({ label: t('related.view_label'), grid: t('related.view_grid'), list: t('related.view_list') });

/* ─── Penulis & afiliasi ─────────────────────────────────────────────────── */

const AFFS_SHOWN = 8;
const profileOf = (p) => (p.orcid ? `/orcid/${p.orcid}` : p.sangiaId ? `/sangiaid/${p.sangiaId}` : null);

const AuthorName = ({ p, className, multiAff, t, dark = false }) => (
  <>
    {profileOf(p)
      ? <Link to={profileOf(p)} className={className}>{p.name}</Link>
      : <span className={className}>{p.name}</span>}
    {multiAff && (p.aff ?? []).length > 0 && <sup className={`ml-0.5 font-mono text-[10px] ${dark ? 'text-violet-300' : 'text-violet-600'}`}>{p.aff.join(',')}</sup>}
    {p.orcid && <a href={`https://orcid.org/${p.orcid}`} target="_blank" rel="noopener noreferrer" title={`ORCID ${p.orcid}`} className="ml-1 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-lime-500 align-[1px] text-[7px] font-bold text-white">iD</a>}
    {p.corresponding && <Mail className={`ml-1 inline h-3.5 w-3.5 align-[-2px] ${dark ? 'text-violet-300' : 'text-violet-500'}`} aria-label={t('authors.corresponding')} />}
  </>
);

/** Baris penulis di hero: > 3 penulis → penulis ke-1, ke-2, …, penulis terakhir; daftar lengkap di AP-00. */
const HeroAuthors = ({ authors, t, multiAff }) => {
  const short = authors.length > 3;
  const shown = short ? [authors[0], authors[1], null, authors[authors.length - 1]] : authors;
  return (
    <p className="mt-5 text-[15px] leading-relaxed text-slate-300">
      {shown.map((p, k) => (
        <React.Fragment key={p ? `${p.name}-${k}` : 'gap'}>
          {k > 0 && ', '}
          {p ? <AuthorName p={p} multiAff={multiAff} t={t} dark className={profileOf(p) ? 'text-white underline decoration-white/20 underline-offset-4 hover:decoration-violet-300' : 'text-slate-100'} />
            : <span className="text-slate-500">…</span>}
        </React.Fragment>
      ))}
    </p>
  );
};

/** Indeks afiliasi bernomor (nomor = superskrip di nama penulis). */
const AffiliationIndex = ({ affiliations, t, numbered }) => {
  const [all, setAll] = useState(false);
  if (!affiliations.length) return null;
  const shown = all ? affiliations : affiliations.slice(0, AFFS_SHOWN);
  return (
    <div>
      <ol className="space-y-1.5 text-[14px] leading-snug text-slate-700">
        {shown.map((f) => (
          <li key={f.n} className="flex gap-2.5">
            {numbered && <sup className="mt-1.5 w-5 shrink-0 text-right font-mono text-[11px] text-violet-600">{f.n}</sup>}
            <span className="min-w-0">
              {f.code ? <Link to={`/institutions/${f.code}`} className="text-slate-900 hover:text-indigo-700">{f.name}</Link> : <span className="text-slate-900">{f.name}</span>}
              {[f.city, f.country].filter(Boolean).length > 0 && <span className="text-slate-500"> · {[f.city, f.country].filter(Boolean).join(', ')}</span>}
            </span>
          </li>
        ))}
      </ol>
      {affiliations.length > AFFS_SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 inline-flex items-center gap-1 pl-7 text-[13px] font-medium text-indigo-700 hover:underline">
          {all ? t('affiliations.less') : t('affiliations.all', { n: affiliations.length })}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${all ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
};

/** AP-00: semua penulis (Kartu/Daftar) beserta indeks afiliasinya. */
const AuthorsPanel = ({ authors, affiliations, multiAff, t, fmt, refEl }) => {
  const [view, setView] = useState('list');
  const role = (p, k) => [(p.position || k + 1) === 1 && t('authors.first'), p.corresponding && t('authors.corresponding')].filter(Boolean).join(' · ');
  return (
    <Panel className="p-6 sm:p-8">
      <div ref={refEl} className="scroll-mt-24" />
      <Eyebrow code="AP-00">{t('eyebrow.authors')}</Eyebrow>
      <h2 className="mb-5 text-xl font-semibold text-slate-900">{t('authors.panel_title')}</h2>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">{t('authors.count', { n: fmt(authors.length), a: fmt(affiliations.length) })}</p>
        <ViewToggle view={view} setView={setView} labels={viewLabels(t)} />
      </div>
      {view === 'grid' ? (
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {authors.map((p, k) => (
            <li key={`${p.name}-${k}`} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <span className="w-6 pt-0.5 text-right font-mono text-[12px] text-slate-400">{p.position || k + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900"><AuthorName p={p} multiAff={multiAff} t={t} className="hover:text-indigo-700" /></p>
                <p className="truncate font-mono text-[11px] text-slate-400">{[role(p, k), p.orcid ? `ORCID ${p.orcid}` : t('authors.no_orcid')].filter(Boolean).join(' · ')}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[15px] leading-relaxed text-slate-700">
          {authors.map((p, k) => (
            <React.Fragment key={`${p.name}-${k}`}>
              {k > 0 && ', '}
              <AuthorName p={p} multiAff={multiAff} t={t} className={profileOf(p) ? 'font-medium text-slate-900 hover:text-indigo-700' : 'font-medium text-slate-900'} />
            </React.Fragment>
          ))}
        </p>
      )}
      <div className="mt-6 border-t border-slate-100 pt-5">
        <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('affiliations.title')}</p>
        <AffiliationIndex affiliations={affiliations} t={t} numbered={multiAff} />
      </div>
    </Panel>
  );
};

/* ─── Kartu SDG ───────────────────────────────────────────────────────────── */

const SdgCards = ({ sdgs, t, onOpen }) => {
  const [view, setView] = useState('grid');
  const pct = (s) => (s.confidence !== null && s.confidence !== undefined ? `${Math.round(s.confidence * 100)}%` : '—');
  const lvl = (s) => (levelKey(s.level) ? t(`levels.${levelKey(s.level)}`) : null);
  const typ = (s) => (contributorKey(s.contributorType) ? t(`contributor.${contributorKey(s.contributorType)}.label`) : null);
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">{t('analysis.count', { n: sdgs.length })}</p>
        <ViewToggle view={view} setView={setView} labels={viewLabels(t)} />
      </div>
      {view === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {sdgs.map((s) => {
            const col = SDG_COLORS[s.sdg] ?? '#64748b';
            return (
              <button key={s.sdg} type="button" onClick={() => onOpen(s.sdg)} style={levelBg(s.level, col)}
                className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-3 text-left transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50">
                <SdgLogo n={s.sdg} label={`SDG ${s.sdg} · ${t(`sdg_names.${s.sdg}`)}`} className="aspect-square h-auto w-full rounded-xl text-[18px]" />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    {s.level && <span className="inline-flex h-7 items-center rounded-full bg-white/70 px-2 ring-1 ring-inset ring-slate-200"><LevelIcon level={s.level} color={col} /></span>}
                    <ContributorIcon type={s.contributorType} color={col} t={t} />
                  </span>
                  <span className="text-right font-mono text-[18px] font-semibold leading-none text-slate-900">{pct(s)}
                    <span className="mt-1 block text-[9px] font-normal uppercase tracking-[0.12em] text-slate-400">{t('analysis.conf_short')}</span>
                  </span>
                </div>
                {/* keterangan singkat saat disorot */}
                <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-60 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-[12px] leading-snug text-slate-100 shadow-xl group-hover:block group-focus-visible:block">
                  <span className="block font-semibold text-white">SDG {s.sdg} · {t(`sdg_names.${s.sdg}`)}</span>
                  <span className="mt-0.5 block text-slate-300">{[t('analysis.tip_conf', { pct: pct(s) }), lvl(s) && t('analysis.level', { level: lvl(s) }), typ(s)].filter(Boolean).join(' · ')}</span>
                  <span className="mt-1 block text-cyan-300">{t('analysis.tip_click')}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <ol className="divide-y divide-slate-100">
          {sdgs.map((s, i) => {
            const col = SDG_COLORS[s.sdg] ?? '#64748b';
            return (
              <li key={s.sdg}>
                <button type="button" onClick={() => onOpen(s.sdg)} style={levelBg(s.level, col)}
                  className="grid w-full grid-cols-[24px_44px_1fr_auto] items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50">
                  <span className="font-mono text-[12px] text-slate-400">{i + 1}</span>
                  <SdgIcon n={s.sdg} className="h-11 w-11 rounded-md" />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-slate-900">SDG {s.sdg} · {t(`sdg_names.${s.sdg}`)}</span>
                    <span className="block truncate text-[12px] text-slate-500">{[lvl(s) && t('analysis.level', { level: lvl(s) }), typ(s)].filter(Boolean).join(' · ') || t('analysis.no_detail')}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {s.level && <LevelIcon level={s.level} color={col} />}
                    <span className="font-mono text-[15px] font-semibold text-slate-900">{pct(s)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
};

/* ─── Referensi & pengutip: 10 per halaman (pilihan 25–200), Kartu/Daftar ───── */

/** "Nama A, Nama B, … dkk." — maksimal 6 nama ditampilkan. */
const authorsText = (r, t) => {
  const names = r.authors ?? [];
  const more = Math.max(0, (r.authorCount ?? names.length) - Math.min(6, names.length));
  return `${names.slice(0, 6).join(', ')}${more > 0 ? ` ${t('links.et_al')}` : ''}`;
};
/** "Jurnal, 12(3), 45–67" */
const venueText = (r) => {
  const vi = [r.volume, r.issue ? `(${r.issue})` : null].filter(Boolean).join('');
  return [r.journal, vi || null, r.pages ? String(r.pages).replace(/-/g, '–') : null].filter(Boolean).join(', ') || null;
};

const LinkList = ({ kind, doi, first, total, t, fmt, wide }) => {
  const [view, setView] = useState('list');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState({}); // `${offset}:${size}` → item
  const [busy, setBusy] = useState(false);
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.min(page, pageCount);
  const offset = (current - 1) * size;
  const key = `${offset}:${size}`;
  const fromFirst = offset + Math.min(size, total - offset) <= first.length;
  const items = fromFirst ? first.slice(offset, offset + size) : (pages[key] ?? null);

  useEffect(() => { setPages({}); setPage(1); }, [first]);
  useEffect(() => {
    if (fromFirst || pages[key] || total === 0) return undefined;
    let alive = true;
    setBusy(true);
    fetch(`/api/article_profile.php?doi=${encodeURIComponent(doi)}&citations=1&kind=${kind}&offset=${offset}&limit=${size}`)
      .then((r) => r.json())
      .then((d) => { if (alive && d?.status === 'success' && Array.isArray(d.items)) setPages((m) => ({ ...m, [key]: d.items })); })
      .catch(() => {})
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [fromFirst, key, kind, doi, offset, size, total]); // eslint-disable-line react-hooks/exhaustive-deps

  if (total === 0) return <Empty>{t(`${kind}.empty`)}</Empty>;
  // judul → profil artikel di Sciecola bila ada, selain itu ke penerbit lewat doi.org
  const link = (r) => (r.inSciecola
    ? <Link to={doiPath(r.doi)} className="hover:text-indigo-700"><RichText text={r.title || r.doi} /></Link>
    : <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noopener noreferrer" className="hover:text-indigo-700">{r.title ? <RichText text={r.title} /> : r.doi}</a>);
  const shownTo = offset + (items?.length ?? 0);

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">{t('links.range', { from: fmt(offset + 1), to: fmt(Math.max(offset + 1, shownTo)), total: fmt(total) })}</p>
        <ViewToggle view={view} setView={setView} labels={viewLabels(t)} />
      </div>
      {!items ? <p className="py-10 text-center text-slate-500">{t('links.loading')}</p> : view === 'grid' ? (
        <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${busy ? 'opacity-60' : ''}`}>
          {items.map((r) => (
            <article key={r.doi} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">
                <span>{r.year ?? '—'}</span>
                {r.citations != null && <span className="inline-flex items-center gap-1 text-[13px] font-semibold normal-case tracking-normal text-slate-900"><Quote className="h-3.5 w-3.5 text-slate-400" />{fmt(r.citations)}</span>}
              </div>
              <h3 className="mt-2 line-clamp-3 text-[15px] font-semibold leading-snug text-slate-900">{link(r)}</h3>
              {r.authors?.length > 0 && <p className="mt-1 line-clamp-2 text-[13px] text-slate-600">{authorsText(r, t)}</p>}
              <p className="mt-auto pt-3 text-[12px] text-slate-500">{[venueText(r), r.doi].filter(Boolean).join(' · ')}</p>
            </article>
          ))}
        </div>
      ) : (
        <ol className={`divide-y divide-slate-100 ${busy ? 'opacity-60' : ''}`}>
          {items.map((r, i) => (
            <li key={r.doi} className="grid items-center gap-x-4 gap-y-1 py-3" style={{ gridTemplateColumns: wide ? '36px 52px minmax(0, 1fr) auto' : '28px minmax(0, 1fr) auto' }}>
              <span className="font-mono text-[12px] text-slate-400">{offset + i + 1}</span>
              {wide && <span className="font-mono text-[13px] text-slate-500">{r.year ?? '—'}</span>}
              <div className="min-w-0">
                <p className="line-clamp-2 font-semibold leading-snug text-slate-900">{link(r)}</p>
                {/* penulis · jurnal, volume(nomor), halaman · DOI */}
                <p className="mt-0.5 line-clamp-2 text-[12px] text-slate-500">{[!wide && r.year, r.authors?.length > 0 && authorsText(r, t), venueText(r), r.doi].filter(Boolean).join(' · ')}</p>
              </div>
              <ArrowUpRight className="h-4 w-4 text-slate-300" />
            </li>
          ))}
        </ol>
      )}
      {total > 10 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <label className="inline-flex items-center gap-2 text-[13px] text-slate-600">
            {t('links.per_page')}
            <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[13px] text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30">
              {LINK_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <Pagination variant="nav" page={current} totalPages={pageCount} total={total} pageSize={size} onPageChange={setPage} />
        </div>
      )}
    </>
  );
};

/* ─── halaman ─────────────────────────────────────────────────────────────── */

const ArticleProfile = () => {
  const { t, i18n } = useTranslation('article_profile');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const location = useLocation();
  const navigate = useNavigate();
  const wide = useMediaQuery('(min-width: 1024px)');
  const doi = useMemo(() => doiFromPath(location.pathname), [location.pathname]);
  const refs = { authors: useRef(null), biblio: useRef(null), sdg: useRef(null), references: useRef(null), citations: useRef(null) };

  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null); // { code, message }
  usePageTitleDetail(article?.title);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [view, setView] = useState('list');
  const [copied, setCopied] = useState(null); // 'doi' | 'cite'
  const [links, setLinks] = useState(null); // pengutip & referensi dari citation_links
  const [sdgOpen, setSdgOpen] = useState(null);
  const [citesOpen, setCitesOpen] = useState(false);
  const closeCites = useCallback(() => setCitesOpen(false), []);
  const closeSdg = useCallback(() => setSdgOpen(null), []);
  useTrackView('article', article?.doi || doi, article?.title ? plainText(article.title) : undefined);

  // Alamat lama (/doi/10.1016%2Fj.x) → alamat bersih (/doi/10.1016/j.x), tanpa menambah riwayat.
  useEffect(() => {
    if (doi && location.pathname !== doiPath(doi)) navigate(doiPath(doi), { replace: true });
  }, [doi, location.pathname, navigate]);

  const fetchProfile = useCallback(async (refresh = false) => {
    setStartedAt(Date.now()); setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/article_profile.php?doi=${encodeURIComponent(doi)}${refresh ? '&refresh=true' : ''}`);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status === 'success') setArticle(data);
      else setError({ code: res.status, message: data?.message ?? null });
    } catch (err) {
      console.error('[ArticleProfile] fetch failed:', err);
      setError({ code: 0, message: null });
    } finally {
      setLoading(false);
    }
  }, [doi]);

  useEffect(() => { if (doi) fetchProfile(); }, [doi, fetchProfile]);

  // Setelah profil tampil: pengutip & referensi (bisa beberapa detik bila baru diambil dari sumber).
  const articleDoi = article?.doi;
  useEffect(() => {
    if (!articleDoi) return undefined;
    let alive = true;
    setLinks(null);
    fetch(`/api/article_profile.php?doi=${encodeURIComponent(articleDoi)}&citations=1&limit=10`)
      .then((r) => r.json())
      .then((d) => { if (alive) setLinks(d?.status === 'success' ? d : { failed: true }); })
      .catch(() => { if (alive) setLinks({ failed: true }); });
    return () => { alive = false; };
  }, [articleDoi]);

  if (loading) return <LookupLoader kind="doi" id={doi} startedAt={startedAt} />;

  if (error || !article) {
    const kind = error?.code === 400 ? 'invalid' : error?.code === 404 ? 'not_found' : 'failed';
    return (
      <main className="w-full bg-slate-50/50 pb-16">
        <section className="bg-[#0a0718] pt-[60px] text-white">
          <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
            <FileText className="mx-auto mb-6 h-12 w-12 text-slate-600" />
            <h1 className="text-3xl font-semibold">{t(`error.${kind}.title`)}</h1>
            <p className="mx-auto mt-4 max-w-xl text-[17px] text-slate-400">{t(`error.${kind}.message`, { doi })}</p>
            {error?.message && <p className="mx-auto mt-3 max-w-xl font-mono text-[13px] text-slate-500">{error.message}</p>}
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => fetchProfile()} className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-violet-50">{t('error.retry')}</button>
              <Link to="/articles" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                <ArrowLeft className="h-4 w-4" /> {t('error.back')}
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const a = article;
  const j = a.journal ?? {};
  const bestSubject = (j.subjectQuartiles ?? []).find((s) => s.quartile === j.quartile)?.name ?? null;
  const authors = Array.isArray(a.authors) ? a.authors : [];
  const affiliations = Array.isArray(a.affiliations) ? a.affiliations : [];
  // satu afiliasi untuk semua penulis → tanpa nomor indeks
  const multiAff = affiliations.length > 1;
  const hasAffPanel = authors.length > 0 && affiliations.length > 0;
  const sdgs = Array.isArray(a.sdgs) ? a.sdgs : [];
  const candidates = Array.isArray(a.candidates) ? a.candidates : [];
  const related = Array.isArray(a.related) ? a.related : [];
  const sources = a.citationSources && typeof a.citationSources === 'object' ? Object.entries(a.citationSources) : [];
  const citations = Math.max(a.citations ?? 0, links?.citations ?? 0);
  const byYear = links?.citationsByYear ? Object.entries(links.citationsByYear).map(([y, n]) => ({ year: y, n: Number(n) })) : [];
  const biblio = [a.volume && `Vol. ${a.volume}`, a.issue && `No. ${a.issue}`, a.pages && `pp. ${a.pages}`].filter(Boolean).join(', ');
  const date = a.publishedDate && /^\d{4}-\d{1,2}-\d{1,2}$/.test(a.publishedDate)
    ? new Date(a.publishedDate).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
    : (a.publishedDate || (a.year ? String(a.year) : null));
  const sdgItem = sdgOpen !== null ? sdgs.find((s) => s.sdg === sdgOpen) : null;
  const go = (k) => () => refs[k].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const topConf = sdgs.reduce((m, s) => Math.max(m, s.confidence ?? 0), 0);
  const readout = [
    { k: 'citations', v: citations, open: () => setCitesOpen(true) },
    { k: 'rank', v: a.citationRank ? t('stats.rank_value', { pct: a.citationRank.percentile }) : null, text: true, suffix: a.citationRank ? ` · ${a.citationRank.year}` : '', open: () => setCitesOpen(true) },
    { k: 'references', v: links && !links.failed ? links.referencesTotal ?? 0 : null, to: 'references' },
    { k: 'sdgs', v: sdgs.length, to: 'sdg' },
    { k: 'confidence', v: sdgs.length ? `${Math.round(topConf * 100)}%` : null, text: true, to: 'sdg' },
    { k: 'authors', v: authors.length },
    { k: 'quartile', v: j.quartile ?? (j.sinta ? `SINTA ${j.sinta}` : null), text: true, to: 'biblio', title: bestSubject ? t('journal.best_in', { name: bestSubject }) : undefined },
    { k: 'year', v: a.year ? String(a.year) : null, text: true },
  ].filter((s) => s.v !== null || ['references', 'rank', 'confidence'].includes(s.k));

  // Cara mengutip (gaya APA): Nama, A. B., … (Tahun). Judul. Jurnal, Vol(No), hlm. https://doi.org/…
  const apaName = (n) => {
    const p = String(n).trim().split(/\s+/);
    if (p.length < 2) return p[0] ?? '';
    return `${p[p.length - 1]}, ${p.slice(0, -1).map((w) => `${w[0]}.`).join(' ')}`;
  };
  const apaAuthors = authors.length > 20
    ? `${authors.slice(0, 19).map((p) => apaName(p.name)).join(', ')}, … ${apaName(authors[authors.length - 1].name)}`
    : authors.map((p) => apaName(p.name)).join(', ').replace(/, ([^,]+)$/, authors.length > 1 ? ', & $1' : ', $1');
  const cite = [
    apaAuthors && `${apaAuthors} `, `(${a.year ?? 'n.d.'}). `, `${plainText(a.title)}. `,
    j.name && `${j.name}`, a.volume && `, ${a.volume}`, a.issue && `(${a.issue})`, a.pages && `, ${a.pages}`, j.name && '. ',
    `https://doi.org/${a.doi}`,
  ].filter(Boolean).join('');

  const copy = async (what, text) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1500); } catch { /* abaikan */ }
  };

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: identitas artikel ── */}
      <section className="relative overflow-hidden bg-[#0a0718] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 80% 40%, rgba(139,92,246,0.16), transparent 50%), radial-gradient(ellipse at 15% 110%, rgba(236,72,153,0.10), transparent 55%)' }} />

        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
          <div className="min-w-0 max-w-5xl">
            <nav className="mb-8 flex min-w-0 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="shrink-0 hover:text-violet-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <Link to="/articles" className="shrink-0 hover:text-violet-300">{t('breadcrumb.articles')}</Link>
              <span className="text-slate-700">/</span>
              <span className="truncate normal-case tracking-normal text-slate-300">{a.doi}</span>
            </nav>

            <div className="mb-5 flex flex-wrap items-center gap-2">
              {a.type && <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[13px] font-medium text-violet-200">{t(`types.${a.type}`, { defaultValue: a.type })}</span>}
              {date && <span className="rounded-full border border-white/15 px-3 py-1 text-[13px] text-slate-300">{date}</span>}
              {j.quartile && <span title={bestSubject ? t('journal.best_in', { name: bestSubject }) : undefined} className={`rounded-md bg-gradient-to-br px-2.5 py-1 font-mono text-[12px] font-bold text-white ${QUARTILE_TONE[j.quartile] ?? 'from-slate-500 to-slate-700'}`}>{j.quartile}</span>}
              {sdgs.slice(0, 6).map((s) => (
                <button key={s.sdg} type="button" onClick={() => setSdgOpen(s.sdg)} title={`SDG ${s.sdg} · ${t(`sdg_names.${s.sdg}`)}`} className="rounded transition-transform hover:-translate-y-0.5">
                  <SdgIcon n={s.sdg} className="h-7 w-7" />
                </button>
              ))}
            </div>

            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-[42px]"><RichText text={a.title} /></h1>

            {authors.length > 0 && <HeroAuthors authors={authors} t={t} multiAff={multiAff} />}

            <p className="mt-5 text-[15px] text-slate-400">
              {j.name && (j.issn
                ? <Link to={`/journals/${j.issn}`} className="font-medium text-slate-200 hover:text-violet-300">{j.name}</Link>
                : <span className="font-medium text-slate-200">{j.name}</span>)}
              {biblio && <span>{j.name ? ' · ' : ''}{biblio}</span>}
              {a.publisher && <span> · {a.publisher}</span>}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="inline-flex max-w-full items-center gap-2 rounded-xl bg-white/5 py-1.5 pl-3 pr-1.5 font-mono text-[13px] text-slate-300 ring-1 ring-white/10">
                <span className="text-slate-500">DOI</span><span className="truncate">{a.doi}</span>
                <button type="button" onClick={() => copy('doi', `https://doi.org/${a.doi}`)} aria-label={t('hero.copy')} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
                  {copied === 'doi' ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                </button>
              </span>
              <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 font-semibold text-slate-900 hover:bg-violet-50">
                {t('hero.open_publisher')} <ExternalLink className="h-4 w-4" />
              </a>
              <button type="button" onClick={go('biblio')}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-2.5 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                <BookOpen className="h-4 w-4" /> {t('hero.see_biblio')}
              </button>
            </div>
          </div>
        </div>

        {/* Kaki hero: angka yang langsung bermakna; klik = ke bagiannya */}
        <div className="relative border-t border-white/10">
          <Reveal className={`mx-auto grid max-w-7xl grid-cols-2 px-4 sm:grid-cols-4 sm:px-6 lg:px-8 ${readout.length >= 8 ? 'lg:grid-cols-8' : readout.length === 7 ? 'lg:grid-cols-7' : 'lg:grid-cols-6'}`}>
            {readout.map((s, i) => {
              const body = (
                <>
                  <span className="block font-mono text-[24px] font-semibold leading-none text-white">
                    {s.v === null || s.v === undefined ? '—' : s.text ? s.v : <CountUp value={s.v} format={fmt} />}
                  </span>
                  <span className={`mt-2 flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.16em] ${s.to || s.open ? 'text-slate-400 group-hover:text-violet-300' : 'text-slate-500'}`}>
                    {t(`stats.${s.k}`)}{s.suffix ?? ''}{(s.to || s.open) && <ArrowUpRight className="h-3 w-3 opacity-60 group-hover:opacity-100" />}
                  </span>
                </>
              );
              const cell = 'viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0';
              return s.to || s.open ? (
                <button key={s.k} type="button" onClick={s.open ?? go(s.to)} title={s.title} className={`${cell} group text-left hover:bg-white/[0.04]`} style={at(i * 70, 500)}>{body}</button>
              ) : <div key={s.k} className={cell} style={at(i * 70, 500)}>{body}</div>;
            })}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* AP-00 Penulis lengkap & indeks afiliasi — hanya bila artikel sudah punya data afiliasi */}
        {hasAffPanel && <AuthorsPanel authors={authors} affiliations={affiliations} multiAff={multiAff} t={t} fmt={fmt} refEl={refs.authors} />}

        {/* AP-01 Abstrak */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="AP-01">{t('eyebrow.abstract')}</Eyebrow>
          <h2 className="mb-4 text-xl font-semibold text-slate-900">{t('abstract.title')}</h2>
          {a.abstract
            ? <RichText block as="div" text={a.abstract} className="max-w-4xl text-[16px] leading-relaxed text-slate-700" />
            : <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('abstract.empty')}</p>}
          {(a.keywords ?? []).length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('abstract.keywords')}</span>
              {a.keywords.map((k) => <span key={k} className="rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700">{k}</span>)}
            </div>
          )}
        </Panel>

        {/* AP-02 Jurnal dan bibliografi */}
        <Panel className="p-6 sm:p-8">
          <div ref={refs.biblio} className="scroll-mt-24" />
          <Eyebrow code="AP-02">{t('eyebrow.journal')}</Eyebrow>
          <h2 className="mb-6 text-xl font-semibold text-slate-900">{t('journal.title')}</h2>
          <dl className="grid gap-px overflow-hidden rounded-xl bg-slate-200 ring-1 ring-slate-200 sm:grid-cols-2">
            {[
              { k: 'name', v: j.name ? (j.issn ? <Link to={`/journals/${j.issn}`} className="text-indigo-700 hover:underline">{j.name}</Link> : j.name) : null },
              { k: 'issn', v: [j.issn, j.eissn].filter(Boolean).join(' · ') || null, mono: true },
              // Kuartil Scopus ditetapkan per subjek: tampilkan yang terbaik beserta subjeknya
              { k: 'quartile', v: j.quartile ? [j.quartile, bestSubject, j.quartileYear].filter(Boolean).join(' · ') : null },
              { k: 'citescore', v: j.citescore != null ? fmt2(j.citescore) : null, mono: true },
              { k: 'sjr', v: j.sjr != null ? Number(j.sjr).toLocaleString(locale, { maximumFractionDigits: 3 }) : null, mono: true },
              { k: 'sinta', v: j.sinta },
              { k: 'biblio', v: biblio || null },
              { k: 'publisher', v: a.publisher || j.publisher },
              { k: 'published', v: date },
              { k: 'type', v: a.type ? t(`types.${a.type}`, { defaultValue: a.type }) : null },
            ].map((r) => (
              <div key={r.k} className="bg-white px-4 py-3">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t(`journal.${r.k}`)}</dt>
                <dd className={`mt-1 text-[15px] ${r.v ? 'text-slate-900' : 'text-slate-400'} ${r.mono ? 'font-mono' : ''}`}>{r.v || '—'}</dd>
              </div>
            ))}
          </dl>
          {!j.scopus && j.name && <p className="mt-3 text-[12px] text-slate-400">{t('journal.no_scopus')}</p>}
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">{t('biblio.cite')}</p>
              <button type="button" onClick={() => copy('cite', cite)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium text-indigo-700 hover:bg-indigo-50">
                {copied === 'cite' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied === 'cite' ? t('biblio.copied') : t('biblio.copy')}
              </button>
            </div>
            <p className="text-[14px] leading-relaxed text-slate-700">{cite}</p>
          </div>
          {(j.subjectQuartiles ?? []).length > 0 && (
            <div className="mt-6">
              <h3 className="mb-1 text-[16px] font-semibold text-slate-900">{t('journal.subjects_title')}</h3>
              <p className="mb-4 text-[13px] text-slate-500">{t('journal.subjects_note')}</p>
              <SubjectQuartiles subjects={j.subjectQuartiles} />
            </div>
          )}
        </Panel>

        {/* AP-03 SDG — panel tanpa overflow-hidden agar keterangan sorot tidak terpotong */}
        <div ref={refs.sdg} className="relative scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <Eyebrow code="AP-03">{t('eyebrow.analysis')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('analysis.title')}</h2>
          <p className="mb-4 text-[14px] text-slate-500">{t('analysis.lead_click')}</p>
          {sdgs.length > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-slate-500">
              <span className="inline-flex items-center gap-2">
                {t('legend.level')}
                {['low', 'middle', 'high'].map((l) => (
                  <span key={l} className="inline-flex items-center gap-1">
                    <span className="h-3.5 w-6 rounded border border-slate-200" style={levelBg(l, '#4f46e5') ?? { backgroundColor: '#fff' }} />
                    {t(`levels.${l}`)}
                  </span>
                ))}
              </span>
              <span className="inline-flex flex-wrap items-center gap-3">
                {['active', 'relevant', 'discussant'].map((k) => (
                  <span key={k} className="inline-flex items-center gap-1" title={t(`contributor.${k}.desc`)}>
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true"><path d={CONTRIBUTOR_PATH[k]} fill="#475569" fillRule="evenodd" /></svg>
                    {t(`contributor.${k}.label`)}
                  </span>
                ))}
              </span>
            </div>
          )}
          {sdgs.length === 0 ? <Empty>{t('analysis.empty')}</Empty> : <SdgCards sdgs={sdgs} t={t} onOpen={setSdgOpen} />}
          {candidates.length > 0 && (
            <div className="mt-6 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
              <p className="mb-3 text-[13px] text-slate-600">{t('analysis.candidates')}</p>
              <div className="flex flex-wrap gap-2">
                {candidates.map((c) => (
                  <span key={c.sdg} className="inline-flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 text-[13px] text-slate-600 ring-1 ring-slate-200">
                    <SdgIcon n={c.sdg} className="h-6 w-6" /> {c.score != null ? `${Math.round(c.score * 100)}%` : '—'}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* AP-04 Referensi */}
        <Panel className="p-6 sm:p-8">
          <div ref={refs.references} className="scroll-mt-24" />
          <Eyebrow code="AP-04">{t('eyebrow.references')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('references.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('references.lead')}</p>
          {!links ? <p className="py-10 text-center text-slate-500">{t('links.loading')}</p>
            : links.failed ? <Empty>{t('links.failed')}</Empty>
              : <LinkList kind="references" doi={a.doi} first={links.references ?? []} total={links.referencesTotal ?? 0} t={t} fmt={fmt} wide={wide} />}
        </Panel>

        {/* AP-05 Kutipan: daftar artikel pengutip (jumlah, per tahun, per sumber → panel Sitasi di kaki hero) */}
        <Panel className="p-6 sm:p-8">
          <div ref={refs.citations} className="scroll-mt-24" />
          <Eyebrow code="AP-05">{t('eyebrow.cited_by')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('cited_by.title')}</h2>
          <p className="mb-6 text-[14px] text-slate-500">{t('cited_by.lead')}</p>
          {!links ? <p className="py-10 text-center text-slate-500">{t('links.loading')}</p>
            : links.failed ? <Empty>{t('links.failed')}</Empty>
              : <LinkList kind="cited_by" doi={a.doi} first={links.citedBy ?? []} total={links.citedByTotal ?? 0} t={t} fmt={fmt} wide={wide} />}
        </Panel>

        {/* AP-06 Artikel terkait */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="AP-06">{t('eyebrow.related')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('related.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('related.lead')}</p>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">{t('related.showing', { n: fmt(related.length) })}</p>
            <ViewToggle view={view} setView={setView} labels={viewLabels(t)} />
          </div>
          {related.length === 0 ? <Empty>{t('related.empty')}</Empty> : view === 'grid' ? (
            <Reveal key="grid" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {related.map((r, i) => (
                <article key={r.doi} className="viz-fade flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg" style={at(i * 45, 450)}>
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">
                    <span>{r.year ?? '—'}{r.sameJournal ? ` · ${t('related.same_journal')}` : ''}</span>
                    <span className="inline-flex items-center gap-1 text-[13px] font-semibold normal-case tracking-normal text-slate-900"><Quote className="h-3.5 w-3.5 text-slate-400" />{fmt(r.citations)}</span>
                  </div>
                  <h3 className="mt-2 line-clamp-3 text-[15px] font-semibold leading-snug text-slate-900"><Link to={doiPath(r.doi)} className="hover:text-indigo-700"><RichText text={r.title} /></Link></h3>
                  {r.journal && <p className="mt-1 truncate text-[13px] text-slate-500">{r.journal}</p>}
                  <div className="mt-auto flex flex-wrap gap-1 pt-4">{r.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>
                </article>
              ))}
            </Reveal>
          ) : (
            <Reveal key="list" as="ul" className="divide-y divide-slate-100">
              {related.map((r, i) => (
                <li key={r.doi} className={`viz-fade grid items-center gap-x-4 gap-y-2 py-3.5 ${wide ? 'grid-cols-[56px_1fr_auto_70px]' : 'grid-cols-[1fr_auto]'}`} style={at(i * 35, 400)}>
                  {wide && <span className="font-mono text-[13px] text-slate-400">{r.year ?? '—'}</span>}
                  <div className="min-w-0">
                    <Link to={doiPath(r.doi)} className="line-clamp-2 font-semibold leading-snug text-slate-900 hover:text-indigo-700"><RichText text={r.title} /></Link>
                    <p className="mt-1 truncate text-[13px] text-slate-500">{[!wide && r.year, r.journal, r.sameJournal && t('related.same_journal')].filter(Boolean).join(' · ')}</p>
                  </div>
                  {wide && <div className="flex flex-wrap justify-end gap-1">{r.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>}
                  <div className="text-right">
                    <p className="font-mono text-[15px] font-semibold text-slate-900">{fmt(r.citations)}</p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t('related.citations')}</p>
                  </div>
                </li>
              ))}
            </Reveal>
          )}
        </Panel>

        {/* Sumber data */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px] text-slate-500">
          <span className="inline-flex items-center gap-2"><Info className="h-4 w-4" />
            {t(`source.${a.dataSource === 'engine' ? 'engine' : 'database'}`)}
            {a.classifiedAt && ` · ${t('source.classified', { time: new Date(String(a.classifiedAt).replace(' ', 'T')).toLocaleString(locale) })}`}
            {a.sdgVersion && ` · ${t('source.version', { v: a.sdgVersion })}`}
          </span>
          <button type="button" onClick={() => fetchProfile(true)} className="inline-flex items-center gap-1.5 font-medium text-indigo-600 hover:underline">
            <RefreshCw className="h-4 w-4" /> {t('source.refresh')}
          </button>
          <Link to="/articles" className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-700"><ArrowLeft className="h-4 w-4" /> {t('error.back')}</Link>
        </div>
      </div>

      {citesOpen && (
        <CitationsDrawer total={citations} rank={a.citationRank} byYear={byYear} sources={sources}
          listTotal={links && !links.failed ? links.citedByTotal ?? 0 : 0} onClose={closeCites}
          onList={() => { setCitesOpen(false); setTimeout(() => refs.citations.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }} />
      )}
      {sdgItem && <ArticleSdgDrawer key={sdgItem.sdg} sdg={sdgItem} all={sdgs} onPick={setSdgOpen} onClose={closeSdg} />}
    </main>
  );
};

export default ArticleProfile;

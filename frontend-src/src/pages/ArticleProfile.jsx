import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, ArrowUpRight, BookOpen, Check, Copy, ExternalLink, FileText, Info, LayoutGrid, List, Mail, Quote, RefreshCw,
} from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import SdgRadar from '../components/articles/SdgRadar';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, at } from '../components/shared/Viz';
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
 *  - Alamat memakai garis miring DOI apa adanya; alamat lama ber-%2F dialihkan ke bentuk itu.
 *  - Semua angka berasal dari database Sciecola / mesin SDG / sangia-apis; field yang tidak
 *    diketahui bernilai null dan disembunyikan atau tampil "—".
 *  - Pengutip & referensi (AP-07/AP-08) dimuat sesudah profil tampil dari
 *    article_profile.php?doi=…&citations=1 (mengambil daftar lengkap lewat sangia-apis
 *    /api/v1/citation/doi bila belum ada, lalu menyimpannya ke database).
 */

const COMPONENTS = ['keyword', 'similarity', 'substantive', 'causal'];

/*
 * Tingkat keyakinan (mesin SDG: Low | Middle | High) → kekuatan gradasi warna SDG pada kartu
 * (rendah = warna dasar kartu, seperti skala "sedikit → banyak"), ditambah ikon batang sinyal.
 * Tipe kontributor (Active Contributor | Relevant Contributor | Discutor | Not Relevant) → ikon SVG.
 */
const levelKey = (l) => {
  const k = String(l ?? '').toLowerCase();
  return k === 'high' ? 'high' : k === 'middle' || k === 'medium' ? 'middle' : k === 'low' ? 'low' : null;
};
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
const CONTRIBUTOR = {
  'active contributor': { key: 'active', d: 'M9 1.5 3 9h4.5L7 14.5 13 7H8.5L9 1.5z' },
  'relevant contributor': { key: 'relevant', d: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zm0 2.6a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4zm0 2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z' },
  discutor: { key: 'discussant', d: 'M3 3h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5V11H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm2 3v1.2h6V6H5zm0 2.2v1.2h4V8.2H5z' },
  'not relevant': { key: 'not_relevant', d: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM4.8 7.4h6.4v1.2H4.8V7.4z' },
};
const ContributorIcon = ({ type, color, t }) => {
  const c = CONTRIBUTOR[String(type ?? '').toLowerCase()];
  if (!c) return null;
  const label = t(`contributor.${c.key}.label`);
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full ring-1 ring-inset" style={{ backgroundColor: `${color}14`, '--tw-ring-color': `${color}55` }}
      title={`${label} — ${t(`contributor.${c.key}.desc`)}`}>
      <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d={c.d} fill={color} fillRule="evenodd" /></svg>
      <span className="sr-only">{label}</span>
    </span>
  );
};

const SdgChip = ({ n, size = 'h-6 w-6 text-[10px]' }) => (
  <span className={`inline-flex shrink-0 items-center justify-center rounded-md font-bold text-white ${size}`}
    style={{ backgroundColor: SDG_COLORS[n] ?? '#64748b' }} title={`SDG ${n}`}>{n}</span>
);

/** Konteks bukti dari mesin: bagian [[…]] = kata yang cocok, disorot. */
const Evidence = ({ text, color }) => (
  <>
    {String(text).split(/(\[\[.*?\]\])/g).map((part, k) => (part.startsWith('[[')
      ? <mark key={k} className="rounded px-0.5 font-semibold text-slate-900" style={{ backgroundColor: `${color}33` }}>{part.slice(2, -2)}</mark>
      : <React.Fragment key={k}>{part}</React.Fragment>))}
  </>
);

/**
 * Daftar pengutip (AP-07) atau referensi (AP-08) dari citation_links, tanpa batas: 200 pertama
 * ikut respons, berikutnya lewat "Tampilkan lebih banyak" (…&citations=1&kind=…&offset=N).
 * Artikel yang ada di Sciecola ditautkan ke profilnya; selain itu ke doi.org.
 * Tidak dirender bila kosong.
 */
const CitationLinksPanel = ({ code, kind, doi, items: first, total, t, fmt, wide }) => {
  const [view, setView] = useState('list');
  const [more, setMore] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setMore([]); }, [first]);
  if (!first || first.length === 0) return null;
  const items = more.length ? first.concat(more) : first;
  const loadMore = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/article_profile.php?doi=${encodeURIComponent(doi)}&citations=1&kind=${kind}&offset=${items.length}`);
      const d = await r.json();
      if (d?.status === 'success' && Array.isArray(d.items)) {
        const seen = new Set(items.map((x) => x.doi));
        setMore((m) => m.concat(d.items.filter((x) => !seen.has(x.doi))));
      }
    } catch { /* tetap tampilkan yang sudah ada */ }
    setBusy(false);
  };
  const link = (r) => (r.inSciecola
    ? <Link to={doiPath(r.doi)} className="hover:text-indigo-700"><RichText text={r.title || r.doi} /></Link>
    : <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noopener noreferrer" className="hover:text-indigo-700">{r.title ? <RichText text={r.title} /> : r.doi}</a>);
  const srcs = (r) => r.sources.map((s) => t(`sources.${s}`, { defaultValue: s })).join(' · ');
  return (
    <Panel className="p-6 sm:p-8">
      <Eyebrow code={code}>{t(`eyebrow.${kind}`)}</Eyebrow>
      <h2 className="mb-1 text-xl font-semibold text-slate-900">{t(`${kind}.title`)}</h2>
      <p className="mb-5 text-[14px] text-slate-500">{t(`${kind}.lead`)}</p>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('links.showing', { n: fmt(items.length), total: fmt(total) })}</p>
        <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('related.view_label')}>
          {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${
                view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
              <Icon className="h-4 w-4" /> {t(`related.view_${v}`)}
            </button>
          ))}
        </div>
      </div>
      {view === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((r) => (
            <article key={r.doi} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">
                <span>{r.year ?? '—'}{r.inSciecola ? ` · ${t('links.in_sciecola')}` : ''}</span>
                {r.citations != null && <span className="inline-flex items-center gap-1 text-[13px] font-semibold normal-case tracking-normal text-slate-900"><Quote className="h-3.5 w-3.5 text-slate-400" />{fmt(r.citations)}</span>}
              </div>
              <h3 className="mt-2 line-clamp-3 text-[15px] font-semibold leading-snug text-slate-900">{link(r)}</h3>
              {r.title && <p className="mt-1 truncate font-mono text-[12px] text-slate-400">{r.doi}</p>}
              {r.sources.length > 0 && <p className="mt-auto pt-3 text-[12px] text-slate-500">{srcs(r)}</p>}
            </article>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((r) => (
            <li key={r.doi} className="grid items-center gap-x-4 gap-y-1 py-3" style={{ gridTemplateColumns: wide ? '56px minmax(0, 1fr) auto' : 'minmax(0, 1fr) auto' }}>
              {wide && <span className="font-mono text-[13px] text-slate-400">{r.year ?? '—'}</span>}
              <div className="min-w-0">
                <p className="line-clamp-2 font-semibold leading-snug text-slate-900">{link(r)}</p>
                <p className="mt-0.5 truncate text-[12px] text-slate-500">{[!wide && r.year, r.title && r.doi, srcs(r)].filter(Boolean).join(' · ')}</p>
              </div>
              {r.inSciecola ? <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{t('links.in_sciecola')}</span> : <ArrowUpRight className="h-4 w-4 text-slate-300" />}
            </li>
          ))}
        </ul>
      )}
      {items.length < total && (
        <div className="mt-5 text-center">
          <button type="button" onClick={loadMore} disabled={busy}
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            {busy ? t('links.loading') : t('links.more', { n: fmt(Math.min(200, total - items.length)) })}
          </button>
        </div>
      )}
    </Panel>
  );
};

const ArticleProfile = () => {
  const { t, i18n } = useTranslation('article_profile');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const location = useLocation();
  const navigate = useNavigate();
  const wide = useMediaQuery('(min-width: 1024px)');
  const doi = useMemo(() => doiFromPath(location.pathname), [location.pathname]);
  const analysisRef = useRef(null);

  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null); // { code, message }
  usePageTitleDetail(article?.title);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState('list');
  const [copied, setCopied] = useState(false);
  const [links, setLinks] = useState(null); // pengutip & referensi dari citation_links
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
      if (res.ok && data?.status === 'success') {
        setArticle(data);
        setSelected(data.sdgs?.[0]?.sdg ?? null);
      } else {
        setError({ code: res.status, message: data?.message ?? null });
      }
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
    fetch(`/api/article_profile.php?doi=${encodeURIComponent(articleDoi)}&citations=1`)
      .then((r) => r.json())
      .then((d) => { if (alive && d?.status === 'success') setLinks(d); })
      .catch(() => {});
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
  // subjek asal kuartil terbaik (daftar subjek diurutkan backend: terbaik dulu)
  const bestSubject = (j.subjectQuartiles ?? []).find((s) => s.quartile === j.quartile)?.name ?? null;
  const authors = Array.isArray(a.authors) ? a.authors : [];
  const sdgs = Array.isArray(a.sdgs) ? a.sdgs : [];
  const radarItems = sdgs.filter((s) => s.components);
  const candidates = Array.isArray(a.candidates) ? a.candidates : [];
  const related = Array.isArray(a.related) ? a.related : [];
  const sources = a.citationSources && typeof a.citationSources === 'object' ? Object.entries(a.citationSources) : [];
  const topConf = sdgs.reduce((m, s) => Math.max(m, s.confidence ?? 0), 0);
  const biblio = [a.volume && `Vol. ${a.volume}`, a.issue && `No. ${a.issue}`, a.pages && `pp. ${a.pages}`].filter(Boolean).join(', ');
  const date = a.publishedDate && /^\d{4}-\d{1,2}-\d{1,2}$/.test(a.publishedDate)
    ? new Date(a.publishedDate).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
    : (a.publishedDate || (a.year ? String(a.year) : null));

  const readout = [
    { k: 'citations', v: a.citations },
    { k: 'rank', v: a.citationRank ? t('stats.rank_value', { pct: a.citationRank.percentile }) : null, text: true },
    { k: 'sdgs', v: sdgs.length },
    { k: 'confidence', v: sdgs.length ? `${Math.round(topConf * 100)}%` : null, text: true },
    { k: 'authors', v: authors.length },
    { k: 'year', v: a.year ? String(a.year) : null, text: true },
  ];

  const copyDoi = async () => {
    try { await navigator.clipboard.writeText(`https://doi.org/${a.doi}`); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* abaikan */ }
  };

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: identitas artikel + radar klasifikasi SDG ── */}
      <section className="relative overflow-hidden bg-[#0a0718] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 80% 40%, rgba(139,92,246,0.16), transparent 50%), radial-gradient(ellipse at 15% 110%, rgba(236,72,153,0.10), transparent 55%)' }} />
        <div className="pointer-events-none absolute inset-0 opacity-25"
          style={{ backgroundImage: 'radial-gradient(circle at 80% 40%, transparent 0 140px, rgba(148,163,184,0.10) 141px, transparent 142px, transparent 220px, rgba(148,163,184,0.08) 221px, transparent 222px)' }} />

        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.25fr_0.75fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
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
            </div>

            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-5xl"><RichText text={a.title} /></h1>

            {authors.length > 0 && (
              <p className="mt-5 text-[15px] leading-relaxed text-slate-300">
                {authors.slice(0, 8).map((p, k) => (
                  <React.Fragment key={`${p.name}-${k}`}>
                    {k > 0 && ', '}
                    {p.orcid || p.sangiaId ? <Link to={p.orcid ? `/orcid/${p.orcid}` : `/sangiaid/${p.sangiaId}`} className="text-white underline decoration-white/20 underline-offset-4 hover:decoration-violet-300">{p.name}</Link> : p.name}
                    {p.corresponding && <Mail className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-violet-300" aria-label={t('authors.corresponding')} />}
                  </React.Fragment>
                ))}
                {authors.length > 8 && <span className="text-slate-500"> {t('authors.more', { n: authors.length - 8 })}</span>}
              </p>
            )}

            <p className="mt-3 text-[15px] text-slate-400">
              {j.name && (j.issn
                ? <Link to={`/journals/${j.issn}`} className="font-medium text-slate-200 hover:text-violet-300">{j.name}</Link>
                : <span className="font-medium text-slate-200">{j.name}</span>)}
              {biblio && <span>{j.name ? ' · ' : ''}{biblio}</span>}
              {a.publisher && <span> · {a.publisher}</span>}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="inline-flex max-w-full items-center gap-2 rounded-xl bg-white/5 py-1.5 pl-3 pr-1.5 font-mono text-[13px] text-slate-300 ring-1 ring-white/10">
                <span className="text-slate-500">DOI</span><span className="truncate">{a.doi}</span>
                <button type="button" onClick={copyDoi} aria-label={t('hero.copy')} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
                  {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                </button>
              </span>
              <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 font-semibold text-slate-900 hover:bg-violet-50">
                {t('hero.open_publisher')} <ExternalLink className="h-4 w-4" />
              </a>
              {sdgs.length > 0 && (
                <button type="button" onClick={() => analysisRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-2.5 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                  {t('hero.see_analysis')}
                </button>
              )}
            </div>
          </div>

          <div className="mx-auto w-full max-w-[420px]">
            {radarItems.length > 0 ? (
              <>
                <SdgRadar items={radarItems} selected={selected} onSelect={setSelected} className="w-full"
                  labels={{
                    aria: t('radar.aria'), confidence: t('radar.confidence'),
                    level: (l) => t(`levels.${String(l).toLowerCase()}`, { defaultValue: l }),
                    axes: Object.fromEntries(COMPONENTS.map((k) => [k, t(`components.${k}`)])),
                  }} />
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {radarItems.map((s) => (
                    <button key={s.sdg} type="button" onClick={() => setSelected(s.sdg)}
                      className={`inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[13px] font-medium ring-1 transition-colors ${
                        selected === s.sdg ? 'bg-white/15 text-white ring-white/30' : 'text-slate-400 ring-white/10 hover:text-white'}`}>
                      <SdgChip n={s.sdg} /> {s.confidence != null ? `${Math.round(s.confidence * 100)}%` : '—'}
                    </button>
                  ))}
                </div>
              </>
            ) : sdgs.length > 0 ? (
              <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-5">
                <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('radar.confidence_title')}</p>
                <ul className="space-y-3">
                  {sdgs.map((s) => (
                    <li key={s.sdg} className="flex items-center gap-3">
                      <SdgChip n={s.sdg} />
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                        <span className="block h-full rounded-full" style={{ width: `${Math.round((s.confidence ?? 0) * 100)}%`, backgroundColor: SDG_COLORS[s.sdg] }} />
                      </span>
                      <span className="w-10 text-right font-mono text-[13px] text-slate-300">{s.confidence != null ? `${Math.round(s.confidence * 100)}%` : '—'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex aspect-square w-full items-center justify-center rounded-full border border-dashed border-white/15 p-10 text-center text-slate-400">{t('radar.empty')}</div>
            )}
          </div>
        </div>

        {/* Pembacaan */}
        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((s, i) => (
              <div key={s.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {s.v === null || s.v === undefined ? '—' : s.text ? s.v : <CountUp value={s.v} format={fmt} />}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">
                  {t(`stats.${s.k}`)}{s.k === 'rank' && a.citationRank ? ` · ${a.citationRank.year}` : ''}
                </p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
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

        {/* AP-02 Analisis SDG */}
        <Panel className="p-6 sm:p-8">
          <div ref={analysisRef} className="scroll-mt-24" />
          <Eyebrow code="AP-02">{t('eyebrow.analysis')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('analysis.title')}</h2>
          <p className="mb-3 text-[14px] text-slate-500">{t('analysis.lead')}</p>
          {sdgs.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-slate-500">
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
                {Object.values(CONTRIBUTOR).filter((c) => c.key !== 'not_relevant').map((c) => (
                  <span key={c.key} className="inline-flex items-center gap-1" title={t(`contributor.${c.key}.desc`)}>
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true"><path d={c.d} fill="#475569" fillRule="evenodd" /></svg>
                    {t(`contributor.${c.key}.label`)}
                  </span>
                ))}
              </span>
            </div>
          )}
          {sdgs.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('analysis.empty')}</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {sdgs.map((s) => {
                const col = SDG_COLORS[s.sdg] ?? '#64748b';
                const on = selected === s.sdg;
                return (
                  <article key={s.sdg} onClick={() => setSelected(s.sdg)}
                    className={`cursor-pointer rounded-2xl border bg-white p-5 transition-all ${on ? 'border-transparent shadow-lg ring-2' : 'border-slate-200 hover:border-slate-300'}`}
                    style={{ ...(levelBg(s.level, col) ?? {}), ...(on ? { '--tw-ring-color': col } : {}) }}
                    title={s.level ? t('analysis.level', { level: t(`levels.${String(s.level).toLowerCase()}`, { defaultValue: s.level }) }) : undefined}>
                    <div className="flex items-start gap-3">
                      <SdgChip n={s.sdg} size="h-10 w-10 text-[14px]" />
                      <div className="min-w-0 flex-1">
                        <h3 className="font-semibold text-slate-900">SDG {s.sdg} · {t(`sdg_names.${s.sdg}`)}</h3>
                        {/* tingkat keyakinan & tipe kontribusi sebagai ikon (teks lengkap di tooltip & pembaca layar) */}
                        <div className="mt-1 flex items-center gap-2">
                          {s.level && (
                            <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white/70 px-2 ring-1 ring-inset ring-slate-200"
                              title={t('analysis.level', { level: t(`levels.${String(s.level).toLowerCase()}`, { defaultValue: s.level }) })}>
                              <LevelIcon level={s.level} color={col} />
                              <span className="sr-only">{t('analysis.level', { level: t(`levels.${String(s.level).toLowerCase()}`, { defaultValue: s.level }) })}</span>
                            </span>
                          )}
                          <ContributorIcon type={s.contributorType} color={col} t={t} />
                          {!s.level && !s.contributorType && <span className="text-[13px] text-slate-500">{t('analysis.no_detail')}</span>}
                        </div>
                      </div>
                      <span className="font-mono text-[22px] font-semibold text-slate-900">{s.confidence != null ? `${Math.round(s.confidence * 100)}%` : '—'}</span>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${Math.round((s.confidence ?? 0) * 100)}%`, backgroundColor: col }} />
                    </div>

                    {s.components && (
                      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
                        {COMPONENTS.map((k) => (
                          <div key={k}>
                            <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t(`components.${k}`)}</dt>
                            <dd className="mt-1 flex items-center gap-2">
                              <span className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-slate-700" style={{ width: `${Math.round((s.components[k] ?? 0) * 100)}%` }} /></span>
                              <span className="font-mono text-[12px] text-slate-700">{fmt2(s.components[k])}</span>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}

                    {s.pathway && <p className="mt-4 text-[13px] text-slate-600"><span className="font-semibold text-slate-700">{t('analysis.pathway')}:</span> {s.pathway}</p>}

                    {(s.evidence ?? []).length > 0 && (
                      <div className="mt-4 space-y-2">
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t('analysis.evidence')}</p>
                        {s.evidence.slice(0, 3).map((e, k) => (
                          <blockquote key={k} className="border-l-2 pl-3 text-[13px] leading-relaxed text-slate-600" style={{ borderColor: col }}>
                            <Evidence text={e.context || e.keyword} color={col} />
                          </blockquote>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {candidates.length > 0 && (
            <div className="mt-6 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
              <p className="mb-3 text-[13px] text-slate-600">{t('analysis.candidates')}</p>
              <div className="flex flex-wrap gap-2">
                {candidates.map((c) => (
                  <span key={c.sdg} className="inline-flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 text-[13px] text-slate-600 ring-1 ring-slate-200">
                    <SdgChip n={c.sdg} /> {c.score != null ? `${Math.round(c.score * 100)}%` : '—'}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* AP-03 Sitasi */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="AP-03">{t('eyebrow.citations')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('citations.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('citations.lead')}</p>
            <p className="font-mono text-[44px] font-semibold leading-none text-slate-900">{fmt(Math.max(a.citations ?? 0, links?.citations ?? 0))}</p>
            <p className="mt-2 text-[14px] text-slate-500">
              {a.citationRank
                ? t('citations.rank', { pct: a.citationRank.percentile, n: fmt(a.citationRank.cohort), year: a.citationRank.year })
                : t('citations.no_rank')}
            </p>
            {sources.length > 0 && (
              <div className="mt-6">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t('citations.sources')}</p>
                <Lollipop color="#8b5cf6"
                  rows={sources.sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ key: k, value: v, display: fmt(v), label: t(`sources.${k}`, { defaultValue: k }) }))} />
              </div>
            )}
          </Panel>

          {/* AP-04 Jurnal & bibliografi */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="AP-04">{t('eyebrow.journal')}</Eyebrow>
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
            {(j.subjectQuartiles ?? []).length > 0 && (
              <div className="mt-6">
                <h3 className="mb-1 text-[16px] font-semibold text-slate-900">{t('journal.subjects_title')}</h3>
                <p className="mb-4 text-[13px] text-slate-500">{t('journal.subjects_note')}</p>
                <SubjectQuartiles subjects={j.subjectQuartiles} />
              </div>
            )}
          </Panel>
        </div>

        {/* AP-05 Penulis */}
        {authors.length > 0 && (
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="AP-05">{t('eyebrow.authors')}</Eyebrow>
            <h2 className="mb-6 text-xl font-semibold text-slate-900">{t('authors.title', { n: authors.length })}</h2>
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {authors.map((p, k) => (
                <li key={`${p.name}-${k}`} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <span className="w-6 text-right font-mono text-[12px] text-slate-400">{p.position || k + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-900">
                      {p.orcid || p.sangiaId ? <Link to={p.orcid ? `/orcid/${p.orcid}` : `/sangiaid/${p.sangiaId}`} className="hover:text-indigo-700">{p.name}</Link> : p.name}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-400">
                      {[(p.position || k + 1) === 1 && t('authors.first'), p.corresponding && t('authors.corresponding'), p.orcid ? `ORCID ${p.orcid}` : t('authors.no_orcid'), p.sangiaId && `SID ${p.sangiaId}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {p.corresponding && <Mail className="h-4 w-4 shrink-0 text-violet-500" />}
                </li>
              ))}
            </ol>
          </Panel>
        )}

        {/* AP-06 Artikel terkait */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="AP-06">{t('eyebrow.related')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('related.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('related.lead')}</p>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('related.showing', { n: fmt(related.length) })}</p>
            {/* Pilihan tampilan: kartu (grid) atau daftar */}
            <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('related.view_label')}>
              {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${
                    view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
                  <Icon className="h-4 w-4" /> {t(`related.view_${v}`)}
                </button>
              ))}
            </div>
          </div>
          {related.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('related.empty')}</p>
          ) : view === 'grid' ? (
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

        {/* AP-07 Dikutip oleh · AP-08 Referensi */}
        <CitationLinksPanel code="AP-07" kind="cited_by" doi={a.doi} items={links?.citedBy} total={links?.citedByTotal ?? 0} t={t} fmt={fmt} wide={wide} />
        <CitationLinksPanel code="AP-08" kind="references" doi={a.doi} items={links?.references} total={links?.referencesTotal ?? 0} t={t} fmt={fmt} wide={wide} />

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
          <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-700"><BookOpen className="h-4 w-4" /> doi.org <ArrowUpRight className="h-3.5 w-3.5" /></a>
        </div>
      </div>
    </main>
  );
};

export default ArticleProfile;
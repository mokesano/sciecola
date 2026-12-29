import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HirschValue } from '../components/researchers/HirschDrawer';
import { ArrowLeft, ArrowUpRight, Building2, Download, ExternalLink, Globe2, LayoutGrid, List, MapPin, Quote, Users } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import ResearchSkyline from '../components/institutions/ResearchSkyline';
import { SDG_COLORS } from '../components/collaboration/NetworkCanvas';
import { CountUp, Lollipop, Reveal, Segmented, StackedColumns, at } from '../components/shared/Viz';
import RichText from '../components/shared/RichText';
import { usePageTitleDetail } from '../components/shared/PageTitle';
import useMediaQuery from '../hooks/useMediaQuery';
import { useTrackView } from '../hooks/useTrackActivity';
import { downloadCsv } from '../hooks/usePremium';
import PremiumAction from '../components/premium/PremiumAction';
import { doiPath } from '../utils/doi';
import { countryName } from '../utils/countryName';

/*
 * Profil institusi (/institutions/:kode). Kode = 11 angka acak unik (bukan id urut).
 * Data dari api/wrapper/institution_profile.php?id={kode}; semua angka dihitung dari
 * publikasi peneliti yang berafiliasi ke institusi ini di Sciecola. Field yang tidak diketahui
 * bernilai null dan tidak ditampilkan.
 */

const isCode = (v) => /^[1-9]\d{10}$/.test(String(v ?? ''));

const SdgChip = ({ n }) => (
  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white"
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

const InstitutionProfile = () => {
  const { institutionId: code } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('institution_profile');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale));
  const fmt2 = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const wide = useMediaQuery('(min-width: 1024px)');
  const pubsRef = useRef(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null); // 'invalid' | 'not_found' | 'failed'
  usePageTitleDetail(data?.institution?.name);
  const [trendMode, setTrendMode] = useState('total');
  const [pubView, setPubView] = useState('list');
  const [resView, setResView] = useState('grid');
  useTrackView('institution', data?.institution?.id ?? '', data?.institution?.name);

  const fetchProfile = useCallback(async () => {
    setLoading(true); setError(null);
    if (!isCode(code)) { setError('invalid'); setLoading(false); return; }
    try {
      const res = await fetch(`/api/institution_profile.php?id=${encodeURIComponent(code)}`);
      const d = await res.json().catch(() => null);
      if (res.ok && d?.status === 'success') {
        setData(d);
        // kode institusi yang sudah digabung (ROR sama) → alamat institusi kanoniknya
        if (d.institution?.id && d.institution.id !== code) navigate(`/institutions/${d.institution.id}`, { replace: true });
      } else setError(res.status === 404 ? 'not_found' : res.status === 400 ? 'invalid' : 'failed');
    } catch (err) {
      console.error('[InstitutionProfile] fetch failed:', err);
      setError('failed');
    } finally {
      setLoading(false);
    }
  }, [code]);
  useEffect(() => { fetchProfile(); }, [fetchProfile]);

  const trend = useMemo(() => (Array.isArray(data?.publication_trend) ? data.publication_trend : []), [data]);

  if (loading) {
    return (
      <main className="w-full bg-slate-50/50">
        <section className="bg-[#040d12] pt-[60px]">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-24 text-slate-400 sm:px-6 lg:px-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" /> {t('loading')}
          </div>
        </section>
      </main>
    );
  }

  if (error || !data) {
    const kind = error ?? 'failed';
    return (
      <main className="w-full bg-slate-50/50 pb-16">
        <section className="bg-[#040d12] pt-[60px] text-white">
          <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
            <Building2 className="mx-auto mb-6 h-12 w-12 text-slate-600" />
            <h1 className="text-3xl font-semibold">{t(`error.${kind}.title`)}</h1>
            <p className="mx-auto mt-4 max-w-xl text-[17px] text-slate-400">{t(`error.${kind}.message`, { code })}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {kind === 'failed' && <button type="button" onClick={fetchProfile} className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-cyan-50">{t('error.retry')}</button>}
              <Link to="/institutions" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                <ArrowLeft className="h-4 w-4" /> {t('error.back')}
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const inst = data.institution;
  const s = data.statistics ?? {};
  const sdgs = Array.isArray(data.sdgs) ? data.sdgs : [];
  const researchers = Array.isArray(data.top_researchers) ? data.top_researchers : [];
  const pubs = Array.isArray(data.top_publications) ? data.top_publications : [];
  const journals = Array.isArray(data.journals) ? data.journals : [];
  const collab = Array.isArray(data.collaborators) ? data.collaborators : [];
  const news = Array.isArray(data.news) ? data.news : [];
  const place = [inst.city, countryName(inst.country)].filter(Boolean).join(', ');
  const years = s.firstYear && s.lastYear ? (s.firstYear === s.lastYear ? String(s.firstYear) : `${s.firstYear}–${s.lastYear}`) : null;
  const thisYear = new Date().getFullYear();
  const trend12 = trend.slice(-12);

  const readout = [
    { k: 'researchers', v: s.researchers },
    { k: 'publications', v: s.publications },
    { k: 'citations', v: s.citations },
    { k: 'cpp', v: s.cpp, dec: true },
    { k: 'hindex', v: s.hIndex },
    { k: 'sdgs', v: s.sdgCount },
  ];
  const identity = [
    { k: 'acronym', v: inst.acronym },
    { k: 'type', v: inst.type ? t(`types.${inst.type}`, { defaultValue: inst.type }) : null },
    { k: 'location', v: place || null },
    { k: 'established', v: inst.established },
    { k: 'rector', v: inst.rector },
    { k: 'faculties', v: inst.faculties != null ? fmt(inst.faculties) : null },
    { k: 'students', v: inst.students != null ? fmt(inst.students) : null },
    { k: 'lecturers', v: inst.lecturers != null ? fmt(inst.lecturers) : null },
    { k: 'ror', v: inst.rorId, href: inst.rorId ? (String(inst.rorId).startsWith('http') ? inst.rorId : `https://ror.org/${inst.rorId}`) : null, mono: true },
    { k: 'scopus', v: inst.scopusId, mono: true },
    { k: 'code', v: inst.id, mono: true },
  ].filter((r) => r.v !== null && r.v !== undefined && r.v !== '');

  // Laporan institusi (CSV) — fitur premium yang sama dengan sebelumnya ("institution_report").
  const exportReport = () => {
    const rows = [
      ['Sciecola — Laporan Institusi', inst.name], ['Kode', inst.id], ['Dibuat', new Date().toISOString()], [],
      ['Ringkasan'], ['Peneliti', s.researchers], ['Publikasi', s.publications], ['Terpetakan SDG', s.withSdg], ['Sitasi', s.citations],
      ['Sitasi per publikasi', s.cpp ?? ''], ['h-index', s.hIndex], ['i10-index', s.i10Index], ['Jurnal', s.journals], ['Institusi kolaborator', s.collaborations], [],
      ['Sebaran SDG'], ['SDG', 'Publikasi', '% publikasi'], ...sdgs.map((x) => [x.sdg, x.articles, x.share]), [],
      ['Tren publikasi'], ['Tahun', 'Publikasi', 'Terpetakan SDG', 'Sitasi'], ...trend.map((r) => [r.year, r.publications, r.withSdg, r.citations]), [],
      ['Peneliti'], ['ORCID', 'Nama', 'Publikasi', 'Sitasi', 'h-index'], ...researchers.map((r) => [r.orcid, r.name, r.articles, r.citations, r.hIndex ?? '']), [],
      ['Publikasi teratas'], ['DOI', 'Judul', 'Tahun', 'Sitasi'], ...pubs.map((p) => [p.doi, p.title.replace(/<[^>]*>/g, ''), p.year ?? '', p.citations]),
    ];
    const slug = String(inst.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    downloadCsv(`sciecola-institusi-${slug}-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: identitas + cakrawala riset ── */}
      <section className="relative overflow-hidden bg-[#040d12] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 78% 75%, rgba(34,211,238,0.14), transparent 50%), radial-gradient(ellipse at 20% 0%, rgba(245,158,11,0.08), transparent 50%)' }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 opacity-40"
          style={{ backgroundImage: 'linear-gradient(rgba(34,211,238,0.10) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.10) 1px, transparent 1px)', backgroundSize: '40px 40px', transform: 'perspective(400px) rotateX(60deg)', transformOrigin: 'bottom', maskImage: 'linear-gradient(0deg, black, transparent)', WebkitMaskImage: 'linear-gradient(0deg, black, transparent)' }} />

        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:px-8 lg:py-14">
          <div className="min-w-0">
            <nav className="mb-8 flex min-w-0 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="shrink-0 hover:text-cyan-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <Link to="/institutions" className="shrink-0 hover:text-cyan-300">{t('breadcrumb.institutions')}</Link>
              <span className="text-slate-700">/</span>
              <span className="truncate text-slate-300">{inst.id}</span>
            </nav>
            <div className="mb-5 flex flex-wrap items-center gap-2">
              {inst.type && <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[13px] font-medium text-cyan-200">{t(`types.${inst.type}`, { defaultValue: inst.type })}</span>}
              {inst.acronym && <span className="rounded-md bg-white/10 px-2.5 py-1 font-mono text-[12px] font-bold text-white">{inst.acronym}</span>}
              {inst.established && <span className="rounded-full border border-white/15 px-3 py-1 text-[13px] text-slate-300">{t('hero.established', { y: inst.established })}</span>}
            </div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{inst.name}</h1>
            {inst.motto && <p className="mt-4 text-[15px] italic text-slate-400">“{inst.motto}”</p>}
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-300">
              {s.publications > 0 ? t('hero.summary', { r: fmt(s.researchers), p: fmt(s.publications), years: years ?? '—', sdgs: fmt(s.sdgCount) }) : t('hero.summary_empty', { r: fmt(s.researchers) })}
            </p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-slate-400">
              {place && <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-slate-500" />{place}</li>}
              {inst.website && <li><a href={inst.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-white"><Globe2 className="h-4 w-4 text-slate-500" />{inst.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a></li>}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => pubsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg shadow-cyan-500/10 hover:bg-cyan-50">
                {t('hero.cta_pubs')}
              </button>
              <PremiumAction feature="institution_report" params={{ institution: String(inst.id) }} onClick={exportReport}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-6 py-3 font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
                <Download className="h-4 w-4" /> {t('hero.cta_export')}
              </PremiumAction>
            </div>
          </div>

          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-5">
            <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('skyline.title')}</p>
            {trend.length > 0 ? (
              <ResearchSkyline trend={trend} fmt={fmt}
                labels={{
                  aria: t('skyline.aria'), hint: t('skyline.hint'),
                  pubs: (n) => t('skyline.pubs', { n }), sdg: (n) => t('skyline.sdg', { n }), cites: (n) => t('skyline.cites', { n }),
                  legend_sdg: t('skyline.legend_sdg'), legend_other: t('skyline.legend_other'), legend_cites: t('skyline.legend_cites'),
                }} />
            ) : <p className="py-24 text-center text-slate-500">{t('skyline.empty')}</p>}
          </div>
        </div>

        <div className="relative border-t border-white/10">
          <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
            {readout.map((r, i) => (
              <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0" style={at(i * 70, 500)}>
                <p className="font-mono text-[24px] font-semibold leading-none text-white">
                  {r.v === null || r.v === undefined ? '—' : r.dec ? fmt2(r.v)
                    : r.k === 'hindex' && code ? <HirschValue institution={code} name={inst.name} shown={r.v}><CountUp value={r.v} format={fmt} /></HirschValue>
                      : <CountUp value={r.v} format={fmt} />}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        <p className="text-[13px] text-slate-500">{t('note')}</p>

        <div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
          {/* I-01 Tren */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="I-01">{t('eyebrow.trend')}</Eyebrow>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">{t('trend.title')}</h2>
                <p className="mt-1 text-[14px] text-slate-500">{t('trend.lead')}</p>
              </div>
              <Segmented label={t('trend.mode_label')} value={trendMode} onChange={setTrendMode}
                options={[{ value: 'total', label: t('trend.total') }, { value: 'pct', label: t('trend.pct') }]} />
            </div>
            {trend12.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t('trend.empty')}</p>
            ) : (
              <StackedColumns mode={trendMode} height={240} colors={{ a: '#06b6d4', track: '#e2e8f0' }} hatchLabel={t('trend.partial')}
                cols={trend12.map((r) => ({ key: r.year, label: trend12.length > 10 ? `'${String(r.year).slice(2)}` : String(r.year), a: r.withSdg, b: Math.max(0, r.publications - r.withSdg), partial: r.year === thisYear, row: r }))}
                renderTip={(c) => (
                  <>
                    <p className="font-mono text-[12px] text-slate-400">{c.row.year}</p>
                    <p className="mt-1"><span className="font-semibold text-white">{fmt(c.row.publications)}</span> {t('trend.tip_pubs')}</p>
                    <p><span className="font-semibold text-cyan-300">{fmt(c.row.withSdg)}</span> {t('trend.tip_sdg')}</p>
                    <p><span className="font-semibold text-amber-300">{fmt(c.row.citations)}</span> {t('trend.tip_cites')}</p>
                  </>
                )} />
            )}
          </Panel>

          {/* I-02 SDG */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="I-02">{t('eyebrow.sdg')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('sdg.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('sdg.lead', { n: fmt(s.publications) })}</p>
            {sdgs.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('sdg.empty')}</p> : (
              <Lollipop max={s.publications || undefined}
                rows={sdgs.slice(0, 10).map((x) => ({
                  key: x.sdg, value: x.articles, color: SDG_COLORS[x.sdg],
                  display: `${fmt(x.articles)} · ${Number(x.share).toLocaleString(locale, { maximumFractionDigits: 1 })}%`,
                  label: <span className="block truncate">SDG {x.sdg} <span className="font-normal text-slate-500">· {t(`sdg_names.${x.sdg}`)}</span></span>,
                }))} />
            )}
          </Panel>
        </div>

        {/* I-03 Peneliti */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="I-03">{t('eyebrow.researchers')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('researchers.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('researchers.lead')}</p>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('researchers.showing', { n: fmt(researchers.length), total: fmt(s.researchers) })}</p>
            <ViewToggle view={resView} setView={setResView} t={t} />
          </div>
          {researchers.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('researchers.empty')}</p>
            : resView === 'grid' ? (
              <Reveal key="rg" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {researchers.map((r, i) => (
                  <article key={r.orcid} className="viz-fade rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-indigo-300 hover:shadow-md" style={at(i * 40, 450)}>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-indigo-600 font-mono text-[13px] font-bold text-white">
                        {r.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <Link to={`/orcid/${r.orcid}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{r.name}</Link>
                        <p className="truncate font-mono text-[11px] text-slate-400">{r.orcid}</p>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      {[{ k: 'pubs', v: fmt(r.articles) }, { k: 'cites', v: fmt(r.citations) }, { k: 'hindex', v: r.hIndex != null ? <HirschValue orcid={r.orcid} name={r.name} shown={r.hIndex}>{r.hIndex}</HirschValue> : '—' }].map((m) => (
                        <div key={m.k} className="rounded-lg bg-slate-50 py-2">
                          <p className="font-mono text-[15px] font-semibold text-slate-900">{m.v}</p>
                          <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t(`researchers.${m.k}`)}</p>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </Reveal>
            ) : (
              <Reveal key="rl" as="ol" className="divide-y divide-slate-100">
                {researchers.map((r, i) => (
                  <li key={r.orcid} className="viz-fade grid grid-cols-[28px_1fr_auto] items-center gap-3 py-3" style={at(i * 30, 400)}>
                    <span className="font-mono text-[12px] text-slate-400">{i + 1}</span>
                    <div className="min-w-0">
                      <Link to={`/orcid/${r.orcid}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{r.name}</Link>
                      <p className="truncate font-mono text-[11px] text-slate-400">{r.orcid}</p>
                    </div>
                    <p className="text-right font-mono text-[13px] text-slate-600">
                      <span className="font-semibold text-slate-900">{fmt(r.articles)}</span> {t('researchers.pubs').toLowerCase()} · {fmt(r.citations)} {t('researchers.cites').toLowerCase()}{r.hIndex != null && <> · h <HirschValue orcid={r.orcid} name={r.name} shown={r.hIndex}>{r.hIndex}</HirschValue></>}
                    </p>
                  </li>
                ))}
              </Reveal>
            )}
        </Panel>

        {/* I-04 Publikasi teratas */}
        <Panel className="p-6 sm:p-8">
          <div ref={pubsRef} className="scroll-mt-24" />
          <Eyebrow code="I-04">{t('eyebrow.publications')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('publications.title')}</h2>
          <p className="mb-5 text-[14px] text-slate-500">{t('publications.lead')}</p>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-400">{t('publications.showing', { n: fmt(pubs.length), total: fmt(s.publications) })}</p>
            <ViewToggle view={pubView} setView={setPubView} t={t} />
          </div>
          {pubs.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('publications.empty')}</p>
            : pubView === 'grid' ? (
              <Reveal key="pg" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {pubs.map((p, i) => (
                  <article key={p.doi} className="viz-fade flex flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg" style={at(i * 45, 450)}>
                    <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">
                      <span>#{i + 1} · {p.year ?? '—'}</span>
                      <span className="inline-flex items-center gap-1 text-[13px] font-semibold normal-case tracking-normal text-slate-900"><Quote className="h-3.5 w-3.5 text-slate-400" />{fmt(p.citations)}</span>
                    </div>
                    <h3 className="mt-2 line-clamp-3 text-[15px] font-semibold leading-snug text-slate-900"><Link to={doiPath(p.doi)} className="hover:text-indigo-700"><RichText text={p.title} /></Link></h3>
                    {p.journal && <p className="mt-1 truncate text-[13px] text-slate-500">{p.journalIssn ? <Link to={`/journals/${p.journalIssn}`} className="hover:text-indigo-700">{p.journal}</Link> : p.journal}</p>}
                    <div className="mt-auto flex flex-wrap gap-1 pt-4">{p.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>
                  </article>
                ))}
              </Reveal>
            ) : (
              <Reveal key="pl" as="ol" className="divide-y divide-slate-100">
                {pubs.map((p, i) => (
                  <li key={p.doi} className={`viz-fade grid items-center gap-x-4 gap-y-2 py-4 ${wide ? 'grid-cols-[40px_1fr_auto_80px]' : 'grid-cols-[28px_1fr_auto]'}`} style={at(i * 35, 400)}>
                    <span className="font-mono text-[12px] font-semibold text-slate-400">#{i + 1}</span>
                    <div className="min-w-0">
                      <Link to={doiPath(p.doi)} className="line-clamp-2 font-semibold leading-snug text-slate-900 hover:text-indigo-700"><RichText text={p.title} /></Link>
                      <p className="mt-1 truncate text-[13px] text-slate-500">{[p.year, p.journal].filter(Boolean).join(' · ')}</p>
                      {!wide && p.sdgs.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{p.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>}
                    </div>
                    {wide && <div className="flex flex-wrap justify-end gap-1">{p.sdgs.map((n) => <SdgChip key={n} n={n} />)}</div>}
                    <div className="text-right">
                      <p className="font-mono text-[15px] font-semibold text-slate-900">{fmt(p.citations)}</p>
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">{t('publications.citations')}</p>
                    </div>
                  </li>
                ))}
              </Reveal>
            )}
        </Panel>

        <div className="grid items-start gap-8 lg:grid-cols-2">
          {/* I-05 Jurnal */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="I-05">{t('eyebrow.journals')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('journals.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('journals.lead', { n: fmt(s.journals) })}</p>
            {journals.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('journals.empty')}</p> : (
              <Lollipop color="#6366f1"
                rows={journals.map((j, k) => ({
                  key: `${j.name}-${k}`, value: j.articles, display: fmt(j.articles),
                  label: j.issn ? <Link to={`/journals/${j.issn}`} className="block truncate hover:text-indigo-700">{j.name}</Link> : <span className="block truncate">{j.name}</span>,
                }))} />
            )}
          </Panel>

          {/* I-06 Kolaborasi */}
          <Panel className="p-6 sm:p-8">
            <Eyebrow code="I-06">{t('eyebrow.collab')}</Eyebrow>
            <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('collab.title')}</h2>
            <p className="mb-6 text-[14px] text-slate-500">{t('collab.lead', { n: fmt(s.collaborations) })}</p>
            {collab.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{t('collab.empty')}</p> : (
              <Lollipop color="#10b981"
                rows={collab.map((c) => ({
                  key: c.id, value: c.shared, display: fmt(c.shared),
                  label: (
                    <Link to={`/institutions/${c.id}`} className="block truncate hover:text-indigo-700">
                      {c.name}{c.country && <span className="font-normal text-slate-500"> · {countryName(c.country)}</span>}
                    </Link>
                  ),
                }))} />
            )}
          </Panel>
        </div>

        {/* I-07 Identitas */}
        <Panel className="p-6 sm:p-8">
          <Eyebrow code="I-07">{t('eyebrow.identity')}</Eyebrow>
          <h2 className="mb-6 text-xl font-semibold text-slate-900">{t('identity.title')}</h2>
          <dl className="grid gap-px overflow-hidden rounded-xl bg-slate-200 ring-1 ring-slate-200 sm:grid-cols-2 lg:grid-cols-4">
            {identity.map((r) => (
              <div key={r.k} className="bg-white px-4 py-3.5">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">{t(`identity.${r.k}`)}</dt>
                <dd className={`mt-1.5 text-[15px] text-slate-900 ${r.mono ? 'font-mono' : ''}`}>
                  {r.href ? <a href={r.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-700 hover:underline">{r.v}<ExternalLink className="h-3.5 w-3.5" /></a> : r.v}
                </dd>
              </div>
            ))}
          </dl>
          {news.length > 0 && (
            <div className="mt-8">
              <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('identity.news')}</p>
              <ul className="divide-y divide-slate-100">
                {news.map((n, k) => (
                  <li key={k} className="py-3">
                    <p className="font-semibold text-slate-900"><RichText text={n.title} /></p>
                    <p className="mt-0.5 text-[13px] text-slate-500">{[n.date, n.category].filter(Boolean).join(' · ')}</p>
                    {n.description && <p className="mt-1 text-[14px] text-slate-600">{n.description}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-4 text-[13px]">
            <Link to="/institutions" className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-700"><ArrowLeft className="h-4 w-4" /> {t('error.back')}</Link>
            <span className="inline-flex items-center gap-1.5 text-slate-400"><Users className="h-4 w-4" />{t('identity.updated', { time: data.timestamp ? new Date(data.timestamp).toLocaleString(locale) : '—' })}</span>
            {inst.website && <a href={inst.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-700">{t('identity.website')} <ArrowUpRight className="h-3.5 w-3.5" /></a>}
          </div>
        </Panel>
      </div>
    </main>
  );
};

export default InstitutionProfile;
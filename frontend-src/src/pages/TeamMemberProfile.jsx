import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowUpRight, Building2, Mail, MapPin } from 'lucide-react';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { SdgIcon } from '../components/shared/SdgAnalysis';
import VerifiedBadge from '../components/researchers/VerifiedBadge';
import { CountUp } from '../components/shared/Viz';
import { countryFlag } from '../components/rankings/countryFlag';
import { countryName } from '../utils/countryName';
import TeamPortrait from '../components/teams/TeamPortrait';

/*
 * /about/teams/:slug — profil anggota tim dengan bahasa visual yang sama dengan profil peneliti:
 * hero gelap (potret besar 4:5 — foto yang sama dengan galeri /about/teams — identitas, ID peneliti,
 * metrik), lalu panel berkode TM-0n. Biografi & keahlian: isian admin, atau bila kosong biografi
 * dan kata kunci peneliti sendiri (dikirim API sebagai long_bio/expertise, bio_source='researcher').
 * Data: /api/wrapper/team_member_profile.php (anggota + TeamEnrich: institusi, negara, metrik).
 */

/** ID peneliti — masing-masing dengan warna sumbernya; yang kosong dilewati. */
const identifiersOf = (m) => [
  m.orcid && { key: 'ORCID', value: m.orcid, color: '#A6CE39', href: `https://orcid.org/${m.orcid}`, external: true },
  m.scopus_id && { key: 'Scopus', value: m.scopus_id, color: '#E9711C', href: `/scopus/${m.scopus_id}` },
  m.sinta_id && { key: 'SINTA', value: m.sinta_id, color: '#3B82F6', href: `/sinta/${m.sinta_id}` },
  m.researcherid && { key: 'ResearcherID', value: m.researcherid, color: '#8B5CF6', href: `/researcherid/${m.researcherid}` },
].filter(Boolean);

const Fact = ({ label, children }) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5">
    <dt className="shrink-0 text-[13px] text-slate-500">{label}</dt>
    <dd className="text-right text-[14px] font-medium text-slate-900">{children}</dd>
  </div>
);

const Shell = ({ children }) => (
  <main className="min-h-screen bg-slate-50/50 px-4 pb-24 pt-[92px] sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl">{children}</div></main>
);

const TeamMemberProfile = () => {
  const { memberSlug } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('team_member');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(locale) : '—');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/wrapper/team_member_profile.php?slug=${encodeURIComponent(memberSlug)}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok || json.status !== 'success' || !json.member?.id) throw new Error(json.message || `HTTP ${r.status}`);
        return json;
      })
      .then((json) => {
        // URL lama (tm-{id}, id angka, atau slug sebelum diedit) → ganti ke slug kanonik tanpa memuat ulang.
        const canonical = json.member?.slug;
        if (canonical && canonical !== memberSlug) navigate(`/about/teams/${encodeURIComponent(canonical)}`, { replace: true });
        setData(json);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [memberSlug, navigate]);

  if (loading) {
    return (
      <Shell>
        <Panel className="flex items-center justify-center gap-3 py-20 text-[15px] text-slate-500">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" /> {t('loading')}
        </Panel>
      </Shell>
    );
  }

  if (error || !data?.member) {
    return (
      <Shell>
        <Panel className="mx-auto max-w-3xl px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{t('not_found.title')}</h2>
          <p className="mt-2 text-[15px] text-slate-500">{t('not_found.subtitle')} <span className="font-mono text-slate-900">{memberSlug}</span>.</p>
          <Link to="/about/teams" className="mt-6 inline-flex items-center rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white hover:bg-indigo-700">
            {t('not_found.button')}
          </Link>
        </Panel>
      </Shell>
    );
  }

  const m = data.member;
  const education = data.education ?? [];
  const achievements = data.achievements ?? [];
  const expertise = m.expertise ?? [];
  const x = m.metrics ?? null;
  const sdgs = (m.sdg_focus ?? []).length ? m.sdg_focus.map((n) => ({ sdg: Number(n) })) : (x?.sdgs ?? []);
  const social = Object.entries(m.social ?? {}).filter(([, v]) => v);
  const ids = identifiersOf(m);
  const place = m.country ? `${countryFlag(m.country)} ${countryName(m.country)}`.trim() : (m.location || null);

  // bio yang hanya mengulang jabatan diperlakukan kosong
  const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const shortBio = norm(m.bio) && norm(m.bio) !== norm(m.position) ? m.bio : null;
  const aboutText = m.long_bio || shortBio;
  const groupLabel = m.department || null; // nama kelompok dari data master admin

  const years = x?.firstYear && x?.lastYear ? (x.firstYear === x.lastYear ? String(x.firstYear) : `${x.firstYear}–${x.lastYear}`) : null;
  const readout = [
    x && { k: 'publications', v: x.publications, num: true },
    x && { k: 'citations', v: x.citations, num: true },
    x && { k: 'hindex', v: x.hIndex, num: true },
    m.joined_year > 0 && { k: 'joined', v: String(m.joined_year) },
    !x && years && { k: 'active', v: years },
  ].filter(Boolean);

  let code = 0;
  const nextCode = () => `TM-${String(++code).padStart(2, '0')}`;

  return (
    <main className="min-h-screen w-full bg-slate-50/50 pb-20">
      {/* Hero gelap — identitas, ID peneliti, metrik */}
      <section className="relative overflow-hidden bg-slate-950 pt-[68px] text-white">
        <div className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage: 'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse at 30% 0%, black 30%, transparent 75%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 30% 0%, black 30%, transparent 75%)',
          }} />
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-600/30 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-10 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 lg:px-8">
          <nav className="mb-10 flex flex-wrap items-center gap-2 font-mono text-[12px] uppercase tracking-widest text-slate-400">
            <Link to="/" className="hover:text-cyan-300">{t('breadcrumb.home')}</Link><span className="text-slate-600">/</span>
            <Link to="/about" className="hover:text-cyan-300">{t('breadcrumb.about')}</Link><span className="text-slate-600">/</span>
            <Link to="/about/teams" className="hover:text-cyan-300">{t('breadcrumb.teams')}</Link><span className="text-slate-600">/</span>
            <span className="max-w-[220px] truncate text-slate-200">{m.name}</span>
          </nav>

          <div className="grid gap-8 lg:grid-cols-[15rem_1fr] lg:items-start xl:grid-cols-[16rem_1fr_19rem]">
            {/* Potret — sama dengan galeri /about/teams (TeamPortrait, rasio 4:5) */}
            <div className="relative aspect-[4/5] w-48 overflow-hidden rounded-2xl shadow-2xl shadow-indigo-950/50 ring-1 ring-white/15 sm:w-56 lg:w-full">
              <TeamPortrait name={m.name} photo={m.photo} hover={false} eager initialsClassName="text-7xl" />
            </div>
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
              <div className="min-w-0">
                {groupLabel && (
                  <p className="mb-3 inline-flex max-w-full items-center rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-300">
                    <span className="truncate">{groupLabel}</span>
                  </p>
                )}
                <h1 className="flex flex-wrap items-center gap-2 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                  {m.name} <VerifiedBadge verified={m.verified} title={t('verified')} className="h-6 w-6" tone="text-sky-400" />
                </h1>
                {m.position && (
                  <p className="mt-2 bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-lg font-medium text-transparent">{m.position}</p>
                )}
                <div className="mt-4 space-y-1 text-[15px] text-slate-300">
                  {m.institution && (
                    <p className="flex items-center gap-2"><Building2 className="h-4 w-4 shrink-0 text-slate-500" />
                      {m.institution.code
                        ? <Link to={`/institutions/${m.institution.code}`} className="hover:text-white">{m.institution.name}</Link>
                        : m.institution.name}
                    </p>
                  )}
                  {place && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0 text-slate-500" />{place}</p>}
                  {m.email && <p className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-slate-500" /><a href={`mailto:${m.email}`} className="hover:text-white">{m.email}</a></p>}
                </div>
                {(ids.length > 0 || social.length > 0) && (
                  <ul className="mt-5 flex flex-wrap gap-2">
                    {ids.map((id) => {
                      const inner = (<><span className="h-2 w-2 rounded-full" style={{ backgroundColor: id.color }} /><span className="font-semibold text-slate-200">{id.key}</span><span className="font-mono text-slate-400">{id.value}</span></>);
                      const cls = 'inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[12px] hover:border-white/25';
                      return (
                        <li key={id.key}>
                          {id.external
                            ? <a href={id.href} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>
                            : <Link to={id.href} className={cls}>{inner}</Link>}
                        </li>
                      );
                    })}
                    {social.map(([k, v]) => (
                      <li key={k}><a href={v} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[12px] capitalize text-slate-200 hover:border-white/25">{k}</a></li>
                    ))}
                  </ul>
                )}
                {m.orcid && (
                  <Link to={`/orcid/${m.orcid}`}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-[14px] font-semibold text-slate-900 transition-colors hover:bg-cyan-50">
                    {t('open_researcher')} <ArrowUpRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>

            {readout.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur lg:col-start-2 xl:col-start-auto">
                <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.2em] text-slate-400">{t('metrics.title')}</p>
                <dl className="grid grid-cols-2 gap-3">
                  {readout.map((r) => (
                    <div key={r.k} className="rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3">
                      <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{t(`metrics.${r.k}`)}</dt>
                      <dd className="mt-1 font-mono text-2xl font-semibold text-white">{r.num ? <CountUp value={r.v} format={fmt} /> : r.v}</dd>
                    </div>
                  ))}
                </dl>
                {x && <p className="mt-3 text-[12px] text-slate-500">{t('metrics.note')}</p>}
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="relative z-10 mx-auto -mt-6 grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-3 lg:px-8">
        <div className="space-y-6 lg:col-span-2">
          {aboutText && (
            <Panel className="p-6">
              <Eyebrow code={nextCode()}>{t('section.about')}</Eyebrow>
              <p className="whitespace-pre-line text-[15px] leading-[1.75] text-slate-700">{aboutText}</p>
              {m.bio_source === 'researcher' && aboutText === m.long_bio && (
                <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{t('bio_from_profile')}</p>
              )}
            </Panel>
          )}

          {(expertise.length > 0 || sdgs.length > 0) && (
            <Panel className="p-6">
              <Eyebrow code={nextCode()}>{t('section.expertise')}</Eyebrow>
              {expertise.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {expertise.map((e, i) => <li key={i} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[13px] font-medium text-slate-700">{e}</li>)}
                </ul>
              )}
              {sdgs.length > 0 && (
                <div className={expertise.length > 0 ? 'mt-6' : ''}>
                  <p className="mb-3 text-[13px] font-semibold text-slate-900">{(m.sdg_focus ?? []).length ? t('section.sdg_focus') : t('section.sdg_pubs')}</p>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {sdgs.map((s) => (
                      <li key={s.sdg} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
                        <SdgIcon n={s.sdg} className="h-9 w-9" />
                        <span className="min-w-0 flex-1 text-[14px] text-slate-800">
                          <span className="font-semibold">SDG {s.sdg}</span> · {t(`sdg_analysis.names.${s.sdg}`, { ns: 'common_ui' })}
                        </span>
                        {s.articles != null && <span className="font-mono text-[12px] text-slate-500">{t('sdg_articles', { count: s.articles })}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Panel>
          )}

          {education.length > 0 && (
            <Panel className="p-6">
              <Eyebrow code={nextCode()}>{t('section.education')}</Eyebrow>
              <ol className="space-y-4">
                {education.map((edu, i) => (
                  <li key={i} className="grid grid-cols-[3.5rem_1fr] gap-4 border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                    <span className="pt-0.5 font-mono text-[13px] tabular-nums text-slate-500">{edu.graduation > 0 ? edu.graduation : '—'}</span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-slate-900">{edu.degree}{edu.field ? ` — ${edu.field}` : ''}</p>
                      {edu.institution && <p className="mt-0.5 text-[14px] text-slate-500">{edu.institution}</p>}
                      {edu.honors && <p className="mt-1 text-[13px] italic text-slate-500">{edu.honors}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          )}

          {achievements.length > 0 && (
            <Panel className="p-6">
              <Eyebrow code={nextCode()}>{t('section.achievements')}</Eyebrow>
              <ol className="space-y-4">
                {achievements.map((a, i) => (
                  <li key={i} className="grid grid-cols-[3.5rem_1fr] gap-4 border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                    <span className="pt-0.5 font-mono text-[13px] tabular-nums text-slate-500">{a.year > 0 ? a.year : '—'}</span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-slate-900">{a.title}</p>
                      {a.issuer && <p className="mt-0.5 text-[14px] text-slate-500">{a.issuer}</p>}
                      {a.description && <p className="mt-1 text-[14px] leading-relaxed text-slate-500">{a.description}</p>}
                      {a.proof_url && <a href={a.proof_url} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-block text-[13px] text-indigo-600 hover:underline">{t('achievement.proof')}</a>}
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          )}

          {!aboutText && expertise.length === 0 && sdgs.length === 0 && education.length === 0 && achievements.length === 0 && (
            <Panel className="px-6 py-10 text-center text-[14px] text-slate-500">{t('empty')}</Panel>
          )}
        </div>

        <aside className="space-y-4 lg:col-span-1">
          <div className="lg:sticky lg:top-24">
            <Panel className="p-6">
              <Eyebrow code="TM-ID">{t('section.membership')}</Eyebrow>
              <dl className="divide-y divide-slate-100">
                {m.code && <Fact label={t('meta.code')}><span className="font-mono">{m.code}</span></Fact>}
                {groupLabel && <Fact label={t('meta.department')}>{groupLabel}</Fact>}
                {m.position && <Fact label={t('meta.role')}>{m.position}</Fact>}
                {m.joined_year > 0 && <Fact label={t('meta.joined_label')}><span className="tabular-nums">{m.joined_year}</span></Fact>}
                {place && <Fact label={t('meta.location')}>{place}</Fact>}
                {years && <Fact label={t('meta.active')}><span className="tabular-nums">{years}</span></Fact>}
              </dl>
            </Panel>
            <Link to="/about/teams" className="mt-4 inline-flex items-center gap-2 text-[14px] font-medium text-slate-500 hover:text-indigo-700">
              <ArrowLeft className="h-4 w-4" /> {t('back')}
            </Link>
          </div>
        </aside>
      </div>
    </main>
  );
};

export default TeamMemberProfile;

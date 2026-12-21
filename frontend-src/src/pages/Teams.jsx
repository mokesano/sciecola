import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Users } from 'lucide-react';
import MetricHero, { Eyebrow, Panel } from '../components/layout/MetricHero';

/* ─── helpers ────────────────────────────────────────────────────────────── */

function getInitials(name) {
  return (name ?? '').replace(/^(Dr\.|Prof\.|Drs\.|Ir\.)\s+/i, '')
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map(w => w[0]).join('').toUpperCase();
}

/*
 * Grid mengikuti jumlah anggota di grup, bukan dikunci empat kolom. Satu
 * anggota di grid empat kolom menyisakan tiga sel kosong. Kelas ditulis utuh
 * supaya tetap terbaca pemindai kelas Tailwind.
 */
function gridForCount(n) {
  if (n === 1) return 'grid-cols-1 max-w-xs';
  if (n === 2) return 'grid-cols-1 sm:grid-cols-2 max-w-xl';
  if (n === 3) return 'grid-cols-2 sm:grid-cols-3 max-w-3xl';
  if (n === 4) return 'grid-cols-2 sm:grid-cols-4 max-w-4xl';
  return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';
}

/* ─── portrait ───────────────────────────────────────────────────────────── */
const Portrait = ({ photo, name }) => {
  const [err, setErr] = useState(false);
  const showImage = photo && !err;
  return (
    <div className="relative mx-auto h-28 w-28">
      {/* Cincin gradien yang menyala saat kartu disorot */}
      <div className="absolute -inset-1 rounded-full bg-gradient-to-tr from-indigo-500 via-cyan-400 to-emerald-400 opacity-0 blur-[2px] transition-opacity duration-300 group-hover:opacity-100" />
      <div className="relative h-28 w-28 overflow-hidden rounded-full bg-slate-900 ring-2 ring-white">
        {showImage ? (
          <img src={photo} alt={name} onError={() => setErr(true)}
            className="h-full w-full object-cover grayscale transition-all duration-500 group-hover:grayscale-0" />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-mono text-2xl font-semibold tracking-wider text-cyan-300">
            {getInitials(name)}
          </div>
        )}
      </div>
    </div>
  );
};

/* ─── member record ──────────────────────────────────────────────────────── */
const MemberCard = ({ member, t, code }) => (
  <Link to={`/about/teams/${member.slug}`}
    className="group relative flex flex-col items-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-500/10">
    <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/60 to-transparent" />
    <span className="absolute left-4 top-4 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{code}</span>
    <ArrowUpRight className="absolute right-4 top-4 h-4 w-4 text-slate-300 transition-colors group-hover:text-indigo-600" />

    <Portrait photo={member.photo} name={member.name} />

    <h3 className="mt-5 text-lg font-semibold leading-snug text-slate-900">{member.name}</h3>

    {/* Jabatan beraksen — itu fakta pembeda, bukan afiliasinya. */}
    {member.position && (
      <p className="mt-2 inline-flex rounded-full bg-slate-900 px-3 py-1 text-[13px] font-medium text-cyan-300">{member.position}</p>
    )}
    {member.department && (
      <p className="mt-3 text-[14px] leading-snug text-slate-500">{member.department}</p>
    )}
    {member.location && (
      <p className="text-[14px] leading-snug text-slate-500">{member.location}</p>
    )}

    <span className="mt-4 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 transition-colors group-hover:text-indigo-600">
      {t('card.view_profile')}
    </span>
  </Link>
);

/* ─── main ────────────────────────────────────────────────────────────────── */
const Teams = () => {
  const { t } = useTranslation('teams');

  const [members,     setMembers]     = useState([]);
  const [deptCounts,  setDeptCounts]  = useState({});
  const [departments, setDepartments] = useState([]);
  const [activeDept,  setActiveDept]  = useState('all');
  const [search,      setSearch]      = useState('');
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res  = await fetch('/api/wrapper/teams.php?limit=200');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status !== 'success') throw new Error(json.message || 'error');
      setMembers(json.members ?? []);
      setDeptCounts(json.department_counts ?? {});
      setDepartments(json.departments ?? []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = members.filter(m => {
    const matchDept = activeDept === 'all' || m.department === activeDept;
    const q = search.trim().toLowerCase();
    const matchSearch = !q
      || m.name.toLowerCase().includes(q)
      || (m.position ?? '').toLowerCase().includes(q)
      || (m.expertise ?? []).some(e => e.toLowerCase().includes(q));
    return matchDept && matchSearch;
  });

  const grouped = {};
  filtered.forEach(m => {
    const d = m.department ?? 'Other';
    if (!grouped[d]) grouped[d] = [];
    grouped[d].push(m);
  });

  const countries = new Set(
    members.map(m => m.location).filter(Boolean).map(l => l.split(',').pop().trim())
  ).size;
  const hasFilter = activeDept !== 'all' || search.trim() !== '';

  // Panel hero: angka dari /api/wrapper/teams.php (bukan angka contoh).
  const pending = loading ? '…' : error ? '—' : null;
  const heroMetrics = [
    { label: t('stats.members'),     value: pending ?? String(members.length) },
    { label: t('stats.departments'), value: pending ?? String(departments.length) },
    { label: t('stats.countries'),   value: pending ?? String(countries) },
    { label: t('stats.status'),      value: loading ? '…' : error ? t('stats.offline') : t('stats.online'), live: !loading && !error },
  ];

  let memberNo = 0;

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      <MetricHero
        homeLabel={t('breadcrumb.home')}
        trail={[{ to: '/about', label: t('breadcrumb.about') }]}
        breadcrumb={t('breadcrumb.current')}
        kicker={{ Icon: Users, text: t('hero.kicker') }}
        title={t('header.title')}
        accent={t('hero.accent')}
        subtitle={t('header.subtitle')}
        panelTitle={t('stats.title')}
        metrics={heroMetrics}
      />

      <div className="relative z-10 mx-auto -mt-8 max-w-7xl space-y-10 px-4 sm:px-6 lg:px-8">

        {/* Bilah saring hanya muncul bila rosternya cukup panjang. */}
        {!loading && !error && members.length > 6 && (
          <Panel className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder={t('filter.search')}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
                />
                <svg className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>

              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:pb-0">
                <DeptTab label={t('filter.all')} count={members.length}
                  active={activeDept === 'all'} onClick={() => setActiveDept('all')} />
                {departments.map(d => (
                  <DeptTab key={d.id} label={d.name}
                    count={deptCounts[d.name] ?? 0}
                    active={activeDept === d.name}
                    onClick={() => setActiveDept(d.name)} />
                ))}
              </div>
            </div>
          </Panel>
        )}

        {loading && (
          <Panel className="flex items-center justify-center gap-3 py-24 text-[15px] text-slate-500">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
            {t('loading')}
          </Panel>
        )}

        {error && !loading && (
          <Panel className="px-6 py-12 text-center">
            <p className="text-[15px] font-medium text-slate-900">{t('error')}</p>
            <button onClick={fetchData}
              className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
              {t('retry')}
            </button>
          </Panel>
        )}

        {!loading && !error && (
          filtered.length === 0 ? (
            <EmptyState hasFilter={hasFilter} t={t}
              onReset={() => { setActiveDept('all'); setSearch(''); }} />
          ) : (
            <div className="space-y-14">
              {Object.entries(grouped).map(([deptName, list], gi) => (
                <section key={deptName}>
                  {/* Judul divisi hanya berguna kalau ada divisi lain untuk dibedakan. */}
                  {Object.keys(grouped).length > 1 && (
                    <div className="mb-6 flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
                      <div>
                        <Eyebrow code={`DIV-${String(gi + 1).padStart(2, '0')}`}>{t('division')}</Eyebrow>
                        <h2 className="text-2xl font-semibold text-slate-900">{deptName}</h2>
                      </div>
                      <span className="font-mono text-[13px] tabular-nums text-slate-500">
                        {t('member_count', { count: list.length })}
                      </span>
                    </div>
                  )}
                  <div className={`mx-auto grid gap-5 ${gridForCount(list.length)}`}>
                    {list.map(m => {
                      memberNo += 1;
                      return <MemberCard key={m.id} member={m} t={t} code={`ID-${String(memberNo).padStart(2, '0')}`} />;
                    })}
                  </div>
                </section>
              ))}
            </div>
          )
        )}

        {!loading && !error && members.length > 0 && (
          <p className="border-t border-slate-200 pt-6 text-center font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">
            {t('admin_note')}
          </p>
        )}

        {/* CTA */}
        <section className="relative overflow-hidden rounded-2xl bg-slate-950 p-8 text-white sm:p-10">
          <div
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(rgba(148,163,184,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.12) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
            }}
          />
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-500/20 blur-3xl" />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl">
              <h3 className="text-2xl font-semibold tracking-tight">{t('cta.title')}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-300">{t('cta.subtitle')}</p>
            </div>
            <Link to="/contact"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-7 py-3 text-[15px] font-semibold text-slate-900 shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 hover:bg-cyan-50">
              {t('cta.button')} <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
};

/* ─── sub-components ─────────────────────────────────────────────────────── */

const DeptTab = ({ label, count, active, onClick }) => (
  <button onClick={onClick}
    className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-[15px] font-medium transition-colors ${
      active
        ? 'bg-slate-900 text-white shadow-sm'
        : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-slate-900'
    }`}>
    {label}
    <span className={`font-mono tabular-nums text-xs ${active ? 'text-cyan-300' : 'text-slate-400'}`}>
      {count}
    </span>
  </button>
);

const EmptyState = ({ hasFilter, onReset, t }) => {
  const variant = hasFilter ? 'no_match' : 'no_data';
  return (
    <Panel className="px-6 py-16 text-center">
      <p className="text-[15px] font-semibold text-slate-900">{t(`empty.${variant}.title`)}</p>
      <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-slate-500">
        {t(`empty.${variant}.subtitle`)}
      </p>
      {hasFilter && (
        <button onClick={onReset}
          className="mt-6 rounded-xl bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-indigo-600">
          {t('filter.reset')}
        </button>
      )}
    </Panel>
  );
};

export default Teams;

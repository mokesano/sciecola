import React, { useState } from 'react';

/**
 * Pemantau harvester sangia-apis di Admin → Cron Aplikasi.
 *
 * Perayapan ORCID dikerjakan sangia-apis (wizdam-apis/src/Harvest), bukan Sciecola; Sciecola
 * hanya mencatat permintaan (harvest_jobs) dan menampilkan apa yang dikerjakan harvester untuk
 * pengguna internal (Sciecola) maupun eksternal (API key). Data: cron_admin.php?action=status →
 * harvester (src/Harvest/HarvestBridge::status). Tidak dirender bila tabel harvester belum ada.
 */

const toDate = (s) => (s ? new Date(String(s).includes('T') ? s : String(s).replace(' ', 'T')) : null);
const fmtTime = (s) => {
  const d = toDate(s);
  if (!d || Number.isNaN(d.getTime())) return '—';
  return new Date().toDateString() === d.toDateString()
    ? d.toLocaleTimeString('id-ID')
    : d.toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'medium' });
};
const fmtMs = (ms) => {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)} dtk` : `${Math.floor(s / 60)} mnt ${Math.round(s % 60)} dtk`;
};
const n = (v) => Number(v ?? 0).toLocaleString('id-ID');
const ago = (sec, t) => {
  if (sec === null || sec === undefined) return t('app_cron.harvester.never');
  if (sec < 90) return t('app_cron.harvester.ago_s', { n: Math.max(0, sec) });
  if (sec < 5400) return t('app_cron.harvester.ago_m', { n: Math.round(sec / 60) });
  return t('app_cron.harvester.ago_h', { n: Math.round(sec / 3600) });
};

const JOB_TONE = {
  running: 'bg-indigo-100 text-indigo-700',
  pending: 'bg-amber-100 text-amber-800',
  completed: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-red-100 text-red-700',
  retry: 'bg-amber-100 text-amber-800',
};

const Toggle = ({ view, setView, t }) => (
  <div className="inline-flex shrink-0 rounded-lg border border-gray-200 bg-white p-0.5" role="radiogroup" aria-label={t('app_cron.view.label')}>
    {['grid', 'list'].map((v) => (
      <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
        className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${view === v ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}>
        {t(`app_cron.view.${v}`)}
      </button>
    ))}
  </div>
);

const Badge = ({ s, t }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${JOB_TONE[s] || 'bg-gray-100 text-gray-600'}`}>{t(`app_cron.harvester.job_status.${s}`, { defaultValue: s })}</span>
);

function jobProgress(j) {
  const total = Number(j.progress?.total ?? 0);
  const off = Number(j.progress?.offset ?? 0);
  return total > 0 ? Math.min(100, Math.round((off / total) * 100)) : null;
}

function JobItem({ j, t, grid }) {
  const pct = jobProgress(j);
  const r = j.result || {};
  const detail = t('app_cron.harvester.job_detail', {
    pubs: n(r.publications), cls: n(r.classified), sdg: n(r.sdg_rows), skip: n(r.skipped_known ?? r.linked), disc: n(r.discovered),
  });
  const who = j.requested_by ? `${j.source} · ${j.requested_by}` : j.source;
  const bar = pct !== null && (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
      <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
    </div>
  );
  if (grid) {
    return (
      <article className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge s={j.status} t={t} />
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{t(`app_cron.harvester.source.${j.source}`, { defaultValue: who })}</span>
          <span className="ml-auto font-mono text-xs text-gray-500">P{j.priority}</span>
        </div>
        <p className="mt-2 break-all font-mono text-sm text-gray-900">{j.identifier}</p>
        <p className="text-xs text-gray-500">{t(`app_cron.harvester.type.${j.job_type}`, { defaultValue: j.job_type })}</p>
        <p className="mt-1 text-xs text-gray-500">{t('app_cron.harvester.job_progress', { off: n(j.progress?.offset), total: n(j.progress?.total) })}{pct !== null ? ` · ${pct}%` : ''}</p>
        {bar}
        <p className="mt-2 text-xs text-gray-600">{detail}</p>
        {j.error && <p className="mt-1 text-xs text-red-600">{j.error}</p>}
        <p className="mt-2 text-xs text-gray-400">{fmtTime(j.updated_at)}</p>
      </article>
    );
  }
  return (
    <li className="grid items-start gap-x-4 gap-y-1 py-3" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr) 120px' }}>
      <div className="min-w-0">
        <p className="break-all font-mono text-sm text-gray-900">{j.identifier}</p>
        <div className="mt-1 flex flex-wrap gap-1"><Badge s={j.status} t={t} /><span className="text-xs text-gray-500">{t(`app_cron.harvester.type.${j.job_type}`, { defaultValue: j.job_type })} · {who} · P{j.priority}</span></div>
      </div>
      <div className="min-w-0 text-sm">
        <p className="text-gray-700">{t('app_cron.harvester.job_progress', { off: n(j.progress?.offset), total: n(j.progress?.total) })}{pct !== null ? ` · ${pct}%` : ''}</p>
        {bar}
        <p className="mt-1 text-xs text-gray-500">{detail}</p>
        {j.error && <p className="mt-1 text-xs text-red-600">{j.error}</p>}
      </div>
      <p className="text-right font-mono text-xs text-gray-500">{fmtTime(j.updated_at)}</p>
    </li>
  );
}

function RunItem({ r, t, grid }) {
  const jobs = r.jobsDone || [];
  const lines = jobs.slice(0, 5).map((j) => (
    <li key={`${r.id}-${j.id}`} className={j.error ? 'text-red-600' : 'text-gray-700'}>
      <span className="font-mono">{j.identifier}</span>{j.type === 'scopus_author' ? ` (${t('app_cron.harvester.type.scopus_author')})` : ''}: {t(`app_cron.harvester.job_status.${j.status}`, { defaultValue: j.status })}
      {' · '}{t('app_cron.harvester.run_job', { adv: n(j.advanced), off: n(j.offset), total: n(j.total) })}
      {j.error ? ` · ${j.error}` : ''}
    </li>
  ));
  const head = (
    <>
      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{t(`app_cron.harvester.trigger.${r.trigger_by}`, { defaultValue: r.trigger_by })}</span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.message ? JOB_TONE.failed : jobs.length ? JOB_TONE.completed : 'bg-gray-100 text-gray-600'}`}>
        {r.message ? t('app_cron.status.error') : jobs.length ? t('app_cron.status.ok') : t('app_cron.status.idle')}
      </span>
    </>
  );
  const body = (
    <>
      <ul className="space-y-0.5 text-sm">{lines.length ? lines : <li className="text-gray-500">{t('app_cron.harvester.run_idle')}</li>}</ul>
      {jobs.length > 5 && <p className="text-xs text-gray-500">{t('app_cron.harvester.more_jobs', { n: jobs.length - 5 })}</p>}
      {Object.entries(r.tasksDone || {}).filter(([, x]) => x?.ran || x?.error).length > 0 && (
        <p className="text-xs text-gray-500">{t('app_cron.harvester.tasks_ran', { list: Object.entries(r.tasksDone).filter(([, x]) => x?.ran || x?.error).map(([k]) => t(`app_cron.task.${k}.name`, { defaultValue: k })).join(', ') })}</p>
      )}
      {r.refresh_enqueued > 0 && <p className="text-xs text-gray-500">{t('app_cron.harvester.refresh_enqueued', { n: r.refresh_enqueued })}</p>}
      {r.discovered > 0 && <p className="text-xs text-gray-500">{t('app_cron.harvester.discovered', { n: r.discovered })}</p>}
      {r.message && <p className="mt-1 text-sm text-red-600">{r.message}</p>}
    </>
  );
  if (grid) {
    return (
      <article className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">{head}<span className="ml-auto font-mono text-xs text-gray-500">{fmtMs(Number(r.duration_ms))}</span></div>
        <p className="mt-2 text-sm text-gray-500">{fmtTime(r.started_at)} · #{r.id}</p>
        <div className="mt-2">{body}</div>
      </article>
    );
  }
  return (
    <li className="grid items-start gap-x-4 gap-y-1 py-3" style={{ gridTemplateColumns: '150px minmax(0, 1fr) 90px' }}>
      <div className="text-sm">
        <p className="font-mono text-gray-700">{fmtTime(r.started_at)}</p>
        <div className="mt-1 flex flex-wrap gap-1">{head}</div>
      </div>
      <div className="min-w-0">{body}</div>
      <p className="text-right font-mono text-sm text-gray-600">{fmtMs(Number(r.duration_ms))}</p>
    </li>
  );
}

export default function HarvesterPanel({ data, t }) {
  const [jobView, setJobView] = useState('list');
  const [runView, setRunView] = useState('list');
  if (!data || data.error) {
    return data?.error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{t('app_cron.harvester.title')}: {data.error}</p> : null;
  }
  if (!data.available) {
    return <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{t('app_cron.harvester.unavailable')}</p>;
  }
  const c = data.counts || {};
  const stale = data.lastRunAge === null || data.lastRunAge > (data.fallbackAfter || 900);
  const cards = [
    { k: 'last_run', v: ago(data.lastRunAge, t), sub: data.lastRun ? t(`app_cron.harvester.trigger.${data.lastRun.trigger_by}`, { defaultValue: data.lastRun.trigger_by }) : null, tone: stale ? 'text-amber-700' : 'text-gray-900' },
    { k: 'pending', v: n(c.pending) },
    { k: 'running', v: n(c.running), tone: c.running ? 'text-indigo-700' : 'text-gray-900' },
    { k: 'completed_24h', v: n(data.completed24h), sub: t('app_cron.harvester.completed_total', { n: n(c.completed) }) },
    { k: 'failed', v: n(c.failed), tone: c.failed ? 'text-red-600' : 'text-gray-900' },
  ];
  const jobs = data.jobs || [];
  const runs = data.runs || [];

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <h3 className="font-bold text-gray-900">{t('app_cron.harvester.title')}</h3>
      <p className="mb-4 text-sm text-gray-500">{t('app_cron.harvester.lead')}</p>

      {stale && (
        <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {t(data.fallbackConfigured ? 'app_cron.harvester.warn_stale' : 'app_cron.harvester.warn_stale_nofallback')}
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map((x) => (
          <div key={x.k} className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
            <p className="text-sm text-gray-500">{t(`app_cron.harvester.card.${x.k}`)}</p>
            <p className={`mt-1 text-lg font-bold ${x.tone || 'text-gray-900'}`}>{x.v}</p>
            {x.sub && <p className="mt-0.5 truncate text-xs text-gray-500" title={x.sub}>{x.sub}</p>}
          </div>
        ))}
      </div>

      {jobs.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-gray-900">{t('app_cron.harvester.jobs_title')}</h4>
          <div className="mb-3 mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-500">{t('app_cron.harvester.jobs_count', { n: n(jobs.length) })}</p>
            <Toggle view={jobView} setView={setJobView} t={t} />
          </div>
          {jobView === 'grid' ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{jobs.map((j) => <JobItem key={j.id} j={j} t={t} grid />)}</div>
          ) : (
            <ul className="divide-y divide-gray-100">{jobs.map((j) => <JobItem key={j.id} j={j} t={t} />)}</ul>
          )}
        </div>
      )}

      {runs.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-gray-900">{t('app_cron.harvester.runs_title')}</h4>
          <div className="mb-3 mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-500">{t('app_cron.harvester.runs_count', { n: n(runs.length) })}</p>
            <Toggle view={runView} setView={setRunView} t={t} />
          </div>
          {runView === 'grid' ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{runs.map((r) => <RunItem key={r.id} r={r} t={t} grid />)}</div>
          ) : (
            <ul className="divide-y divide-gray-100">{runs.map((r) => <RunItem key={r.id} r={r} t={t} />)}</ul>
          )}
        </div>
      )}
    </section>
  );
}

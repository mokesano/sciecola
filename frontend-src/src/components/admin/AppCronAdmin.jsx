import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { adminFetch } from '../../utils/adminFetch';
import HarvesterPanel from './HarvesterPanel';

/**
 * Admin → Cron Aplikasi (/admin/app-cron): halaman mandiri untuk cron aplikasi
 * (src/Sdg/AppCron.php), terpisah dari Crawl Queue.
 *   - status cron: putaran terakhir/berikutnya, sedang berjalan, ringkasan 24 jam
 *   - daftar tugas cron beserta progres datanya dan tombol "Jalankan"
 *   - grafik durasi putaran terakhir (Recharts)
 *   - log putaran (tabel app_cron_runs) dengan saring status/tugas dan "Muat lebih banyak"
 *   - pemantau harvester sangia-apis (perayapan ORCID oleh sangia-apis, HarvesterPanel)
 * Data: api/wrapper/cron_admin.php (status | log | run).
 */

const API = '/api/cron_admin.php';
const LOG_PAGE = 50;
const STATUS_TONE = {
  ok: 'bg-emerald-100 text-emerald-700',
  idle: 'bg-gray-100 text-gray-600',
  error: 'bg-red-100 text-red-700',
};
const STATUS_FILL = { ok: '#10b981', idle: '#cbd5e1', error: '#ef4444' };

async function call(params = '', body = null) {
  const res = await adminFetch(`${API}${params}`, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {});
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.status !== 'success') throw new Error(d.message || `HTTP ${res.status}`);
  return d;
}

const toDate = (s) => (s ? new Date(String(s).includes('T') ? s : String(s).replace(' ', 'T')) : null);
const fmtTime = (s) => {
  const d = toDate(s);
  if (!d || Number.isNaN(d.getTime())) return '—';
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString('id-ID') : d.toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'medium' });
};
const fmtMs = (ms) => {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)} dtk` : `${Math.floor(s / 60)} mnt ${Math.round(s % 60)} dtk`;
};
const n = (v) => Number(v ?? 0).toLocaleString('id-ID');

/** Ringkasan satu hasil tugas dalam satu kalimat. */
function summarize(task, r, t) {
  if (!r) return t('app_cron.result.never');
  if (r.error) return `${t('app_cron.result.error')}: ${r.error}`;
  if (r.delegated) return t('app_cron.result.delegated');
  if (r.skipped) return r.skipped;
  if (!r.ran) return t('app_cron.result.nothing');
  switch (task) {
    case 'sweep': return t('app_cron.result.sweep', { n: n(r.moved) });
    case 'queue': return (r.jobs ? t('app_cron.result.queue', { jobs: n(r.jobs), done: n(r.completed), pending: n(r.pending) }) : '')
      + (r.forwarded ? `${r.jobs ? ' · ' : ''}${t('app_cron.result.forwarded', { n: n(r.forwarded) })}` : '');
    case 'harvest': return r.triggered ? t('app_cron.result.harvest_triggered', { n: n(r.pending) }) : t('app_cron.result.harvest', { n: n(r.pending) });
    case 'expand': return t('app_cron.result.expand', { checked: n(r.checked), added: n(r.added), nf: n(r.not_found), disc: n(r.discovered) });
    case 'citations': return t('app_cron.result.citations', { checked: n(r.checked), found: n(r.found), nf: n(r.not_found), links: n(r.links) });
    case 'citing': return t('app_cron.result.citing', { a: n(r.articles), links: n(r.links), done: n(r.completed) });
    case 'journals': return t('app_cron.result.journals', {
      sok: n(r.scopus?.ok), snf: n(r.scopus?.not_found), iok: n(r.sinta?.ok), inf: n(r.sinta?.not_found),
    }) + (r.scopus?.error || r.sinta?.error ? ` · ${r.scopus?.error || r.sinta?.error}` : '');
    case 'issn': return t('app_cron.result.issn', { checked: n(r.checked), found: n((r.found ?? 0) + (r.merged ?? 0)), left: n(r.remaining) });
    case 'researchers': return t('app_cron.result.researchers', { checked: n(r.checked), ok: n(r.ok), failed: n(r.failed) });
    case 'affiliations': return t('app_cron.result.affiliations', { checked: n(r.checked), found: n(r.found), res: n(r.researchers), left: n(r.remaining) })
      + (r.error ? ` · ${r.error}` : '');
    case 'ror': return t('app_cron.result.ror', { synced: n((r.synced ?? 0) + (r.matched ?? 0)), merged: n(r.merged), raw: n(r.raw_linked), nf: n(r.not_found) })
      + (r.error ? ` · ${r.error}` : '');
    default: return JSON.stringify(r);
  }
}

/** Angka progres tiap tugas: [label, nilai] + persentase bila ada. */
function statRows(task, s) {
  if (!s || s.error) return { rows: s?.error ? [['error', s.error]] : [], pct: null };
  switch (task) {
    case 'sweep': return { rows: [['running', s.running], ['page_open', s.page_open]], pct: null };
    case 'queue': return { rows: [['pending', s.pending], ['running', s.running], ['completed', s.completed], ['failed', s.failed]], pct: null };
    case 'harvest': return s.available === false ? { rows: [], pct: null } : {
      rows: [['pending', s.pending], ['running', s.running], ['completed_24h', s.completed_24h], ['failed', s.failed]], pct: null,
    };
    case 'citations': return {
      rows: [['articles', s.total], ['checked', (s.ok ?? 0) + (s.not_found ?? 0)], ['pending', s.pending], ['links', s.links]],
      pct: s.total ? Math.round((((s.ok ?? 0) + (s.not_found ?? 0)) / s.total) * 100) : null,
    };
    case 'citing': return { rows: [['continuing', s.pending], ['links', s.links]], pct: null };
    case 'journals': return {
      rows: [['with_issn', s.with_issn], ['metrics_ok', s.metrics_ok], ['metrics_not_found', s.metrics_not_found], ['sinta_ok', s.sinta_ok]],
      pct: s.with_issn ? Math.round((((s.metrics_ok ?? 0) + (s.metrics_not_found ?? 0)) / s.with_issn) * 100) : null,
    };
    case 'issn': return {
      rows: [['with_articles', s.with_articles], ['pending', s.pending]],
      pct: s.with_articles ? Math.round(((s.with_articles - (s.pending ?? 0)) / s.with_articles) * 100) : null,
    };
    case 'researchers': return { rows: [['with_scopus', s.with_scopus], ['profiles_ok', s.profiles_ok], ['profiles_failed', s.profiles_failed]], pct: null };
    case 'expand': return { rows: [['added', s.added], ['not_found', s.not_found]], pct: null };
    case 'affiliations': return {
      rows: [['researchers', s.researchers], ['from_article', s.from_article], ['no_affil', s.no_affil]],
      pct: s.researchers ? Math.round(((s.from_article ?? 0) / s.researchers) * 100) : null,
    };
    case 'ror': return {
      rows: [['institutions', s.institutions], ['with_ror', s.with_ror], ['merged', s.merged], ['ror_not_found', s.not_found]],
      pct: s.institutions ? Math.round((((s.with_ror ?? 0) + (s.not_found ?? 0)) / s.institutions) * 100) : null,
    };
    default: return { rows: [], pct: null };
  }
}

const ViewToggle = ({ view, setView, t }) => (
  <div className="inline-flex shrink-0 rounded-lg border border-gray-200 bg-white p-0.5" role="radiogroup" aria-label={t('app_cron.view.label')}>
    {['grid', 'list'].map((v) => (
      <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
        className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${view === v ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}>
        {t(`app_cron.view.${v}`)}
      </button>
    ))}
  </div>
);

const Pct = ({ pct }) => (pct === null || pct === undefined ? null : (
  <div className="mt-3">
    <div className="flex justify-between text-xs text-gray-500"><span>{/* progres */}</span><span className="font-mono">{pct}%</span></div>
    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
      <div className="h-full rounded-full bg-indigo-600" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  </div>
));

function TaskItem({ task, t, grid, busy, onRun }) {
  const { rows, pct } = statRows(task.id, task.stats);
  const kind = task.kind === 'harvester' ? t('app_cron.kind.harvester')
    : task.kind === 'every_round' ? t('app_cron.kind.every_round') : t('app_cron.kind.rotation', { n: task.turns });
  const last = task.lastResult;
  const tone = last?.error ? 'text-red-600' : last?.ran ? 'text-gray-700' : 'text-gray-500';
  // hasil terakhir yang bekerja, bila putaran terakhir kosong
  const worked = task.worked && task.workedAt && task.workedAt !== task.lastAt ? (
    <p className={`mt-1 text-xs ${task.worked.error ? 'text-red-600' : 'text-gray-500'}`}>
      {t('app_cron.last_worked', { time: fmtTime(task.workedAt) })} {summarize(task.id, task.worked, t)}
    </p>
  ) : null;
  const runBtn = (
    <button type="button" onClick={() => onRun(task.id)} disabled={busy}
      className="shrink-0 rounded-lg border border-indigo-200 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">
      {busy === task.id ? t('app_cron.running_now') : t('app_cron.run_task')}
    </button>
  );
  if (!grid) {
    return (
      <li className="grid items-start gap-x-4 gap-y-2 py-4" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1.4fr) auto' }}>
        <div className="min-w-0">
          <p className="font-semibold text-gray-900">{t(`app_cron.task.${task.id}.name`)}</p>
          <p className="text-sm text-gray-500">{kind}</p>
          <p className="mt-1 text-sm text-gray-500">{t(`app_cron.task.${task.id}.desc`)}</p>
        </div>
        <div className="min-w-0 text-sm">
          <p className="text-gray-500">{t('app_cron.last')} {fmtTime(task.lastAt)}{last?.ms != null ? ` · ${fmtMs(last.ms)}` : ''}</p>
          <p className={`mt-0.5 ${tone}`}>{summarize(task.id, last, t)}</p>
          {worked}
          {rows.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
              {rows.map(([k, v]) => <span key={k}>{t(`app_cron.stat.${k}`)}: <b className="font-mono text-gray-800">{typeof v === 'number' ? n(v) : v}</b></span>)}
              {pct !== null && <span>{t('app_cron.stat.progress')}: <b className="font-mono text-gray-800">{pct}%</b></span>}
            </p>
          )}
        </div>
        {runBtn}
      </li>
    );
  }
  return (
    <article className="flex flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900">{t(`app_cron.task.${task.id}.name`)}</p>
          <p className="text-xs uppercase tracking-wide text-gray-400">{kind}</p>
        </div>
        {runBtn}
      </div>
      <p className="mt-2 text-sm text-gray-500">{t(`app_cron.task.${task.id}.desc`)}</p>
      {rows.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-2">
          {rows.map(([k, v]) => (
            <div key={k} className="rounded-lg bg-gray-50 px-3 py-2">
              <dt className="text-xs text-gray-500">{t(`app_cron.stat.${k}`)}</dt>
              <dd className="font-mono text-sm font-semibold text-gray-900 break-words">{typeof v === 'number' ? n(v) : v}</dd>
            </div>
          ))}
        </dl>
      )}
      <Pct pct={pct} />
      <div className="mt-auto border-t border-gray-100 pt-3 text-sm" style={{ marginTop: '1rem' }}>
        <p className="text-gray-500">{t('app_cron.last')} {fmtTime(task.lastAt)}{last?.ms != null ? ` · ${fmtMs(last.ms)}` : ''}</p>
        <p className={`mt-0.5 ${tone}`}>{summarize(task.id, last, t)}</p>
        {worked}
      </div>
    </article>
  );
}

function LogItem({ item, t, grid }) {
  const tasks = Object.entries(item.tasks || {});
  const worked = tasks.filter(([, r]) => r?.ran || r?.error);
  const badge = <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[item.status] || STATUS_TONE.idle}`}>{t(`app_cron.status.${item.status}`)}</span>;
  const source = <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{t(`app_cron.source.${item.source}`, { defaultValue: item.source })}</span>;
  const lines = (worked.length ? worked : tasks.slice(0, 1)).map(([task, r]) => (
    <li key={task} className={r?.error ? 'text-red-600' : 'text-gray-700'}>
      <span className="font-medium">{t(`app_cron.task.${task}.name`, { defaultValue: task })}</span>: {summarize(task, r, t)}
    </li>
  ));
  if (grid) {
    return (
      <article className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">{badge}{source}<span className="ml-auto font-mono text-xs text-gray-500">{fmtMs(item.ms)}</span></div>
        <p className="mt-2 text-sm text-gray-500">{fmtTime(item.startedAt)} · #{item.id}</p>
        <ul className="mt-2 space-y-1 text-sm">{lines}</ul>
        {item.message && <p className="mt-2 text-sm text-red-600">{item.message}</p>}
      </article>
    );
  }
  return (
    <li className="grid items-start gap-x-4 gap-y-1 py-3" style={{ gridTemplateColumns: '150px minmax(0, 1fr) 90px' }}>
      <div className="text-sm">
        <p className="font-mono text-gray-700">{fmtTime(item.startedAt)}</p>
        <div className="mt-1 flex flex-wrap gap-1">{badge}{source}</div>
      </div>
      <div className="min-w-0">
        <ul className="space-y-0.5 text-sm">{lines}</ul>
        {item.message && <p className="mt-1 text-sm text-red-600">{item.message}</p>}
      </div>
      <p className="text-right font-mono text-sm text-gray-600">{fmtMs(item.ms)}</p>
    </li>
  );
}

export default function AppCronAdmin() {
  const { t } = useTranslation('admin');
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // 'all' | id tugas
  const [notice, setNotice] = useState(null);
  const [taskView, setTaskView] = useState('grid');
  const [logView, setLogView] = useState('list');
  const [log, setLog] = useState({ items: [], total: 0 });
  const [logFilter, setLogFilter] = useState({ status: '', task: '' });
  const [logBusy, setLogBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try { setStatus(await call('?action=status')); setError(''); } catch (e) { setError(e.message); }
  }, []);

  const logQuery = useCallback((offset) => {
    const p = new URLSearchParams({ action: 'log', limit: String(LOG_PAGE), offset: String(offset) });
    if (logFilter.status) p.set('status', logFilter.status);
    if (logFilter.task) p.set('task', logFilter.task);
    return `?${p.toString()}`;
  }, [logFilter]);

  const loadLog = useCallback(async () => {
    setLogBusy(true);
    try { const d = await call(logQuery(0)); setLog({ items: d.items || [], total: d.total || 0 }); } catch (e) { setError(e.message); }
    setLogBusy(false);
  }, [logQuery]);

  const moreLog = async () => {
    setLogBusy(true);
    try {
      const d = await call(logQuery(log.items.length));
      setLog((l) => ({ items: l.items.concat(d.items || []), total: d.total || l.total }));
    } catch (e) { setError(e.message); }
    setLogBusy(false);
  };

  useEffect(() => { loadStatus(); }, [loadStatus]);
  useEffect(() => { loadLog(); }, [loadLog]);
  // Status diperbarui tiap 30 detik selama halaman terbuka.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') loadStatus(); }, 30000);
    return () => clearInterval(id);
  }, [loadStatus]);

  const run = async (task = null) => {
    setBusy(task || 'all'); setNotice(null);
    try {
      const d = await call('', task ? { action: 'run', task } : { action: 'run' });
      const worked = Object.entries(d.tasks || {}).filter(([, r]) => r?.ran || r?.error);
      setNotice({ type: d.message ? 'error' : 'success', text: worked.length
        ? worked.map(([k, r]) => `${t(`app_cron.task.${k}.name`)}: ${summarize(k, r, t)}`).join(' · ')
        : t('app_cron.result.nothing_any') });
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    }
    setBusy(null);
    loadStatus(); loadLog();
  };

  const c = status?.cron;
  const sum = status?.summary;
  const chartData = useMemo(() => log.items.slice(0, 50).reverse().map((i) => ({
    id: i.id, label: fmtTime(i.startedAt), sec: Math.round((i.ms / 1000) * 10) / 10, status: i.status,
  })), [log.items]);

  const cards = c ? [
    { k: 'state', v: c.running ? t('app_cron.state.running') : t('app_cron.state.waiting', { s: c.nextDueIn ?? 0 }), tone: c.running ? 'text-indigo-700' : 'text-gray-900' },
    { k: 'last_run', v: fmtTime(c.lastRunAt), sub: c.lastSource ? t(`app_cron.source.${c.lastSource}`, { defaultValue: c.lastSource }) : null },
    { k: 'last_ms', v: fmtMs(c.lastMs), sub: c.lastMessage || null, subTone: c.lastMessage ? 'text-red-600' : '' },
    { k: 'runs_24h', v: n(sum?.runs), sub: t('app_cron.card.runs_sub', { ok: n(sum?.ok), err: n(sum?.error) }) },
    { k: 'next_task', v: c.nextTask ? t(`app_cron.task.${c.nextTask}.name`) : '—', sub: t('app_cron.card.interval', { s: c.interval }) },
  ] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-gray-900">{t('app_cron.title')}</h2>
          <p className="mt-1 text-[15px] text-gray-600">{t('app_cron.description')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => { loadStatus(); loadLog(); }}
            className="rounded-lg border border-gray-300 px-4 py-2 text-[15px] font-medium text-gray-700 hover:bg-gray-50">{t('app_cron.refresh')}</button>
          <button type="button" onClick={() => run(null)} disabled={!!busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-[15px] font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
            {busy === 'all' ? t('app_cron.running_now') : t('app_cron.run_round')}
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className={`rounded-lg px-4 py-3 text-sm ${notice.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{notice.text}</p>}
      {c && !c.apiConfigured && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{t('app_cron.warn.api')}</p>}
      {c && !c.finishRequest && <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">{t('app_cron.warn.finish')}</p>}

      {cards.length > 0 && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {cards.map((x) => (
            <div key={x.k} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-gray-500">{t(`app_cron.card.${x.k}`)}</p>
              <p className={`mt-1 text-lg font-bold ${x.tone || 'text-gray-900'}`}>{x.v}</p>
              {x.sub && <p className={`mt-0.5 truncate text-xs ${x.subTone || 'text-gray-500'}`} title={x.sub}>{x.sub}</p>}
            </div>
          ))}
        </div>
      )}

      {status?.tasks?.length > 0 && (
        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <h3 className="font-bold text-gray-900">{t('app_cron.tasks_title')}</h3>
          <p className="mb-4 text-sm text-gray-500">{t('app_cron.tasks_lead')}</p>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-500">{t('app_cron.tasks_count', { n: status.tasks.length })}</p>
            <ViewToggle view={taskView} setView={setTaskView} t={t} />
          </div>
          {taskView === 'grid' ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {status.tasks.map((x) => <TaskItem key={x.id} task={x} t={t} grid busy={busy} onRun={run} />)}
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {status.tasks.map((x) => <TaskItem key={x.id} task={x} t={t} busy={busy} onRun={run} />)}
            </ul>
          )}
        </section>
      )}

      <HarvesterPanel data={status?.harvester} t={t} />

      {chartData.length > 1 && (
        <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <h3 className="font-bold text-gray-900">{t('app_cron.chart_title')}</h3>
          <p className="mb-4 text-sm text-gray-500">{t('app_cron.chart_lead')}</p>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={false} axisLine={{ stroke: '#e2e8f0' }} />
                <YAxis width={40} tick={{ fontSize: 12, fill: '#64748b' }} allowDecimals />
                <Tooltip cursor={{ fill: '#f8fafc' }}
                  formatter={(v) => [`${v} dtk`, t('app_cron.chart_duration')]}
                  labelFormatter={(l, p) => `${l} · ${t(`app_cron.status.${p?.[0]?.payload?.status || 'idle'}`)}`} />
                <Bar dataKey="sec" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {chartData.map((d) => <Cell key={d.id} fill={STATUS_FILL[d.status] || STATUS_FILL.idle} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="font-bold text-gray-900">{t('app_cron.log_title')}</h3>
        <p className="mb-4 text-sm text-gray-500">{t('app_cron.log_lead')}</p>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {['', 'ok', 'idle', 'error'].map((s) => (
            <button key={s || 'all'} type="button" onClick={() => setLogFilter((f) => ({ ...f, status: s }))}
              className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${logFilter.status === s ? 'bg-gray-900 text-white ring-gray-900' : 'bg-white text-gray-600 ring-gray-200 hover:text-gray-900'}`}>
              {s ? t(`app_cron.status.${s}`) : t('app_cron.filter.all')}
            </button>
          ))}
          <select value={logFilter.task} onChange={(e) => setLogFilter((f) => ({ ...f, task: e.target.value }))}
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700" aria-label={t('app_cron.filter.task')}>
            <option value="">{t('app_cron.filter.all_tasks')}</option>
            {(status?.tasks || []).map((x) => <option key={x.id} value={x.id}>{t(`app_cron.task.${x.id}.name`)}</option>)}
          </select>
        </div>
        {log.items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 py-8 text-center text-sm text-gray-500">{logBusy ? t('app_cron.loading') : t('app_cron.log_empty')}</p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-500">{t('app_cron.log_count', { n: n(log.items.length), total: n(log.total) })}</p>
              <ViewToggle view={logView} setView={setLogView} t={t} />
            </div>
            {logView === 'grid' ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {log.items.map((i) => <LogItem key={i.id} item={i} t={t} grid />)}
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {log.items.map((i) => <LogItem key={i.id} item={i} t={t} />)}
              </ul>
            )}
            {log.items.length < log.total && (
              <div className="mt-4 text-center">
                <button type="button" onClick={moreLog} disabled={logBusy}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                  {logBusy ? t('app_cron.loading') : t('app_cron.log_more')}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { UserPlus, BookOpen, Bookmark, FolderKanban, Lightbulb, LayoutGrid, List, ArrowRight } from 'lucide-react';
import InitialsAvatar from '../shared/InitialsAvatar';
import { SDG_COLORS } from '../collaboration/NetworkCanvas';

/**
 * Aktivitas publik terbaru para pengguna — isi utama Beranda (/) bagi pengguna yang masuk.
 * Sengaja berbeda dari /feeds (kiriman komunitas): sumbernya /api/public_activity.php, yang
 * mengumpulkan akun baru, karya baru, koleksi publik, proyek publik, dan peluang inovasi
 * terbuka; profil privat sudah disaring di server.
 */

const TYPES = ['all', 'publication', 'project', 'collection', 'opportunity', 'join'];
const STEP = 20;
const MAX = 60;

const ICON = {
  join:        { Icon: UserPlus,     tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  publication: { Icon: BookOpen,     tone: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  collection:  { Icon: Bookmark,     tone: 'bg-amber-50 text-amber-700 ring-amber-200' },
  project:     { Icon: FolderKanban, tone: 'bg-cyan-50 text-cyan-700 ring-cyan-200' },
  opportunity: { Icon: Lightbulb,    tone: 'bg-rose-50 text-rose-700 ring-rose-200' },
};

const toDate = (s) => (s ? new Date(String(s).replace(' ', 'T')) : null);

function ago(s, locale) {
  const d = toDate(s);
  if (!d || Number.isNaN(d.getTime())) return '';
  const sec = Math.round((d.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const steps = [[60, 'second'], [3600, 'minute'], [86400, 'hour'], [604800, 'day'], [2629800, 'week'], [31557600, 'month']];
  const abs = Math.abs(sec);
  if (abs < 60) return rtf.format(0, 'second');
  for (let i = 1; i < steps.length; i += 1) {
    if (abs < steps[i][0]) return rtf.format(Math.round(sec / steps[i - 1][0]), steps[i - 1][1]);
  }
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

const ViewToggle = ({ view, setView, t }) => (
  <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={t('activity.view.label')}>
    {[{ v: 'grid', Icon: LayoutGrid }, { v: 'list', Icon: List }].map(({ v, Icon }) => (
      <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors ${view === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}>
        <Icon className="h-4 w-4" /> {t(`activity.view.${v}`)}
      </button>
    ))}
  </div>
);

function ActivityItem({ item, t, locale, grid }) {
  const { Icon, tone } = ICON[item.type] || ICON.join;
  const a = item.actor || {};
  const o = item.object || {};
  const name = a.name || t('activity.someone');
  const who = a.href
    ? <Link to={a.href} className="font-semibold text-slate-900 hover:text-indigo-700">{name}</Link>
    : <span className="font-semibold text-slate-900">{name}</span>;
  const verb = item.type === 'collection' && o.updated
    ? t('activity.verb.collection_updated')
    : item.type === 'publication'
      ? ((o.count ?? 1) > 1 ? t('activity.verb.publication', { count: o.count }) : t('activity.verb.publication_single'))
      : t(`activity.verb.${item.type}`);
  const title = o.title
    ? (o.href ? <Link to={o.href} className="font-medium text-slate-800 hover:text-indigo-700">{o.title}</Link>
      : <span className="font-medium text-slate-800">{o.title}</span>)
    : null;

  const meta = [];
  if (item.type === 'publication' && o.meta) meta.push(o.meta);
  if (item.type === 'collection' && o.meta != null) meta.push(t('activity.meta.items', { count: Number(o.meta) }));
  if (item.type === 'opportunity' && o.meta) {
    const d = toDate(o.meta);
    if (d && !Number.isNaN(d.getTime())) meta.push(t('activity.meta.deadline', { d: d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) }));
  }

  return (
    <article className={`flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${grid ? 'h-full' : ''}`}>
      <div className="relative shrink-0">
        <InitialsAvatar name={a.name || '?'} seed={a.orcid || a.sangiaId || name} className="h-10 w-10 rounded-full" textClassName="text-sm" />
        <span className={`absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full ring-2 ring-white ${tone.split(' ').slice(0, 2).join(' ')}`}>
          <Icon className="h-3 w-3" />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-snug text-slate-600">
          {who} {verb}{title && <>{' '}{title}</>}
        </p>
        {(meta.length > 0 || (o.sdgs && o.sdgs.length > 0)) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-500">
            {(o.sdgs || []).map((s) => (
              <span key={s} className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white" style={{ background: SDG_COLORS[s] || '#64748b' }}>SDG {s}</span>
            ))}
            {meta.map((m) => <span key={m} className="rounded-md bg-slate-100 px-1.5 py-0.5">{m}</span>)}
          </div>
        )}
        <p className="mt-2 flex items-center gap-2 text-[13px] text-slate-400">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${tone}`}>{t(`activity.type.${item.type}`)}</span>
          <time dateTime={item.at}>{ago(item.at, locale)}</time>
        </p>
      </div>
    </article>
  );
}

export default function PublicActivity() {
  const { t, i18n } = useTranslation('homepage');
  const locale = String(i18n?.language || 'id').startsWith('en') ? 'en-US' : 'id-ID';
  const [type, setType] = useState('all');
  const [limit, setLimit] = useState(STEP);
  const [items, setItems] = useState([]);
  const [state, setState] = useState('loading');
  const [view, setView] = useState('list');

  useEffect(() => {
    let alive = true;
    setState((s) => (s === 'ok' ? 'more' : 'loading'));
    fetch(`/api/public_activity.php?limit=${limit}&type=${type}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => {
        if (!alive) return;
        if (j.status !== 'success') throw new Error(j.message || 'error');
        setItems(Array.isArray(j.items) ? j.items : []);
        setState('ok');
      })
      .catch(() => { if (alive) { setItems([]); setState('error'); } });
    return () => { alive = false; };
  }, [type, limit]);

  const pick = (v) => { if (v === type) return; setState('loading'); setType(v); setLimit(STEP); };
  const canMore = state === 'ok' && items.length >= limit && limit < MAX;

  return (
    <section aria-labelledby="pa-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="pa-title" className="text-lg font-bold text-slate-900">{t('activity.title')}</h2>
          <p className="text-[14px] text-slate-500">{t('activity.lead')}</p>
        </div>
        <Link to="/feeds" className="inline-flex items-center gap-1 text-[14px] font-medium text-indigo-600 hover:underline">
          {t('activity.to_feeds')} <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={t('activity.filter_label')}>
        {TYPES.map((v) => (
          <button key={v} type="button" role="tab" aria-selected={type === v} onClick={() => pick(v)}
            className={`rounded-full px-3 py-1.5 text-[14px] font-medium ring-1 transition-colors ${type === v ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-600 ring-slate-200 hover:text-slate-900'}`}>
            {t(`activity.filter.${v}`)}
          </button>
        ))}
      </div>

      {state === 'loading' && (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((k) => <div key={k} className="h-[92px] animate-pulse rounded-2xl border border-slate-200 bg-white" />)}
        </div>
      )}
      {state === 'error' && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-[15px] text-slate-500">{t('activity.failed')}</div>
      )}
      {state !== 'loading' && state !== 'error' && items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-[15px] text-slate-500">{t('activity.empty')}</div>
      )}

      {items.length > 0 && state !== 'loading' && state !== 'error' && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">
              {t('activity.count', { n: items.length.toLocaleString(locale) })}
            </p>
            <ViewToggle view={view} setView={setView} t={t} />
          </div>
          <div className={view === 'grid' ? 'grid items-stretch gap-4 sm:grid-cols-2' : 'space-y-3'}>
            {items.map((it, k) => <ActivityItem key={`${it.type}-${it.at}-${k}`} item={it} t={t} locale={locale} grid={view === 'grid'} />)}
          </div>
          {(canMore || state === 'more') && (
            <div className="mt-5 text-center">
              <button type="button" disabled={state === 'more'} onClick={() => setLimit((l) => Math.min(MAX, l + STEP))}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                {state === 'more' ? t('activity.loading') : t('activity.more')}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

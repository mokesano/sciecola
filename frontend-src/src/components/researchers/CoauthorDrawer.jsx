import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Building2, Users } from 'lucide-react';
import SideDrawer from '../shared/SideDrawer';
import ViewToggle from '../shared/ViewToggle';
import Pagination from '../shared/Pagination';
import { Segmented } from '../shared/Viz';
import CoauthorNetwork from './CoauthorNetwork';

/*
 * Panel samping "Rekan penulis" (dibuka dari profil peneliti), dua pilihan:
 *   · Daftar   — semua rekan penulis, pencarian nama/ORCID, tampilan Kartu/Daftar, halaman
 *   · Jejaring — grafik jejaring ego: rekan teratas dan siapa menulis bersama siapa
 * Data: /api/researcher_coauthors.php (ProfileInsight::coauthorList / coauthorNetwork atas karya
 * yang sama dengan profil).
 */

const PER_PAGE = 24;
const initials = (n) => String(n ?? '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const toOf = (c) => (c.orcid ? `/orcid/${c.orcid}` : c.sangiaId ? `/sangiaid/${c.sangiaId}` : null);

const NET_SIZES = [25, 50, 80];

/** Grafik jejaring ego (mode "Jejaring"). */
function NetworkPane({ orcid, name, t, fmt, onClose }) {
  const [limit, setLimit] = useState(25);
  const [state, setState] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    fetch(`/api/researcher_coauthors.php?orcid=${encodeURIComponent(orcid)}&view=network&limit=${limit}`, { signal: ctrl.signal, credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => setState({ loading: false, data: d, error: d.status === 'error' ? (d.code === 'hidden' ? 'hidden' : 'error') : null }))
      .catch((e) => { if (e?.name !== 'AbortError') setState({ loading: false, data: null, error: 'error' }); });
    return () => ctrl.abort();
  }, [orcid, limit]);
  const d = state.data;
  const nodes = d?.nodes ?? [];
  const coLinks = (d?.links ?? []).filter((l) => l.source !== 0).length;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
          {nodes.length ? t('coauthors.net_count', { n: fmt(nodes.length), total: fmt(d.total) }) : t('coauthors.showing_none')}
        </p>
        <Segmented label={t('coauthors.net_size')} value={limit} onChange={setLimit}
          options={NET_SIZES.map((n) => ({ value: n, label: t('coauthors.net_top', { n }) }))} />
      </div>
      {state.error ? (
        <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t(state.error === 'hidden' ? 'coauthors.hidden' : 'hirsch.error')}</p>
      ) : state.loading && !d ? (
        <p className="py-16 text-center text-slate-500">{t('hirsch.loading')}</p>
      ) : nodes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t('coauthors.empty')}</p>
      ) : (
        <div className={state.loading ? 'opacity-60' : ''}>
          <CoauthorNetwork key={limit} nodes={nodes} links={d.links} centerName={name || d.name} fmt={fmt} onNavigate={onClose}
            labels={{
              aria: t('coauthors.net_aria', { n: nodes.length }),
              joint: (n) => t('coauthors.net_joint', { n: fmt(n) }),
              last: (y) => t('coauthors.last', { y }),
              peers: (n) => t('coauthors.net_peers', { n }),
              open: t('coauthors.net_open'),
              legend_center: t('coauthors.legend_center'), legend_orcid: t('coauthors.legend_orcid'),
              legend_noorcid: t('coauthors.legend_noorcid'), legend_link: t('coauthors.legend_link'),
              zoom_in: t('coauthors.net_zoom_in'), zoom_out: t('coauthors.net_zoom_out'), reset: t('coauthors.net_reset'), hint: t('coauthors.net_hint'),
            }} />
          <p className="mt-3 text-[12px] leading-relaxed text-slate-500">{t('coauthors.net_note', { links: fmt(coLinks), works: fmt(d.works) })}</p>
        </div>
      )}
    </>
  );
}

export default function CoauthorDrawer({ orcid, name, onClose, initialMode = 'list' }) {
  const { t, i18n } = useTranslation('researcher');
  const locale = (i18n.language || 'id').slice(0, 2) === 'id' ? 'id-ID' : 'en-US';
  const fmt = useCallback((v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(locale)), [locale]);
  const [mode, setMode] = useState(initialMode);
  const [view, setView] = useState('list');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [state, setState] = useState({ loading: true, data: null, error: null });

  // pencarian dikirim setelah pengguna berhenti mengetik sebentar
  useEffect(() => { const id = setTimeout(() => { setQuery(q.trim()); setPage(1); }, 300); return () => clearTimeout(id); }, [q]);

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    const qs = new URLSearchParams({ orcid, page: String(page), per_page: String(PER_PAGE) });
    if (query) qs.set('q', query);
    fetch(`/api/researcher_coauthors.php?${qs}`, { signal: ctrl.signal, credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => setState({ loading: false, data: d, error: d.status === 'error' ? (d.code === 'hidden' ? 'hidden' : 'error') : null }))
      .catch((e) => { if (e?.name !== 'AbortError') setState({ loading: false, data: null, error: 'error' }); });
    return () => ctrl.abort();
  }, [orcid, page, query]);

  const d = state.data;
  const items = d?.items ?? [];
  const total = d?.total ?? 0;
  const from = total ? (d.page - 1) * d.per_page + 1 : 0;
  const to = total ? from + items.length - 1 : 0;

  const Name = ({ c, className }) => {
    const to2 = toOf(c);
    return to2 ? <Link to={to2} onClick={onClose} className={`${className} hover:text-indigo-700`}>{c.name}</Link> : <p className={className}>{c.name}</p>;
  };
  const Sub = ({ c }) => (
    <p className="truncate text-[12px] text-slate-500">
      {c.institution?.name
        ? <span className="inline-flex items-center gap-1"><Building2 className="h-3 w-3 shrink-0" />{c.institution.name}</span>
        : <span className="font-mono">{c.orcid ?? (c.sangiaId ? `SID ${c.sangiaId}` : t('coauthors.no_orcid'))}</span>}
    </p>
  );

  return (
    <SideDrawer labelId="coauthor-drawer-title" onClose={onClose} closeLabel={t('hirsch.close')}
      eyebrow={t('coauthors.drawer_eyebrow')} title={name} subtitle={d?.works ? t('coauthors.drawer_sub', { n: fmt(d.works) }) : null}
      icon={<span className="mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700"><Users className="h-5 w-5" /></span>}
      toolbar={(
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label={t('coauthors.mode_label')} value={mode} onChange={setMode}
            options={[{ value: 'list', label: t('coauthors.mode_list') }, { value: 'network', label: t('coauthors.mode_network') }]} />
          {mode === 'list' && (
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('coauthors.search')}
              aria-label={t('coauthors.search')}
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-[14px] text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
          )}
        </div>
      )}>
      {mode === 'network' ? <NetworkPane orcid={orcid} name={name} t={t} fmt={fmt} onClose={onClose} /> : (<>
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
          {total ? t('coauthors.range', { from: fmt(from), to: fmt(to), total: fmt(total) }) : t('coauthors.showing_none')}
        </p>
        <ViewToggle view={view} setView={setView} size="sm" labels={{ label: t('view.label'), grid: t('view.grid'), list: t('view.list') }} />
      </div>

      {state.error ? (
        <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t(state.error === 'hidden' ? 'coauthors.hidden' : 'hirsch.error')}</p>
      ) : state.loading && !d ? (
        <p className="py-16 text-center text-slate-500">{t('hirsch.loading')}</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">{t(query ? 'coauthors.no_match' : 'coauthors.empty')}</p>
      ) : view === 'grid' ? (
        <div className={`grid gap-2.5 sm:grid-cols-2 ${state.loading ? 'opacity-60' : ''}`}>
          {items.map((c) => (
            <article key={c.orcid ?? c.name} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 font-mono text-[12px] font-bold text-white">{initials(c.name)}</span>
              <div className="min-w-0 flex-1">
                <Name c={c} className="block truncate text-[14px] font-semibold text-slate-900" />
                <Sub c={c} />
              </div>
              <p className="shrink-0 text-right"><span className="font-mono text-[16px] font-semibold text-slate-900">{fmt(c.works)}</span>
                <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">{t('coauthors.joint')}</span></p>
            </article>
          ))}
        </div>
      ) : (
        <ol className={`divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white ${state.loading ? 'opacity-60' : ''}`}>
          {items.map((c, i) => (
            <li key={c.orcid ?? c.name} className="grid grid-cols-[32px_1fr_auto] items-center gap-3 px-3 py-2.5">
              <span className="font-mono text-[12px] text-slate-400">{fmt(from + i)}</span>
              <div className="min-w-0">
                <Name c={c} className="block truncate text-[14px] font-semibold text-slate-900" />
                <Sub c={c} />
              </div>
              <p className="text-right font-mono text-[13px] text-slate-600">
                <span className="font-semibold text-slate-900">{fmt(c.works)}</span> {t('coauthors.joint_short')}
                {c.lastYear && <span className="block text-[11px] text-slate-400">{t('coauthors.last', { y: c.lastYear })}</span>}
              </p>
            </li>
          ))}
        </ol>
      )}

      {d?.pages > 1 && <Pagination variant="nav" page={d.page} totalPages={d.pages} total={total} pageSize={d.per_page} onPageChange={setPage} className="pt-1" />}
      </>)}
    </SideDrawer>
  );
}

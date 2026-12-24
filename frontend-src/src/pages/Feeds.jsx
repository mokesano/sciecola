import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Heart, LayoutGrid, List, MessageCircle, Rss } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import InfiniteLoader, { INFINITE_BATCH } from '../components/shared/InfiniteLoader';
import RichText from '../components/shared/RichText';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import { Eyebrow, Panel } from '../components/layout/MetricHero';
import { CountUp, Reveal, at } from '../components/shared/Viz';
import useMediaQuery from '../hooks/useMediaQuery';

/**
 * Feed komunitas (GET/POST /api/feeds.php): kiriman, suka, komentar.
 * FeedStream dipakai di Beranda pengguna (/) dan di halaman /feeds untuk pengunjung.
 * Halaman /feeds: hero "denyut komunitas" (action=stats: 12 jendela 7 hari, 30 hari terakhir,
 * penulis paling aktif) + aliran kiriman publik dengan tampilan Kartu/Daftar.
 * Bagian tanpa data (statistik kosong, belum ada penulis) tidak dirender.
 */
const api = async (query = '', body = null) => {
  const res = await fetch(`/api/feeds.php${query}`, body ? {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== 'success') throw new Error(data.message || `HTTP ${res.status}`);
  return data;
};

const fmtTime = (ts) => {
  if (!ts) return '';
  const d = new Date(`${ts.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
};

function PostCard({ post, user, t, onChanged }) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState([]);
  const [comment, setComment] = useState('');
  const [liked, setLiked] = useState(post.liked_by_me);
  const [likes, setLikes] = useState(post.likes_count);

  const loadComments = async () => {
    try { setComments((await api(`?action=get&id=${post.id}`)).comments); } catch (e) { toast.error(e.message); }
  };
  const toggle = () => { if (!open) loadComments(); setOpen(o => !o); };
  const like = async () => {
    if (!user) { toast(t('community.feeds.login_to_interact')); return; }
    try { const d = await api('', { action: 'like', post_id: post.id }); setLiked(d.liked); setLikes(d.likes_count); }
    catch (e) { toast.error(e.message); }
  };
  const addComment = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    try { await api('', { action: 'comment', post_id: post.id, comment_text: comment.trim() }); setComment(''); loadComments(); onChanged(); }
    catch (err) { toast.error(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('community.feeds.delete_confirm'))) return;
    try { await api('', { action: 'delete', post_id: post.id }); onChanged(); } catch (e) { toast.error(e.message); }
  };
  const removeComment = async (id) => {
    try { await api('', { action: 'delete_comment', comment_id: id }); loadComments(); onChanged(); } catch (e) { toast.error(e.message); }
  };

  return (
    <article className={`rounded-2xl border bg-white p-5 shadow-sm ${post.is_pinned ? 'border-amber-300' : 'border-slate-200'}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <InitialsAvatar name={post.author_name} seed={post.author_orcid || String(post.author_id)} className="h-10 w-10 shrink-0 rounded-full" textClassName="text-[13px]" />
          <div className="min-w-0">
            {post.author_orcid
              ? <Link to={`/orcid/${post.author_orcid}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700">{post.author_name}</Link>
              : <p className="truncate font-semibold text-slate-900">{post.author_name}</p>}
            <p className="text-[13px] text-slate-500">
              {fmtTime(post.created_at)} · {post.visibility === 'registered' ? t('community.feeds.vis_registered') : t('community.feeds.vis_public')}
              {post.is_pinned && <span className="ml-1 font-medium text-amber-700">· {t('community.feeds.pinned')}</span>}
            </p>
          </div>
        </div>
        {post.can_delete && <button type="button" onClick={remove} className="shrink-0 text-[13px] text-slate-400 hover:text-rose-600">{t('community.feeds.delete')}</button>}
      </header>
      {post.title && <h3 className="mt-3 font-semibold text-slate-900"><RichText text={post.title} /></h3>}
      <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-800">{post.content}</p>
      <footer className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-[14px] text-slate-600">
        <button type="button" onClick={like} aria-pressed={liked}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover:bg-rose-50 hover:text-rose-600 ${liked ? 'font-semibold text-rose-600' : ''}`}>
          <Heart className="h-4 w-4" fill={liked ? 'currentColor' : 'none'} /> {likes}
        </button>
        <button type="button" onClick={toggle} aria-expanded={open}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover:bg-indigo-50 hover:text-indigo-700 ${open ? 'text-indigo-700' : ''}`}>
          <MessageCircle className="h-4 w-4" /> {post.comments_count}
        </button>
      </footer>
      {open && (
        <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4">
          {comments.map(c => (
            <div key={c.id} className="text-[14px]">
              <span className="font-semibold text-slate-900">{c.author_name}</span>{' '}
              <span className="whitespace-pre-wrap text-slate-800">{c.comment_text}</span>
              <span className="ml-2 text-[12px] text-slate-400">{fmtTime(c.created_at)}</span>
              {c.can_delete && <button type="button" onClick={() => removeComment(c.id)} className="ml-2 text-[12px] text-slate-400 hover:text-rose-600">{t('community.feeds.delete')}</button>}
            </div>
          ))}
          {comments.length === 0 && <p className="text-[14px] text-slate-500">{t('community.feeds.no_comments')}</p>}
          {user && (
            <form onSubmit={addComment} className="flex gap-2">
              <input value={comment} onChange={e => setComment(e.target.value)} maxLength={2000} placeholder={t('community.feeds.comment_ph')}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[14px]" />
              <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-[14px] font-medium text-white">{t('community.feeds.comment')}</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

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

/**
 * Aliran feed (form kiriman + daftar kiriman). Dipakai di Beranda pengguna (/) dan
 * di halaman /feeds untuk pengunjung.
 *   toolbar      — tampilkan baris jumlah kiriman + tombol Kartu/Daftar (halaman /feeds)
 *   guestPrompt  — tampilkan ajakan masuk bagi pengunjung (default true)
 */
export function FeedStream({ toolbar = false, guestPrompt = true }) {
  const { t, i18n } = useTranslation('account');
  const { t: tf } = useTranslation('feeds');
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const countRef = useRef(0);
  countRef.current = posts.length;
  const [error, setError] = useState('');
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [posting, setPosting] = useState(false);
  const [view, setView] = useState('list');

  // Muat ulang kiriman yang sudah tampil (setelah suka/komentar/hapus/kirim) tanpa
  // memotong daftar kembali ke kelompok pertama. API membatasi 50 per permintaan.
  const load = useCallback(async () => {
    const want = Math.max(INFINITE_BATCH, countRef.current);
    try {
      let all = [];
      let tot = 0;
      for (let offset = 0; offset < want; offset += 50) {
        const d = await api(`?action=list&limit=${Math.min(50, want - offset)}&offset=${offset}`);
        all = all.concat(d.posts || []);
        tot = d.total ?? all.length;
        if ((d.posts || []).length < Math.min(50, want - offset)) break;
      }
      setPosts(all); setTotal(tot); setError('');
    } catch (e) { setError(e.message); setPosts([]); setTotal(0); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Infinite loading: kelompok berikutnya saat menggulir ke bawah.
  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const d = await api(`?action=list&limit=${INFINITE_BATCH}&offset=${countRef.current}`);
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return prev.concat((d.posts || []).filter((p) => !seen.has(p.id)));
      });
      setTotal(d.total ?? 0);
    } catch (e) { toast.error(e.message); }
    finally { setLoadingMore(false); }
  }, [loadingMore]);

  const publish = async (e) => {
    e.preventDefault();
    if (!content.trim()) return;
    setPosting(true);
    try { await api('', { action: 'create', content: content.trim(), visibility }); setContent(''); load(); }
    catch (err) { toast.error(err.message); }
    finally { setPosting(false); }
  };

  const locale = String(i18n?.language || 'id').startsWith('en') ? 'en-US' : 'id-ID';

  return (
    <>
      {user ? (
        <form onSubmit={publish} className="mb-6 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <textarea value={content} onChange={e => setContent(e.target.value)} rows={3} maxLength={5000}
            placeholder={t('community.feeds.compose_ph', { name: user.name || '' })}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[15px]" />
          <div className="flex items-center justify-between gap-3">
            <select value={visibility} onChange={e => setVisibility(e.target.value)} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[14px]">
              <option value="public">{t('community.feeds.vis_public')}</option>
              <option value="registered">{t('community.feeds.vis_registered')}</option>
            </select>
            <button type="submit" disabled={posting || !content.trim()}
              className="rounded-xl bg-slate-900 px-5 py-2 text-[14px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
              {t('community.feeds.publish')}
            </button>
          </div>
        </form>
      ) : guestPrompt && (
        <div className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-[15px] text-indigo-800">
          {t('community.feeds.login_to_post')} <Link to="/login?next=/feeds" className="font-semibold underline">{t('community.feeds.login')}</Link>
        </div>
      )}

      {error && <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-[15px] text-rose-700">{error}</div>}
      {loading && <p className="text-[15px] text-slate-500">{t('common.loading')}</p>}
      {!loading && !error && posts.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-[15px] text-slate-500">
          {t('community.feeds.empty')}
        </div>
      )}

      {toolbar && !loading && !error && posts.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">
            {tf('stream.count', { n: posts.length.toLocaleString(locale), total: Number(total).toLocaleString(locale) })}
          </p>
          <ViewToggle view={view} setView={setView} t={tf} />
        </div>
      )}

      <div className={toolbar && view === 'grid' ? 'grid items-start gap-4 sm:grid-cols-2' : 'space-y-4'}>
        {posts.map(p => <PostCard key={p.id} post={p} user={user} t={t} onChanged={load} />)}
      </div>
      {!loading && !error && posts.length > 0 && (
        <InfiniteLoader hasMore={posts.length < total} loading={loadingMore} onLoadMore={loadMore}
          count={posts.length} total={total} />
      )}
    </>
  );
}

/* ─── Halaman /feeds (pengunjung) ─────────────────────────────────────────── */

/** Kolom aktivitas 12 jendela 7 hari: kiriman (hijau) dan komentar (ungu). */
const PulseChart = ({ weeks, t, fmtDate }) => {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...weeks.map((w) => Math.max(w.posts, w.comments)));
  const W = 480; const H = 180; const B = 22; const T = 8;
  const step = W / weeks.length;
  const bw = Math.min(14, step * 0.32);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const h = hover !== null ? weeks[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('pulse.aria')} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="rgba(148,163,184,0.25)" />
        {weeks.map((w, i) => {
          const cx = i * step + step / 2;
          return (
            <g key={w.start} onMouseEnter={() => setHover(i)}>
              <rect x={i * step} y={T} width={step} height={H - T - B} fill={hover === i ? 'rgba(255,255,255,0.04)' : 'transparent'} />
              <rect x={cx - bw - 1} y={y(w.posts)} width={bw} height={y(0) - y(w.posts)} rx="2" fill="#34d399" />
              <rect x={cx + 1} y={y(w.comments)} width={bw} height={y(0) - y(w.comments)} rx="2" fill="#a78bfa" />
              {(i % 3 === 0 || i === weeks.length - 1) && <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" className="fill-slate-500 font-mono">{fmtDate(w.start)}</text>}
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl border border-white/10 bg-slate-950/95 px-3.5 py-2.5 text-[13px] text-slate-200 shadow-xl"
          style={{ left: `${((hover + 0.5) / weeks.length) * 100}%` }}>
          <p className="font-semibold text-white">{t('pulse.week', { d: fmtDate(h.start) })}</p>
          <p className="text-emerald-300">{t('pulse.tip_posts', { n: h.posts })}</p>
          <p className="text-violet-300">{t('pulse.tip_comments', { n: h.comments })}</p>
        </div>
      )}
    </div>
  );
};

const Feeds = () => {
  const { t, i18n } = useTranslation('feeds');
  const locale = String(i18n?.language || 'id').startsWith('en') ? 'en-US' : 'id-ID';
  const fmt = (n) => Number(n ?? 0).toLocaleString(locale);
  const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const [stats, setStats] = useState(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  const stamp = (ts) => {
    const d = new Date(`${String(ts).replace(' ', 'T')}Z`);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };

  useEffect(() => {
    let alive = true;
    api('?action=stats').then((d) => { if (alive) setStats(d.stats); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const active = stats && stats.posts > 0;
  const recent = active && stats.weeks.some((w) => w.posts || w.comments);
  const readout = active ? [
    { k: 'posts', v: stats.posts },
    { k: 'authors', v: stats.authors },
    { k: 'comments', v: stats.comments },
    { k: 'likes', v: stats.likes },
    { k: 'last30', v: stats.last30.posts },
  ] : [];

  return (
    <main className="w-full bg-slate-50/50 pb-16">
      {/* ── Hero: denyut komunitas ── */}
      <section className="relative overflow-hidden bg-[#04110f] pt-[60px] text-white">
        <div className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 80% 30%, rgba(52,211,153,0.14), transparent 55%), radial-gradient(ellipse at 0% 100%, rgba(167,139,250,0.14), transparent 45%)' }} />
        <div className={`relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:items-center lg:px-8 lg:py-14 ${recent ? 'lg:grid-cols-[1fr_1fr]' : ''}`}>
          <div className="min-w-0">
            <nav className="mb-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">
              <Link to="/" className="hover:text-emerald-300">{t('breadcrumb.home')}</Link>
              <span className="text-slate-700">/</span>
              <span className="text-slate-300">{t('breadcrumb.current')}</span>
            </nav>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[13px] font-medium text-emerald-200">
              <Rss className="h-4 w-4" /> {t('hero.kicker')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">{t('hero.subtitle')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/login?next=/feeds" className="inline-flex h-11 items-center rounded-xl bg-white px-5 text-[14px] font-semibold text-slate-900 hover:bg-emerald-50">{t('hero.login')}</Link>
              <Link to="/register" className="inline-flex h-11 items-center rounded-xl border border-white/15 px-5 text-[14px] font-semibold text-slate-200 hover:border-emerald-400/50 hover:text-white">{t('hero.register')}</Link>
            </div>
            {active && stats.latest_at && <p className="mt-4 text-[13px] text-slate-500">{t('hero.latest', { d: stamp(stats.latest_at) })}</p>}
          </div>
          {recent && (
            <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/40 p-4 sm:p-6">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{t('pulse.title')}</p>
                <p className="font-mono text-[11px] text-slate-500">{t('pulse.range')}</p>
              </div>
              <PulseChart weeks={stats.weeks} t={t} fmtDate={fmtDate} />
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />{t('pulse.posts')}</span>
                <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-violet-400" />{t('pulse.comments')}</span>
              </div>
              <p className="mt-4 border-t border-white/10 pt-4 text-[14px] text-slate-300">
                {t('pulse.last30', { p: fmt(stats.last30.posts), a: fmt(stats.last30.authors), c: fmt(stats.last30.comments) })}
              </p>
            </div>
          )}
        </div>
        {active && (
          <div className="relative border-t border-white/10">
            <Reveal className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:grid-cols-5 sm:px-6 lg:px-8">
              {readout.map((r, i) => (
                <div key={r.k} className="viz-fade border-white/10 py-5 pr-4 sm:border-l sm:pl-5 sm:first:border-l-0 sm:first:pl-0" style={at(i * 70, 500)} title={t(`stats_desc.${r.k}`)}>
                  <p className="font-mono text-[24px] font-semibold leading-none text-white"><CountUp value={r.v} format={fmt} /></p>
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">{t(`stats.${r.k}`)}</p>
                </div>
              ))}
            </Reveal>
          </div>
        )}
      </section>

      <div className="mx-auto grid max-w-7xl gap-8 px-4 pt-10 sm:px-6 lg:px-8" style={wide ? { gridTemplateColumns: 'minmax(0, 1fr) 320px' } : undefined}>
        <section className="min-w-0">
          <Eyebrow code="F-01">{t('eyebrow.stream')}</Eyebrow>
          <h2 className="mb-1 text-xl font-semibold text-slate-900">{t('stream.title')}</h2>
          <p className="mb-5 text-[15px] text-slate-600">{t('stream.lead')}</p>
          <FeedStream toolbar guestPrompt={false} />
        </section>

        <aside className="space-y-6">
          {active && stats.contributors.length > 0 && (
            <Panel className="p-6">
              <Eyebrow code="F-02">{t('eyebrow.contributors')}</Eyebrow>
              <h2 className="mb-4 text-lg font-semibold text-slate-900">{t('contributors.title')}</h2>
              <ol className="space-y-3">
                {stats.contributors.map((c, i) => (
                  <li key={`${c.orcid || c.name}-${i}`} className="flex items-center gap-3">
                    <InitialsAvatar name={c.name} seed={c.orcid || c.name} className="h-9 w-9 shrink-0 rounded-full" textClassName="text-[12px]" />
                    <div className="min-w-0 flex-1">
                      {c.orcid ? <Link to={`/orcid/${c.orcid}`} className="block truncate text-[14px] font-medium text-slate-900 hover:text-indigo-700">{c.name}</Link>
                        : <p className="truncate text-[14px] font-medium text-slate-900">{c.name}</p>}
                      <p className="font-mono text-[11px] text-slate-500">{t('contributors.line', { p: fmt(c.posts), l: fmt(c.likes), c: fmt(c.comments) })}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
          <Panel className="p-6">
            <Eyebrow code={active && stats.contributors.length > 0 ? 'F-03' : 'F-02'}>{t('eyebrow.join')}</Eyebrow>
            <h2 className="mb-4 text-lg font-semibold text-slate-900">{t('join.title')}</h2>
            <ol className="space-y-4">
              {['signin', 'share', 'respond'].map((k, i) => (
                <li key={k} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[12px] font-semibold text-emerald-300">{i + 1}</span>
                  <div>
                    <p className="text-[14px] font-semibold text-slate-900">{t(`join.${k}.title`)}</p>
                    <p className="text-[14px] leading-snug text-slate-600">{t(`join.${k}.body`)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Link to="/login?next=/feeds" className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-slate-800">{t('hero.login')}</Link>
            <p className="mt-4 text-[13px] leading-snug text-slate-500">{t('join.note')}</p>
          </Panel>
        </aside>
      </div>
    </main>
  );
};

export default Feeds;

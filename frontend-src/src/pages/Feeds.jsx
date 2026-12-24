import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Heart, LayoutGrid, List, MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import InfiniteLoader, { INFINITE_BATCH } from '../components/shared/InfiniteLoader';
import RichText from '../components/shared/RichText';
import InitialsAvatar from '../components/shared/InitialsAvatar';
import useMediaQuery from '../hooks/useMediaQuery';
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChartTip } from '../components/shared/Viz';

/**
 * Feed komunitas (GET/POST /api/feeds.php): kiriman, suka, komentar.
 * FeedStream dipakai di Beranda pengguna (/) dan di halaman /feeds untuk pengunjung.
 * Halaman /feeds (pengunjung dan pengguna yang masuk) berbentuk halaman feed, bukan halaman metrik: kepala halaman ringkas, aliran
 * kiriman di tengah (Kartu/Daftar), kolom samping berisi ringkasan komunitas (action=stats:
 * jumlah, 30 hari terakhir, aktivitas 12 minggu), penulis aktif, dan cara ikut serta.
 * Kartu samping tanpa data tidak dirender.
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

const CONTAINER = 'mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28';

const Card = ({ title, children }) => (
  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">{title}</h2>
    {children}
  </section>
);

/** Aktivitas 12 minggu (Recharts BarChart): kiriman (hijau) dan komentar (ungu) per minggu. */
const WeekBars = ({ weeks, t, fmtDate }) => {
  const data = weeks.map((w) => ({ ...w, label: fmtDate(w.start) }));
  return (
    <div role="img" aria-label={t('pulse.aria')}>
      <ResponsiveContainer width="100%" height={110}>
        <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barGap={1} barCategoryGap="18%">
          <XAxis dataKey="label" hide />
          <YAxis hide allowDecimals={false} />
          {ChartTip((w) => (
            <>
              <p className="font-semibold text-white">{t('pulse.week_of', { d: w.label })}</p>
              <p className="text-emerald-300">{t('pulse.tip_posts', { n: w.posts })}</p>
              <p className="text-violet-300">{t('pulse.tip_comments', { n: w.comments })}</p>
            </>
          ))}
          <Bar dataKey="posts" fill="#34d399" radius={[2, 2, 0, 0]} />
          <Bar dataKey="comments" fill="#a78bfa" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <p className="mt-2 font-mono text-[11px] text-slate-500">{t('pulse.range', { from: fmtDate(weeks[0].start) })}</p>
      <div className="mt-1 flex gap-4 font-mono text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-emerald-400" />{t('pulse.posts')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-violet-400" />{t('pulse.comments')}</span>
      </div>
    </div>
  );
};

/** Format angka & tanggal sesuai bahasa aktif (dipakai kartu samping feed). */
const useFeedFormat = () => {
  const { t, i18n } = useTranslation('feeds');
  const locale = String(i18n?.language || 'id').startsWith('en') ? 'en-US' : 'id-ID';
  const fmt = (n) => Number(n ?? 0).toLocaleString(locale);
  const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const stamp = (ts) => {
    const d = new Date(`${String(ts).replace(' ', 'T')}Z`);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };
  return { t, fmt, fmtDate, stamp };
};

/** Ringkasan feed (GET /api/feeds.php?action=stats); null bila gagal atau belum dimuat. */
export function useFeedStats() {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    let alive = true;
    api('?action=stats').then((d) => { if (alive) setStats(d.stats); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return stats;
}

/** Kartu "Komunitas": jumlah kiriman/penulis/komentar/suka, 30 hari, aktivitas 12 minggu. Tidak dirender tanpa kiriman. */
export function FeedCommunityCard({ stats }) {
  const { t, fmt, fmtDate } = useFeedFormat();
  if (!stats || stats.posts <= 0) return null;
  const recent = stats.weeks.some((w) => w.posts || w.comments);
  return (
    <Card title={t('side.community')}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {['posts', 'authors', 'comments', 'likes'].map((k) => (
          <div key={k} title={t(`stats_desc.${k}`)}>
            <dt className="text-[13px] text-slate-500">{t(`stats.${k}`)}</dt>
            <dd className="font-mono text-[18px] font-semibold text-slate-900">{fmt(stats[k])}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 border-t border-slate-100 pt-3 text-[13px] leading-snug text-slate-600">
        {t('pulse.last30', { p: fmt(stats.last30.posts), a: fmt(stats.last30.authors), c: fmt(stats.last30.comments) })}
      </p>
      {recent && <div className="mt-4"><WeekBars weeks={stats.weeks} t={t} fmtDate={fmtDate} /></div>}
    </Card>
  );
}

/** Kartu "Penulis paling aktif". Tidak dirender tanpa data. */
export function FeedContributorsCard({ stats }) {
  const { t, fmt } = useFeedFormat();
  if (!stats || !stats.contributors?.length) return null;
  return (
    <Card title={t('side.contributors')}>
      <ol className="space-y-3">
        {stats.contributors.map((c, i) => (
          <li key={`${c.orcid || c.name}-${i}`} className="flex items-center gap-3">
            <InitialsAvatar name={c.name} seed={c.orcid || c.name} className="h-9 w-9 shrink-0 rounded-full" textClassName="text-[12px]" />
            <div className="min-w-0 flex-1">
              {c.orcid ? <Link to={`/orcid/${c.orcid}`} className="block truncate text-[14px] font-medium text-slate-900 hover:text-indigo-700">{c.name}</Link>
                : <p className="truncate text-[14px] font-medium text-slate-900">{c.name}</p>}
              <p className="text-[12px] text-slate-500">{t('contributors.line', { p: fmt(c.posts), l: fmt(c.likes), c: fmt(c.comments) })}</p>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

const Feeds = () => {
  const { t, stamp } = useFeedFormat();
  const { user } = useAuth();
  const xl = useMediaQuery('(min-width: 1280px)');
  const lg = useMediaQuery('(min-width: 1024px)');
  const stats = useFeedStats();
  const active = stats && stats.posts > 0;
  const community = <FeedCommunityCard stats={stats} />;
  const contributors = <FeedContributorsCard stats={stats} />;

  const join = !user && (
    <Card title={t('side.join')}>
      <p className="text-[14px] leading-snug text-slate-700">{t('join.lead')}</p>
      <ol className="mt-4 space-y-3">
        {['signin', 'share', 'respond'].map((k, i) => (
          <li key={k} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 font-mono text-[11px] font-semibold text-slate-700">{i + 1}</span>
            <p className="text-[14px] leading-snug text-slate-600"><span className="font-medium text-slate-900">{t(`join.${k}.title`)}.</span> {t(`join.${k}.body`)}</p>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex gap-2">
        <Link to="/login?next=/feeds" className="inline-flex flex-1 items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-slate-800">{t('join.login')}</Link>
        <Link to="/register" className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-[14px] font-semibold text-slate-700 hover:border-slate-300">{t('join.register')}</Link>
      </div>
      <p className="mt-4 text-[12px] leading-snug text-slate-500">{t('join.note')}</p>
    </Card>
  );

  const header = (
    <header className="mb-6">
      <nav className="mb-3 flex items-center gap-2 text-[14px] text-slate-500">
        <Link to="/" className="hover:text-indigo-700">{t('breadcrumb.home')}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-slate-800">{t('breadcrumb.current')}</span>
      </nav>
      <h1 className="text-2xl font-semibold text-slate-900">{t('page.title')}</h1>
      <p className="mt-1 text-[15px] text-slate-600">
        {t('page.lead')}
        {active && stats.latest_at && <span className="text-slate-500"> {t('page.latest', { d: stamp(stats.latest_at) })}</span>}
      </p>
    </header>
  );

  const stream = (
    <div className="min-w-0">
      {header}
      <FeedStream toolbar guestPrompt={!lg} />
    </div>
  );

  return (
    <main className="w-full bg-slate-50/60 pb-16 pt-[68px]">
      <div className={`${CONTAINER} pt-8`}>
        {xl ? (
          <div className="grid items-start gap-8" style={{ gridTemplateColumns: '260px minmax(0, 1fr) 300px' }}>
            <aside className="sticky top-24 space-y-6">{community}</aside>
            {stream}
            <aside className="sticky top-24 space-y-6">{join}{contributors}</aside>
          </div>
        ) : lg ? (
          <div className="grid items-start gap-8" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px' }}>
            {stream}
            <aside className="space-y-6">{join}{community}{contributors}</aside>
          </div>
        ) : (
          <div className="space-y-6">
            {stream}
            {community}
            {contributors}
          </div>
        )}
      </div>
    </main>
  );
};

export default Feeds;

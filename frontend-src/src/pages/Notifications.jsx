import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import InfiniteLoader, { INFINITE_BATCH } from '../components/shared/InfiniteLoader';
import RichText from '../components/shared/RichText';

/**
 * Notifikasi akun yang login — data dari /api/notifications.php (tabel user_notifications).
 * Notifikasi dibuat oleh peristiwa nyata: pesan langsung, komentar/suka pada kiriman feed,
 * dan permintaan kolaborasi. Tidak ada data contoh.
 */
async function notifPost(body) {
  const res = await fetch('/api/notifications.php', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== 'success') throw new Error(data.message || `HTTP ${res.status}`);
  return data;
}

const FILTERS = ['all', 'unread', 'message', 'comment', 'like', 'collaboration'];

const TYPE_CONFIG = {
  citation:      { bg: 'bg-indigo-50', text: 'text-indigo-600', icon: 'M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z' },
  collaboration: { bg: 'bg-purple-50', text: 'text-purple-600', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z' },
  message:       { bg: 'bg-sky-50',    text: 'text-sky-600',    icon: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z' },
  like:          { bg: 'bg-rose-50',   text: 'text-rose-600',   icon: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z' },
  comment:       { bg: 'bg-amber-50',  text: 'text-amber-600',  icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z' },
  system:        { bg: 'bg-gray-100',  text: 'text-gray-600',   icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' },
  download:      { bg: 'bg-green-50',  text: 'text-green-600',  icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4' }
};

const Chevron = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
  </svg>
);

function timeAgo(iso, t, locale) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (diff < 60) return t('time.just_now');
  if (diff < 3600) return t('time.minutes', { count: Math.floor(diff / 60) });
  if (diff < 86400) return t('time.hours', { count: Math.floor(diff / 3600) });
  if (diff < 7 * 86400) return t('time.days', { count: Math.floor(diff / 86400) });
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

const Notification = () => {
  const { t, i18n } = useTranslation('notifications');
  const navigate = useNavigate();
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const [activeFilter, setActiveFilter] = useState('all');
  const [notifications, setNotifications] = useState([]);
  const [total, setTotal] = useState(0);
  const [serverUnread, setServerUnread] = useState(0);
  const [typeCounts, setTypeCounts] = useState({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '' });
  const [loadingAction, setLoadingAction] = useState(null);

  // Filter diterapkan di server dan daftar dimuat bertahap (infinite loading).
  const countRef = useRef(0);
  countRef.current = notifications.length;
  const reqRef = useRef(0);
  const fetchBatch = useCallback(async (offset, limit) => {
    const res = await fetch(`/api/notifications.php?filter=${encodeURIComponent(activeFilter)}&limit=${limit}&offset=${offset}`,
      { credentials: 'same-origin' });
    const data = await res.json();
    if (data.status !== 'success') throw new Error(data.message || t('load_failed'));
    setTotal(data.total ?? 0);
    setServerUnread(data.unread_count ?? 0);
    setTypeCounts(data.counts ?? {});
    return (data.notifications || []).map((n) => ({ ...n, read: !!n.is_read }));
  }, [activeFilter, t]);

  // Muat ulang dari awal (dipakai saat filter berganti atau setelah galat aksi).
  const load = useCallback(() => {
    const req = ++reqRef.current;
    setError(null);
    return fetchBatch(0, Math.max(INFINITE_BATCH, Math.min(200, countRef.current)))
      .then((list) => { if (req === reqRef.current) setNotifications(list); })
      .catch((e) => { if (req === reqRef.current) setError(e.message); })
      .finally(() => { if (req === reqRef.current) setLoading(false); });
  }, [fetchBatch]);

  useEffect(() => { countRef.current = 0; setLoading(true); load(); }, [load]);

  const loadMore = useCallback(() => {
    if (loadingMore) return;
    const req = reqRef.current;
    setLoadingMore(true);
    fetchBatch(countRef.current, INFINITE_BATCH)
      .then((list) => {
        if (req !== reqRef.current) return;
        setNotifications((prev) => {
          const seen = new Set(prev.map((n) => n.id));
          return prev.concat(list.filter((n) => !seen.has(n.id)));
        });
      })
      .catch((e) => showToast(e.message))
      .finally(() => setLoadingMore(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchBatch, loadingMore]);

  // Di tab "Belum dibaca", notifikasi yang baru ditandai dibaca langsung hilang dari daftar.
  const filteredNotifications = useMemo(() => (
    activeFilter === 'unread' ? notifications.filter((n) => !n.read) : notifications
  ), [activeFilter, notifications]);

  const unreadCount = serverUnread;

  const showToast = (msg) => {
    setToast({ show: true, message: msg });
    setTimeout(() => setToast({ show: false, message: '' }), 3000);
  };

  const markAsRead = async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setServerUnread((c) => Math.max(0, c - 1));
    try { await notifPost({ action: 'read', id }); } catch (e) { showToast(e.message); load(); }
  };

  const markAllAsRead = async () => {
    setLoadingAction('markAll');
    try {
      await notifPost({ action: 'read_all' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setServerUnread(0);
      showToast(t('toast.marked_all'));
    } catch (e) {
      showToast(e.message);
    } finally {
      setLoadingAction(null);
    }
  };

  const clearAll = async () => {
    if (!window.confirm(t('confirm_clear'))) return;
    setLoadingAction('clear');
    try {
      await notifPost({ action: 'clear_all' });
      setNotifications([]);
      setTotal(0);
      setServerUnread(0);
      setTypeCounts({});
      showToast(t('toast.cleared'));
    } catch (e) {
      showToast(e.message);
    } finally {
      setLoadingAction(null);
    }
  };

  const dismiss = async (id) => {
    const gone = notifications.find((n) => n.id === id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    setTotal((c) => Math.max(0, c - 1));
    if (gone) {
      setTypeCounts((c) => ({ ...c, all: Math.max(0, (c.all ?? 1) - 1), [gone.type]: Math.max(0, (c[gone.type] ?? 1) - 1) }));
      if (!gone.read) setServerUnread((c) => Math.max(0, c - 1));
    }
    try { await notifPost({ action: 'delete', id }); } catch (e) { showToast(e.message); load(); }
  };

  const openNotif = (notif) => {
    if (!notif.read) markAsRead(notif.id);
    if (notif.link) navigate(notif.link);
  };

  const counts = FILTERS.reduce((acc, f) => {
    acc[f] = f === 'unread' ? unreadCount : (typeCounts[f] ?? 0);
    return acc;
  }, {});

  return (
    <main className="pt-[68px] pb-20 mx-auto w-full px-6 sm:px-10 lg:px-14 xl:px-20 2xl:px-28">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-[15px] text-gray-600 mb-6">
        <Link to="/" className="hover:text-indigo-600 transition-colors">{t('breadcrumb.home')}</Link>
        <span className="text-gray-400"><Chevron /></span>
        <Link to="/dashboard" className="hover:text-indigo-600 transition-colors">{t('breadcrumb.dashboard')}</Link>
        <span className="text-gray-400"><Chevron /></span>
        <span className="text-gray-900 font-medium">{t('breadcrumb.current')}</span>
      </nav>

      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-gray-600 mt-1">
            {unreadCount > 0
              ? t('subtitle.unread', { count: unreadCount })
              : t('subtitle.all_read')}
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={markAllAsRead}
            disabled={unreadCount === 0 || loadingAction === 'markAll'}
            className="px-4 py-2.5 bg-white border border-gray-200 text-gray-700 rounded-xl text-[15px] font-medium hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2 shadow-sm"
          >
            {loadingAction === 'markAll' ? (
              <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              </svg>
            )}
            {t('actions.mark_all')}
          </button>
          <button
            onClick={clearAll}
            disabled={notifications.length === 0 || loadingAction === 'clear'}
            className="px-4 py-2.5 bg-white border border-gray-200 text-red-600 rounded-xl text-[15px] font-medium hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2 shadow-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            {t('actions.clear_all')}
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-6 border-b border-gray-200">
        {FILTERS.map(f => (
          <button
            key={f}
            onClick={() => setActiveFilter(f)}
            className={`px-4 py-2 rounded-full text-[15px] font-medium whitespace-nowrap transition-colors flex items-center gap-2 ${
              activeFilter === f
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            {t(`filter.${f}`)}
            <span className={`px-2 py-0.5 rounded-full text-sm ${
              activeFilter === f ? 'bg-indigo-500' : 'bg-gray-100 text-gray-600'
            }`}>
              {counts[f]}
            </span>
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6 text-red-700">{error}</div>
      )}

      {/* Notification List */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mr-3" />
          <span className="text-gray-600">{t('loading')}</span>
        </div>
      ) : filteredNotifications.length > 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="divide-y divide-gray-100">
            {filteredNotifications.map((notif) => {
              const typeConfig = TYPE_CONFIG[notif.type] || TYPE_CONFIG.system;
              return (
                <div
                  key={notif.id}
                  className={`p-5 hover:bg-gray-50 transition-colors group ${!notif.read ? 'bg-indigo-50/30' : ''}`}
                >
                  <div className="flex gap-4">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${typeConfig.bg} ${typeConfig.text}`}>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={typeConfig.icon} />
                      </svg>
                    </div>

                    <div className="flex-grow min-w-0">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <h3 className={`font-semibold text-[15px] ${!notif.read ? 'text-gray-900' : 'text-gray-700'}`}>
                              {notif.link ? (
                                <button type="button" onClick={() => openNotif(notif)} className="text-left hover:text-indigo-600 hover:underline">
                                  <RichText text={notif.title} />
                                </button>
                              ) : <RichText text={notif.title} />}
                            </h3>
                            {!notif.read && <span className="w-2 h-2 bg-indigo-600 rounded-full animate-pulse"></span>}
                          </div>
                          {notif.message && <p className="text-[15px] text-gray-600 line-clamp-2 mb-2">{notif.message}</p>}
                          <p className="text-sm text-gray-500">{timeAgo(notif.created_at, t, locale)}</p>
                        </div>

                        <div className="flex items-center gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                          {!notif.read && (
                            <button
                              onClick={() => markAsRead(notif.id)}
                              className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                              title={t('actions.mark')}
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                              </svg>
                            </button>
                          )}
                          <button
                            onClick={() => dismiss(notif.id)}
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title={t('actions.dismiss')}
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <InfiniteLoader hasMore={notifications.length < total} loading={loadingMore}
            onLoadMore={loadMore} count={notifications.length} total={total} />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            {activeFilter === 'unread' ? t('empty.unread_title') : t('empty.all_title')}
          </h3>
          <p className="text-gray-600 max-w-md mx-auto">
            {activeFilter === 'unread' ? t('empty.unread_desc') : t('empty.all_desc')}
          </p>
          {activeFilter !== 'all' && (
            <button
              onClick={() => setActiveFilter('all')}
              className="mt-6 px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-[15px] font-medium hover:bg-indigo-700 transition-colors"
            >
              {t('empty.cta')}
            </button>
          )}
        </div>
      )}

      {/* Toast */}
      {toast.show && (
        <div className="fixed bottom-6 right-6 bg-gray-900 text-white px-5 py-3 rounded-xl shadow-lg flex items-center gap-3 z-50 animate-fade-in">
          <svg className="w-5 h-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-[15px] font-medium">{toast.message}</span>
        </div>
      )}
    </main>
  );
};

export default Notification;
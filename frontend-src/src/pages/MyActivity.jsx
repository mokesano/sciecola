import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import InfiniteLoader, { INFINITE_BATCH } from '../components/shared/InfiniteLoader';
import { useAuth } from '../context/AuthContext';
import RichText from '../components/shared/RichText';
import { WorkspaceMain } from '../components/dashboard/WorkspaceLayout';
import ListState from '../components/shared/ListState';

// Kelas Tailwind ditulis lengkap (bukan dirangkai) agar ikut ter-build.
const SUMMARY_KEYS = [
  { key: 'viewed',     box: 'bg-indigo-50 border-indigo-200', num: 'text-indigo-700', label: 'text-indigo-600' },
  { key: 'searched',   box: 'bg-purple-50 border-purple-200', num: 'text-purple-700', label: 'text-purple-600' },
  { key: 'saved',      box: 'bg-amber-50 border-amber-200',   num: 'text-amber-700',  label: 'text-amber-600'  },
  { key: 'downloaded', box: 'bg-green-50 border-green-200',   num: 'text-green-700',  label: 'text-green-600'  },
  { key: 'shared',     box: 'bg-pink-50 border-pink-200',     num: 'text-pink-700',   label: 'text-pink-600'   },
];

const MyActivity = () => {
  const { t, i18n } = useTranslation('my_activity');
  const { t: tc } = useTranslation('common_ui');
  const { user } = useAuth();
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [summary, setSummary] = useState({});
  const [totalPages, setTotalPages] = useState(1);

  const [activeFilter, setActiveFilter] = useState('all');
  const [dateRange, setDateRange] = useState('30days');
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0); // "Coba lagi"
  const limit = INFINITE_BATCH;

  useEffect(() => {
    if (!user?.orcid) { setLoading(false); return; }

    // Infinite loading: halaman 1 mengganti daftar, halaman berikutnya ditambahkan di bawah.
    let cancelled = false;
    if (page === 1) setLoading(true); else setLoadingMore(true);
    setError(null);

    fetch(`/api/my_activity.php?range=${dateRange}&type=${activeFilter}&page=${page}&limit=${limit}`, { credentials: 'same-origin' })
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        if (data.status === 'success') {
          const list = data.activities ?? [];
          setActivities(prev => {
            if (page === 1) return list;
            const seen = new Set(prev.map(a => a.id));
            return prev.concat(list.filter(a => !seen.has(a.id)));
          });
          setSummary(data.summary ?? {});
          setTotal(data.total ?? 0);
          setTotalPages(Math.max(1, data.total_pages ?? 1));
        } else {
          if (page === 1) setActivities([]);
          setError(data.message || t('load_failed'));
        }
      })
      .catch(err => { if (!cancelled) { if (page === 1) setActivities([]); setError(`${t('error_prefix')} ${err.message}`); } })
      .finally(() => { if (!cancelled) { setLoading(false); setLoadingMore(false); } });
    return () => { cancelled = true; };
  }, [user?.orcid, dateRange, activeFilter, page, limit, reloadKey, t]);

  const getIcon = (type) => {
    const icons = {
      viewed:   'M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z',
      saved:    'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z',
      analyzed: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
    };
    return icons[type] || icons.viewed;
  };

  const getColor = (type) => {
    const colors = {
      viewed:   'text-indigo-600 bg-indigo-50 border-indigo-200',
      saved:    'text-amber-600 bg-amber-50 border-amber-200',
      analyzed: 'text-blue-600 bg-blue-50 border-blue-200',
      shared:   'text-pink-600 bg-pink-50 border-pink-200',
    };
    return colors[type] || colors.viewed;
  };

  if (!user?.orcid && !loading) {
    return (
      <WorkspaceMain>
        <div className="text-center py-20">
          <h2 className="text-xl font-bold text-gray-900 mb-4">{t('no_orcid.title')}</h2>
          <p className="text-gray-600 mb-6">{t('no_orcid.subtitle')}</p>
          <Link to="/dashboard/settings" className="px-6 py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700">
            {t('no_orcid.cta')}
          </Link>
        </div>
      </WorkspaceMain>
    );
  }

  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';

  return (
    <WorkspaceMain>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
        <p className="text-gray-600 text-[15px] mt-1">{t('subtitle')}</p>
      </div>

      {/* Summary Stats */}
      {Object.keys(summary).length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          {SUMMARY_KEYS.map(({ key, box, num, label }) => (
            <div key={key} className={`${box} border rounded-lg p-3 text-center`}>
              <p className={`text-2xl font-bold ${num}`}>{summary[key] ?? 0}</p>
              <p className={`text-sm ${label}`}>{t(`summary.${key}`)}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-4 mb-6 flex flex-wrap gap-3">
        <select value={dateRange} onChange={e => { setDateRange(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-gray-200 rounded-lg text-[15px]">
          <option value="today">{t('filter.date.today')}</option>
          <option value="7days">{t('filter.date.7days')}</option>
          <option value="30days">{t('filter.date.30days')}</option>
          <option value="90days">{t('filter.date.90days')}</option>
          <option value="all">{t('filter.date.all')}</option>
        </select>
        <select value={activeFilter} onChange={e => { setActiveFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-gray-200 rounded-lg text-[15px]">
          <option value="all">{t('filter.type.all')}</option>
          <option value="viewed">{t('filter.type.viewed')}</option>
          <option value="searched">{t('filter.type.searched')}</option>
          <option value="saved">{t('filter.type.saved')}</option>
          <option value="downloaded">{t('filter.type.downloaded')}</option>
          <option value="shared">{t('filter.type.shared')}</option>
        </select>
      </div>

      {/* Activities List */}
      <div className="space-y-3">
        {/* memuat · gagal (halaman pertama) · kosong (kerangka buram) · siap */}
        {loading ? (
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-white"><ListState status="loading" variant="list" rows={6} minHeight={320} /></div>
        ) : error && activities.length === 0 ? (
          <ListState status="error" message={error} onRetry={() => setReloadKey((k) => k + 1)} minHeight={320} />
        ) : activities.length === 0 ? (
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            <ListState status="empty" variant="list" rows={5} minHeight={320} title={t('empty')} hint={tc('lists.activity_empty_hint')} />
          </div>
        ) : (
          activities.map((act) => (
            <div key={act.id} className={`border rounded-lg p-4 ${getColor(act.type)}`}>
              <div className="flex items-start gap-3">
                <svg className="w-5 h-5 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={getIcon(act.type)} />
                </svg>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-500">{t(`kind.${act.type}`, { defaultValue: act.type })} · {t(`category.${act.category}`, { defaultValue: act.category })}</p>
                  <p className="font-medium text-gray-900 text-[15px]"><RichText text={act.title || act.target} /></p>
                  {act.target && act.target !== act.title && (
                    <p className="text-[15px] text-gray-700 mt-0.5 truncate">{act.target}</p>
                  )}
                  {act.detail && <p className="text-sm text-gray-600 mt-1">{act.detail}</p>}
                  <p className="text-sm text-gray-500 mt-2">
                    {new Date(act.timestamp).toLocaleString(locale)}
                  </p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {error && !loading && activities.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-[15px] text-red-700" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold hover:bg-red-50">{tc('data_states.retry')}</button>
        </div>
      )}

      {/* Infinite loading */}
      {!loading && !error && activities.length > 0 && (
        <InfiniteLoader hasMore={page < totalPages} loading={loadingMore}
          onLoadMore={() => { if (!loadingMore) setPage(p => p + 1); }}
          count={activities.length} total={total} />
      )}
    </WorkspaceMain>
  );
};

export default MyActivity;
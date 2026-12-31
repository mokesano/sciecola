/**
 * Kelompok halaman PRIVAT — dasbor pengguna, akun, admin (satu berkas
 * sciecola-app-private-<hash>.js). Dipakai App.jsx (lazyPage) dan HomePage (beranda feed).
 */
export { default as Admin } from '../pages/Admin';
export { default as AdminPanel } from '../pages/AdminPanel';
export { default as AdminLandingContent } from '../pages/AdminLandingContent';
export { default as AdminTeams } from '../pages/AdminTeams';
// MyProfile (/dashboard/my-profile) dinonaktifkan; rute itu dialihkan ke Kelola Profil.
export { default as ManageProfile } from '../pages/ManageProfile';
export { default as Dashboard } from '../pages/Dashboard';
export { default as Messages } from '../pages/Messages';
export { default as Notifications } from '../pages/Notifications';
export { default as MyArticles } from '../pages/MyArticles';
export { default as MyCollections } from '../pages/MyCollections';
export { default as CollectionDetail } from '../pages/CollectionDetail';
export { default as MyStatistics } from '../pages/MyStatistics';
export { default as Settings } from '../pages/Settings';
// ChangePassword kini tertanam di Settings (bagian security); /dashboard/settings/change-password dialihkan.
export { default as AppearanceSettings } from '../pages/AppearanceSettings';
export { default as AccessibilitySettings } from '../pages/AccessibilitySettings';
export { default as MyActivity } from '../pages/MyActivity';
export { default as LogHistory } from '../pages/LogHistory';
export { default as Monitoring } from '../pages/Monitoring';
export { default as UserHome } from '../components/home/UserHome';

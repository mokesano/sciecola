import React, { Suspense, lazy } from 'react';
// BrowserRouter: alamat bersih (/sinta/123, bukan /#/sinta/123). Server (public/.htaccess →
// index.php → includes/sciecolaUI.php) menyajikan antarmuka ini untuk setiap rute halaman.
import { BrowserRouter as Router, Routes, Route, Outlet, Navigate, useParams, useSearchParams } from 'react-router';
import { useAuth } from './context/AuthContext';
import { AuthProvider } from './context/AuthContext';
import { AppSettingsProvider, useAppSettings } from './context/AppSettingsContext';
import ScrollToTop from './components/shared/ScrollToTop';
import { PageTitleProvider } from './components/shared/PageTitle';
import { HirschProvider } from './components/researchers/HirschDrawer';
import { PageTracker } from './hooks/usePageTracking';
import { AppCronTrigger } from './hooks/useAppCron';

// =====================================================================
// PEMUATAN BERTAHAP — dua kelompok halaman
// Kerangka (Navbar/Footer) dan beranda ada di sciecola-app.js. Halaman publik lain dikemas di
// satu berkas sciecola-app-public-<hash>.js (src/routes/publicPages.js), dasbor/akun/admin di
// sciecola-app-private-<hash>.js (src/routes/privatePages.js) — lihat vite.config.js. Satu
// kelompok diunduh sekali saat halaman pertamanya dibuka. Bila gagal dimuat (biasanya karena
// versi baru baru saja diunggah), halaman dimuat ulang sekali untuk mengambil berkas terbaru.
// =====================================================================
const publicPages  = () => import('./routes/publicPages');
const privatePages = () => import('./routes/privatePages');
const RELOAD_KEY = 'sciecola_chunk_reload';
function lazyPage(load, name) {
  return lazy(() => load().then((mod) => {
    try { sessionStorage.removeItem(RELOAD_KEY); } catch { /* abaikan */ }
    return { default: mod[name] };
  }).catch((err) => {
    let reloaded = false;
    try { reloaded = sessionStorage.getItem(RELOAD_KEY) === '1'; } catch { /* abaikan */ }
    if (!reloaded) {
      try { sessionStorage.setItem(RELOAD_KEY, '1'); } catch { /* abaikan */ }
      window.location.reload();
      return new Promise(() => {}); // tunggu muat ulang
    }
    throw err;
  }));
}

/** Penanda ringan selama chunk halaman diunduh (navbar & footer tetap tampil). */
const RouteFallback = () => (
  <div className="flex min-h-[60vh] flex-1 items-center justify-center" role="status" aria-live="polite">
    <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-500" />
  </div>
);

// Komponen Layout Global
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';

// Beranda tunggal: landing publik untuk pengunjung, feed untuk pengguna yang masuk.
import HomePage from './pages/HomePage';

// Impor Halaman Profil Dinamis
const JournalList = lazyPage(publicPages, 'JournalList');
const JournalProfile = lazyPage(publicPages, 'JournalProfile');

// Impor Halaman Peneliti
const ResearchersList = lazyPage(publicPages, 'ResearchersList');
const ResearcherProfile = lazyPage(publicPages, 'ResearcherProfile');

// Impor Halaman Institusi
const InstitutionsList = lazyPage(publicPages, 'InstitutionsList');
const InstitutionProfile = lazyPage(publicPages, 'InstitutionProfile');

// Impor Halaman Artikel
const ArticleList = lazyPage(publicPages, 'ArticleList');
const ArticleProfile = lazyPage(publicPages, 'ArticleProfile');

// Impor Halaman SDGs Cluster dan Analytics
const SdgsCluster = lazyPage(publicPages, 'SdgsCluster');
const Analytics = lazyPage(publicPages, 'Analytics');
const TrendsAnalysis = lazyPage(publicPages, 'TrendsAnalysis');
const ArticleImpactMetrics = lazyPage(publicPages, 'ArticleImpactMetrics');
const TopResearchers = lazyPage(publicPages, 'TopResearchers');
const ResearcherDistribution = lazyPage(publicPages, 'ResearcherDistribution');

// Impor Halaman Leaderboard
const Leaderboard = lazyPage(publicPages, 'Leaderboard');

// Impor Halaman Insights AI
const InsightsPage = lazyPage(publicPages, 'InsightsPage');

// Impor Halaman Collaboration & Networking
const CollaborationHub = lazyPage(publicPages, 'CollaborationHub');
const ProjectManagement = lazyPage(publicPages, 'ProjectManagement');
const ResearchMatching = lazyPage(publicPages, 'ResearchMatching');
const InnovationMarketplace = lazyPage(publicPages, 'InnovationMarketplace');

// Impor Halaman Tentang dan Tim
const About = lazyPage(publicPages, 'About');
const History = lazyPage(publicPages, 'History');
const Teams = lazyPage(publicPages, 'Teams');
const TeamMemberProfile = lazyPage(publicPages, 'TeamMemberProfile');
const Sponsors = lazyPage(publicPages, 'Sponsors');
const Premium = lazyPage(publicPages, 'Premium');
const BecomeSponsor = lazyPage(publicPages, 'BecomeSponsor');
const Partners = lazyPage(publicPages, 'Partners');

// Impor Halaman Syarat dan Ketentuan
const Terms = lazyPage(publicPages, 'Terms');
const Privacy = lazyPage(publicPages, 'Privacy');

// Impor Halaman Dokumentasi
const Doc = lazyPage(publicPages, 'Doc');
const Api = lazyPage(publicPages, 'Api');

// Impor Halaman Bantuan dan FAQ
const Contact = lazyPage(publicPages, 'Contact');
const Help = lazyPage(publicPages, 'Help');
const Faq = lazyPage(publicPages, 'Faq');
const TutorialOrcid = lazyPage(publicPages, 'TutorialOrcid');
const TutorialDOI = lazyPage(publicPages, 'TutorialDOI');
const TutorialResults = lazyPage(publicPages, 'TutorialResults');
const TutorialExport = lazyPage(publicPages, 'TutorialExport');

// Impor Halaman Register
const Register = lazyPage(publicPages, 'Register');
const VerifyEmail = lazyPage(publicPages, 'VerifyEmail');
const ForgotPassword = lazyPage(publicPages, 'ForgotPassword');
const ResetPassword = lazyPage(publicPages, 'ResetPassword');
import { RequireAuth, RequireAdmin } from './components/auth/RequireAuth';
import WorkspaceLayout from './components/dashboard/WorkspaceLayout';
const Login = lazyPage(publicPages, 'Login');

// Impor Halaman Admin Dashboard Panel
const Admin = lazyPage(privatePages, 'Admin');
const AdminPanel = lazyPage(privatePages, 'AdminPanel');
const AdminLandingContent = lazyPage(privatePages, 'AdminLandingContent');
const AdminTeams = lazyPage(privatePages, 'AdminTeams');

// Impor Halaman User Dashboard 
const Feeds = lazyPage(publicPages, 'Feeds');
const PlatformOverview = lazyPage(publicPages, 'PlatformOverview');
const ManageProfile = lazyPage(privatePages, 'ManageProfile');
import LegacyRedirect from './components/shared/LegacyRedirect';
const Dashboard = lazyPage(privatePages, 'Dashboard');
const Messages = lazyPage(privatePages, 'Messages');
const Notifications = lazyPage(privatePages, 'Notifications');
const MyArticles = lazyPage(privatePages, 'MyArticles');
const MyCollections = lazyPage(privatePages, 'MyCollections');
const CollectionDetail = lazyPage(privatePages, 'CollectionDetail');
const MyStatistics = lazyPage(privatePages, 'MyStatistics');
const Settings = lazyPage(privatePages, 'Settings');
const AppearanceSettings = lazyPage(privatePages, 'AppearanceSettings');
const AccessibilitySettings = lazyPage(privatePages, 'AccessibilitySettings');

/** /dashboard/manage-profile?tab=… (alamat lama) → /dashboard/settings/profile | external-ids | impact. */
const ManageProfileRedirect = () => {
  const [p] = useSearchParams();
  const tab = p.get('tab');
  const to = tab === 'ids' ? 'external-ids' : tab === 'impact' ? 'impact' : 'profile';
  return <Navigate to={`/dashboard/settings/${to}`} replace />;
};

// Impor Halaman Log History/Activity
const MyActivity = lazyPage(privatePages, 'MyActivity');
const LogHistory = lazyPage(privatePages, 'LogHistory');

// Impor Chatbot
const Chatbot = lazyPage(publicPages, 'Chatbot');

// Impor Newsletter Modal (tampil sekali pada kunjungan pertama)
const NewsletterModal = lazyPage(publicPages, 'NewsletterModal');

// Impor Halaman Error
const NotFound404 = lazyPage(publicPages, 'NotFound404');
const ServerError500 = lazyPage(publicPages, 'ServerError500');
import MaintenanceMode from './pages/MaintenanceMode';
const OfflineError = lazyPage(publicPages, 'OfflineError');
const SystemStatus = lazyPage(publicPages, 'SystemStatus');
const Monitoring = lazyPage(privatePages, 'Monitoring');
const Sitemap = lazyPage(publicPages, 'Sitemap');
import ErrorBoundary from './components/shared/ErrorBoundary';

// =====================================================================
// LAYOUT UTAMA (dengan Navbar, Footer, Chatbot)
// =====================================================================
/** Alamat lama /teams/:memberSlug → /about/teams/:memberSlug (Navigate tidak mengisi parameter sendiri). */
const TeamMemberRedirect = () => {
  const { memberSlug } = useParams();
  return <Navigate to={`/about/teams/${encodeURIComponent(memberSlug ?? '')}`} replace />;
};

/** true setelah halaman pertama tampil dan browser senggang (±2,5 dtk paling lambat). */
const useIdleReady = () => {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const go = () => setReady(true);
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(go, { timeout: 2500 });
      return () => window.cancelIdleCallback?.(id);
    }
    const id = setTimeout(go, 1500);
    return () => clearTimeout(id);
  }, []);
  return ready;
};

const MainLayout = () => {
  // Chatbot & modal newsletter (kelompok publik) dimuat setelah halaman pertama tampil.
  const extras = useIdleReady();
  const { settings, loaded } = useAppSettings();
  const { user, loading } = useAuth();
  // Mode pemeliharaan (Admin → Sistem): pengunjung dan pengguna biasa melihat halaman
  // pemeliharaan; admin tetap bisa memakai aplikasi. Halaman /login tetap terbuka.
  if (loaded && !loading && settings.system.maintenanceMode && user?.role !== 'admin') {
    return <MaintenanceMode message={settings.system.maintenanceMessage} />;
  }
  return (
    <div className="min-h-screen bg-gray-50 font-sans flex flex-col">
      {settings.system.maintenanceMode && user?.role === 'admin' && (
        <div className="fixed bottom-4 left-4 z-50 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-lg">
          Mode pemeliharaan aktif — hanya admin yang melihat aplikasi
        </div>
      )}
      <Navbar />
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
      <Footer />
      {extras && (
        <Suspense fallback={null}>
          <Chatbot />
          <NewsletterModal />
        </Suspense>
      )}
    </div>
  );
};

// Feed komunitas: terbuka untuk pengunjung (kiriman publik) dan pengguna yang masuk (kiriman
// publik + khusus pengguna terdaftar, dengan form kiriman). Beranda pengguna (/) juga memuat
// aliran feed yang sama (components/home/UserHome).
const FeedsRoute = () => {
  const { loading } = useAuth();
  if (loading) return null;
  return <Feeds />;
};

// Halaman yang bisa disembunyikan dari pengunjung lewat Admin → Konten.
const ContentGate = ({ setting, children }) => {
  const { settings } = useAppSettings();
  const { user } = useAuth();
  if (settings.content[setting] === false && user?.role !== 'admin') return <Navigate to="/" replace />;
  return children;
};

// =====================================================================
// APLIKASI UTAMA (ROUTER)
// =====================================================================
function App() {
  return (
    <AuthProvider>
      <AppSettingsProvider>
      <Router>
        <ErrorBoundary>
          {/* Scroll ke atas setiap perpindahan halaman */}
          <ScrollToTop />

          {/* Catat kunjungan halaman nyata untuk Admin → Monitoring */}
          <PageTracker />
          <AppCronTrigger />

          {/* Judul tab browser mengikuti halaman yang dibuka */}
          <PageTitleProvider>
          {/* Panel samping kurva Hirsch: klik h-index / i10-index di halaman mana pun */}
          <HirschProvider>
          {/* Pengatur Lalu Lintas Halaman */}
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            {/* ============================================== */}
            {/* HALAMAN DENGAN NAVBAR + FOOTER + CHATBOT      */}
            {/* ============================================== */}
            <Route element={<MainLayout />}>
              {/* Halaman Utama */}
              <Route path="/" element={<HomePage />} />

              {/* Rute Jurnal */}
              <Route path="/journals" element={<ContentGate setting="showJournalsMain"><JournalList /></ContentGate>} />
              <Route path="/journals/:journalId" element={<ContentGate setting="showJournalsMain"><JournalProfile /></ContentGate>} />

              {/* Rute Institusi */}
              <Route path="/institutions" element={<ContentGate setting="showInstitutionsMain"><InstitutionsList /></ContentGate>} />
              <Route path="/institutions/:institutionId" element={<ContentGate setting="showInstitutionsMain"><InstitutionProfile /></ContentGate>} />

              {/* Rute Peneliti */}
              <Route path="/researchers" element={<ContentGate setting="showResearchersMain"><ResearchersList /></ContentGate>} />
              <Route path="/orcid/:orcidCode" element={<ResearcherProfile sourceType="orcid" />} />
              {/* sangiaid: ID peneliti Sciecola 8–11 digit; untuk akun yang belum menautkan ORCID */}
              <Route path="/sangiaid/:sangiaId" element={<ResearcherProfile sourceType="sangiaid" />} />
              <Route path="/scopus/:id"       element={<ResearcherProfile sourceType="scopus" />} />
              <Route path="/sinta/:id"        element={<ResearcherProfile sourceType="sinta" />} />
              <Route path="/researcherid/:id" element={<ResearcherProfile sourceType="researcherid" />} />

              {/* Rute Artikel (Baru) */}
              <Route path="/articles" element={<ArticleList />} />
              <Route path="/doi/*" element={<ArticleProfile />} />

              {/* Rute SDGs Cluster dan Analytics */}
              <Route path="/sdgs" element={<SdgsCluster />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/trends-analysis" element={<TrendsAnalysis />} />
              <Route path="/article-impact" element={<ArticleImpactMetrics />} />
              <Route path="/top-researchers" element={<TopResearchers />} />
              <Route path="/researcher-distribution" element={<ResearcherDistribution />} />

              {/* Rute Leaderboard */}
              <Route path="/leaderboard" element={<Leaderboard />} />

              {/* Rute Insights AI */}
              <Route path="/insights" element={<InsightsPage />} />

              {/* Rute Collaboration & Networking */}
              <Route path="/collaboration" element={<CollaborationHub />} />
              <Route path="/projects" element={<ProjectManagement />} />
              <Route path="/research-matching" element={<ResearchMatching />} />
              <Route path="/innovation-marketplace" element={<InnovationMarketplace />} />

              {/* Rute Tentang */}
              <Route path="/about" element={<About />} />
              <Route path="/about/history" element={<History />} />
              <Route path="/about/teams" element={<Teams />} />
              <Route path="/about/teams/:memberSlug" element={<TeamMemberProfile />} />
              {/* Alamat lama → alamat baru di bawah /about */}
              <Route path="/history" element={<Navigate to="/about/history" replace />} />
              <Route path="/teams" element={<Navigate to="/about/teams" replace />} />
              <Route path="/teams/:memberSlug" element={<TeamMemberRedirect />} />
              <Route path="/sponsors" element={<Sponsors />} />
              <Route path="/premium" element={<Premium />} />
              <Route path="/sponsors/become-sponsor" element={<BecomeSponsor />} />
              {/* Alamat lama → alamat baru di bawah /sponsors */}
              <Route path="/become-sponsor" element={<Navigate to="/sponsors/become-sponsor" replace />} />
              <Route path="/partners" element={<Partners />} />

              {/* Rute Syarat dan Ketentuan */}
              <Route path="/terms" element={<Terms />} />
              <Route path="/privacy" element={<Privacy />} />

              {/* Rute Kontak dan Bantuan */}
              <Route path="/contact" element={<Contact />} />
              <Route path="/sitemap" element={<Sitemap />} />
              <Route path="/system-status" element={<SystemStatus />} />
              <Route path="/help" element={<Help />} />
              <Route path="/tutorial-orcid" element={<TutorialOrcid />} />
              <Route path="/tutorial-doi" element={<TutorialDOI />} />
              <Route path="/tutorial-results" element={<TutorialResults />} />
              <Route path="/tutorial-export" element={<TutorialExport />} />

              {/* Rute Dokumentasi — MDX-based */}
              <Route path="/docs/documentation" element={<Doc />} />
              <Route path="/docs/faq" element={<Faq />} />
              <Route path="/docs/api-reference" element={<Api />} />

              {/* Rute Dashboard */}
              <Route path="/feeds" element={<FeedsRoute />} />
              <Route path="/platform-overview" element={<PlatformOverview />} />
              {/* Alamat lama → alamat baru */}
              <Route path="/sciecoladash" element={<Navigate to="/platform-overview" replace />} />
              {/* Halaman pengguna berinduk /dashboard (seperti /admin untuk halaman admin) */}
              <Route path="/dashboard" element={<RequireAuth><Outlet /></RequireAuth>}>
                <Route index element={<Dashboard />} />
                {/* Semua menu pengguna: satu tata letak bergaya GitHub (kepala akun + menu samping) */}
                <Route element={<WorkspaceLayout />}>
                {/* /dashboard/my-profile dinonaktifkan: tampilannya sama dengan profil publik /orcid/:id;
                    datanya kini mengisi formulir Kelola Profil. Alamat lama dialihkan. */}
                <Route path="my-profile" element={<Navigate to="/dashboard/settings/profile" replace />} />
                <Route path="manage-profile" element={<ManageProfileRedirect />} />
                <Route path="my-articles" element={<MyArticles />} />
                <Route path="my-collections" element={<MyCollections />} />
                <Route path="collections/:id" element={<CollectionDetail />} />
                <Route path="my-statistics" element={<MyStatistics />} />
                <Route path="messages" element={<Messages />} />
                <Route path="notifications" element={<Notifications />} />
                <Route path="my-activity" element={<MyActivity />} />
                <Route path="log-history" element={<LogHistory />} />
                {/* Pengaturan bergaya GitHub Settings: satu bagian = satu halaman (menu samping) */}
                <Route path="settings" element={<LegacyRedirect to="/dashboard/settings/account" />} />
                <Route path="settings/profile" element={<ManageProfile tab="public" />} />
                <Route path="settings/account" element={<Settings section="account" />} />
                <Route path="settings/appearance" element={<AppearanceSettings />} />
                <Route path="settings/accessibility" element={<AccessibilitySettings />} />
                <Route path="settings/notifications" element={<Settings section="notifications" />} />
                <Route path="settings/emails" element={<Settings section="emails" />} />
                <Route path="settings/security" element={<Settings section="security" />} />
                <Route path="settings/sessions" element={<Settings section="sessions" />} />
                <Route path="settings/external-ids" element={<ManageProfile tab="ids" />} />
                <Route path="settings/impact" element={<ManageProfile tab="impact" />} />
                <Route path="settings/change-password" element={<LegacyRedirect to="/dashboard/settings/security" />} />
                </Route>
              </Route>
              {/* Alamat lama halaman pengguna → /dashboard/… (query & hash ikut) */}
              <Route path="/my-profile" element={<Navigate to="/dashboard/settings/profile" replace />} />
              <Route path="/my-articles" element={<LegacyRedirect to="/dashboard/my-articles" />} />
              <Route path="/my-collections" element={<LegacyRedirect to="/dashboard/my-collections" />} />
              <Route path="/collections/:id" element={<LegacyRedirect to="/dashboard/collections/:id" />} />
              <Route path="/my-statistics" element={<LegacyRedirect to="/dashboard/my-statistics" />} />
              <Route path="/messages" element={<LegacyRedirect to="/dashboard/messages" />} />
              <Route path="/notifications" element={<LegacyRedirect to="/dashboard/notifications" />} />
              <Route path="/settings" element={<LegacyRedirect to="/dashboard/settings" />} />
              <Route path="/settings/change-password" element={<LegacyRedirect to="/dashboard/settings/security" />} />

              {/* Rute Log History/Activity */}
              <Route path="/my-activity" element={<LegacyRedirect to="/dashboard/my-activity" />} />
              <Route path="/log-history" element={<LegacyRedirect to="/dashboard/log-history" />} />


              {/* Rute Admin Panel Dashboard */}
              <Route path="/admin" element={<RequireAdmin><Admin /></RequireAdmin>} />
              {/* Monitoring: halaman mandiri tanpa panel tab Admin; tombolnya ada di navigasi Admin */}
              <Route path="/admin/monitoring" element={<RequireAdmin><Monitoring /></RequireAdmin>} />
              <Route path="/admin/data-management" element={<RequireAdmin><AdminPanel /></RequireAdmin>} />
              <Route path="/admin/landing-content" element={<RequireAdmin><AdminLandingContent /></RequireAdmin>} />
              <Route path="/admin/teams" element={<RequireAdmin><AdminTeams /></RequireAdmin>} />
              {/* Tab halaman Admin: /admin/crawl-queue, /admin/audit, … (rute statis di atas didahulukan) */}
              <Route path="/admin/:section" element={<RequireAdmin><Admin /></RequireAdmin>} />
            </Route>

            {/* ============================================== */}
            {/* HALAMAN ERROR (TANPA Navbar/Footer/Chatbot)   */}
            {/* ============================================== */}
            {/* Halaman akun: punya header sendiri (AuthShell), tanpa Navbar */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/auth/verify-email" element={<Navigate to="/verify-email" replace />} />
            <Route path="/auth/forgot-password" element={<Navigate to="/forgot-password" replace />} />

            <Route path="/404" element={<NotFound404 />} />
            <Route path="/500" element={<ServerError500 />} />
            <Route path="/maintenance" element={<MaintenanceMode />} />
            <Route path="/offline" element={<OfflineError />} />

            {/* Catch-all route untuk 404 (tanpa layout) */}
            <Route path="*" element={<NotFound404 />} />
          </Routes>
          </Suspense>
          </HirschProvider>
          </PageTitleProvider>
        </ErrorBoundary>
      </Router>
      </AppSettingsProvider>
    </AuthProvider>
  );
}

export default App;
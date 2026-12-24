import React from 'react';
// BrowserRouter: alamat bersih (/sinta/123, bukan /#/sinta/123). Server (public/.htaccess →
// index.php → includes/sciecolaUI.php) menyajikan antarmuka ini untuk setiap rute halaman.
import { BrowserRouter as Router, Routes, Route, Outlet, Navigate, useParams } from 'react-router';
import { useAuth } from './context/AuthContext';
import { AuthProvider } from './context/AuthContext';
import { AppSettingsProvider, useAppSettings } from './context/AppSettingsContext';
import ScrollToTop from './components/shared/ScrollToTop';
import { PageTitleProvider } from './components/shared/PageTitle';
import { PageTracker } from './hooks/usePageTracking';
import { AppCronTrigger } from './hooks/useAppCron';

// Komponen Layout Global
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';

// Beranda tunggal: landing publik untuk pengunjung, feed untuk pengguna yang masuk.
import HomePage from './pages/HomePage';

// Impor Halaman Profil Dinamis
import JournalList from './pages/JournalList';
import JournalProfile from './pages/JournalProfile';

// Impor Halaman Peneliti
import ResearchersList from './pages/ResearchersList';
import ResearcherProfile from './pages/ResearcherProfile';

// Impor Halaman Institusi
import InstitutionsList from './pages/InstitutionsList';
import InstitutionProfile from './pages/InstitutionProfile';

// Impor Halaman Artikel
import ArticleList from './pages/ArticleList';
import ArticleProfile from './pages/ArticleProfile';

// Impor Halaman SDGs Cluster dan Analytics
import SdgsCluster from './pages/SdgsCluster';
import Analytics from './pages/Analytics';
import TrendsAnalysis from './pages/TrendsAnalysis';
import ArticleImpactMetrics from './pages/ArticleImpactMetrics';
import TopResearchers from './pages/TopResearchers';
import ResearcherDistribution from './pages/ResearcherDistribution';

// Impor Halaman Leaderboard
import Leaderboard from './pages/Leaderboard';

// Impor Halaman Insights AI
import InsightsPage from './pages/InsightsPage';

// Impor Halaman Collaboration & Networking
import CollaborationHub from './pages/CollaborationHub';
import ProjectManagement from './pages/ProjectManagement';
import ResearchMatching from './pages/ResearchMatching';
import InnovationMarketplace from './pages/InnovationMarketplace';

// Impor Halaman Tentang dan Tim
import About from './pages/About';
import History from './pages/History';
import Teams from './pages/Teams';
import TeamMemberProfile from './pages/TeamMemberProfile';
import Sponsors from './pages/Sponsors';
import Premium from './pages/Premium';
import BecomeSponsor from './pages/BecomeSponsor';
import Partners from './pages/Partners';

// Impor Halaman Syarat dan Ketentuan
import Terms from './pages/Terms';
import Privacy from './pages/Privacy';

// Impor Halaman Dokumentasi
import Doc from './pages/Doc';
import Api from './pages/Api';

// Impor Halaman Bantuan dan FAQ
import Contact from './pages/Contact';
import Help from './pages/Help';
import Faq from './pages/Faq';
import TutorialOrcid from './pages/TutorialOrcid';
import TutorialDOI from './pages/TutorialDOI';
import TutorialResults from './pages/TutorialResults';
import TutorialExport from './pages/TutorialExport';

// Impor Halaman Register
import Register from './pages/Register';
import VerifyEmail from './pages/VerifyEmail';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import { RequireAuth, RequireAdmin } from './components/auth/RequireAuth';
import Login from './pages/Login';

// Impor Halaman Admin Dashboard Panel
import Admin from './pages/Admin';
import AdminPanel from './pages/AdminPanel';
import AdminLandingContent from './pages/AdminLandingContent';
import AdminTeams from './pages/AdminTeams';

// Impor Halaman User Dashboard 
import Feeds from './pages/Feeds';
import PlatformOverview from './pages/PlatformOverview';
import MyProfile from './pages/MyProfile';
import LegacyRedirect from './components/shared/LegacyRedirect';
import Dashboard from './pages/Dashboard';
import Messages from './pages/Messages';
import Notifications from './pages/Notifications';
import MyArticles from './pages/MyArticles';
import MyCollections from './pages/MyCollections';
import CollectionDetail from './pages/CollectionDetail';
import MyStatistics from './pages/MyStatistics';
import Settings from './pages/Settings';
import ChangePassword from './pages/ChangePassword';

// Impor Halaman Log History/Activity
import MyActivity from './pages/MyActivity';
import LogHistory from './pages/LogHistory';

// Impor Chatbot
import Chatbot from './components/layout/Chatbot';

// Impor Newsletter Modal (tampil sekali pada kunjungan pertama)
import NewsletterModal from './components/layout/NewsletterModal';

// Impor Halaman Error
import NotFound404 from './pages/NotFound404';
import ServerError500 from './pages/ServerError500';
import MaintenanceMode from './pages/MaintenanceMode';
import OfflineError from './pages/OfflineError';
import SystemStatus from './pages/SystemStatus';
import Monitoring from './pages/Monitoring';
import Sitemap from './pages/Sitemap';
import ErrorBoundary from './components/shared/ErrorBoundary';

// =====================================================================
// LAYOUT UTAMA (dengan Navbar, Footer, Chatbot)
// =====================================================================
/** Alamat lama /teams/:memberSlug → /about/teams/:memberSlug (Navigate tidak mengisi parameter sendiri). */
const TeamMemberRedirect = () => {
  const { memberSlug } = useParams();
  return <Navigate to={`/about/teams/${encodeURIComponent(memberSlug ?? '')}`} replace />;
};

const MainLayout = () => {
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
      <Outlet />
      <Footer />
      <Chatbot />
      <NewsletterModal />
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
          {/* Pengatur Lalu Lintas Halaman */}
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
                <Route path="my-profile" element={<MyProfile />} />
                <Route path="my-articles" element={<MyArticles />} />
                <Route path="my-collections" element={<MyCollections />} />
                <Route path="collections/:id" element={<CollectionDetail />} />
                <Route path="my-statistics" element={<MyStatistics />} />
                <Route path="messages" element={<Messages />} />
                <Route path="notifications" element={<Notifications />} />
                <Route path="my-activity" element={<MyActivity />} />
                <Route path="log-history" element={<LogHistory />} />
                <Route path="settings" element={<Settings />} />
                <Route path="settings/change-password" element={<ChangePassword />} />
              </Route>
              {/* Alamat lama halaman pengguna → /dashboard/… (query & hash ikut) */}
              <Route path="/my-profile" element={<LegacyRedirect to="/dashboard/my-profile" />} />
              <Route path="/my-articles" element={<LegacyRedirect to="/dashboard/my-articles" />} />
              <Route path="/my-collections" element={<LegacyRedirect to="/dashboard/my-collections" />} />
              <Route path="/collections/:id" element={<LegacyRedirect to="/dashboard/collections/:id" />} />
              <Route path="/my-statistics" element={<LegacyRedirect to="/dashboard/my-statistics" />} />
              <Route path="/messages" element={<LegacyRedirect to="/dashboard/messages" />} />
              <Route path="/notifications" element={<LegacyRedirect to="/dashboard/notifications" />} />
              <Route path="/settings" element={<LegacyRedirect to="/dashboard/settings" />} />
              <Route path="/settings/change-password" element={<LegacyRedirect to="/dashboard/settings/change-password" />} />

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
          </PageTitleProvider>
        </ErrorBoundary>
      </Router>
      </AppSettingsProvider>
    </AuthProvider>
  );
}

export default App;
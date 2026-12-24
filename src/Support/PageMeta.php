<?php

declare(strict_types=1);

namespace Sciecola\Support;

use PDO;
use Throwable;

/**
 * @file src/Support/PageMeta.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Judul & deskripsi halaman dari server (includes/sciecolaUI.php), per alamat.
 *
 * Mesin pencari dan pratinjau tautan (WhatsApp, Facebook, X) membaca <title> dan meta og:/
 * twitter: sebelum JavaScript berjalan, jadi judulnya disusun di sini dengan aturan yang sama
 * seperti di browser (frontend-src/src/components/shared/PageTitle.jsx):
 *   Beranda        → "SCIECOLA - Research Classification & Analysis"
 *   Halaman lain   → "{judul halaman} - Sciecola"
 *   Halaman detail → "{nama} - {judul halaman} - Sciecola" (peneliti, artikel, jurnal, institusi)
 * Judul halaman = bahasa Indonesia (bahasa bawaan situs, html lang="id"); setelah aplikasi
 * dimuat, browser menggantinya sesuai bahasa pengguna. Daftar TITLES & ROUTES harus sama
 * dengan page_title.json (id) dan ROUTES di PageTitle.jsx.
 * Nama profil yang dibuat privat oleh pemiliknya tidak dimasukkan ke judul.
 */
final class PageMeta
{
    public const SITE = 'Sciecola';
    public const HOME_TITLE = 'SCIECOLA - Research Classification & Analysis';
    public const DEFAULT_DESCRIPTION = 'Sciecola RCA uses a hybrid method combining keyword matching, semantic similarity, research depth, and causal analysis to assess research.';

    /** kunci → judul halaman (sama dengan frontend-src/src/i18n/locales/id/page_title.json) */
    private const TITLES = [
        'home' => 'Beranda',
        'researchers' => 'Peneliti',
        'researcher_profile' => 'Profil peneliti',
        'articles' => 'Artikel',
        'article_profile' => 'Profil artikel',
        'journals' => 'Jurnal',
        'journal_profile' => 'Profil jurnal',
        'institutions' => 'Institusi',
        'institution_profile' => 'Profil institusi',
        'sdgs' => 'Jelajah SDG',
        'analytics' => 'Dasbor Analitik',
        'trends' => 'Tren & Perbandingan',
        'impact' => 'Dampak Artikel',
        'top' => 'Peneliti Teratas',
        'distribution' => 'Distribusi Peneliti',
        'leaderboard' => 'Papan Peringkat',
        'insights' => 'AI Insights',
        'collaboration' => 'Hub Kolaborasi',
        'projects' => 'Proyek Bersama',
        'matching' => 'Pencocokan Riset',
        'marketplace' => 'Peluang Inovasi',
        'about' => 'Tentang Kami',
        'history' => 'Sejarah',
        'teams' => 'Tim',
        'team_member' => 'Profil anggota tim',
        'sponsors' => 'Sponsor',
        'premium' => 'Layanan Premium',
        'become_sponsor' => 'Jadi Sponsor',
        'partners' => 'Mitra',
        'terms' => 'Syarat & Ketentuan',
        'privacy' => 'Kebijakan Privasi',
        'contact' => 'Kontak',
        'sitemap' => 'Peta Situs',
        'status' => 'Status Sistem',
        'help' => 'Pusat Bantuan',
        'tutorial_orcid' => 'Tutorial ORCID',
        'tutorial_doi' => 'Tutorial DOI',
        'tutorial_results' => 'Membaca Hasil',
        'tutorial_export' => 'Ekspor Data',
        'docs' => 'Dokumentasi',
        'faq' => 'FAQ',
        'api' => 'Referensi API',
        'feeds' => 'Feed Komunitas',
        'overview' => 'Ringkasan Platform',
        'my_profile' => 'Profil Saya',
        'dashboard' => 'Dasbor Saya',
        'messages' => 'Pesan',
        'notifications' => 'Notifikasi',
        'my_articles' => 'Artikel Saya',
        'my_collections' => 'Koleksi Saya',
        'collection' => 'Koleksi',
        'my_statistics' => 'Statistik Saya',
        'settings' => 'Pengaturan',
        'change_password' => 'Ubah Kata Sandi',
        'my_activity' => 'Aktivitas Saya',
        'log_history' => 'Riwayat Log',
        'admin' => 'Admin',
        'admin_monitoring' => 'Monitoring',
        'admin_data' => 'Manajemen Data',
        'admin_landing' => 'Konten Beranda',
        'admin_teams' => 'Kelola Tim',
        'login' => 'Masuk',
        'register' => 'Daftar',
        'verify_email' => 'Verifikasi Email',
        'forgot_password' => 'Lupa Kata Sandi',
        'reset_password' => 'Atur Ulang Kata Sandi',
        'not_found' => 'Halaman Tidak Ditemukan',
        'server_error' => 'Kesalahan Server',
        'maintenance' => 'Pemeliharaan',
        'offline' => 'Sedang Offline',
    ];

    /** [pola alamat, kunci] — urutan sama dengan ROUTES di PageTitle.jsx */
    private const ROUTES = [
        ['#^/$#', 'home'],
        ['#^/researchers/?$#', 'researchers'],
        ['#^/(orcid|sangiaid|scopus|sinta|researcherid)/.+#', 'researcher_profile'],
        ['#^/articles/?$#', 'articles'],
        ['#^/doi/.+#', 'article_profile'],
        ['#^/journals/?$#', 'journals'],
        ['#^/journals/.+#', 'journal_profile'],
        ['#^/institutions/?$#', 'institutions'],
        ['#^/institutions/.+#', 'institution_profile'],
        ['#^/sdgs/?$#', 'sdgs'],
        ['#^/analytics/?$#', 'analytics'],
        ['#^/trends-analysis/?$#', 'trends'],
        ['#^/article-impact/?$#', 'impact'],
        ['#^/top-researchers/?$#', 'top'],
        ['#^/researcher-distribution/?$#', 'distribution'],
        ['#^/leaderboard/?$#', 'leaderboard'],
        ['#^/insights/?$#', 'insights'],
        ['#^/collaboration/?$#', 'collaboration'],
        ['#^/projects/?$#', 'projects'],
        ['#^/research-matching/?$#', 'matching'],
        ['#^/innovation-marketplace/?$#', 'marketplace'],
        ['#^/about/?$#', 'about'],
        ['#^/(about/)?history/?$#', 'history'],
        ['#^/(about/)?teams/?$#', 'teams'],
        ['#^/(about/)?teams/.+#', 'team_member'],
        ['#^/(sponsors/)?become-sponsor/?$#', 'become_sponsor'],
        ['#^/sponsors/?$#', 'sponsors'],
        ['#^/premium/?$#', 'premium'],
        ['#^/partners/?$#', 'partners'],
        ['#^/terms/?$#', 'terms'],
        ['#^/privacy/?$#', 'privacy'],
        ['#^/contact/?$#', 'contact'],
        ['#^/sitemap/?$#', 'sitemap'],
        ['#^/system-status/?$#', 'status'],
        ['#^/help/?$#', 'help'],
        ['#^/tutorial-orcid/?$#', 'tutorial_orcid'],
        ['#^/tutorial-doi/?$#', 'tutorial_doi'],
        ['#^/tutorial-results/?$#', 'tutorial_results'],
        ['#^/tutorial-export/?$#', 'tutorial_export'],
        ['#^/docs/documentation/?$#', 'docs'],
        ['#^/docs/faq/?$#', 'faq'],
        ['#^/docs/api-reference/?$#', 'api'],
        ['#^/feeds/?$#', 'feeds'],
        ['#^/platform-overview/?$#', 'overview'],
        // Halaman pengguna berada di bawah /dashboard; alamat lama (/my-profile, …) dialihkan oleh aplikasi.
        ['#^/(dashboard/)?my-profile/?$#', 'my_profile'],
        ['#^/(dashboard/)?messages/?$#', 'messages'],
        ['#^/(dashboard/)?notifications/?$#', 'notifications'],
        ['#^/(dashboard/)?my-articles/?$#', 'my_articles'],
        ['#^/(dashboard/)?my-collections/?$#', 'my_collections'],
        ['#^/(dashboard/)?collections/.+#', 'collection'],
        ['#^/(dashboard/)?my-statistics/?$#', 'my_statistics'],
        ['#^/(dashboard/)?settings/change-password/?$#', 'change_password'],
        ['#^/(dashboard/)?settings/?$#', 'settings'],
        ['#^/(dashboard/)?my-activity/?$#', 'my_activity'],
        ['#^/(dashboard/)?log-history/?$#', 'log_history'],
        ['#^/dashboard/?$#', 'dashboard'],
        ['#^/admin/monitoring/?$#', 'admin_monitoring'],
        ['#^/admin/data-management/?$#', 'admin_data'],
        ['#^/admin/landing-content/?$#', 'admin_landing'],
        ['#^/admin/teams/?$#', 'admin_teams'],
        ['#^/admin(/[^/]+)?/?$#', 'admin'],
        ['#^/login/?$#', 'login'],
        ['#^/register/?$#', 'register'],
        ['#^/(auth/)?verify-email/?$#', 'verify_email'],
        ['#^/(auth/)?forgot-password/?$#', 'forgot_password'],
        ['#^/reset-password/?$#', 'reset_password'],
        ['#^/500/?$#', 'server_error'],
        ['#^/maintenance/?$#', 'maintenance'],
        ['#^/offline/?$#', 'offline'],
    ];

    /** Deskripsi khusus halaman detail; {name} diganti nama entitas. */
    private const DETAIL_DESCRIPTION = [
        'researcher_profile'  => 'Profil peneliti {name} di Sciecola: publikasi, sitasi, h-index, fokus SDG, dan Sangia Wizdam Score.',
        'article_profile'     => '{name} — pemetaan SDG, sitasi, dan metrik artikel di Sciecola.',
        'journal_profile'     => 'Profil jurnal {name} di Sciecola: artikel, sitasi, metrik jurnal, dan sebaran SDG.',
        'institution_profile' => 'Profil institusi {name} di Sciecola: peneliti, publikasi, sitasi, dan fokus SDG.',
    ];

    /** Nama tab Admin untuk judul /admin/{bagian} (sama dengan admin.json → tabs). */
    private const ADMIN_SECTIONS = [
        'impact-config' => 'Konfigurasi Sangia Wizdam Score', 'api-security' => 'API & Keamanan',
        'user-management' => 'Pengguna', 'content-moderation' => 'Konten', 'premium' => 'Premium',
        'payments' => 'Pembayaran', 'opportunity-curation' => 'Kurasi Peluang', 'ui-customization' => 'Tampilan',
        'system' => 'Sistem', 'app-cron' => 'Cron Aplikasi', 'crawl-queue' => 'Crawl Queue', 'cache-migration' => 'Cache & DB', 'audit' => 'Audit Log',
    ];

    public static function key(string $path): string
    {
        foreach (self::ROUTES as [$re, $key]) {
            if (preg_match($re, $path)) {
                return $key;
            }
        }
        return 'not_found';
    }

    /**
     * @return array{title:string,description:string,key:string}
     */
    public static function for(string $path): array
    {
        $key = self::key($path);
        if ($key === 'home') {
            return ['title' => self::HOME_TITLE, 'description' => self::DEFAULT_DESCRIPTION, 'key' => $key];
        }
        $name = null;
        if ($key === 'admin' && preg_match('#^/admin/([^/]+)#', $path, $m)) {
            $name = self::ADMIN_SECTIONS[$m[1]] ?? null;
        }
        try {
            $name ??= self::entityName($key, $path);
        } catch (Throwable $e) {
            error_log('[PageMeta] ' . $e->getMessage());
        }
        $title = implode(' - ', array_filter([$name, self::TITLES[$key] ?? null, self::SITE]));
        $description = $name !== null && isset(self::DETAIL_DESCRIPTION[$key])
            ? str_replace('{name}', $name, self::DETAIL_DESCRIPTION[$key])
            : self::DEFAULT_DESCRIPTION;
        return ['title' => $title, 'description' => $description, 'key' => $key];
    }

    /** Nama peneliti / judul artikel / nama jurnal / nama institusi dari database; null bila tidak ada. */
    private static function entityName(string $key, string $path): ?string
    {
        if (!in_array($key, ['researcher_profile', 'article_profile', 'journal_profile', 'institution_profile'], true)) {
            return null;
        }
        $pdo = \Sciecola\Database\Db::pdo();
        if ($pdo === null) {
            return null;
        }
        $parts = explode('/', ltrim($path, '/'), 2);
        $id = rawurldecode(trim($parts[1] ?? '', '/'));
        if ($id === '') {
            return null;
        }

        $one = static function (string $sql, array $args) use ($pdo): ?string {
            $st = $pdo->prepare($sql);
            $st->execute($args);
            $v = $st->fetchColumn();
            return $v === false || $v === null ? null : (string) $v;
        };
        $researcher = static function (string $orcid) use ($one): ?string {
            if (\Sciecola\Auth\ProfilePrivacy::denial($orcid)) {
                return null; // profil privat / khusus pengguna terdaftar: nama tidak dibocorkan
            }
            return $one('SELECT name FROM researchers WHERE orcid = ?', [$orcid]);
        };

        $name = null;
        if ($key === 'researcher_profile') {
            if ($parts[0] === 'orcid' && preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i', $id)) {
                $name = $researcher(strtoupper($id));
            } elseif ($parts[0] === 'sangiaid' && \Sciecola\Researcher\SangiaId::valid($id)) {
                $owner = \Sciecola\Researcher\SangiaId::resolve($pdo, $id);
                if ($owner && $owner['orcid'] !== null) {
                    $name = $researcher($owner['orcid']);
                } elseif ($owner && $owner['user_id'] !== null) {
                    $name = \Sciecola\Auth\ProfilePrivacy::accountDenial($owner['user_id'])
                        ? null : $one('SELECT name FROM user_accounts WHERE id = ?', [$owner['user_id']]);
                } elseif ($owner && isset($owner['name'])) {
                    $name = $owner['name']; // penulis tanpa ORCID
                }
            }
        } elseif ($key === 'article_profile') {
            $name = $one('SELECT title FROM publications WHERE LOWER(doi) = LOWER(?)', [$id]);
        } elseif ($key === 'journal_profile') {
            $clean = strtoupper(str_replace('-', '', $id));
            if (preg_match('/^\d{7}[\dX]$/', $clean)) {
                $dash = substr($clean, 0, 4) . '-' . substr($clean, 4);
                $name = $one('SELECT title FROM journals WHERE issn IN (?, ?) OR e_issn IN (?, ?)', [$dash, $clean, $dash, $clean]);
            }
        } elseif ($key === 'institution_profile' && \Sciecola\Institution\PublicCode::valid($id)) {
            $iid = \Sciecola\Institution\PublicCode::resolve($pdo, $id);
            $name = $iid !== null ? $one('SELECT name FROM institutions WHERE id = ?', [$iid]) : null;
        }
        return self::plain($name);
    }

    /** Teks polos untuk judul: tanpa tag HTML (judul artikel bisa memuat <i>…</i>), maks. 80 karakter. */
    private static function plain(?string $s): ?string
    {
        if ($s === null) {
            return null;
        }
        $s = html_entity_decode(strip_tags($s), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $s = trim((string) preg_replace('/\s+/u', ' ', $s));
        if ($s === '') {
            return null;
        }
        return mb_strlen($s) > 80 ? rtrim(mb_substr($s, 0, 79)) . '…' : $s;
    }
}

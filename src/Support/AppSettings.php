<?php

declare(strict_types=1);

namespace Sciecola\Support;

use PDO;
use Sciecola\Database\Db;

/**
 * @file src/Support/AppSettings.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Pengaturan aplikasi yang diubah dari halaman Admin (tabel app_settings) dan log audit admin.
 *
 * Setiap grup disimpan sebagai satu baris JSON. Nilai yang tidak ada di database
 * memakai DEFAULTS, jadi aplikasi tetap berjalan sebelum admin menyimpan apa pun.
 * Kunci rahasia (SMTP, OAuth, API key) TIDAK disimpan di sini: tetap di file .env.
 *
 * Grup dan pemakainya:
 *   system  → auth.php (pendaftaran, verifikasi email), UserAuth (lama sesi),
 *             frontend (mode pemeliharaan)
 *   content → frontend (sembunyikan halaman jurnal/institusi/peneliti dari pengunjung)
 *   ui      → frontend (warna utama/sekunder, jenis huruf)
 *   impact  → SangiaApiClient::impact (bobot Sangia Wizdam Score dikirim ke sangia-apis)
 *   insights → api/wrapper/insights.php (/insights): periode tren, publikasi minimal, ukuran
 *             minimal negara/institusi, tingkat signifikansi (alpha), jumlah kartu per kelompok
 *   contact → halaman Kontak (/contact) dan api/wrapper/contact.php. Kolom kosong tidak
 *             ditampilkan; notifyEmail (penerima pesan formulir) tidak pernah dikirim ke publik.
 */
final class AppSettings
{
    public const DEFAULTS = [
        'system' => [
            'maintenanceMode'          => false,
            'maintenanceMessage'       => '',
            'allowNewRegistrations'    => true,
            'requireEmailVerification' => true,
            'sessionTimeoutMinutes'    => 1440,
        ],
        'content' => [
            'showJournalsMain'     => true,
            'showInstitutionsMain' => true,
            'showResearchersMain'  => true,
        ],
        'ui' => [
            'primaryColor'     => '#6366f1',
            'secondaryColor'   => '#8b5cf6',
            'fontFamily'       => 'Inter',
        ],
        // Pasar Inovasi: kurasi publik + biaya penayangan (persetujuan admin menunggu pembayaran).
        'marketplace' => [
            'feeEnabled'           => true,
            'feeAmount'            => 0,          // 0 = gratis (biaya dianggap dibebaskan)
            'feeCurrency'          => 'IDR',
            'feeInstructions'      => '',         // cara membayar (rekening, dsb.), tampil ke pemasang
            'autoHideReports'      => 3,          // laporan dari orang berbeda sebelum disembunyikan otomatis
            'curatorsRequireOrcid' => true,       // hanya akun ber-ORCID yang boleh menilai
            'allowApplyInReview'   => true,       // boleh melamar peluang yang belum diverifikasi
        ],
        // Layanan premium. Saklar utama `enabled` mati = SEMUA layanan gratis untuk semua orang,
        // lencana premium dan etalase mitra tidak ditampilkan. Saat menyala, fitur yang
        // dicentang di bawah menjadi premium (lihat src/Premium/Premium.php).
        'premium' => [
            'enabled'                  => false,
            'f_verified_listing'       => true,   // verifikasi peluang berbayar
            'f_featured_listing'       => true,   // peluang anggota disematkan di atas daftar
            'f_partner_showcase'       => true,   // logo anggota di beranda & Pasar Inovasi
            'f_institution_report'     => true,   // ekspor laporan SDG institusi
            'f_data_export'            => true,   // unduh statistik pribadi (CSV)
            'f_priority_matching'      => true,   // prioritas di Pencocokan Riset
            'f_analysis_quota'         => true,   // kuota analisis ulang SDG harian
            'f_works_pagination'       => true,   // kartu karya profil peneliti: 25–200 karya per halaman (gratis 10)
            'f_hirsch_analysis'        => true,   // panel samping kurva Hirsch (h-index/i10 ternormalisasi, arah waktu)
            'quotaVerifiedSponsor'     => 12,     // peluang terverifikasi gratis per tahun
            'quotaVerifiedPartner'     => 6,
            'quotaVerifiedCollaborator'=> 3,
            'freeAnalysisRefreshPerDay'=> 3,      // analisis ulang (refresh) gratis per hari untuk non-anggota
            'contactEmail'             => '',
            'pricingNote'              => '',     // keterangan harga/paket, tampil di halaman Premium
            'priceSponsor'             => 0,      // harga keanggotaan (IDR) untuk dibeli online; 0 = lewat kontak admin
            'pricePartner'             => 0,
            'priceCollaborator'        => 0,
            'membershipMonths'         => 12,     // lama keanggotaan yang dibeli online
        ],
        // Pembayaran. Kunci API ada di .env (MIDTRANS_SERVER_KEY, XENDIT_SECRET_KEY, ...);
        // di sini hanya pilihan gateway dan pembayaran manual (src/Payment/PaymentService.php).
        'payments' => [
            'provider'      => 'auto',   // auto | midtrans | xendit | manual
            'manualEnabled' => true,     // transfer manual + konfirmasi admin; selalu aktif bila tidak ada gateway
        ],
        // Halaman Kontak. Hanya kolom yang terisi yang tampil; tidak ada data contoh.
        'contact' => [
            'email'         => 'contact@sangia.org',
            'phone'         => '',
            'whatsapp'      => '',
            'address'       => '',
            'officeHours'   => '',      // teks bebas, mis. "Senin–Jumat 08.00–16.00 WIB"
            'responseTime'  => '',      // teks bebas, mis. "1–2 hari kerja"
            'formEnabled'   => true,
            'notifyEmail'   => '',      // penerima pesan formulir (rahasia); kosong = ADMIN_EMAILS / email kontak
            'linkedinUrl'   => '',
            'xUrl'          => '',
            'githubUrl'     => '',
            'youtubeUrl'    => '',
            'instagramUrl'  => '',
            'facebookUrl'   => '',
            'blueskyUrl'    => '',
            'mastodonUrl'   => '',
        ],
        'impact' => [
            'academic' => 0.40,
            'social'   => 0.25,
            'economic' => 0.20,
            'sdg'      => 0.15,
        ],
        // Klasifikasi SDG oleh sangia-apis untuk Sciecola (harvester membaca grup ini dari
        // app_settings: wizdam-apis/src/Harvest/SdgSettings.php). Versi dasar + bobot (total 100%)
        // + jumlah SDG maksimum per karya + ambang. Bawaan = versi v5 sangia-apis.
        'sdg' => [
            'version'             => 'v5',
            'keyword'             => 0.30,
            'similarity'          => 0.30,
            'substantive'         => 0.20,
            'causal'              => 0.20,
            'maxSdgs'             => 7,
            'thresholdMin'        => 0.20,
            'thresholdConfidence' => 0.30,
            'thresholdHigh'       => 0.60,
        ],
        // Ambang wawasan /insights (api/wrapper/insights.php). Wawasan yang datanya di bawah ambang
        // atau perubahannya tidak signifikan secara statistik (p ≥ alpha) tidak ditampilkan.
        'insights' => [
            'years'      => 5,    // periode tren: tahun lengkap terakhir (3–10)
            'minBase'    => 5,    // publikasi minimal per tahun (rata-rata jendela awal) / per SDG dalam kelompok
            'minSdg'     => 20,   // publikasi minimal per SDG untuk perbandingan sitasi & kolaborasi
            'minGroup'   => 50,   // publikasi minimal negara/institusi untuk kartu "SDG paling khas"
            'alpha'      => 0.05, // tingkat signifikansi: 0.01 | 0.05 | 0.1
            'groupCards' => 3,    // kartu per kelompok (negara, institusi); 0 = tidak ditampilkan
        ],
    ];

    /** Grup yang boleh dibaca siapa pun (dipakai frontend sebelum login). */
    public const PUBLIC_GROUPS = ['system', 'content', 'ui', 'marketplace', 'contact'];

    /** @var array<string,array<string,mixed>>|null */
    private static ?array $cache = null;
    private static bool $schemaReady = false;

    /** @return array<string,array<string,mixed>> */
    public static function all(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }
        $out = self::DEFAULTS;
        $pdo = Db::pdo();
        if ($pdo) {
            try {
                self::ensureSchema($pdo);
                foreach ($pdo->query('SELECT setting_group, value_json FROM app_settings') as $row) {
                    $g = (string) $row['setting_group'];
                    if (!isset($out[$g])) {
                        continue;
                    }
                    $stored = json_decode((string) $row['value_json'], true);
                    if (is_array($stored)) {
                        $out[$g] = array_merge($out[$g], array_intersect_key($stored, $out[$g]));
                    }
                }
            } catch (\Throwable $e) {
                error_log('[AppSettings] ' . $e->getMessage());
            }
        }
        return self::$cache = $out;
    }

    /** @return array<string,mixed> */
    public static function group(string $group): array
    {
        return self::all()[$group] ?? [];
    }

    public static function get(string $group, string $key, $default = null)
    {
        return self::all()[$group][$key] ?? $default;
    }

    /** @return array<string,array<string,mixed>> */
    public static function publicSettings(): array
    {
        $all = self::all();
        $out = array_intersect_key($all, array_flip(self::PUBLIC_GROUPS));
        unset($out['system']['sessionTimeoutMinutes'], $out['contact']['notifyEmail']);
        return $out;
    }

    /**
     * Menyimpan satu grup setelah divalidasi. Mengembalikan nilai lama dan baru untuk audit.
     *
     * @param array<string,mixed> $values
     * @return array{old:array<string,mixed>,new:array<string,mixed>}
     */
    public static function save(string $group, array $values, ?int $userId): array
    {
        if (!isset(self::DEFAULTS[$group])) {
            throw new \InvalidArgumentException('Grup pengaturan tidak dikenal');
        }
        $old = self::group($group);
        $new = $old;
        foreach (self::DEFAULTS[$group] as $key => $default) {
            if (!array_key_exists($key, $values)) {
                continue;
            }
            $new[$key] = self::sanitize($group, $key, $values[$key], $default);
        }
        if ($group === 'impact') {
            $sum = array_sum(array_map('floatval', $new));
            if (abs($sum - 1.0) > 0.011) {
                throw new \InvalidArgumentException('Total bobot harus 100%.');
            }
        }
        if ($group === 'sdg') {
            $sum = (float) $new['keyword'] + (float) $new['similarity'] + (float) $new['substantive'] + (float) $new['causal'];
            if (abs($sum - 1.0) > 0.011) {
                throw new \InvalidArgumentException('Total bobot SDG harus 100%.');
            }
            if (!($new['thresholdMin'] <= $new['thresholdConfidence'] && $new['thresholdConfidence'] <= $new['thresholdHigh'])) {
                throw new \InvalidArgumentException('Ambang SDG harus berurutan: minimum ≤ keyakinan ≤ tinggi.');
            }
        }
        $pdo = Db::pdo();
        if (!$pdo) {
            throw new \RuntimeException('Database tidak dapat dihubungi');
        }
        self::ensureSchema($pdo);
        $json = json_encode($new, JSON_UNESCAPED_UNICODE);
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $sql = $driver === 'mysql'
            ? 'INSERT INTO app_settings (setting_group, value_json, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
               ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP'
            : 'INSERT INTO app_settings (setting_group, value_json, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT (setting_group) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP';
        $pdo->prepare($sql)->execute([$group, $json, $userId]);
        self::$cache = null;
        return ['old' => $old, 'new' => $new];
    }

    private static function sanitize(string $group, string $key, $value, $default)
    {
        if (is_bool($default)) {
            return filter_var($value, FILTER_VALIDATE_BOOLEAN);
        }
        if ($group === 'impact') {
            return round(max(0.0, min(1.0, (float) $value)), 2);
        }
        if ($group === 'sdg') {
            if ($key === 'version') {
                return in_array($value, ['v1', 'v2', 'v3', 'v4', 'v5'], true) ? $value : $default;
            }
            if ($key === 'maxSdgs') {
                return max(1, min(17, (int) $value));
            }
            return round(max(0.0, min(1.0, (float) $value)), 2);
        }
        if ($group === 'insights') {
            return match ($key) {
                'years'      => max(3, min(10, (int) $value)),
                'minBase'    => max(1, min(1000, (int) $value)),
                'minSdg'     => max(5, min(10000, (int) $value)),
                'minGroup'   => max(10, min(100000, (int) $value)),
                'alpha'      => in_array((float) $value, [0.01, 0.05, 0.1], true) ? (float) $value : $default,
                'groupCards' => max(0, min(10, (int) $value)),
                default      => $default,
            };
        }
        if ($key === 'sessionTimeoutMinutes') {
            return max(15, min(43200, (int) $value));
        }
        if (in_array($key, ['primaryColor', 'secondaryColor'], true)) {
            return preg_match('/^#[0-9a-fA-F]{6}$/', (string) $value) ? strtolower((string) $value) : $default;
        }
        if ($key === 'fontFamily') {
            return in_array($value, ['Inter', 'Roboto', 'Open Sans', 'Nunito'], true) ? $value : $default;
        }
        if ($key === 'feeAmount') {
            return max(0, min(1000000000, (int) round((float) $value)));
        }
        if ($key === 'feeCurrency') {
            return in_array($value, ['IDR', 'USD'], true) ? $value : $default;
        }
        if ($key === 'feeInstructions') {
            return mb_substr(trim(strip_tags((string) $value)), 0, 1500);
        }
        if ($key === 'autoHideReports') {
            return max(1, min(50, (int) $value));
        }
        if ($group === 'premium' && str_starts_with($key, 'price')) {
            return max(0, min(1000000000, (int) round((float) $value)));
        }
        if ($key === 'membershipMonths') {
            return max(1, min(60, (int) $value));
        }
        if ($key === 'provider') {
            return in_array($value, ['auto', 'midtrans', 'xendit', 'manual'], true) ? $value : $default;
        }
        if ($group === 'premium' && (str_starts_with($key, 'quota') || $key === 'freeAnalysisRefreshPerDay')) {
            return max(0, min(10000, (int) $value));
        }
        if ($group === 'contact') {
            $v = trim(strip_tags((string) $value));
            if ($key === 'email' || $key === 'notifyEmail') {
                return $v === '' || filter_var($v, FILTER_VALIDATE_EMAIL) ? $v : $default;
            }
            if ($key === 'phone' || $key === 'whatsapp') {
                // Angka, spasi, +, -, (), titik; tanpa huruf.
                return preg_match('/^[0-9+().\s-]{0,30}$/', $v) ? $v : $default;
            }
            if (str_ends_with($key, 'Url')) {
                return $v === '' || (filter_var($v, FILTER_VALIDATE_URL) && preg_match('#^https://#i', $v))
                    ? mb_substr($v, 0, 300) : $default;
            }
            return mb_substr($v, 0, $key === 'address' ? 300 : 120);
        }
        if ($key === 'contactEmail') {
            $v = trim((string) $value);
            return $v === '' || filter_var($v, FILTER_VALIDATE_EMAIL) ? $v : $default;
        }
        if ($key === 'pricingNote') {
            return mb_substr(trim(strip_tags((string) $value)), 0, 3000);
        }
        if ($key === 'maintenanceMessage') {
            return mb_substr(trim(strip_tags((string) $value)), 0, 500);
        }
        return $default;
    }

    // =========================================================================
    // Audit log
    // =========================================================================

    /** Mencatat tindakan admin. Gagal mencatat tidak menggagalkan tindakan. */
    public static function audit(?array $admin, string $action, string $target, $before = null, $after = null): void
    {
        $pdo = Db::pdo();
        if (!$pdo) {
            return;
        }
        try {
            self::ensureSchema($pdo);
            $pdo->prepare(
                'INSERT INTO admin_audit_log (admin_user_id, admin_email, action, target, before_json, after_json, ip, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $admin ? (int) $admin['id'] : null,
                $admin ? (string) $admin['email'] : 'token-admin',
                mb_substr($action, 0, 60),
                mb_substr($target, 0, 255),
                $before !== null ? json_encode($before, JSON_UNESCAPED_UNICODE) : null,
                $after !== null ? json_encode($after, JSON_UNESCAPED_UNICODE) : null,
                (string) ($_SERVER['REMOTE_ADDR'] ?? ''),
                gmdate('Y-m-d H:i:s'),
            ]);
        } catch (\Throwable $e) {
            error_log('[AppSettings] audit: ' . $e->getMessage());
        }
    }

    /** @return array<int,array<string,mixed>> */
    public static function auditLog(int $limit = 100, int $offset = 0): array
    {
        $pdo = Db::pdo();
        if (!$pdo) {
            return [];
        }
        self::ensureSchema($pdo);
        $stmt = $pdo->prepare(
            'SELECT id, admin_email, action, target, before_json, after_json, ip, created_at
               FROM admin_audit_log ORDER BY id DESC LIMIT ' . max(1, min(500, $limit)) . ' OFFSET ' . max(0, $offset)
        );
        $stmt->execute();
        return array_map(static function ($r) {
            $r['before'] = $r['before_json'] ? json_decode((string) $r['before_json'], true) : null;
            $r['after']  = $r['after_json'] ? json_decode((string) $r['after_json'], true) : null;
            unset($r['before_json'], $r['after_json']);
            return $r;
        }, $stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    private static function ensureSchema(PDO $pdo): void
    {
        if (self::$schemaReady) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $ai   = match ($driver) { 'sqlite' => 'INTEGER PRIMARY KEY AUTOINCREMENT', 'pgsql' => 'BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY', default => 'BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY' };
        $tail = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        $pdo->exec("CREATE TABLE IF NOT EXISTS app_settings (
            setting_group VARCHAR(40) NOT NULL PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_by INT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ){$tail}");
        $pdo->exec("CREATE TABLE IF NOT EXISTS admin_audit_log (
            id {$ai},
            admin_user_id INT NULL,
            admin_email VARCHAR(255) NULL,
            action VARCHAR(60) NOT NULL,
            target VARCHAR(255) NOT NULL DEFAULT '',
            before_json TEXT NULL,
            after_json TEXT NULL,
            ip VARCHAR(45) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ){$tail}");
        self::$schemaReady = true;
    }

    /** Untuk pengujian. */
    public static function forget(): void
    {
        self::$cache = null;
        self::$schemaReady = false;
    }
}

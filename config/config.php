<?php
declare(strict_types=1);

/**
 * @file config/config.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup config
 * @brief Konfigurasi utama untuk aplikasi Sciecola.
 * 
 * Konfigurasi Utama Sciecola — loads .env then exposes typed constants.
 */

// Load .env file (simple parser, no Composer required)
// IMPORTANT: Only load from .env if the variable is NOT already set in the process environment.
// This prevents a stale .env from overriding production DB credentials or API keys.
(static function (): void {
    $envFile = dirname(__DIR__) . '/.env';
    if (!file_exists($envFile)) {
        return;
    }
    foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
            continue;
        }
        [$key, $value] = explode('=', $line, 2);
        $key   = trim($key);
        $value = trim($value, " \t\n\r\0\x0B\"'");
        // Only load from .env if NOT already set in the process environment
        if ($key !== '' && getenv($key) === false) {
            putenv("{$key}={$value}");
            $_ENV[$key] = $value;
        }
    }
})();

// Guard: only load through bootstrap or api files (define ROOT_PATH or skip guard for API context)
if (!defined('ROOT_PATH') && !defined('SCIECOLA_API_CONTEXT')) {
    define('ROOT_PATH', dirname(__DIR__));
}

// ================================================================
// 1. ENVIRONMENT & URL SETTINGS
// ================================================================

// Dijaga dengan defined(): saat diakses lewat front controller, includes/config.php
// sudah mendefinisikan konstanta ini lebih dulu. Tanpa penjaga, PHP mencetak warning
// "already defined" yang merusak respons JSON endpoint /api/*.php.
defined('ENVIRONMENT') || define('ENVIRONMENT', getenv('APP_ENV')  ?: 'development');
defined('SITE_URL')    || define('SITE_URL',    getenv('SITE_URL') ?: 'http://localhost/workspace');
defined('SITE_NAME')   || define('SITE_NAME', 'Sangia Sciecola');

// ================================================================
// 2. PATH DEFINITIONS (Direktori)
// ================================================================

// Pastikan folder-folder ini ada dan memiliki izin tulis (writable - CHMOD 755/777)
define('CACHE_DIR', ROOT_PATH . '/cache');
define('LOG_DIR', ROOT_PATH . '/logs');

// ================================================================
// 3. CACHE CONFIGURATION
// ================================================================

// Apakah sistem cache aktif? (Sangat disarankan true agar tidak kena timeout/rate limit API)
define('ENABLE_CACHE', true);

// Waktu hidup cache dalam detik (3600 = 1 Jam, 86400 = 1 Hari)
define('CACHE_TTL', 86400); 

// Kompresi data cache (menghemat penyimpanan server)
define('ENABLE_COMPRESSION', true);

// ================================================================
// 4. API ENDPOINTS & TIMEOUTS
// ================================================================

// Timeout untuk request ke API eksternal (dalam detik)
// Atur tinggi (misal 120-300 detik) jika proses ORCID sangat banyak
define('TIMEOUT_EXECUTE', 180); 
define('TIMEOUT_CONNECT', 15);

// API Eksternal
define('ORCID_API_URL', 'https://pub.orcid.org/v3.0');
define('CROSSREF_API_URL', 'https://api.crossref.org/works');
define('OPENALEX_API_URL', 'https://api.openalex.org/works');

// ================================================================
// 5. ERROR LOGGING CONFIGURATION
// ================================================================

$LOG_CONFIG = [
    'enabled' => true,
    'file'    => LOG_DIR . '/app.log'
];

// ================================================================
// 6. DATABASE CONFIGURATION
// ================================================================

define('DB_HOST',     getenv('DB_HOST')     ?: 'localhost');
define('DB_PORT',     getenv('DB_PORT')     ?: '');        // kosong = port bawaan driver (Connection)
define('DB_CHARSET',  getenv('DB_CHARSET')  ?: 'utf8mb4'); // charset koneksi MySQL/MariaDB
define('DB_DRIVER',   getenv('DB_DRIVER')   ?: 'mysql');

// Canonical names (sangia_ecosystem unified schema). Accept both new and legacy env-var names.
$_db_name = getenv('DB_DATABASE') ?: (getenv('DB_NAME') ?: 'sangia_ecosystem');
$_db_user = getenv('DB_USERNAME') ?: (getenv('DB_USER') ?: 'sangia_app');
$_db_pass = getenv('DB_PASSWORD') ?: (getenv('DB_PASS') ?: '');

define('DB_DATABASE', $_db_name);  // canonical
define('DB_USERNAME', $_db_user);  // canonical
define('DB_PASSWORD', $_db_pass);  // canonical
define('DB_NAME',     $_db_name);  // alias: nama lama
define('DB_USER',     $_db_user);  // alias
define('DB_PASS',     $_db_pass);  // alias

unset($_db_name, $_db_user, $_db_pass);

// ================================================================
// 7. SANGIA-APIS CONFIGURATION
// ================================================================

// SANGIA_API_BASE adalah nama resmi; SANGIA_API_URL (nama lama di .env.example) tetap diterima.
// Akhiran "/api/v1" atau "/v1" dibuang karena semua pemanggil sudah menambahkan "/api/v1/...".
define('SANGIA_API_BASE', (static function (): string {
    $base = (string) (getenv('SANGIA_API_BASE') ?: getenv('SANGIA_API_URL') ?: 'https://api.sangia.org');
    $base = rtrim(trim($base), '/');
    return (string) preg_replace('#/(api/)?v1$#', '', $base);
})());
define('SANGIA_API_KEY',  getenv('SANGIA_API_KEY')  ?: '');

// ================================================================
// MAIL / SMTP CONFIGURATION
// MAIL_DRIVER: 'log' (write to /tmp), 'smtp', 'mail' (PHP native)
// ================================================================
define('MAIL_DRIVER',    getenv('MAIL_DRIVER')    ?: 'log');
define('MAIL_FROM',      getenv('MAIL_FROM')      ?: 'noreply@sangia.org');
define('MAIL_FROM_NAME', getenv('MAIL_FROM_NAME') ?: 'Sciecola');
define('SMTP_HOST',      getenv('SMTP_HOST')      ?: 'smtp.mailtrap.io');
define('SMTP_PORT',      (int)(getenv('SMTP_PORT') ?: '2525'));
define('SMTP_USER',      getenv('SMTP_USER')      ?: '');
define('SMTP_PASS',      getenv('SMTP_PASS')      ?: '');
define('SMTP_SECURE',    getenv('SMTP_SECURE')    ?: 'tls');
// Only enable SMTP authentication when credentials are actually provided
define('SMTP_AUTH',      (SMTP_USER !== ''));

// Application URL (used in email links)
define('APP_URL',        getenv('APP_URL')        ?: 'http://localhost:5173');

// ================================================================
// IMPLEMENTASI ENVIRONMENT (TIDAK PERLU DIUBAH)
// ================================================================

if (ENVIRONMENT === 'development') {
    ini_set('display_errors', 1);
    ini_set('display_startup_errors', 1);
    error_reporting(E_ALL);
} else {
    ini_set('display_errors', 0);
    ini_set('display_startup_errors', 0);
    error_reporting(0);
}

// Fungsi pembantu kecil untuk mengambil nilai konfigurasi jika dibutuhkan di file lain
// (Mencegah error jika konstanta belum didefinisikan)
// Dijaga: includes/config.php juga mendeklarasikan getConfig(). Tanpa penjaga ini,
// setiap endpoint /api/*.php yang memuat file ini lewat front controller berhenti
// dengan fatal error "Cannot redeclare getConfig()".
if (!function_exists('getConfig')) {
    /** @param mixed $key */
    function getConfig($key, $default = null) {
        if (defined($key)) {
            return constant($key);
        }
        return $default;
    }
}
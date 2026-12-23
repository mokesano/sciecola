<?php
declare(strict_types=1);

/**
 * @file api/wrapper/cache_migration.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Endpoint halaman Admin → Cache & DB: migrasi cache file ke database.
 *
 * Dipanggil lewat front controller: /api/cache_migration.php → api/wrapper/cache_migration.php
 *
 *   GET  /api/cache_migration.php?action=status
 *   POST /api/cache_migration.php  { "action": "migrate", "limit": 25, "retry_failed": false }
 *   POST /api/cache_migration.php  { "action": "archive" }
 *   POST /api/cache_migration.php  { "action": "issn", "limit": 10 }   lengkapi ISSN jurnal dari Crossref
 *
 * Setiap "migrate" juga melengkapi ISSN beberapa jurnal (lihat src/Journal/IssnResolver.php),
 * agar /journals/{ISSN} tersedia tanpa langkah terpisah.
 *
 * Hanya admin: akun login berperan admin, atau header X-Admin-Token (= ADMIN_TOOL_TOKEN di .env).
 * Selain itu ditolak (fail closed); lihat src/Auth/AdminGuard.php.
 *
 * Format respons selalu:
 *   { "status": "success"|"error", "message": "...", ...data }
 */

// Tangkap semua output liar (warning/notice) agar respons tetap JSON murni.
ob_start();

if (!defined('ROOT_PATH')) {
    define('ROOT_PATH', dirname(__DIR__, 2));
}
if (!defined('DB_DATABASE')) {
    require_once ROOT_PATH . '/config/config.php';
}
if (!class_exists(\Sciecola\Cache\CacheMigrator::class)) {
    require_once ROOT_PATH . '/includes/autoload.php';
}

use Sciecola\Cache\CacheMigrator;
use Sciecola\Journal\IssnResolver;

/** Ringkasan satu putaran pelengkapan ISSN. */
function issn_message(array $r): string
{
    return sprintf(
        'ISSN jurnal: %d dicek, %d ditemukan, %d digabung ke jurnal yang sama, %d tidak ada di Crossref, %d gagal dihubungi. Sisa %d.',
        $r['checked'], $r['found'], $r['merged'], $r['not_found'], $r['errors'], $r['remaining']
    );
}

function cm_respond(array $payload, int $code = 200): void
{
    while (ob_get_level()) {
        ob_end_clean();
    }
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// ── Autentikasi admin (server-side) ──────────────────────────────────────────
// Akun admin yang login, atau header X-Admin-Token (= ADMIN_TOOL_TOKEN di .env).
\Sciecola\Auth\AdminGuard::require();

// ── Input ────────────────────────────────────────────────────────────────────
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$body   = [];
if ($method === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($body)) {
        $body = $_POST;
    }
}
$action = (string) ($body['action'] ?? $_GET['action'] ?? 'status');

if (in_array($action, ['migrate', 'archive', 'issn'], true) && $method !== 'POST') {
    cm_respond(['status' => 'error', 'message' => "Aksi '{$action}' harus memakai POST."], 405);
}

// ── Koneksi database ─────────────────────────────────────────────────────────
try {
    $pdo = \Sciecola\Database\Connection::getInstance()->getPdo();
} catch (Throwable $e) {
    cm_respond([
        'status'       => $action === 'status' ? 'success' : 'error',
        'db_available' => false,
        'database'     => DB_DATABASE,
        'message'      => 'Tidak bisa terhubung ke database ' . DB_DATABASE . ': ' . $e->getMessage(),
    ], $action === 'status' ? 200 : 503);
}

// ── Aksi ─────────────────────────────────────────────────────────────────────
try {
    $migrator = new CacheMigrator($pdo, ROOT_PATH . '/cache');
    $migrator->ensureLogTable();

    switch ($action) {
        case 'status':
            $issnPending = null;
            try {
                $issnPending = (new IssnResolver($pdo))->pendingCount();
            } catch (Throwable $e) {
                error_log('[cache_migration] issn status: ' . $e->getMessage());
            }
            cm_respond(['status' => 'success', 'db_available' => true, 'database' => DB_DATABASE, 'issn_pending' => $issnPending] + $migrator->status());

        case 'migrate':
            @set_time_limit(90);
            $limit  = max(1, min(100, (int) ($body['limit'] ?? 25)));
            $retry  = filter_var($body['retry_failed'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $result = $migrator->migrateBatch($limit, $retry, 20.0);
            // Jurnal baru dari batch ini (dan jurnal lama) dilengkapi ISSN-nya; kegagalan
            // Crossref tidak menggagalkan migrasi.
            $issn = null;
            try {
                $issn = (new IssnResolver($pdo))->fill(10, 15.0);
            } catch (Throwable $e) {
                error_log('[cache_migration] issn: ' . $e->getMessage());
            }
            cm_respond([
                'status'  => 'success',
                'message' => sprintf(
                    '%d file diproses: %d termigrasi, %d dilewati, %d gagal. Sisa %d.',
                    $result['processed'],
                    $result['totals']['migrated'],
                    $result['totals']['skipped'],
                    $result['totals']['failed'],
                    $result['remaining']
                ) . ($issn && $issn['checked'] > 0 ? ' ' . issn_message($issn) : ''),
                'issn'    => $issn,
            ] + $result);

        case 'issn':
            @set_time_limit(60);
            $limit = max(1, min(40, (int) ($body['limit'] ?? 10)));
            $issn  = (new IssnResolver($pdo))->fill($limit, 25.0);
            cm_respond(['status' => 'success', 'message' => issn_message($issn)] + $issn);

        case 'archive':
            $result = $migrator->archiveMigrated();
            $ok = empty($result['errors']);
            cm_respond([
                'status'  => $ok ? 'success' : 'error',
                'message' => $result['moved'] > 0
                    ? "{$result['moved']} file dipindahkan ke {$result['archive_path']}."
                    : 'Tidak ada file termigrasi yang perlu diarsipkan.',
            ] + $result, $ok ? 200 : 500);

        default:
            cm_respond(['status' => 'error', 'message' => "Aksi tidak dikenal: {$action}"], 400);
    }
} catch (Throwable $e) {
    cm_respond(['status' => 'error', 'message' => $e->getMessage()], 500);
}

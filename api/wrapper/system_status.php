<?php
declare(strict_types=1);

/**
 * @file api/wrapper/system_status.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Data publik halaman /system-status: status komponen, uptime harian 90 hari,
 *        waktu respons, insiden aktif & riwayat, pemeliharaan terjadwal.
 *
 *   GET /api/system_status.php            snapshot ≤60 detik
 *   GET /api/system_status.php?fresh=1    periksa sekarang (hanya admin)
 *
 * Sumber: pemeriksaan internal (selalu), UptimeRobot (UPTIMEROBOT_API_KEY) dan
 * Atlassian Statuspage (STATUSPAGE_URL) bila diatur di .env. Lihat src/Status/StatusMonitor.php.
 * Kunci API tidak pernah dikirim ke browser.
 */

ob_start();
error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
if (!defined('DB_DATABASE')) require_once ROOT_PATH . '/config/config.php';
require_once ROOT_PATH . '/includes/autoload.php';

function ss_respond(array $payload, int $code = 200): void
{
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

try {
    $fresh = !empty($_GET['fresh']) && \Sciecola\Auth\AdminGuard::isAuthorized();
    $pdo = null;
    try {
        $pdo = \Sciecola\Database\Db::pdo();
    } catch (Throwable $e) {
        error_log('[system_status] db: ' . $e->getMessage());
    }
    ss_respond(['status' => 'success', 'data' => \Sciecola\Status\StatusMonitor::page($pdo, $fresh)]);
} catch (Throwable $e) {
    error_log('[system_status] ' . $e->getMessage());
    ss_respond(['status' => 'error', 'message' => 'Status tidak dapat dimuat saat ini.'], 500);
}

<?php
declare(strict_types=1);

/**
 * @file api/admin/newsletter.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api_admin
 * @brief Daftar pelanggan newsletter (Admin → Sistem → Pelanggan Newsletter).
 *
 * GET  /api/admin/newsletter.php[?status=subscribed|unsubscribed&q=&limit=&offset=]
 * GET  /api/admin/newsletter.php?format=csv[&status=&q=]   → unduhan CSV
 * POST /api/admin/newsletter.php { id, status }            → ubah status satu pelanggan
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Cache-Control: no-store');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\AdminGuard;
use Sciecola\Auth\UserAuth;
use Sciecola\Support\AppSettings;
use Sciecola\Support\Newsletter;

header('Content-Type: application/json; charset=utf-8');
AdminGuard::require();

function nl_respond(array $data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $status = isset($_GET['status']) && $_GET['status'] !== '' ? (string) $_GET['status'] : null;
    $search = (string) ($_GET['q'] ?? '');

    if (AdminGuard::method() === 'GET') {
        if (($_GET['format'] ?? '') === 'csv') {
            $csv = Newsletter::csv($status, $search);
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="sciecola-newsletter-' . date('Ymd-His') . '.csv"');
            echo $csv;
            exit;
        }
        nl_respond(['status' => 'success'] + Newsletter::list(
            $status, $search, (int) ($_GET['limit'] ?? 50), (int) ($_GET['offset'] ?? 0)
        ));
    }

    if (AdminGuard::method() !== 'POST') {
        nl_respond(['status' => 'error', 'message' => 'Method not allowed'], 405);
    }

    $body = json_decode((string) file_get_contents('php://input'), true) ?: [];
    $id   = (int) ($body['id'] ?? 0);
    $new  = (string) ($body['status'] ?? '');
    if ($id <= 0 || !in_array($new, ['subscribed', 'unsubscribed'], true)) {
        nl_respond(['status' => 'error', 'message' => 'Data tidak valid'], 400);
    }
    if (!Newsletter::setStatus($id, $new)) {
        nl_respond(['status' => 'error', 'message' => 'Pelanggan tidak ditemukan'], 404);
    }
    AppSettings::audit(UserAuth::current(), 'newsletter.status', (string) $id, null, ['status' => $new]);
    nl_respond(['status' => 'success']);
} catch (Throwable $e) {
    error_log('[admin/newsletter] ' . $e->getMessage());
    nl_respond(['status' => 'error', 'message' => 'Daftar pelanggan belum dapat dimuat.'], 503);
}

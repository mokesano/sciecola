<?php
declare(strict_types=1);

/**
 * @file api/admin/sponsor_applications.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api_admin
 * @brief Pengajuan dari halaman /become-sponsor (Admin → Sistem → Pengajuan Sponsor).
 *
 * GET  /api/admin/sponsor_applications.php[?status=pending|reviewing|approved|rejected]
 * POST /api/admin/sponsor_applications.php { id, status }
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\AdminGuard;
use Sciecola\Auth\UserAuth;
use Sciecola\Support\AppSettings;
use Sciecola\Support\ContactInbox;
use Sciecola\Support\SponsorApplications;

AdminGuard::require();

function sa_respond(array $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    if (AdminGuard::method() === 'GET') {
        $status = isset($_GET['status']) && $_GET['status'] !== '' ? (string) $_GET['status'] : null;
        sa_respond(['status' => 'success', 'recipient_set' => ContactInbox::recipient() !== '']
            + SponsorApplications::list($status, (int) ($_GET['limit'] ?? 100), (int) ($_GET['offset'] ?? 0)));
    }
    if (AdminGuard::method() !== 'POST') {
        sa_respond(['status' => 'error', 'message' => 'Method not allowed'], 405);
    }
    $body = json_decode((string) file_get_contents('php://input'), true) ?: [];
    $id   = (int) ($body['id'] ?? 0);
    $new  = (string) ($body['status'] ?? '');
    if ($id <= 0 || !in_array($new, SponsorApplications::STATUSES, true)) {
        sa_respond(['status' => 'error', 'message' => 'Data tidak valid'], 400);
    }
    if (!SponsorApplications::setStatus($id, $new)) {
        sa_respond(['status' => 'error', 'message' => 'Pengajuan tidak ditemukan'], 404);
    }
    AppSettings::audit(UserAuth::current(), 'sponsor_application.status', (string) $id, null, ['status' => $new]);
    sa_respond(['status' => 'success']);
} catch (Throwable $e) {
    error_log('[admin/sponsor_applications] ' . $e->getMessage());
    sa_respond(['status' => 'error', 'message' => 'Pengajuan sponsor belum dapat dimuat.'], 503);
}

<?php
declare(strict_types=1);

/**
 * @file api/admin/contact_messages.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api_admin
 * @brief Kotak masuk pesan halaman Kontak (Admin → Sistem → Pesan Kontak).
 *
 * GET  /api/admin/contact_messages.php[?status=new|read|replied|spam&limit=&offset=]
 * POST /api/admin/contact_messages.php { id, status }
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\AdminGuard;
use Sciecola\Support\ContactInbox;

AdminGuard::require();

function inbox_respond(array $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    if (AdminGuard::method() === 'GET') {
        $status = isset($_GET['status']) && $_GET['status'] !== '' ? (string) $_GET['status'] : null;
        $res = ContactInbox::list($status, (int) ($_GET['limit'] ?? 100), (int) ($_GET['offset'] ?? 0));
        inbox_respond(['status' => 'success', 'recipient_set' => ContactInbox::recipient() !== ''] + $res);
    }

    if (AdminGuard::method() !== 'POST') {
        inbox_respond(['status' => 'error', 'message' => 'Method not allowed'], 405);
    }

    $body = json_decode((string) file_get_contents('php://input'), true) ?: [];
    $id   = (int) ($body['id'] ?? 0);
    $st   = (string) ($body['status'] ?? '');
    if ($id <= 0 || !in_array($st, ContactInbox::STATUSES, true)) {
        inbox_respond(['status' => 'error', 'message' => 'Data tidak valid'], 400);
    }
    if (!ContactInbox::setStatus($id, $st)) {
        inbox_respond(['status' => 'error', 'message' => 'Pesan tidak ditemukan'], 404);
    }
    inbox_respond(['status' => 'success']);
} catch (Throwable $e) {
    error_log('[admin/contact_messages] ' . $e->getMessage());
    inbox_respond(['status' => 'error', 'message' => 'Kotak masuk belum dapat dimuat.'], 503);
}

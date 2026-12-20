<?php
declare(strict_types=1);

/**
 * @file api/wrapper/newsletter.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Langganan newsletter (popup NewsletterModal.jsx).
 *
 * POST /api/newsletter.php { email, source?, website(honeypot) }
 *      → { status: 'success', result: 'subscribed' | 'already' }
 * GET  /api/newsletter.php?action=unsubscribe&token=…  → halaman konfirmasi berhenti berlangganan
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Cache-Control: no-store');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Support\Newsletter;

function newsletter_respond(array $data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

// Tautan berhenti berlangganan dibuka langsung di browser → balas HTML sederhana.
if ($method === 'GET' && ($_GET['action'] ?? '') === 'unsubscribe') {
    try {
        $ok = Newsletter::unsubscribe((string) ($_GET['token'] ?? ''));
    } catch (Throwable $e) {
        error_log('[newsletter] ' . $e->getMessage());
        $ok = false;
    }
    http_response_code($ok ? 200 : 404);
    header('Content-Type: text/html; charset=utf-8');
    $msg = $ok
        ? 'Anda telah berhenti berlangganan newsletter Sciecola. / You have been unsubscribed.'
        : 'Tautan berhenti berlangganan tidak valid. / This unsubscribe link is not valid.';
    echo '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex"><title>Sciecola Newsletter</title>'
        . '<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#0f172a;color:#e2e8f0}'
        . 'main{text-align:center;padding:2rem;max-width:32rem}a{color:#67e8f9}</style></head><body><main>'
        . '<p>' . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . '</p><p><a href="/">Sciecola</a></p></main></body></html>';
    exit;
}

if ($method !== 'POST') {
    newsletter_respond(['status' => 'error', 'message' => 'Method not allowed'], 405);
}

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) {
    newsletter_respond(['status' => 'error', 'message' => 'Body JSON tidak valid.'], 400);
}

// Honeypot: kolom tersembunyi yang hanya diisi bot.
if (trim((string) ($in['website'] ?? '')) !== '') {
    newsletter_respond(['status' => 'success', 'result' => 'subscribed']);
}

$ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
try {
    if (Newsletter::tooManyFrom($ip)) {
        newsletter_respond(['status' => 'error', 'code' => 'RATE_LIMIT', 'message' => 'Terlalu banyak permintaan. Coba lagi nanti.'], 429);
    }
    $result = Newsletter::subscribe((string) ($in['email'] ?? ''), (string) ($in['source'] ?? 'popup'), $ip);
    newsletter_respond(['status' => 'success', 'result' => $result]);
} catch (InvalidArgumentException $e) {
    newsletter_respond(['status' => 'error', 'code' => 'EMAIL_INVALID', 'message' => 'Alamat email tidak valid.'], 422);
} catch (Throwable $e) {
    error_log('[newsletter] ' . $e->getMessage());
    newsletter_respond(['status' => 'error', 'code' => 'UNAVAILABLE', 'message' => 'Langganan belum dapat diproses.'], 503);
}

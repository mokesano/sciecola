<?php
declare(strict_types=1);

/**
 * @file api/wrapper/contact.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Halaman Kontak: informasi kontak publik dan pengiriman formulir.
 *
 * GET  /api/contact.php  → { status, contact: {...}, form_enabled, turnstile_site_key, max_message }
 * POST /api/contact.php  { name, email, organization, inquiryType, subject, message,
 *                          newsletter, privacy, captcha_token, website(honeypot) }
 *
 * Pesan disimpan di contact_messages (src/Support/ContactInbox.php) lalu diteruskan ke
 * email tim; maksimal ContactInbox::RATE_LIMIT_PER_HOUR kiriman per IP per jam.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\Captcha;
use Sciecola\Support\AppSettings;
use Sciecola\Support\ContactInbox;
use Sciecola\Support\Newsletter;

function contact_respond(array $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

$method  = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$contact = AppSettings::publicSettings()['contact'] ?? [];

if ($method === 'GET') {
    contact_respond([
        'status'             => 'success',
        'contact'            => $contact,
        'form_enabled'       => (bool) ($contact['formEnabled'] ?? true),
        'turnstile_site_key' => Captcha::enabled() ? Captcha::siteKey() : null,
        'max_message'        => ContactInbox::MAX_MESSAGE,
        'inquiry_types'      => ContactInbox::INQUIRY_TYPES,
    ]);
}

if ($method !== 'POST') {
    contact_respond(['status' => 'error', 'message' => 'Method not allowed'], 405);
}

if (empty($contact['formEnabled'])) {
    contact_respond(['status' => 'error', 'code' => 'FORM_DISABLED', 'message' => 'Formulir kontak sedang dinonaktifkan.'], 403);
}

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) {
    contact_respond(['status' => 'error', 'message' => 'Body JSON tidak valid.'], 400);
}

// Honeypot: kolom tersembunyi yang hanya diisi bot. Jawab seolah berhasil, simpan apa pun.
if (trim((string) ($in['website'] ?? '')) !== '') {
    contact_respond(['status' => 'success']);
}

if (!Captcha::verify(isset($in['captcha_token']) ? (string) $in['captcha_token'] : null)) {
    contact_respond(['status' => 'error', 'code' => 'CAPTCHA', 'message' => 'Verifikasi keamanan gagal. Coba lagi.'], 400);
}

[$data, $errors] = ContactInbox::validate($in);
if ($errors) {
    contact_respond(['status' => 'error', 'code' => 'VALIDATION', 'errors' => $errors], 422);
}

$ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
try {
    if (ContactInbox::tooManyFrom($ip)) {
        contact_respond(['status' => 'error', 'code' => 'RATE_LIMIT', 'message' => 'Terlalu banyak pesan dari jaringan Anda. Coba lagi dalam satu jam.'], 429);
    }
    $id = ContactInbox::store($data, $ip, (string) ($_SERVER['HTTP_USER_AGENT'] ?? ''));
} catch (Throwable $e) {
    error_log('[contact] ' . $e->getMessage());
    contact_respond(['status' => 'error', 'code' => 'STORE', 'message' => 'Pesan belum dapat disimpan. Silakan kirim lewat email.'], 503);
}

$mailed = ContactInbox::notify($id, $data);
ContactInbox::markMailed($id, $mailed);

// Centang "kirimi saya kabar terbaru" → daftar newsletter yang sama dengan popup.
if ($data['newsletter']) {
    try {
        Newsletter::subscribe($data['email'], 'contact', $ip);
    } catch (Throwable $e) {
        error_log('[contact] newsletter: ' . $e->getMessage());
    }
}

contact_respond(['status' => 'success', 'id' => $id]);

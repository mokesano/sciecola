<?php
declare(strict_types=1);

/**
 * @file api/wrapper/profile_lookup.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Multi-ID researcher profile dispatcher.
 *
 * Accepts one of ORCID / Scopus Author ID / SINTA ID / ResearcherID (Publons)
 * and dispatches to the appropriate underlying lookup. Only ORCID is fully
 * implemented today; the other IDs are wired through the sangia-apis
 * external service when it is configured, otherwise the endpoint returns a
 * structured `status: "unsupported"` payload so the frontend can render a
 * clear message instead of a blank error.
 *
 * Endpoints:
 *   GET /api/profile_lookup.php?type=orcid&id=0000-0000-0000-0000
 *   GET /api/profile_lookup.php?type=scopus&id=7005075676
 *   GET /api/profile_lookup.php?type=sinta&id=6009471
 *   GET /api/profile_lookup.php?type=researcherid&id=A-1234-2020
 *
 * Response envelope (all responses):
 *   { status: 'success' | 'error' | 'unsupported', profile?: {...}, message?: '...' }
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
if (!defined('DB_DATABASE')) require_once ROOT_PATH . '/config/config.php';
require_once ROOT_PATH . '/includes/autoload.php';

$type = strtolower(trim($_GET['type'] ?? 'orcid'));
$id   = trim($_GET['id']   ?? '');

if ($id === '') {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Parameter id diperlukan']);
    exit;
}

// ── Format validators (per ID type) ──────────────────────────────────────────
$validators = [
    'orcid'        => '/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i',
    'scopus'       => '/^\d{6,12}$/',              // Scopus Author IDs are numeric 6-12 digits.
    'sinta'        => '/^\d{4,10}$/',              // SINTA IDs are numeric 4-10 digits (Kemendikbud).
    'researcherid' => '/^[A-Z]{1,3}-\d{4}-\d{4}$/i', // Legacy Publons/WoS ResearcherID: e.g. A-1234-2020.
];

if (!isset($validators[$type])) {
    http_response_code(400);
    echo json_encode([
        'status'  => 'error',
        'message' => "type '$type' tidak dikenali. Pilihan: orcid, scopus, sinta, researcherid",
    ]);
    exit;
}
if (!preg_match($validators[$type], $id)) {
    http_response_code(400);
    echo json_encode([
        'status'  => 'error',
        'message' => "Format $type tidak valid: $id",
    ]);
    exit;
}

// ── Helper: call sangia-apis for cross-database lookup ───────────────────────
function callSangiaLookup(string $type, string $id): ?array
{
    $apiKey  = defined('SANGIA_API_KEY') ? SANGIA_API_KEY : (getenv('SANGIA_API_KEY') ?: '');
    $baseUrl = defined('SANGIA_API_BASE') ? SANGIA_API_BASE : 'https://api.sangia.org';
    if (empty($apiKey)) return null;

    $endpoints = [
        'scopus'       => '/api/v1/researcher/lookup/scopus',
        'sinta'        => '/api/v1/researcher/lookup/sinta',
        'researcherid' => '/api/v1/researcher/lookup/researcherid',
    ];
    if (!isset($endpoints[$type])) return null;

    $ch = curl_init($baseUrl . $endpoints[$type]);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 45,
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => json_encode(['id' => $id]),
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'Accept: application/json',
            'X-API-Key: ' . $apiKey,
        ],
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($response === false) return null;
    $decoded = json_decode((string) $response, true);
    if (!is_array($decoded)) return null;
    // Sertakan kode HTTP agar pesan error dari sangia-apis (mis. 404/501) bisa diteruskan.
    $decoded['_http_code'] = (int) $httpCode;
    return $decoded;
}

// ── Dispatch ─────────────────────────────────────────────────────────────────
switch ($type) {

    case 'orcid':
        // Profil ORCID disusun langsung oleh ResearcherProfileService (database dulu,
        // lalu mesin SDG lokal). Dulu file researcher_profile.php di-require di sini,
        // yang memicu fatal error "Cannot redeclare callLocalApi()".
        if ($denied = \Sciecola\Auth\ProfilePrivacy::denial($id)) {
            http_response_code($denied[0]);
            echo json_encode(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], JSON_UNESCAPED_UNICODE);
            break;
        }
        @set_time_limit(90);
        ob_start();
        try {
            $data = \Sciecola\Sdg\ResearcherProfileService::build($id, ['refresh' => ($_GET['refresh'] ?? '') === 'true']);
            unset($data['works']);
            $data['profile'] = \Sciecola\Auth\ProfilePrivacy::filterProfile($id, (array) ($data['profile'] ?? []));
            $data['profile']['_source_type'] = 'orcid';
            $data['profile']['_source_id']   = strtoupper($id);
            ob_end_clean();
            echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        } catch (Throwable $e) {
            ob_end_clean();
            $code = in_array($e->getCode(), [400, 404, 502], true) ? (int) $e->getCode() : 500;
            http_response_code($code);
            echo json_encode(['status' => 'error', 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
        }
        break;

    case 'scopus':
    case 'sinta':
    case 'researcherid':
        $sangia = callSangiaLookup($type, $id);
        if ($sangia && ($sangia['status'] ?? '') === 'success' && !empty($sangia['profile'])) {
            unset($sangia['_http_code'], $sangia['raw_data']);
            $sangia['profile']['_source_type'] = $type;
            $sangia['profile']['_source_id']   = $id;
            echo json_encode($sangia, JSON_UNESCAPED_UNICODE);
            break;
        }
        // sangia-apis menjawab dengan error yang jelas (ID tidak ditemukan, kunci Scopus belum
        // diatur, atau tipe belum didukung): teruskan pesannya, jangan ganti dengan pesan generik.
        // 502: sumber hulu (mis. situs SINTA) sedang tidak bisa dijangkau — tampilkan sebagai error yang bisa dicoba ulang.
        // Kode HTTP sengaja 200: .htaccess memasang "ErrorDocument 502 /error/502.html", sehingga respons 502
        // bisa diganti halaman HTML oleh server dan frontend gagal membaca JSON-nya.
        if ($sangia && ($sangia['status'] ?? '') === 'error' && ($sangia['_http_code'] ?? 0) === 502) {
            http_response_code(200);
            echo json_encode([
                'status'  => 'error',
                'type'    => $type,
                'id'      => $id,
                'message' => (string) ($sangia['message'] ?? 'Sumber data sedang tidak bisa dijangkau.') . ' Coba lagi nanti.',
            ], JSON_UNESCAPED_UNICODE);
            break;
        }
        if ($sangia && ($sangia['status'] ?? '') === 'error' && in_array($sangia['_http_code'] ?? 0, [400, 404, 501, 503], true)) {
            http_response_code(200);
            echo json_encode([
                'status'  => ($sangia['_http_code'] === 404) ? 'not_found' : 'unsupported',
                'type'    => $type,
                'id'      => $id,
                'message' => (string) ($sangia['message'] ?? "Lookup untuk $type gagal."),
            ], JSON_UNESCAPED_UNICODE);
            break;
        }
        // Not configured or upstream returned no data — respond with a structured
        // "unsupported" envelope so the UI can present a helpful message.
        http_response_code(200);
        echo json_encode([
            'status'      => 'unsupported',
            'type'        => $type,
            'id'          => $id,
            'message'     => "Lookup untuk $type belum aktif di deployment ini. "
                . "Aktifkan SANGIA_API_KEY di config atau gunakan ORCID untuk sekarang.",
        ], JSON_UNESCAPED_UNICODE);
        break;

    default:
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => "type '$type' tidak dikenali"]);
}

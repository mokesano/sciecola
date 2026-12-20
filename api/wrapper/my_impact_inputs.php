<?php
declare(strict_types=1);

/**
 * @file api/wrapper/my_impact_inputs.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Isian Pilar Sosial & Ekonomi Sangia Wizdam Score milik peneliti yang login.
 *
 * GET  /api/my_impact_inputs.php            → isian saat ini + batas normalisasi
 * POST /api/my_impact_inputs.php  {social: {media_mentions: 3, ...}, economic: {...}, notes: {...}}
 *
 * ORCID diambil dari sesi (UserAuth::requireOrcid), tidak pernah dari parameter permintaan.
 * Setelah menyimpan, hitung ulang skor lewat /api/researcher_profile.php?refresh=true.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\UserAuth;
use Sciecola\Support\ImpactInputs;

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$orcid  = UserAuth::requireOrcid(); // 401/409 otomatis bila belum login / belum menautkan ORCID

try {
    if ($method === 'GET') {
        echo json_encode([
            'status'  => 'success',
            'orcid'   => $orcid,
            'inputs'  => ImpactInputs::forUser($orcid),
            'formula' => 'value = min(100, 100 * log10(1 + count) / log10(1 + cap))',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($method === 'POST') {
        $body = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($body)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Body JSON tidak valid.']);
            exit;
        }
        $result = ImpactInputs::save($orcid, $body);
        echo json_encode([
            'status'  => 'success',
            'message' => 'Data dampak sosial & ekonomi disimpan. Hitung ulang Sangia Wizdam Score untuk menerapkannya.',
            'result'  => $result,
            'inputs'  => ImpactInputs::forUser($orcid),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    http_response_code(405);
    echo json_encode(['status' => 'error', 'message' => 'Method not allowed']);
} catch (InvalidArgumentException $e) {
    http_response_code(422);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    error_log('[my_impact_inputs] ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Gagal menyimpan data dampak.'], JSON_UNESCAPED_UNICODE);
}

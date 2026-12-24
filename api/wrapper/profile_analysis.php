<?php
declare(strict_types=1);

/**
 * @file api/wrapper/profile_analysis.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Analisis latar ORCID untuk dialog analisis di halaman profil (/orcid/…).
 *
 *   GET  /api/profile_analysis.php?orcid=…                 status (+ denyut halaman terbuka)
 *   POST /api/profile_analysis.php { action:"step", orcid }        halaman mendorong ±20 detik
 *        bila tidak ada proses server yang sedang mengerjakan ORCID ini
 *   POST { action:"background", orcid }   lanjutkan di latar: server meneruskan setelah respons
 *   POST { action:"enqueue", orcid }      titipkan sisa analisis ke antrean crawl
 *   POST { action:"resume", orcid }       ambil kembali dari antrean (pending) untuk dianalisis sekarang
 * Logika: src/Sdg/ProfileAnalysis.php. Hanya ORCID yang sudah tercatat yang bisa dikerjakan;
 * endpoint ini tidak bisa dipakai untuk memulai analisis ORCID baru.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') { http_response_code(204); exit; }
if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Sdg\ProfileAnalysis;
use Sciecola\Support\Orcid;

const PAN_STEP_BUDGET = 20.0;

function pan_respond(array $data, int $code = 200): void
{
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$body = [];
if ($method === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    $body = is_array($body) ? $body : $_POST;
}
$action = (string) ($body['action'] ?? $_GET['action'] ?? 'status');
$orcid  = Orcid::normalize((string) ($body['orcid'] ?? $_GET['orcid'] ?? ''));
if ($orcid === null) {
    pan_respond(['status' => 'error', 'message' => 'ORCID tidak valid'], 400);
}
if ($action !== 'status' && $method !== 'POST') {
    pan_respond(['status' => 'error', 'message' => "Aksi '{$action}' harus memakai POST."], 405);
}
if ($denied = \Sciecola\Auth\ProfilePrivacy::denial($orcid)) {
    pan_respond(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], $denied[0]);
}

switch ($action) {
    case 'status':
        ProfileAnalysis::touch($orcid);
        pan_respond(['status' => 'success', 'analysis' => ProfileAnalysis::status($orcid)]);

    case 'step':
        ProfileAnalysis::touch($orcid);
        if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
        @set_time_limit(90);
        $worked = false;
        if (ProfileAnalysis::status($orcid)['state'] === 'running') {
            $worked = ProfileAnalysis::step($orcid, PAN_STEP_BUDGET);
        }
        pan_respond(['status' => 'success', 'worked' => $worked, 'analysis' => ProfileAnalysis::status($orcid)]);

    case 'background':
        $e = ProfileAnalysis::setMode($orcid, 'background');
        if ($e !== null) {
            ProfileAnalysis::continueAfterResponse($orcid);
        }
        pan_respond(['status' => 'success', 'analysis' => ProfileAnalysis::status($orcid)]);

    case 'enqueue':
        ProfileAnalysis::toQueue($orcid, 'profile_manual');
        pan_respond(['status' => 'success', 'analysis' => ProfileAnalysis::status($orcid)]);

    case 'resume':
        if (ProfileAnalysis::resumeFromQueue($orcid)) {
            ProfileAnalysis::continueAfterResponse($orcid);
        }
        pan_respond(['status' => 'success', 'analysis' => ProfileAnalysis::status($orcid)]);

    default:
        pan_respond(['status' => 'error', 'message' => "Aksi tidak dikenal: {$action}"], 400);
}

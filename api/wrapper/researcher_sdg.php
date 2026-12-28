<?php
declare(strict_types=1);

/**
 * @file api/wrapper/researcher_sdg.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Dasar satu SDG pada profil peneliti, untuk panel samping kartu SDG
 *        (frontend-src/src/components/researchers/SdgFocusDrawer.jsx).
 *
 * GET /api/researcher_sdg.php?orcid=0000-0002-3027-5254&sdg=14
 *   → { status, sdg, stats, components, years, pathways, keywords, coSdgs, works }  (src/Researcher/SdgFocus.php)
 * Karya yang dihitung sama dengan profil (ResearcherProfileService::storedWorks). Pengaturan privasi
 * pemilik profil berlaku: profil tertutup ditolak; judul, DOI, dan kutipan bukti dikosongkan bila
 * publikasinya disembunyikan.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, max-age=600');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\ProfilePrivacy;
use Sciecola\Database\Db;
use Sciecola\Researcher\SdgFocus;
use Sciecola\Sdg\ResearcherProfileService;

$out = static function (array $d, int $code = 200): void {
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
};

try {
    $pdo = Db::pdo();
    if (!$pdo) {
        $out(['status' => 'error', 'message' => 'unavailable'], 503);
    }
    $orcid = strtoupper(trim((string) ($_GET['orcid'] ?? '')));
    $sdg   = (int) ($_GET['sdg'] ?? 0);
    if (!preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/', $orcid) || $sdg < 1 || $sdg > 17) {
        $out(['status' => 'error', 'message' => 'invalid_request'], 400);
    }
    if ($denied = ProfilePrivacy::denial($orcid)) {
        $out(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], $denied[0]);
    }
    $prefs = ProfilePrivacy::prefs($orcid);
    $hide  = $prefs && !ProfilePrivacy::viewerIsPrivileged($orcid) && isset($prefs['privacy_show_publications']) && !(int) $prefs['privacy_show_publications'];

    $stored = ResearcherProfileService::storedWorks($orcid);
    $data = $stored === null ? null : SdgFocus::build($pdo, array_column($stored['works'], 'doi'), $sdg, $hide);
    if ($data === null) {
        $out(['status' => 'empty', 'sdg' => $sdg]);
    }
    $out(['status' => 'success', 'hidden' => $hide] + $data);
} catch (Throwable $e) {
    error_log('[researcher_sdg] ' . $e->getMessage());
    $out(['status' => 'error', 'message' => 'unavailable'], 500);
}

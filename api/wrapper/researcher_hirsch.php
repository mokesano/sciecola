<?php
declare(strict_types=1);

/**
 * @file api/wrapper/researcher_hirsch.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Konteks h-index & i10-index untuk panel samping kurva Hirsch
 *        (frontend-src/src/components/researchers/HirschDrawer.jsx).
 *
 * GET /api/researcher_hirsch.php?orcid=0000-0002-3027-5254
 * GET /api/researcher_hirsch.php?institution=<kode publik institusi>
 *   → { status: 'success', kind, name, stats, curve, fields, timeline }  (src/Researcher/HirschAnalysis.php)
 * Pengaturan privasi pemilik profil berlaku: profil tertutup ditolak, judul karya dikosongkan bila
 * publikasinya disembunyikan.
 * Analisis lengkap = fitur premium `hirsch_analysis` (Premium::canUse). Tanpa akses → { locked: true }
 * dengan ringkasan angka saja (h, i10, sitasi, dokumen pengutip, karya); kurva, arah waktu, bidang tidak dikirim.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, max-age=600');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\ProfilePrivacy;
use Sciecola\Auth\UserAuth;
use Sciecola\Premium\Premium;
use Sciecola\Database\Db;
use Sciecola\Researcher\HirschAnalysis;

$out = static function (array $d, int $code = 200): void {
    // Tanpa akses premium hanya ringkasan angka yang dikirim.
    if (($d['status'] ?? '') === 'success' && !empty($GLOBALS['hirschLocked'])) {
        $s = $d['stats'] ?? [];
        $d = ['status' => 'success', 'locked' => true, 'kind' => $d['kind'], 'id' => $d['id'], 'name' => $d['name'],
            'stats' => array_intersect_key($s, array_flip(['hIndex', 'i10', 'citations', 'citingDocuments', 'works', 'firstYear']))];
    }
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
};

try {
    $pdo = Db::pdo();
    if (!$pdo) {
        $out(['status' => 'error', 'message' => 'unavailable'], 503);
    }
    $GLOBALS['hirschLocked'] = !Premium::canUse($pdo, 'hirsch_analysis', UserAuth::current());
    if ($GLOBALS['hirschLocked']) {
        header('Cache-Control: private, no-store');
    }
    $orcid = strtoupper(trim((string) ($_GET['orcid'] ?? '')));
    $code  = trim((string) ($_GET['institution'] ?? ''));

    if ($orcid !== '') {
        if (!preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/', $orcid)) {
            $out(['status' => 'error', 'message' => 'invalid_orcid'], 400);
        }
        if ($denied = ProfilePrivacy::denial($orcid)) {
            $out(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], $denied[0]);
        }
        $prefs = ProfilePrivacy::prefs($orcid);
        $hide = $prefs && !ProfilePrivacy::viewerIsPrivileged($orcid) && isset($prefs['privacy_show_publications']) && !(int) $prefs['privacy_show_publications'];
        $st = $pdo->prepare('SELECT name FROM researchers WHERE orcid = ?');
        $st->execute([$orcid]);
        $name = $st->fetchColumn();
        $data = HirschAnalysis::forOrcid($pdo, $orcid, $hide);
        if ($data === null) {
            $out(['status' => 'empty', 'kind' => 'researcher', 'name' => $name ?: null]);
        }
        $out(['status' => 'success', 'kind' => 'researcher', 'id' => $orcid, 'name' => $name ?: null] + $data);
    }

    if ($code !== '') {
        $id = \Sciecola\Institution\PublicCode::resolve($pdo, $code);
        if ($id === null) {
            $out(['status' => 'error', 'message' => 'not_found'], 404);
        }
        $st = $pdo->prepare('SELECT name FROM institutions WHERE id = ?');
        $st->execute([$id]);
        $name = $st->fetchColumn();
        $data = HirschAnalysis::forInstitution($pdo, $id);
        if ($data === null) {
            $out(['status' => 'empty', 'kind' => 'institution', 'name' => $name ?: null]);
        }
        $out(['status' => 'success', 'kind' => 'institution', 'id' => $code, 'name' => $name ?: null] + $data);
    }

    $out(['status' => 'error', 'message' => 'missing_id'], 400);
} catch (Throwable $e) {
    error_log('[researcher_hirsch] ' . $e->getMessage());
    $out(['status' => 'error', 'message' => 'unavailable'], 500);
}

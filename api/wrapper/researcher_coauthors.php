<?php
declare(strict_types=1);

/**
 * @file api/wrapper/researcher_coauthors.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Semua rekan penulis seorang peneliti untuk panel samping "Rekan penulis" di profil
 *        (frontend-src/src/components/researchers/CoauthorDrawer.jsx).
 *
 * GET /api/researcher_coauthors.php?orcid=0000-0002-3027-5254&page=1&per_page=24&q=nama
 *   → { status, total, page, per_page, pages, works, items: [{ name, orcid, works, lastYear, sangiaId, institution }] }
 * GET /api/researcher_coauthors.php?orcid=…&view=network&limit=40
 *   → { status, view: 'network', total, works, name, nodes: [{ id, name, orcid, works, lastYear, sangiaId }], links: [{ source, target, works }] }
 *   (jejaring ego: node 0 = peneliti itu sendiri; ProfileInsight::coauthorNetwork)
 * Karya yang dihitung sama dengan profil (ResearcherProfileService::storedWorks), aturan sama dengan
 * ProfileInsight::coauthorList. Pengaturan privasi pemilik profil berlaku (kolaborasi disembunyikan → 403).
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
use Sciecola\Researcher\ProfileInsight;
use Sciecola\Researcher\SangiaId;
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
    if (!preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/', $orcid)) {
        $out(['status' => 'error', 'message' => 'invalid_orcid'], 400);
    }
    if ($denied = ProfilePrivacy::denial($orcid)) {
        $out(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], $denied[0]);
    }
    $prefs = ProfilePrivacy::prefs($orcid);
    if ($prefs && !ProfilePrivacy::viewerIsPrivileged($orcid) && isset($prefs['privacy_show_collaborations']) && !(int) $prefs['privacy_show_collaborations']) {
        $out(['status' => 'error', 'code' => 'hidden', 'message' => 'collaborations_hidden'], 403);
    }

    $stored = ResearcherProfileService::storedWorks($orcid);
    if ($stored === null) {
        $out(['status' => 'empty', 'total' => 0, 'items' => []]);
    }
    $selfNames = ProfileInsight::selfNames($pdo, $orcid, $stored['profile']);

    if (($_GET['view'] ?? '') === 'network') {
        $net = ProfileInsight::coauthorNetwork($orcid, $stored['works'], $selfNames, (int) ($_GET['limit'] ?? 40));
        try {
            $ids    = SangiaId::forOrcids($pdo, array_values(array_filter(array_column($net['nodes'], 'orcid'))));
            $byName = SangiaId::forNames($pdo, array_column(array_filter($net['nodes'], static fn ($c) => !$c['orcid']), 'name'));
            foreach ($net['nodes'] as &$c) {
                $c['sangiaId'] = $c['orcid'] ? ($ids[$c['orcid']] ?? null) : ($byName[$c['name']] ?? null);
            }
            unset($c);
        } catch (Throwable $e) {
            error_log('[researcher_coauthors] network ids: ' . $e->getMessage());
        }
        $out(['status' => 'success', 'view' => 'network', 'total' => $net['total'], 'works' => count($stored['works']),
            'name' => (string) ($stored['profile']['name'] ?? ''), 'nodes' => $net['nodes'], 'links' => $net['links']]);
    }

    $all = ProfileInsight::coauthorList($orcid, $stored['works'], $selfNames);

    $q = mb_strtolower(trim((string) ($_GET['q'] ?? '')));
    if ($q !== '') {
        $all = array_values(array_filter($all, static fn ($c) => str_contains(mb_strtolower($c['name']), $q) || ($c['orcid'] && str_contains($c['orcid'], strtoupper($q)))));
    }
    $per   = max(6, min(96, (int) ($_GET['per_page'] ?? 24)));
    $total = count($all);
    $pages = max(1, (int) ceil($total / $per));
    $page  = max(1, min($pages, (int) ($_GET['page'] ?? 1)));
    $items = array_slice($all, ($page - 1) * $per, $per);

    // sangiaid & institusi hanya untuk halaman yang ditampilkan
    try {
        $orcids = array_values(array_filter(array_column($items, 'orcid')));
        $ids    = SangiaId::forOrcids($pdo, $orcids);
        $byName = SangiaId::forNames($pdo, array_column(array_filter($items, static fn ($c) => !$c['orcid']), 'name'));
        $inst   = [];
        if ($orcids) {
            $st = $pdo->prepare('SELECT r.orcid, i.name, i.public_code FROM researchers r JOIN institutions i ON i.id = r.institution_id WHERE r.orcid IN ('
                . implode(',', array_fill(0, count($orcids), '?')) . ')');
            $st->execute($orcids);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $inst[strtoupper((string) $r['orcid'])] = ['name' => (string) $r['name'], 'code' => $r['public_code'] ?: null];
            }
        }
        foreach ($items as &$c) {
            $c['sangiaId']    = $c['orcid'] ? ($ids[$c['orcid']] ?? null) : ($byName[$c['name']] ?? null);
            $c['institution'] = $c['orcid'] ? ($inst[$c['orcid']] ?? null) : null;
        }
        unset($c);
    } catch (Throwable $e) {
        error_log('[researcher_coauthors] ids: ' . $e->getMessage());
    }

    $out(['status' => 'success', 'total' => $total, 'page' => $page, 'per_page' => $per, 'pages' => $pages,
        'works' => count($stored['works']), 'items' => $items]);
} catch (Throwable $e) {
    error_log('[researcher_coauthors] ' . $e->getMessage());
    $out(['status' => 'error', 'message' => 'unavailable'], 500);
}

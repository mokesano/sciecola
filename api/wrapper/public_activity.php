<?php
declare(strict_types=1);

/**
 * @file api/wrapper/public_activity.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Aktivitas publik terbaru para pengguna (untuk beranda "/").
 *
 * Berbeda dari /feeds (kiriman komunitas): di sini dikumpulkan jejak kegiatan
 * pengguna yang memang sudah bersifat publik —
 *   join        akun baru yang aktif
 *   publication karya baru yang tercatat untuk ORCID pengguna terdaftar
 *   collection  koleksi publik yang dibuat/diperbarui
 *   project     proyek riset ber-visibility 'public'
 *   opportunity peluang inovasi yang terbuka & lolos kurasi
 * Profil privat (dan 'registered' bagi tamu) dikecualikan lewat ProfilePrivacy.
 *
 * GET /api/public_activity.php?limit=30&type=all|join|publication|collection|project|opportunity
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\ProfilePrivacy;
use Sciecola\Database\Db;
use Sciecola\Marketplace\OpportunityCuration;
use Sciecola\Researcher\SangiaId;

const PA_TYPES = ['join', 'publication', 'collection', 'project', 'opportunity'];

function pa_respond(array $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/** Jalankan kueri; sumber yang tabelnya belum ada cukup dilewati. */
function pa_rows(PDO $pdo, string $sql, array $args = []): array
{
    try {
        $st = $pdo->prepare($sql);
        $st->execute($args);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    } catch (\Throwable $e) {
        error_log('[public_activity] ' . $e->getMessage());
        return [];
    }
}

$limit = max(1, min(60, (int) ($_GET['limit'] ?? 30)));
$type  = (string) ($_GET['type'] ?? 'all');
if ($type !== 'all' && !in_array($type, PA_TYPES, true)) {
    $type = 'all';
}

$pdo = Db::pdo();
if (!$pdo) {
    pa_respond(['status' => 'error', 'message' => 'Database tidak tersedia'], 503);
}

$hidden         = ProfilePrivacy::privateOrcids($pdo);
$hiddenAccounts = ProfilePrivacy::privateAccountIds($pdo);
$want = static fn (string $t): bool => $type === 'all' || $type === $t;
$per  = $limit; // tiap sumber diambil sebanyak $limit lalu digabung & dipotong

// Peta ORCID/akun → Sangia ID untuk tautan profil.
$sangiaByOrcid = [];
$sangiaByUser  = [];
foreach (pa_rows($pdo, 'SELECT sangia_id, orcid, user_id FROM ' . SangiaId::TABLE) as $r) {
    if (!empty($r['orcid'])) {
        $sangiaByOrcid[strtoupper((string) $r['orcid'])] = (string) $r['sangia_id'];
    } elseif (!empty($r['user_id'])) {
        $sangiaByUser[(int) $r['user_id']] = (string) $r['sangia_id'];
    }
}

/** @return array{name:string,orcid:?string,sangiaId:?string,href:?string}|null  null = profil tersembunyi */
$actor = static function (?string $orcid, ?string $name, ?int $userId = null) use ($hidden, $hiddenAccounts, $sangiaByOrcid, $sangiaByUser): ?array {
    $orcid = $orcid ? strtoupper(trim($orcid)) : null;
    if ($orcid && isset($hidden[$orcid])) {
        return null;
    }
    if (!$orcid && $userId && isset($hiddenAccounts[$userId])) {
        return null;
    }
    $sid  = $orcid ? ($sangiaByOrcid[$orcid] ?? null) : ($userId ? ($sangiaByUser[$userId] ?? null) : null);
    $name = trim((string) $name);
    if ($name === '' || ($orcid && strtoupper($name) === $orcid)) {
        $name = '';
    }
    return [
        'name'     => $name,
        'orcid'    => $orcid,
        'sangiaId' => $sid,
        'href'     => $sid ? '/sangiaid/' . $sid : ($orcid ? '/orcid/' . $orcid : null),
    ];
};

$items = [];
$push = static function (string $t, ?string $at, ?array $who, array $object) use (&$items): void {
    if ($who === null || !$at) {
        return;
    }
    $items[] = ['type' => $t, 'at' => $at, 'actor' => $who, 'object' => $object];
};

// Nama pengguna terdaftar per ORCID (untuk publikasi yang hanya punya nama penulis).
$accountNames = [];
foreach (pa_rows($pdo, "SELECT orcid, name FROM user_accounts WHERE orcid IS NOT NULL AND orcid <> '' AND is_active = 1") as $r) {
    $accountNames[strtoupper((string) $r['orcid'])] = (string) $r['name'];
}

if ($want('join')) {
    foreach (pa_rows($pdo, "SELECT id, orcid, name, created_at FROM user_accounts WHERE is_active = 1 ORDER BY created_at DESC LIMIT $per") as $r) {
        $push('join', $r['created_at'], $actor($r['orcid'] ?: null, $r['name'], (int) $r['id']), []);
    }
}

if ($want('publication') && $accountNames) {
    $rows = pa_rows($pdo,
        "SELECT p.doi, p.title, p.publication_year, p.created_at, pa.orcid, pa.name
         FROM publications p
         JOIN publication_authors pa ON pa.doi = p.doi
         JOIN user_accounts ua ON ua.orcid = pa.orcid AND ua.is_active = 1
         ORDER BY p.created_at DESC LIMIT " . ($per * 3));
    // Karya hasil crawl sering masuk sekaligus; dikelompokkan per pengguna per hari
    // agar satu penulis tidak memenuhi aliran.
    $seen = [];
    $groups = [];
    foreach ($rows as $r) {
        if (isset($seen[$r['doi']])) {
            continue;
        }
        $o   = strtoupper((string) $r['orcid']);
        $who = $actor($o, $accountNames[$o] ?? $r['name']);
        if ($who === null) {
            continue;
        }
        $seen[$r['doi']] = true;
        $key = $o . '|' . substr((string) $r['created_at'], 0, 10);
        if (!isset($groups[$key])) {
            if (count($groups) >= $per) {
                continue;
            }
            $groups[$key] = ['at' => $r['created_at'], 'who' => $who, 'object' => [
                'title' => (string) ($r['title'] ?: $r['doi']),
                'href'  => '/doi/' . $r['doi'],
                'meta'  => $r['publication_year'] ? (string) $r['publication_year'] : null,
                'count' => 0,
            ]];
        }
        $groups[$key]['object']['count']++;
    }
    foreach ($groups as $g) {
        $push('publication', $g['at'], $g['who'], $g['object']);
    }
}

if ($want('collection')) {
    $rows = pa_rows($pdo,
        "SELECT c.name AS cname, c.item_count, c.created_at, c.updated_at, c.orcid, ua.name
         FROM user_collections c LEFT JOIN user_accounts ua ON ua.orcid = c.orcid
         WHERE c.privacy = 'public'
         ORDER BY COALESCE(c.updated_at, c.created_at) DESC LIMIT $per");
    foreach ($rows as $r) {
        $updated = $r['updated_at'] && $r['created_at'] && $r['updated_at'] > $r['created_at'];
        $push('collection', $r['updated_at'] ?: $r['created_at'], $actor($r['orcid'], $r['name']), [
            'title'   => (string) $r['cname'],
            'href'    => null,
            'meta'    => (int) $r['item_count'],
            'updated' => $updated,
        ]);
    }
}

if ($want('project')) {
    $rows = pa_rows($pdo,
        "SELECT p.title, p.sdg_focus, p.created_at, p.lead_orcid, ua.name
         FROM research_projects p LEFT JOIN user_accounts ua ON ua.orcid = p.lead_orcid
         WHERE p.visibility = 'public'
         ORDER BY p.created_at DESC LIMIT $per");
    foreach ($rows as $r) {
        $sdgs = array_values(array_filter(array_map('intval', preg_split('/[^0-9]+/', (string) $r['sdg_focus']) ?: []), static fn ($n) => $n >= 1 && $n <= 17));
        $push('project', $r['created_at'], $actor($r['lead_orcid'], $r['name']), [
            'title' => (string) $r['title'],
            'href'  => '/projects',
            'sdgs'  => array_slice(array_unique($sdgs), 0, 4),
        ]);
    }
}

if ($want('opportunity')) {
    $st = implode(',', array_map(static fn ($s) => $pdo->quote($s), OpportunityCuration::PUBLIC_STATUSES));
    $rows = pa_rows($pdo,
        "SELECT o.title, o.created_at, o.posted_by_orcid, o.deadline, ua.name
         FROM innovation_opportunities o LEFT JOIN user_accounts ua ON ua.orcid = o.posted_by_orcid
         WHERE o.status = 'open' AND o.curation_status IN ($st)
         ORDER BY o.created_at DESC LIMIT $per");
    foreach ($rows as $r) {
        $push('opportunity', $r['created_at'], $actor($r['posted_by_orcid'], $r['name']), [
            'title' => (string) $r['title'],
            'href'  => '/innovation-marketplace',
            'meta'  => $r['deadline'] ?: null,
        ]);
    }
}

usort($items, static fn ($a, $b) => strcmp((string) $b['at'], (string) $a['at']));
$items = array_slice($items, 0, $limit);

pa_respond(['status' => 'success', 'type' => $type, 'items' => $items]);

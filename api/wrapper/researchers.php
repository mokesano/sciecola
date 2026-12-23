<?php
declare(strict_types=1);

/**
 * @file api/wrapper/researchers.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Direktori peneliti (/researchers).
 * 
 * Endpoint:
 * GET /api/researchers.php?page=1&limit=24&sort=hindex|citations|publications|recent|name
 *                         &search=&country=&sdg=&kind=orcid|account&active=1
 * GET /api/researchers.php?facets=1   ringkasan untuk hero (konstelasi, negara, SDG, sebaran h-index)
 *
 * Setiap peneliti punya sangiaid (src/Researcher/SangiaId.php, angka acak unik 8–11 digit):
 *  - peneliti ber-ORCID (tabel researchers)  → profil di /orcid/{orcid}
 *  - akun terdaftar tanpa ORCID              → profil di /sangiaid/{sangiaid}
 * Metrik dihitung langsung dari publikasi tercatat (src/Researcher/Metrics.php); kolom
 * researchers.h_index/citation_count tidak dipakai. Tidak ada lagi data contoh bila query gagal.
 * Profil yang dibuat privat oleh pemiliknya tidak ditampilkan (ber-ORCID: user_preferences,
 * tanpa ORCID: account_preferences — pengaturannya sama). Email tidak pernah dikirim.
 * `verified` = ORCID tertaut ke akun Sciecola aktif dan dikonfirmasi lewat login ORCID
 * (SangiaId::linkedOrcids); tautan manual, peneliti tanpa akun, dan akun tanpa ORCID tidak.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Researcher\Metrics;
use Sciecola\Researcher\SangiaId;

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
        http_response_code(405);
        echo json_encode(['status' => 'error', 'message' => 'Method not allowed']);
        exit;
    }
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }
    SangiaId::ensure($pdo);
    \Sciecola\Institution\PublicCode::ensure($pdo); // kolom institutions.public_code dipakai di direktori

    $pool = researcherPool($pdo);
    echo json_encode(!empty($_GET['facets']) ? researcherFacets($pdo, $pool) : researcherPage($pool), JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[researchers] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Data peneliti gagal dimuat']);
}

/**
 * Semua peneliti yang boleh tampil (sebelum filter halaman).
 *
 * @return list<array<string,mixed>>
 */
function researcherPool(PDO $pdo): array
{
    $metrics = Metrics::all($pdo);
    $hidden  = \Sciecola\Auth\ProfilePrivacy::privateOrcids($pdo);
    $hiddenAccounts = \Sciecola\Auth\ProfilePrivacy::privateAccountIds($pdo);
    $linked  = SangiaId::linkedOrcids($pdo);
    $items   = [];

    $rows = $pdo->query(
        'SELECT r.orcid, r.name, r.country, i.name AS inst_name, i.public_code AS inst_code, i.country AS inst_country, s.sangia_id
         FROM researchers r
         LEFT JOIN institutions i ON i.id = r.institution_id
         LEFT JOIN ' . SangiaId::TABLE . ' s ON s.orcid = r.orcid'
    )->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as $r) {
        $orcid = strtoupper((string) $r['orcid']);
        if (isset($hidden[$orcid]) || empty($r['sangia_id'])) {
            continue;
        }
        $name = trim((string) $r['name']);
        $m = $metrics[$orcid] ?? null;
        $items[] = researcherItem([
            'id'          => (string) $r['sangia_id'],
            'orcid'       => $orcid,
            'kind'        => 'orcid',
            'verified'    => isset($linked[$orcid]),
            // CacheMigrator menulis ORCID sebagai nama sementara bila nama belum diketahui
            'name'        => ($name === '' || strtoupper($name) === $orcid) ? null : $name,
            'institution' => $r['inst_name'] ? ['name' => (string) $r['inst_name'], 'code' => $r['inst_code'] ? (string) $r['inst_code'] : null] : null,
            'country'     => ($r['country'] ?: $r['inst_country']) ?: null,
            'memberSince' => null,
        ], $m);
    }

    // Akun terverifikasi yang belum menautkan ORCID.
    try {
        $rows = $pdo->query(
            "SELECT ua.id, ua.name, ua.created_at, s.sangia_id
             FROM user_accounts ua
             JOIN " . SangiaId::TABLE . " s ON s.user_id = ua.id AND s.orcid IS NULL
             WHERE (ua.orcid IS NULL OR ua.orcid = '') AND ua.is_active = 1 AND ua.email_verified = 1"
        )->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as $r) {
            $name = trim((string) $r['name']);
            if ($name === '' || isset($hiddenAccounts[(int) $r['id']])) {
                continue;
            }
            $items[] = researcherItem([
                'id'          => (string) $r['sangia_id'],
                'orcid'       => null,
                'kind'        => 'account',
                'verified'    => false,
                'name'        => $name,
                'institution' => null,
                'country'     => null,
                'memberSince' => $r['created_at'] ? substr((string) $r['created_at'], 0, 7) : null,
            ], null);
        }
    } catch (Throwable) {
        // tabel user_accounts belum ada
    }
    return $items;
}

function researcherItem(array $base, ?array $m): array
{
    $sdgs = [];
    foreach (array_slice($m['sdg'] ?? [], 0, 4, true) as $n => $c) {
        $sdgs[] = ['sdg' => (int) $n, 'articles' => (int) $c];
    }
    $pubs = (int) ($m['pubs'] ?? 0);
    return $base + [
        'publications' => $pubs,
        'citations'    => (int) ($m['cites'] ?? 0),
        'hIndex'       => (int) ($m['h'] ?? 0),
        'i10'          => (int) ($m['i10'] ?? 0),
        'cpp'          => $pubs > 0 ? round(($m['cites'] ?? 0) / $pubs, 2) : null,
        'firstYear'    => $m['first'] ?? null,
        'lastYear'     => $m['last'] ?? null,
        'withSdg'      => (int) ($m['withSdg'] ?? 0),
        'sdgCount'     => count($m['sdg'] ?? []),
        'sdgs'         => $sdgs,
        '_sdgSet'      => array_map('intval', array_keys($m['sdg'] ?? [])),
    ];
}

function publicItem(array $x): array
{
    unset($x['_sdgSet']);
    return $x;
}

function researcherPage(array $pool): array
{
    $page   = max(1, (int) ($_GET['page'] ?? 1));
    $limit  = min(100, max(1, (int) ($_GET['limit'] ?? 24)));
    $sort   = (string) ($_GET['sort'] ?? 'hindex');
    $sort   = in_array($sort, ['hindex', 'citations', 'publications', 'recent', 'name'], true) ? $sort : 'hindex';
    $search = mb_strtolower(trim((string) ($_GET['search'] ?? '')));
    $country = trim((string) ($_GET['country'] ?? ''));
    $sdg    = (int) ($_GET['sdg'] ?? 0);
    $kind   = (string) ($_GET['kind'] ?? '');
    $active = !empty($_GET['active']);
    $activeFrom = (int) date('Y') - 2;

    $rows = array_values(array_filter($pool, static function (array $x) use ($search, $country, $sdg, $kind, $active, $activeFrom): bool {
        if ($search !== '') {
            $hay = mb_strtolower(implode(' ', [$x['name'] ?? '', $x['institution']['name'] ?? '', $x['orcid'] ?? '', $x['id']]));
            if (!str_contains($hay, $search)) return false;
        }
        if ($country !== '' && strcasecmp((string) $x['country'], $country) !== 0) return false;
        if ($sdg >= 1 && $sdg <= 17 && !in_array($sdg, $x['_sdgSet'], true)) return false;
        if (($kind === 'orcid' || $kind === 'account') && $x['kind'] !== $kind) return false;
        if ($active && (int) $x['lastYear'] < $activeFrom) return false;
        return true;
    }));

    $byName = static fn (array $a, array $b): int => strcasecmp((string) ($a['name'] ?? $a['orcid'] ?? ''), (string) ($b['name'] ?? $b['orcid'] ?? ''));
    usort($rows, match ($sort) {
        'citations'    => static fn ($a, $b) => [$b['citations'], $b['hIndex']] <=> [$a['citations'], $a['hIndex']] ?: $byName($a, $b),
        'publications' => static fn ($a, $b) => [$b['publications'], $b['citations']] <=> [$a['publications'], $a['citations']] ?: $byName($a, $b),
        'recent'       => static fn ($a, $b) => [(int) $b['lastYear'], $b['publications']] <=> [(int) $a['lastYear'], $a['publications']] ?: $byName($a, $b),
        'name'         => static fn ($a, $b) => (($a['name'] === null) <=> ($b['name'] === null)) ?: $byName($a, $b),
        default        => static fn ($a, $b) => [$b['hIndex'], $b['citations']] <=> [$a['hIndex'], $a['citations']] ?: $byName($a, $b),
    });

    $total = count($rows);
    return [
        'status'      => 'success',
        'page'        => $page,
        'limit'       => $limit,
        'total'       => $total,
        'total_pages' => max(1, (int) ceil($total / $limit)),
        'researchers' => array_map('publicItem', array_slice($rows, ($page - 1) * $limit, $limit)),
    ];
}

function researcherFacets(PDO $pdo, array $pool): array
{
    $activeFrom = (int) date('Y') - 2;
    $countries = [];
    $sdgs = [];
    $buckets = ['0' => 0, '1-4' => 0, '5-9' => 0, '10-19' => 0, '20+' => 0];
    $withPubs = [];
    $orcidN = 0;
    $active = 0;
    foreach ($pool as $x) {
        if ($x['kind'] === 'orcid') $orcidN++;
        if ($x['country']) $countries[$x['country']] = ($countries[$x['country']] ?? 0) + 1;
        foreach ($x['_sdgSet'] as $n) $sdgs[$n] = ($sdgs[$n] ?? 0) + 1;
        $h = $x['hIndex'];
        $buckets[$h === 0 ? '0' : ($h < 5 ? '1-4' : ($h < 10 ? '5-9' : ($h < 20 ? '10-19' : '20+')))]++;
        if ($x['publications'] > 0) $withPubs[] = $x;
        if ((int) $x['lastYear'] >= $activeFrom) $active++;
    }
    arsort($countries);
    arsort($sdgs);

    usort($withPubs, static fn ($a, $b) => [$b['hIndex'], $b['citations']] <=> [$a['hIndex'], $a['citations']]);
    $median = static function (array $v): ?float {
        if ($v === []) return null;
        sort($v);
        $n = count($v);
        return $n % 2 ? (float) $v[intdiv($n, 2)] : ($v[$n / 2 - 1] + $v[$n / 2]) / 2;
    };

    $pubs = 0;
    $cites = 0;
    try {
        $pubs = (int) $pdo->query('SELECT COUNT(DISTINCT doi) FROM publication_authors WHERE orcid IS NOT NULL')->fetchColumn();
        $cites = (int) $pdo->query('SELECT COALESCE(SUM(citation_count), 0) FROM publications WHERE doi IN (SELECT doi FROM publication_authors WHERE orcid IS NOT NULL)')->fetchColumn();
    } catch (Throwable) {
    }

    return [
        'status'       => 'success',
        'researchers'  => count($pool),
        'withOrcid'    => $orcidN,
        'verified'     => count(array_filter($pool, static fn ($x) => $x['verified'])),
        'accounts'     => count($pool) - $orcidN,
        'withPubs'     => count($withPubs),
        'active'       => $active,
        'activeFrom'   => $activeFrom,
        'publications' => $pubs,
        'citations'    => $cites,
        'medianH'      => $median(array_column($withPubs, 'hIndex')),
        'medianCites'  => $median(array_column($withPubs, 'citations')),
        'countries'    => array_map(static fn ($c, $n) => ['country' => (string) $c, 'researchers' => $n], array_keys($countries), array_values($countries)),
        'sdgs'         => array_map(static fn ($s, $n) => ['sdg' => (int) $s, 'researchers' => $n], array_keys($sdgs), array_values($sdgs)),
        'hBuckets'     => array_map(static fn ($k, $n) => ['range' => (string) $k, 'researchers' => $n], array_keys($buckets), array_values($buckets)),
        'top'          => array_map(static fn ($x) => [
            'id' => $x['id'], 'orcid' => $x['orcid'], 'name' => $x['name'], 'country' => $x['country'], 'verified' => $x['verified'],
            'publications' => $x['publications'], 'citations' => $x['citations'], 'hIndex' => $x['hIndex'],
            'sdg' => $x['sdgs'][0]['sdg'] ?? null,
        ], array_slice($withPubs, 0, 400)),
    ];
}

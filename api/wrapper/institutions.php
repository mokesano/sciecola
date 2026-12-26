<?php
declare(strict_types=1);

/**
 * @file api/wrapper/institutions.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Institutions List API.
 * 
 * Endpoint:
 * GET /api/institutions.php?country=&type=&search=&sort=publications|citations|researchers|name&page=1&limit=25
 * GET /api/institutions.php?facets=1   ringkasan untuk hero /institutions (negara, institusi teratas)
 *
 * id setiap institusi di respons = kode publik 11 digit (src/Institution/PublicCode.php), bukan id
 * angka urut. Angka peneliti/publikasi/sitasi/SDG dihitung langsung dari data Sciecola:
 *   researchers.institution_id → publication_authors (ORCID) → publications → work_sdgs
 * (tabel institution_stats tidak pernah diisi untuk institusi hasil migrasi, sehingga dulu semua 0).
 * Tidak ada lagi data contoh (MIT/Oxford/Tokyo) bila query gagal.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Institution\Canonical;
use Sciecola\Institution\PublicCode;

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        http_response_code(405);
        echo json_encode(['status' => 'error', 'message' => 'Method not allowed']);
        exit;
    }
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }
    PublicCode::ensure($pdo);

    echo json_encode(!empty($_GET['facets']) ? institutionFacets($pdo) : getInstitutions($pdo), JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[institutions] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Data institusi gagal dimuat']);
}

/** Subquery: jumlah peneliti per institusi. */
function researcherAgg(PDO $pdo): string {
    // semua afiliasi peneliti (utama + artikel terbaru): peneliti berafiliasi ganda terhitung di keduanya
    return 'SELECT m.institution_id, COUNT(DISTINCT m.orcid) AS researchers FROM (' . Canonical::membersSql($pdo) . ') m GROUP BY m.institution_id';
}

/** Subquery: publikasi unik, sitasi, tahun terakhir per institusi (lewat ORCID peneliti berafiliasi). */
function publicationAgg(PDO $pdo): string {
    return 'SELECT x.institution_id, COUNT(*) AS publications, COALESCE(SUM(x.citation_count), 0) AS citations, MAX(x.publication_year) AS last_year
            FROM (SELECT DISTINCT m.institution_id, p.doi, p.citation_count, p.publication_year
                  FROM (' . Canonical::membersSql($pdo) . ') m
                  JOIN publication_authors pa ON pa.orcid = m.orcid
                  JOIN publications p ON p.doi = pa.doi) x
            GROUP BY x.institution_id';
}

/** SDG per institusi untuk sekumpulan id: [id => ['top' => [[sdg, n], …], 'count' => k]]. */
function sdgByInstitution(PDO $pdo, array $ids): array {
    if (!$ids) return [];
    $place = implode(',', array_fill(0, count($ids), '?'));
    $st = $pdo->prepare(
        "SELECT y.institution_id, y.sdg_number, COUNT(*) AS n
         FROM (SELECT DISTINCT m.institution_id, ws.doi, ws.sdg_number
               FROM (" . Canonical::membersSql($pdo) . ") m
               JOIN publication_authors pa ON pa.orcid = m.orcid
               JOIN work_sdgs ws ON ws.doi = pa.doi
               WHERE m.institution_id IN ($place)) y
         GROUP BY y.institution_id, y.sdg_number"
    );
    $st->execute(array_values($ids));
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[(int) $r['institution_id']][] = ['sdg' => (int) $r['sdg_number'], 'articles' => (int) $r['n']];
    }
    foreach ($out as &$list) {
        usort($list, fn ($a, $b) => $b['articles'] <=> $a['articles'] ?: $a['sdg'] <=> $b['sdg']);
    }
    return $out;
}

function nz($v): ?int {
    return $v === null || $v === '' || (int) $v === 0 ? null : (int) $v;
}

function getInstitutions(PDO $pdo): array {
    $country = trim((string) ($_GET['country'] ?? ''));
    $type    = trim((string) ($_GET['type'] ?? ''));
    $search  = trim((string) ($_GET['search'] ?? ''));
    $sort    = (string) ($_GET['sort'] ?? 'publications');
    $page    = max(1, (int) ($_GET['page'] ?? 1));
    $limit   = min(200, max(1, (int) ($_GET['limit'] ?? 25)));
    $offset  = ($page - 1) * $limit;

    $where = [Canonical::activeSql($pdo, 'i')]; // duplikat yang sudah digabung (ROR sama) tidak tampil
    $params = [];
    if ($country !== '') { $where[] = 'i.country = ?'; $params[] = $country; }
    if ($type !== '')    { $where[] = 'i.type = ?';    $params[] = $type; }
    if ($search !== '') {
        $like = '%' . addcslashes($search, '%_\\') . '%';
        // juga nama lain institusi (ROR: nama bahasa lain, alias, akronim; nama yang digabung)
        $alias = Canonical::aliasSearchSql($pdo, 'i.id');
        $where[] = '(i.name LIKE ? OR i.acronym LIKE ? OR i.city LIKE ?' . ($alias !== '' ? ' OR ' . $alias : '') . ')';
        array_push($params, $like, $like, $like);
        if ($alias !== '') {
            $params[] = $like;
        }
    }
    $whereClause = $where ? 'WHERE ' . implode(' AND ', $where) : '';

    $orderBy = match ($sort) {
        'citations'   => 'COALESCE(pa.citations, 0) DESC',
        'researchers' => 'COALESCE(ra.researchers, 0) DESC',
        'name'        => 'i.name ASC',
        default       => 'COALESCE(pa.publications, 0) DESC',
    } . ', i.id ASC';

    $countStmt = $pdo->prepare("SELECT COUNT(*) FROM institutions i $whereClause");
    $countStmt->execute($params);
    $total = (int) $countStmt->fetchColumn();

    $stmt = $pdo->prepare(
        "SELECT i.*, ra.researchers, pa.publications, pa.citations, pa.last_year
         FROM institutions i
         LEFT JOIN (" . researcherAgg($pdo) . ") ra ON ra.institution_id = i.id
         LEFT JOIN (" . publicationAgg($pdo) . ") pa ON pa.institution_id = i.id
         $whereClause
         ORDER BY $orderBy
         LIMIT " . (int) $limit . ' OFFSET ' . (int) $offset
    );
    $stmt->execute($params);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $sdg = sdgByInstitution($pdo, array_map(fn ($r) => (int) $r['id'], $rows));

    $items = array_map(function ($r) use ($sdg) {
        $pubs = (int) ($r['publications'] ?? 0);
        $cites = (int) ($r['citations'] ?? 0);
        $list = $sdg[(int) $r['id']] ?? [];
        return [
            'id'           => $r[PublicCode::COLUMN],
            'name'         => $r['name'],
            'acronym'      => $r['acronym'] ?: null,
            'country'      => $r['country'] ?: null,
            'city'         => $r['city'] ?: null,
            'type'         => ($r['type'] ?? null) ?: null,
            'website'      => $r['website_url'] ?: null,
            'logo'         => ($r['logo_url'] ?? null) ?: null,
            'established'  => nz($r['established_year'] ?? null),
            'researchers'  => (int) ($r['researchers'] ?? 0),
            'publications' => $pubs,
            'citations'    => $cites,
            'cpp'          => $pubs > 0 ? round($cites / $pubs, 2) : null,
            'lastYear'     => nz($r['last_year'] ?? null),
            'sdgCount'     => count($list),
            'sdgs'         => array_slice($list, 0, 4),
        ];
    }, $rows);

    return [
        'status'       => 'success',
        'institutions' => $items,
        'total'        => $total,
        'page'         => $page,
        'limit'        => $limit,
        'total_pages'  => max(1, (int) ceil($total / $limit)),
        'timestamp'    => date('c'),
    ];
}

/** Ringkasan untuk hero dan saringan: total, negara, jenis, dan institusi teratas. */
function institutionFacets(PDO $pdo): array {
    $one = fn (string $sql) => (int) $pdo->query($sql)->fetchColumn();

    $top = $pdo->query(
        'SELECT i.' . PublicCode::COLUMN . ' AS code, i.name, i.acronym, i.country, ra.researchers, pa.publications, pa.citations
         FROM institutions i
         LEFT JOIN (' . researcherAgg($pdo) . ') ra ON ra.institution_id = i.id
         LEFT JOIN (' . publicationAgg($pdo) . ') pa ON pa.institution_id = i.id
         WHERE COALESCE(pa.publications, 0) > 0 OR COALESCE(ra.researchers, 0) > 0
         ORDER BY COALESCE(pa.publications, 0) DESC, COALESCE(ra.researchers, 0) DESC, i.id
         LIMIT 80'
    )->fetchAll(PDO::FETCH_ASSOC);

    $countries = $pdo->query(
        'SELECT i.country, COUNT(*) AS institutions, COALESCE(SUM(ra.researchers), 0) AS researchers
         FROM institutions i
         LEFT JOIN (' . researcherAgg($pdo) . ') ra ON ra.institution_id = i.id
         WHERE i.country IS NOT NULL AND i.country <> \'\' AND ' . Canonical::activeSql($pdo, 'i') . '
         GROUP BY i.country
         ORDER BY institutions DESC, i.country'
    )->fetchAll(PDO::FETCH_ASSOC);

    // Publikasi per negara dihitung unik (satu DOI dengan penulis dari dua institusi di negara
    // yang sama dihitung sekali), bukan dijumlah dari angka per institusi.
    $pubByCountry = [];
    foreach ($pdo->query(
        "SELECT i.country, COUNT(DISTINCT pa.doi) AS n
         FROM institutions i
         JOIN (" . Canonical::membersSql($pdo) . ") m ON m.institution_id = i.id
         JOIN publication_authors pa ON pa.orcid = m.orcid
         WHERE i.country IS NOT NULL AND i.country <> ''
         GROUP BY i.country"
    )->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $pubByCountry[$r['country']] = (int) $r['n'];
    }

    $types = [];
    try {
        $types = array_map(fn ($r) => ['type' => $r['type'], 'institutions' => (int) $r['n']],
            $pdo->query("SELECT type, COUNT(*) AS n FROM institutions WHERE type IS NOT NULL AND type <> '' AND " . Canonical::activeSql($pdo, '') . " GROUP BY type ORDER BY n DESC")->fetchAll(PDO::FETCH_ASSOC));
    } catch (Throwable) {
        // kolom type berasal dari schema_extended_infrastructure.sql; bisa belum ada
    }

    return [
        'status'       => 'success',
        'institutions' => $one('SELECT COUNT(*) FROM institutions WHERE ' . Canonical::activeSql($pdo, '')),
        'active'       => $one('SELECT COUNT(DISTINCT m.institution_id) FROM (' . Canonical::membersSql($pdo) . ') m JOIN publication_authors pa ON pa.orcid = m.orcid'),
        'researchers'  => $one('SELECT COUNT(DISTINCT m.orcid) FROM (' . Canonical::membersSql($pdo) . ') m'),
        'publications' => $one('SELECT COUNT(DISTINCT pa.doi) FROM (' . Canonical::membersSql($pdo) . ') m JOIN publication_authors pa ON pa.orcid = m.orcid'),
        'countries'    => array_map(fn ($r) => [
            'country' => $r['country'], 'institutions' => (int) $r['institutions'],
            'researchers' => (int) $r['researchers'], 'publications' => $pubByCountry[$r['country']] ?? 0,
        ], $countries),
        'types'        => $types,
        'top'          => array_map(fn ($r) => [
            'id' => $r['code'], 'name' => $r['name'], 'acronym' => $r['acronym'] ?: null, 'country' => $r['country'] ?: null,
            'researchers' => (int) ($r['researchers'] ?? 0), 'publications' => (int) ($r['publications'] ?? 0), 'citations' => (int) ($r['citations'] ?? 0),
        ], $top),
        'timestamp'    => date('c'),
    ];
}

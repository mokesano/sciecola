<?php
declare(strict_types=1);

/**
 * @file api/wrapper/articles.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Articles List API - Provides a list of articles with filtering and sorting options.
 * 
 * Endpoint:
 * GET /api/articles.php?page=1&limit=25&sort=recent|citations|title&search=...&sdg=3&year=2025
 *     search mencocokkan judul, DOI, dan nama penulis.
 * GET /api/articles.php?facets=1
 *     ringkasan katalog untuk hero /articles: total artikel, artikel ber-SDG, sitasi, jurnal,
 *     jumlah per tahun, per SDG, dan matriks SDG × tahun.
 * Reads from: publications, publication_authors, journals, work_sdgs
 *
 * Tidak ada lagi field views/downloads (selalu 0) dan tidak ada data contoh: bila database
 * tidak bisa dipakai, respons berisi status error.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    // Muat autoloader Sciecola\ sendiri agar berkas ini tetap jalan saat dipanggil langsung
    // (/api/wrapper/articles.php) tanpa melalui front controller.
    require_once ROOT_PATH . '/includes/autoload.php';

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }

    if (!empty($_GET['facets'])) {
        echo json_encode(['status' => 'success'] + articleFacets($pdo) + ['timestamp' => date('c')],
            JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }

    $page      = max(1, (int)($_GET['page'] ?? 1));
    $limit     = min(200, max(1, (int)($_GET['limit'] ?? 25)));
    $offset    = ($page - 1) * $limit;
    $sort      = in_array($_GET['sort'] ?? 'recent', ['recent', 'citations', 'title'], true) ? ($_GET['sort'] ?? 'recent') : 'recent';
    $search    = trim((string)($_GET['search'] ?? ''));
    $sdgFilter = (int)($_GET['sdg'] ?? 0);
    $year      = (int)($_GET['year'] ?? 0);   // 0 = semua tahun

    $result = fetchArticlesList($pdo, $offset, $limit, $sort, $search, $sdgFilter, $year);

    echo json_encode([
        'status'      => 'success',
        'page'        => $page,
        'limit'       => $limit,
        'total'       => $result['total'],
        'total_pages' => max(1, (int) ceil($result['total'] / $limit)),
        'data'        => $result['items'],
        'timestamp'   => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[articles] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Data artikel gagal dimuat']);
}

function fetchArticlesList(PDO $pdo, int $offset, int $limit, string $sort, string $search, int $sdgFilter, int $year = 0): array
{
    $where  = [];
    $params = [];
    $pg = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql';

    if ($search !== '') {
        // Judul (indeks FULLTEXT ft_title / GIN di PostgreSQL), DOI, atau nama penulis.
        $like = '%' . addcslashes(mb_strtolower($search), '%_\\') . '%';
        if ($pg) {
            $where[]  = "(to_tsvector('simple', coalesce(p.title, '')) @@ websearch_to_tsquery('simple', ?) OR p.doi LIKE ?
                          OR EXISTS (SELECT 1 FROM publication_authors sa WHERE sa.doi = p.doi AND LOWER(sa.name) LIKE ?))";
            array_push($params, $search, $like, $like);
        } else {
            // Mode BOOLEAN: buang operator (+ - < > ( ) ~ * " @) agar masukan bebas tidak memicu error SQL.
            $terms = array_filter(preg_split('/\s+/u', trim(preg_replace('/[+\-<>()~*"@]+/u', ' ', $search))));
            $bool  = implode(' ', array_map(fn ($t) => $t . '*', $terms));
            $parts = ['p.doi LIKE ?', 'EXISTS (SELECT 1 FROM publication_authors sa WHERE sa.doi = p.doi AND LOWER(sa.name) LIKE ?)'];
            $vals  = [$like, $like];
            if ($bool !== '') {
                array_unshift($parts, 'MATCH(p.title) AGAINST(? IN BOOLEAN MODE)');
                array_unshift($vals, $bool);
            }
            $where[] = '(' . implode(' OR ', $parts) . ')';
            array_push($params, ...$vals);
        }
    }
    if ($sdgFilter >= 1 && $sdgFilter <= 17) {
        $where[]  = 'EXISTS (SELECT 1 FROM work_sdgs ws WHERE ws.doi = p.doi AND ws.sdg_number = ?)';
        $params[] = $sdgFilter;
    }
    if ($year > 0) {
        $where[]  = 'p.publication_year = ?';
        $params[] = $year;
    }

    $whereClause = $where ? 'WHERE ' . implode(' AND ', $where) : '';
    $orderBy = match ($sort) {
        'citations' => 'p.citation_count DESC, p.publication_year DESC, p.doi',
        'title'     => 'p.title ASC',
        default     => 'p.publication_year DESC, p.created_at DESC, p.doi',
    };

    $countStmt = $pdo->prepare("SELECT COUNT(*) FROM publications p $whereClause");
    $countStmt->execute($params);
    $total = (int) $countStmt->fetchColumn();

    $dataStmt = $pdo->prepare(
        "SELECT p.doi, p.title, p.publication_year, p.citation_count, p.type,
                p.volume, p.issue, p.pages,
                j.title AS journal_name, j.issn, j.e_issn
         FROM publications p
         LEFT JOIN journals j ON j.id = p.journal_id
         $whereClause
         ORDER BY $orderBy
         LIMIT " . (int) $limit . ' OFFSET ' . (int) $offset
    );
    $dataStmt->execute($params);
    $rows = $dataStmt->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) {
        return ['total' => $total, 'items' => []];
    }

    $dois  = array_column($rows, 'doi');
    $place = implode(',', array_fill(0, count($dois), '?'));

    // SDG per artikel (unik; satu DOI bisa punya beberapa versi klasifikasi)
    $sdgMap = [];
    $st = $pdo->prepare("SELECT DISTINCT doi, sdg_number FROM work_sdgs WHERE doi IN ($place) ORDER BY sdg_number");
    $st->execute($dois);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $s) {
        $sdgMap[$s['doi']][] = (int) $s['sdg_number'];
    }

    // Penulis per artikel, berurutan (nama lengkap tersimpan di kolom name)
    $authorMap = [];
    $st = $pdo->prepare("SELECT doi, name, orcid FROM publication_authors WHERE doi IN ($place) ORDER BY doi, sequence, id");
    $st->execute($dois);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $a) {
        $authorMap[$a['doi']][] = ['name' => $a['name'], 'orcid' => $a['orcid'] ?: null];
    }

    $items = array_map(function ($r) use ($sdgMap, $authorMap): array {
        $authors = $authorMap[$r['doi']] ?? [];
        $issn = \Sciecola\Journal\IssnResolver::normalize($r['issn'] ?? null)
            ?? \Sciecola\Journal\IssnResolver::normalize($r['e_issn'] ?? null);
        return [
            'doi'           => $r['doi'],
            'title'         => $r['title'],
            'authors'       => array_slice($authors, 0, 6),
            'authors_total' => count($authors),
            'journal'       => $r['journal_name'] ?: null,
            'journal_issn'  => $issn,
            'year'          => $r['publication_year'] !== null ? (int) $r['publication_year'] : null,
            'citations'     => (int) $r['citation_count'],
            'type'          => $r['type'] ?: null,
            'volume'        => $r['volume'] ?: null,
            'issue'         => $r['issue'] ?: null,
            'pages'         => $r['pages'] ?: null,
            'sdgs'          => array_values(array_unique($sdgMap[$r['doi']] ?? [])),
        ];
    }, $rows);

    return ['total' => $total, 'items' => $items];
}

/** Ringkasan katalog artikel untuk hero dan saringan halaman /articles. */
function articleFacets(PDO $pdo): array
{
    $one = fn (string $sql) => (int) $pdo->query($sql)->fetchColumn();

    $years = array_map(fn ($r) => ['year' => (int) $r['y'], 'articles' => (int) $r['n'], 'with_sdg' => (int) $r['s'], 'citations' => (int) $r['c']],
        $pdo->query(
            'SELECT p.publication_year AS y, COUNT(*) AS n, COALESCE(SUM(p.citation_count), 0) AS c,
                    SUM(CASE WHEN EXISTS (SELECT 1 FROM work_sdgs ws WHERE ws.doi = p.doi) THEN 1 ELSE 0 END) AS s
             FROM publications p WHERE p.publication_year IS NOT NULL
             GROUP BY p.publication_year ORDER BY p.publication_year'
        )->fetchAll(PDO::FETCH_ASSOC));

    $sdgs = array_map(fn ($r) => ['sdg' => (int) $r['s'], 'articles' => (int) $r['n']],
        $pdo->query('SELECT sdg_number AS s, COUNT(DISTINCT doi) AS n FROM work_sdgs GROUP BY sdg_number ORDER BY sdg_number')
            ->fetchAll(PDO::FETCH_ASSOC));

    $matrix = array_map(fn ($r) => ['sdg' => (int) $r['s'], 'year' => (int) $r['y'], 'articles' => (int) $r['n']],
        $pdo->query(
            'SELECT ws.sdg_number AS s, p.publication_year AS y, COUNT(DISTINCT ws.doi) AS n
             FROM work_sdgs ws JOIN publications p ON p.doi = ws.doi
             WHERE p.publication_year IS NOT NULL
             GROUP BY ws.sdg_number, p.publication_year'
        )->fetchAll(PDO::FETCH_ASSOC));

    return [
        'total'     => $one('SELECT COUNT(*) FROM publications'),
        'with_sdg'  => $one('SELECT COUNT(DISTINCT doi) FROM work_sdgs'),
        'citations' => $one('SELECT COALESCE(SUM(citation_count), 0) FROM publications'),
        'journals'  => $one('SELECT COUNT(DISTINCT journal_id) FROM publications WHERE journal_id IS NOT NULL'),
        'authors'   => $one('SELECT COUNT(DISTINCT name) FROM publication_authors'),
        'years'     => $years,
        'sdgs'      => $sdgs,
        'matrix'    => $matrix,
    ];
}

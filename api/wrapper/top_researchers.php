<?php
declare(strict_types=1);

/**
 * @file api/wrapper/top_researchers.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Peringkat peneliti menurut Sangia Wizdam Score (/top-researchers).
 * 
 * Endpoint:
 * GET /api/top_researchers.php?group=oecd|brics|eu|g7|g20|asean|apec|asia|europe|africa|america|oceania
 *                             &country=ID&sdg=13&search=&sort=wizdam|hindex|citations|publications
 *                             &page=1&limit=20
 * (sort=impact diterima sebagai wizdam untuk pemanggil lama, mis. PlatformOverview.)
 *
 * Respons: `data.researchers` (format lama, dipakai PlatformOverview), podium (peringkat 1–3, terpisah), rows (peringkat 4 dst., berhalaman), ringkasan
 * kelompok, komposisi skor 12 teratas (hero), jumlah peneliti per kelompok/negara/SDG.
 * Skor = Sangia Wizdam Score 0–100 (src/Researcher/WizdamScore.php): Akademik, Sosial, Ekonomi,
 * SDG dengan bobot Admin; hasil sangia-apis tersimpan, atau perkiraan dengan rumus yang sama
 * (`wizdam.source` = api | estimate). `globalRank` = peringkat di seluruh Sciecola.
 * Dulu urutan "impact" hanya diurutkan di dalam satu halaman, dan metrik diambil dari kolom
 * tersimpan yang sering kosong; data contoh tidak lagi dipakai.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Researcher\Ranking;
use Sciecola\Support\CountryGroups;

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }

    $page    = max(1, (int) ($_GET['page'] ?? 1));
    $limit   = min(50, max(1, (int) ($_GET['limit'] ?? 20)));
    $sort    = (string) ($_GET['sort'] ?? 'wizdam');
    $sort    = $sort === 'impact' ? 'wizdam' : $sort;
    $sort    = in_array($sort, ['wizdam', 'hindex', 'citations', 'publications'], true) ? $sort : 'wizdam';
    $group   = (string) ($_GET['group'] ?? '');
    $group   = CountryGroups::valid($group) ? $group : '';
    $country = strtoupper(trim((string) ($_GET['country'] ?? '')));
    $country = preg_match('/^[A-Z]{2}$/', $country) ? $country : '';
    $sdg     = max(0, min(17, (int) ($_GET['sdg'] ?? 0)));
    $search  = trim((string) ($_GET['search'] ?? ''));

    $value = match ($sort) {
        'hindex'       => static fn ($x) => $x['hIndex'],
        'citations'    => static fn ($x) => $x['citations'],
        'publications' => static fn ($x) => $x['publications'],
        default        => static fn ($x) => $x['score']['total'],
    };

    $all = Ranking::sort(Ranking::researchers($pdo), $value);
    $globalRank = [];
    foreach ($all as $i => $x) $globalRank[$x['orcid']] = $i + 1;

    // Faset kelompok dihitung sebelum filter kelompok/negara (tetap mengikuti SDG & pencarian).
    $scope  = Ranking::filter($all, '', '', $sdg, $search);
    $facets = Ranking::facets($scope);
    $inGroup = Ranking::filter($scope, $group, '', 0);
    $countryCounts = Ranking::facets($inGroup)['countries'];
    $rows = Ranking::filter($inGroup, '', $country, 0);

    $sdgCounts = [];
    foreach (Ranking::filter($all, $group, $country, 0, $search) as $x) {
        foreach ($x['_sdgSet'] as $n) $sdgCounts[$n] = ($sdgCounts[$n] ?? 0) + 1;
    }
    arsort($sdgCounts);

    $total = count($rows);
    $podium = array_slice($rows, 0, 3);
    $rest = array_slice($rows, 3);
    $pageRows = array_slice($rest, ($page - 1) * $limit, $limit);

    $works = Ranking::topWorks($pdo, array_column([...$podium, ...$pageRows], 'orcid'));
    $shape = static function (array $x, int $rank) use ($globalRank, $works): array {
        return Ranking::strip($x) + ['rank' => $rank, 'globalRank' => $globalRank[$x['orcid']] ?? null, 'topWorks' => $works[$x['orcid']] ?? []];
    };

    // Ringkasan kelompok terpilih (DOI dihitung sekali walau ditulis beberapa peneliti).
    $countriesIn = [];
    foreach ($rows as $x) {
        if ($x['country']) $countriesIn[$x['country']] = true;
    }
    $summary = [
        'researchers'  => $total,
        'verified'     => count(array_filter($rows, static fn ($x) => $x['verified'])),
        'countries'    => count($countriesIn),
        'medianH'      => Ranking::median(array_column($rows, 'hIndex')),
        'medianScore'  => Ranking::median(array_map(static fn ($x) => $x['score']['total'], $rows)),
        'topScore'     => $rows ? max(array_map(static fn ($x) => $x['score']['total'], $rows)) : null,
        'scoredApi'    => count(array_filter($rows, static fn ($x) => $x['wizdam']['source'] === 'api')),
        'citations'    => array_sum(array_column($rows, 'citations')),
        'intlShare'    => Ranking::median(array_values(array_filter(array_column($rows, 'intlShare'), static fn ($v) => $v !== null))),
        'all'          => count($all),
    ];

    echo json_encode([
        'status'   => 'success',
        'filters'  => ['group' => $group ?: null, 'country' => $country ?: null, 'sdg' => $sdg ?: null, 'search' => $search, 'sort' => $sort],
        // bobot pilar Sangia Wizdam Score dalam persen (Admin → Konfigurasi Sangia Wizdam Score)
        'weights'  => array_map(static fn ($w) => (int) round($w * 100), \Sciecola\Researcher\WizdamScore::weights()),
        'summary'  => $summary,
        'podium'   => array_map(static fn ($x, $i) => $shape($x, $i + 1), $podium, array_keys($podium)),
        'rows'     => array_map(static fn ($x, $i) => $shape($x, 4 + ($page - 1) * $limit + $i), $pageRows, array_keys($pageRows)),
        'page'     => $page,
        'limit'    => $limit,
        'total'    => $total,
        'total_pages' => max(1, (int) ceil(count($rest) / $limit)),
        'decomposition' => array_map(static fn ($x, $i) => [
            'rank' => $i + 1, 'orcid' => $x['orcid'], 'id' => $x['id'], 'name' => $x['name'], 'country' => $x['country'], 'verified' => $x['verified'],
            'score' => $x['score'], 'source' => $x['wizdam']['source'],
        ], array_slice($rows, 0, 12), array_keys(array_slice($rows, 0, 12))),
        'groups'    => $facets['groups'],
        'countries' => array_map(static fn ($c, $n) => ['iso' => $c, 'researchers' => $n], array_keys($countryCounts), array_values($countryCounts)),
        'sdgs'      => array_map(static fn ($s, $n) => ['sdg' => (int) $s, 'researchers' => $n], array_keys($sdgCounts), array_values($sdgCounts)),
        'unplaced'  => count(array_filter($scope, static fn ($x) => $x['country'] === null)),
        // Format lama untuk PlatformOverview.jsx (?limit=5): N teratas termasuk podium.
        'data'      => ['researchers' => array_map(static fn ($x) => [
            'orcid' => $x['orcid'], 'name' => $x['name'] ?? $x['orcid'], 'affiliation' => $x['institution']['name'] ?? '',
            'country' => $x['countryRaw'] ?? $x['country'] ?? '', 'h_index' => $x['hIndex'], 'citations' => $x['citations'],
            'publications' => $x['publications'], 'impact_score' => $x['score']['total'], 'sangia_id' => $x['id'],
        ], array_slice($rows, 0, $limit))],
        'timestamp' => date('c'),
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[top_researchers] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Data peringkat gagal dimuat']);
}

<?php
declare(strict_types=1);

/**
 * @file api/wrapper/leaderboard.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Papan peringkat per metrik tunggal (/leaderboard): peneliti, institusi, jurnal.
 * 
 * Endpoint:
 * GET /api/leaderboard.php?type=researchers|institutions|journals
 *                         &metric=citations|hindex|publications|cpp|i10|researchers|citescore|sjr
 *                         &group=oecd|brics|eu|g7|g20|asean|apec|asia|europe|africa|
 *                                north-america|south-america|oceania
 *                         &country=ID&sdg=13&limit=50
 *
 * Respons: podium (peringkat 1–3, terpisah), rows (peringkat 4 dst.), ringkasan, `arena`
 * (sebaran nilai metrik per kelompok negara untuk hero), jumlah per kelompok & negara.
 * Semua metrik dihitung dari publikasi tercatat (src/Researcher/Ranking.php); negara
 * dinormalkan ke ISO2 (src/Support/CountryGroups.php). Data contoh tidak lagi dipakai.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Researcher\Ranking;
use Sciecola\Support\CountryGroups;

const LEADERBOARD_METRICS = [
    'researchers'  => ['citations', 'hindex', 'publications', 'i10', 'cpp'],
    'institutions' => ['citations', 'hindex', 'publications', 'researchers', 'cpp'],
    'journals'     => ['citations', 'hindex', 'publications', 'citescore', 'sjr'],
];

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }

    $type = (string) ($_GET['type'] ?? 'researchers');
    $type = isset(LEADERBOARD_METRICS[$type]) ? $type : 'researchers';
    $metric = (string) ($_GET['metric'] ?? 'citations');
    $metric = in_array($metric, LEADERBOARD_METRICS[$type], true) ? $metric : 'citations';
    $group = (string) ($_GET['group'] ?? '');
    $group = CountryGroups::valid($group) ? $group : '';
    $country = strtoupper(trim((string) ($_GET['country'] ?? '')));
    $country = preg_match('/^[A-Z]{2}$/', $country) ? $country : '';
    $sdg = max(0, min(17, (int) ($_GET['sdg'] ?? 0)));
    $limit = min(100, max(10, (int) ($_GET['limit'] ?? 50)));

    $value = match ($metric) {
        'hindex'       => static fn ($x) => $x['hIndex'],
        'publications' => static fn ($x) => $x['publications'],
        'i10'          => static fn ($x) => $x['i10'],
        'cpp'          => static fn ($x) => $x['cpp'],
        'researchers'  => static fn ($x) => $x['researchers'],
        'citescore'    => static fn ($x) => $x['citescore'],
        'sjr'          => static fn ($x) => $x['sjr'],
        default        => static fn ($x) => $x['citations'],
    };

    $entities = match ($type) {
        'institutions' => Ranking::institutions($pdo),
        'journals'     => Ranking::journals($pdo),
        default        => Ranking::researchers($pdo),
    };
    $all = Ranking::sort($entities, $value);
    $keyOf = static fn ($x) => ($x['orcid'] ?? null) ?? ($x['id'] ?? $x['name']);
    $gRank = [];
    foreach ($all as $i => $x) $gRank[$keyOf($x)] = $i + 1;

    $scope   = Ranking::filter($all, '', '', $sdg);
    $facets  = Ranking::facets($scope);
    $inGroup = Ranking::filter($scope, $group, '', 0);
    $countryCounts = Ranking::facets($inGroup)['countries'];
    $rows    = Ranking::filter($inGroup, '', $country, 0);
    // Peringkat hanya untuk entitas yang punya nilai metrik (mis. CiteScore kosong tidak diperingkat).
    $ranked  = array_values(array_filter($rows, static fn ($x) => $value($x) !== null));

    // Hero: sebaran metrik di setiap kelompok negara (mengikuti filter SDG).
    $arena = [];
    foreach (CountryGroups::ids() as $g) {
        $vals = [];
        foreach ($scope as $x) {
            if (CountryGroups::in($x['country'], $g) && ($v = $value($x)) !== null) $vals[] = $v;
        }
        $leader = null;
        foreach ($scope as $x) {
            if (CountryGroups::in($x['country'], $g) && $value($x) !== null) { $leader = $x; break; }
        }
        $arena[] = [
            'group'  => $g,
            'kind'   => CountryGroups::kind($g),
            'n'      => count($vals),
            'median' => Ranking::median($vals),
            'p90'    => $vals ? Ranking::sample($vals, 11)[1] ?? max($vals) : null,
            'max'    => $vals ? max($vals) : null,
            'values' => Ranking::sample($vals, 90),
            'leader' => $leader ? ['name' => $leader['name'] ?? ($leader['orcid'] ?? null), 'value' => $value($leader)] : null,
        ];
    }

    $works = $type === 'researchers' ? Ranking::topWorks($pdo, array_column(array_slice($ranked, 0, 3), 'orcid'), 2) : [];
    $shape = static function (array $x, int $rank) use ($gRank, $keyOf, $works, $value): array {
        return Ranking::strip($x) + [
            'rank' => $rank, 'globalRank' => $gRank[$keyOf($x)] ?? null, 'value' => $value($x),
            'topWorks' => isset($x['orcid']) ? ($works[$x['orcid']] ?? []) : [],
        ];
    };
    $top = array_slice($ranked, 0, $limit);
    $vals = array_map($value, $ranked);

    echo json_encode([
        'status'   => 'success',
        'type'     => $type,
        'metric'   => $metric,
        'metrics'  => LEADERBOARD_METRICS[$type],
        'filters'  => ['group' => $group ?: null, 'country' => $country ?: null, 'sdg' => $sdg ?: null],
        'summary'  => [
            'entities'  => count($rows),
            'ranked'    => count($ranked),
            'all'       => count($all),
            'median'    => Ranking::median($vals),
            'top'       => $vals ? max($vals) : null,
            'countries' => count(array_unique(array_filter(array_column($rows, 'country')))),
            'citations' => array_sum(array_column($rows, 'citations')),
            'verified'  => $type === 'researchers' ? count(array_filter($rows, static fn ($x) => $x['verified'])) : null,
            'cppMin'    => Ranking::CPP_MIN,
        ],
        'podium'   => array_map(static fn ($x, $i) => $shape($x, $i + 1), array_slice($top, 0, 3), array_keys(array_slice($top, 0, 3))),
        'rows'     => array_map(static fn ($x, $i) => $shape($x, $i + 4), array_slice($top, 3), array_keys(array_slice($top, 3))),
        'arena'    => $arena,
        'groups'   => $facets['groups'],
        'countries'=> array_map(static fn ($c, $n) => ['iso' => $c, 'count' => $n], array_keys($countryCounts), array_values($countryCounts)),
        'unplaced' => count(array_filter($scope, static fn ($x) => $x['country'] === null)),
        'timestamp'=> date('c'),
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[leaderboard] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Papan peringkat gagal dimuat']);
}

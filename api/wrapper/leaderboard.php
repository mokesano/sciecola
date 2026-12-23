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
 *                         &metric=wizdam|citations|hindex|publications|cpp|i10|researchers|citescore|sjr
 *                         &group=g7|g20|oecd|eu|brics|asean|apec          (filter blok)
 *                         &continent=asia|europe|africa|america|oceania   (lima benua; bisa digabung dengan blok)
 *                         &country=ID&sdg=13&limit=50
 * Metrik bawaan = metrik pertama kategori: Sangia Wizdam Score untuk peneliti, sitasi untuk lainnya.
 *
 * Respons: podium (peringkat 1–3, terpisah), rows (peringkat 4 dst.), ringkasan, `arena`
 * (hero: sebaran nilai metrik di lima benua, mengikuti filter blok & SDG), `compare` (blok dan
 * benua berdampingan untuk tabel perbandingan), jumlah per blok & negara.
 * Semua metrik dihitung dari publikasi tercatat (src/Researcher/Ranking.php); negara
 * dinormalkan ke ISO2 (src/Support/CountryGroups.php). Data contoh tidak lagi dipakai.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Researcher\Ranking;
use Sciecola\Support\CountryGroups;

const LEADERBOARD_METRICS = [
    'researchers'  => ['wizdam', 'citations', 'hindex', 'publications', 'i10', 'cpp'],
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
    $metric = (string) ($_GET['metric'] ?? '');
    $metric = in_array($metric, LEADERBOARD_METRICS[$type], true) ? $metric : LEADERBOARD_METRICS[$type][0];
    $group = (string) ($_GET['group'] ?? '');
    $group = in_array($group, CountryGroups::blocs(), true) ? $group : '';
    $continent = (string) ($_GET['continent'] ?? '');
    $continent = in_array($continent, CountryGroups::continents(), true) ? $continent : '';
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
        'wizdam'       => static fn ($x) => $x['score']['total'] ?? null,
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
    // Jumlah per blok mengikuti benua terpilih; lajur benua (hero) mengikuti blok terpilih.
    $facets  = Ranking::facets(Ranking::filter($scope, '', '', 0, '', $continent));
    $inBloc  = Ranking::filter($scope, $group, '', 0);
    $inGroup = Ranking::filter($inBloc, '', '', 0, '', $continent);
    $countryCounts = Ranking::facets($inGroup)['countries'];
    $rows    = Ranking::filter($inGroup, '', $country, 0);
    // Peringkat hanya untuk entitas yang punya nilai metrik (mis. CiteScore kosong tidak diperingkat).
    $ranked  = array_values(array_filter($rows, static fn ($x) => $value($x) !== null));

    // Sebaran metrik per kelompok: $pool sudah terurut menurun, jadi entitas pertama = teratas.
    $spread = static function (array $pool, array $groups) use ($value): array {
        $out = [];
        foreach ($groups as $g) {
            $vals = [];
            $leader = null;
            foreach ($pool as $x) {
                if (!CountryGroups::in($x['country'], $g) || ($v = $value($x)) === null) continue;
                $vals[] = $v;
                $leader ??= $x;
            }
            $out[] = [
                'group'  => $g,
                'kind'   => CountryGroups::kind($g),
                'n'      => count($vals),
                'median' => Ranking::median($vals),
                'max'    => $vals ? max($vals) : null,
                'values' => Ranking::sample($vals, 90),
                'leader' => $leader ? ['name' => $leader['name'] ?? ($leader['orcid'] ?? null), 'value' => $value($leader)] : null,
            ];
        }
        return $out;
    };
    // Hero: lima benua, di dalam blok terpilih (mengikuti filter SDG).
    $arena = $spread($inBloc, CountryGroups::continents());
    // Tabel perbandingan: semua blok dan benua (mengikuti filter SDG).
    $compare = $spread($scope, CountryGroups::ids());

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
        'filters'  => ['group' => $group ?: null, 'continent' => $continent ?: null, 'country' => $country ?: null, 'sdg' => $sdg ?: null],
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
        'compare'  => $compare,
        // filter blok (benua dipilih lewat lajur hero)
        'groups'   => array_values(array_filter($facets['groups'], static fn ($g) => $g['kind'] === 'bloc')),
        'weights'  => $type === 'researchers' ? array_map(static fn ($w) => (int) round($w * 100), \Sciecola\Researcher\WizdamScore::weights()) : null,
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

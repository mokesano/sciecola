<?php
declare(strict_types=1);

/**
 * @file api/wrapper/researcher_distribution.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Sebaran geografis peneliti (halaman /researcher-distribution, peta beranda, /platform-overview).
 *
 * Endpoint:
 *   GET /api/researcher_distribution.php?sdg=14&continent=asia&group=asean
 *     sdg        1–17 — hanya peneliti yang punya karya ber-SDG itu (karya negara pun disaring)
 *     continent  asia | europe | africa | america | oceania
 *     group      g7 | g20 | oecd | eu | brics | asean | apec
 *
 * Semua angka dari database Sciecola (tanpa data contoh). Peneliti = peneliti ber-ORCID dengan
 * ≥ 1 karya, profil privat tidak dihitung (Ranking::researchers). Negara peneliti dinormalkan ke
 * ISO2 dari researchers.country, atau negara institusinya bila kosong (CountryGroups::iso).
 * Karya negara = DOI berbeda yang ditulis ≥ 1 peneliti dari negara itu; sitasi dihitung sekali per DOI.
 * Kolaborasi internasional = karya yang penulis ber-ORCID-nya berasal dari ≥ 2 negara.
 *
 * Respons:
 *   data   — daftar negara bentuk lama (name, researchers, institutions, top_sdg) untuk
 *            HeroWorld.jsx dan PlatformOverview.jsx
 *   atlas  — summary, continents, countries, institutions, matrix (negara × 17 SDG), links (pasangan negara)
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Researcher\Ranking;
use Sciecola\Support\CountryGroups;

const RDX_SDG = [
    1 => ['No Poverty', '#e5243b'], 2 => ['Zero Hunger', '#dda63a'], 3 => ['Good Health & Well-being', '#4c9f38'],
    4 => ['Quality Education', '#c5192d'], 5 => ['Gender Equality', '#ff3a21'], 6 => ['Clean Water & Sanitation', '#26bde2'],
    7 => ['Affordable & Clean Energy', '#fcc30b'], 8 => ['Decent Work & Economic Growth', '#a21942'],
    9 => ['Industry, Innovation & Infrastructure', '#fd6925'], 10 => ['Reduced Inequalities', '#dd1367'],
    11 => ['Sustainable Cities & Communities', '#fd9d24'], 12 => ['Responsible Consumption & Production', '#bf8b2e'],
    13 => ['Climate Action', '#3f7e44'], 14 => ['Life Below Water', '#0a97d9'], 15 => ['Life on Land', '#56c02b'],
    16 => ['Peace, Justice & Strong Institutions', '#00689d'], 17 => ['Partnerships for the Goals', '#19486a'],
];
/** Negara teratas yang dimasukkan ke matriks SDG. */
const RDX_MATRIX = 12;

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }
    $sdg = max(0, min(17, (int) ($_GET['sdg'] ?? 0)));
    $continent = (string) ($_GET['continent'] ?? '');
    $continent = in_array($continent, CountryGroups::continents(), true) ? $continent : '';
    $group = strtolower((string) ($_GET['group'] ?? ''));
    $group = in_array($group, CountryGroups::blocs(), true) ? $group : '';

    $atlas = rdxBuild($pdo, $sdg, $continent, $group);
    echo json_encode([
        'status'    => 'success',
        'data'      => array_map(static fn ($c) => [
            'name'         => $c['name'],
            'iso'          => $c['iso'],
            'researchers'  => $c['researchers'],
            'institutions' => $c['institutions'],
            'publications' => $c['works'],
            'top_sdg'      => $c['top_sdgs'] ? ['number' => $c['top_sdgs'][0]['sdg'], 'name' => RDX_SDG[$c['top_sdgs'][0]['sdg']][0], 'color' => RDX_SDG[$c['top_sdgs'][0]['sdg']][1]] : null,
        ], $atlas['countries']),
        'atlas'     => $atlas,
        'timestamp' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[researcher_distribution] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Data sebaran peneliti gagal dimuat']);
}

function rdxBuild(PDO $pdo, int $sdg, string $continent, string $group): array
{
    $all = Ranking::researchers($pdo);
    $people = array_values(array_filter($all, static function ($x) use ($sdg, $continent, $group) {
        if ($sdg && !in_array($sdg, $x['_sdgSet'] ?? [], true)) return false;
        if ($continent && !CountryGroups::in($x['country'], $continent)) return false;
        if ($group && !CountryGroups::in($x['country'], $group)) return false;
        return true;
    }));
    $byOrcid = [];
    foreach ($people as $x) $byOrcid[$x['orcid']] = $x;

    // Karya: doi → [sitasi, set SDG]; doi → negara penulis (dalam cakupan)
    $docs = [];
    foreach ($pdo->query('SELECT doi, citation_count FROM publications')->fetchAll(PDO::FETCH_NUM) as [$doi, $c]) {
        $docs[strtolower((string) $doi)] = ['c' => max(0, (int) $c), 's' => []];
    }
    foreach ($pdo->query('SELECT DISTINCT doi, sdg_number FROM work_sdgs')->fetchAll(PDO::FETCH_NUM) as [$doi, $n]) {
        $k = strtolower((string) $doi);
        if (isset($docs[$k]) && $n >= 1 && $n <= 17) $docs[$k]['s'][(int) $n] = true;
    }
    $docCountries = [];
    foreach ($pdo->query("SELECT doi, orcid FROM publication_authors WHERE orcid IS NOT NULL AND orcid <> ''")->fetchAll(PDO::FETCH_NUM) as [$doi, $o]) {
        $x = $byOrcid[strtoupper((string) $o)] ?? null;
        $k = strtolower((string) $doi);
        if ($x === null || $x['country'] === null || !isset($docs[$k])) continue;
        if ($sdg && !isset($docs[$k]['s'][$sdg])) continue;
        $docCountries[$k][$x['country']] = true;
    }

    // Per negara
    $c = [];
    $rawNames = [];
    foreach ($people as $x) {
        $iso = $x['country'];
        if ($iso === null) continue;
        $c[$iso] ??= ['researchers' => 0, 'inst' => [], 'h' => [], 'w' => [], 'intl' => [], 'works' => [], 'est' => 0];
        $c[$iso]['researchers']++;
        if ($x['institution']) $c[$iso]['inst'][$x['institution']['name']] = true;
        $c[$iso]['h'][] = (int) $x['hIndex'];
        if (isset($x['wizdam']['score']) && is_numeric($x['wizdam']['score'])) $c[$iso]['w'][] = (float) $x['wizdam']['score'];
        if ($x['countryRaw']) $rawNames[$iso][(string) $x['countryRaw']] = ($rawNames[$iso][(string) $x['countryRaw']] ?? 0) + 1;
    }
    $pairs = [];
    $intlWorks = 0;
    foreach ($docCountries as $doi => $set) {
        foreach (array_keys($set) as $iso) {
            if (!isset($c[$iso])) continue;
            $c[$iso]['works'][$doi] = true;
            if (count($set) > 1) $c[$iso]['intl'][$doi] = true;
        }
        if (count($set) > 1) {
            $intlWorks++;
            $isos = array_keys($set);
            sort($isos);
            for ($i = 0; $i < count($isos); $i++) {
                for ($j = $i + 1; $j < count($isos); $j++) {
                    $key = $isos[$i] . '-' . $isos[$j];
                    $pairs[$key] = ($pairs[$key] ?? 0) + 1;
                }
            }
        }
    }

    $placed = array_sum(array_column($c, 'researchers'));
    $countries = [];
    foreach ($c as $iso => $v) {
        $works = array_keys($v['works']);
        $cites = 0;
        $perSdg = [];
        foreach ($works as $doi) {
            $cites += $docs[$doi]['c'];
            foreach (array_keys($docs[$doi]['s']) as $n) $perSdg[$n] = ($perSdg[$n] ?? 0) + 1;
        }
        arsort($perSdg);
        $nW = count($works);
        $names = $rawNames[$iso] ?? [];
        arsort($names);
        $name = array_key_first($names);
        $countries[] = [
            'iso'          => $iso,
            'name'         => rdxName($iso, $name),
            'continent'    => rdxContinent($iso),
            'researchers'  => $v['researchers'],
            'share'        => $placed ? round($v['researchers'] / $placed * 100, 1) : 0,
            'institutions' => count($v['inst']),
            'works'        => $nW,
            'citations'    => $cites,
            'cpp'          => $nW >= 5 ? round($cites / $nW, 2) : null,
            'median_h'     => Ranking::median($v['h']),
            'wizdam'       => $v['w'] ? round(array_sum($v['w']) / count($v['w']), 2) : null,
            'intl'         => $nW ? round(count($v['intl']) / $nW * 100, 1) : null, // % karya negara dengan penulis dari negara lain
            'top_sdgs'     => array_map(static fn ($n, $k) => ['sdg' => (int) $n, 'works' => $k, 'share' => $nW ? round($k / $nW * 100, 1) : 0],
                array_slice(array_keys($perSdg), 0, 3), array_slice(array_values($perSdg), 0, 3)),
            '_perSdg'      => $perSdg,
        ];
    }
    usort($countries, static fn ($a, $b) => [$b['researchers'], $b['works']] <=> [$a['researchers'], $a['works']] ?: strcmp($a['iso'], $b['iso']));

    // Matriks negara × SDG (porsi karya negara yang memuat SDG itu)
    $matrix = [];
    foreach (array_slice($countries, 0, RDX_MATRIX) as $x) {
        $row = [];
        for ($n = 1; $n <= 17; $n++) {
            $k = $x['_perSdg'][$n] ?? 0;
            $row[] = $x['works'] ? round($k / $x['works'] * 100, 1) : 0;
        }
        $matrix[] = ['iso' => $x['iso'], 'name' => $x['name'], 'works' => $x['works'], 'shares' => $row];
    }
    foreach ($countries as &$x) unset($x['_perSdg']);
    unset($x);

    // Benua
    $continents = [];
    foreach (CountryGroups::continents() as $id) {
        $in = array_filter($countries, static fn ($x) => CountryGroups::in($x['iso'], $id));
        $r = array_sum(array_column($in, 'researchers'));
        $continents[] = ['id' => $id, 'researchers' => $r, 'countries' => count($in),
            'share' => $placed ? round($r / $placed * 100, 1) : 0, 'works' => array_sum(array_column($in, 'works'))];
    }

    // Institusi (peneliti dalam cakupan)
    $inst = [];
    foreach ($people as $x) {
        if (!$x['institution']) continue;
        $key = $x['institution']['name'];
        $inst[$key] ??= ['name' => $key, 'code' => $x['institution']['code'], 'country' => $x['country'], 'researchers' => 0, 'h' => [], 'w' => [], 'orcids' => []];
        $inst[$key]['researchers']++;
        $inst[$key]['h'][] = (int) $x['hIndex'];
        if (isset($x['wizdam']['score']) && is_numeric($x['wizdam']['score'])) $inst[$key]['w'][] = (float) $x['wizdam']['score'];
        $inst[$key]['orcids'][] = $x['orcid'];
    }
    usort($inst, static fn ($a, $b) => $b['researchers'] <=> $a['researchers'] ?: strcmp($a['name'], $b['name']));
    $institutions = array_map(static fn ($i) => [
        'name'        => $i['name'],
        'code'        => $i['code'],
        'country'     => $i['country'],
        'researchers' => $i['researchers'],
        'median_h'    => Ranking::median($i['h']),
        'wizdam'      => $i['w'] ? round(array_sum($i['w']) / count($i['w']), 2) : null,
    ], array_slice($inst, 0, 30));

    arsort($pairs);
    $links = [];
    foreach (array_slice($pairs, 0, 20, true) as $key => $n) {
        [$a, $b] = explode('-', $key);
        $links[] = ['a' => $a, 'b' => $b, 'works' => $n];
    }

    $top5 = array_sum(array_column(array_slice($countries, 0, 5), 'researchers'));
    $wiz = array_values(array_filter(array_map(static fn ($x) => $x['wizdam']['score'] ?? null, $people), 'is_numeric'));

    return [
        'summary' => [
            'researchers'  => count($people),
            'placed'       => $placed,
            'unplaced'     => count($people) - $placed,
            'countries'    => count($countries),
            'institutions' => count($inst),
            'continents'   => count(array_filter($continents, static fn ($x) => $x['researchers'] > 0)),
            'top5_share'   => $placed ? round($top5 / $placed * 100, 1) : null,
            'works'        => count($docCountries),
            'intl_works'   => $intlWorks,
            'intl_share'   => count($docCountries) ? round($intlWorks / count($docCountries) * 100, 1) : null,
            'median_wizdam'  => $wiz ? round((float) Ranking::median(array_map('floatval', $wiz)), 2) : null,
        ],
        'continents'   => $continents,
        'countries'    => $countries,
        'institutions' => $institutions,
        'matrix'       => $matrix,
        'links'        => $links,
        'filters'      => ['sdg' => $sdg ?: null, 'continent' => $continent ?: null, 'group' => $group ?: null],
    ];
}

function rdxContinent(string $iso): ?string
{
    foreach (CountryGroups::continents() as $id) {
        if (CountryGroups::in($iso, $id)) return $id;
    }
    return null;
}

/** Nama negara (Inggris) untuk klien lama yang mencocokkan nama, mis. peta HeroWorld. */
function rdxName(string $iso, ?string $raw): string
{
    if (class_exists(\Locale::class)) {
        $n = \Locale::getDisplayRegion('-' . $iso, 'en');
        if (is_string($n) && $n !== '' && $n !== $iso) return $n;
    }
    return ($raw !== null && strlen($raw) > 2) ? $raw : $iso;
}

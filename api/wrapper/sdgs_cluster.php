<?php
declare(strict_types=1);

/**
 * @file api/wrapper/sdgs_cluster.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief SDGs Cluster Timeline API.
 * 
 * Endpoints:
 * GET /api/sdgs_cluster.php[?years=5&sdg=13]
 *   years = 3..10 → range tahun (default 5)
 *   sdg   = 1..17 → filter satu SDG (opsional)
 *
 * Dipakai oleh halaman SdgsCluster.jsx untuk membangun:
 *   - AreaChart timeline per SDG (kunci: sdg1..sdg17)
 *   - Identifikasi top-5 SDGs berdasarkan total publikasi pada rentang waktu
 *
 * Sumber data: work_sdgs JOIN publications (group by publication_year + sdg_number).
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    // Muat autoloader Sciecola\ sendiri agar berkas ini tetap jalan saat dipanggil langsung
    // (/api/wrapper/sdgs_cluster.php) tanpa melalui front controller.
    require_once ROOT_PATH . '/includes/autoload.php';

    $years     = min(10, max(3, (int)($_GET['years'] ?? 5)));
    $sdgFilter = (int)($_GET['sdg'] ?? 0);

    echo json_encode([
        'status'    => 'success',
        'data'      => fetchSdgClusterTimeline($years, $sdgFilter),
        'timestamp' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}

/**
 * Bangun timeline publikasi per SDG dalam rentang tahun yang diminta.
 *
 * @return array{timeline: array<int,array<string,mixed>>, top_sdgs: int[], sdg_totals: array<int,int>}
 */
function fetchSdgClusterTimeline(int $years, int $sdgFilter): array
{
    $startYear = (int) date('Y') - $years + 1;

    if (defined('DB_HOST') && DB_HOST) {
        try {
            $pdo = new PDO(
                'mysql:host=' . DB_HOST . ';dbname=' . DB_DATABASE . ';charset=utf8mb4',
                DB_USERNAME, DB_PASSWORD,
                [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
            );

            $params   = [$startYear];
            $sdgWhere = '';
            if ($sdgFilter >= 1 && $sdgFilter <= 17) {
                $sdgWhere = ' AND ws.sdg_number = ?';
                $params[] = $sdgFilter;
            }

            $stmt = $pdo->prepare(
                'SELECT p.publication_year AS year, ws.sdg_number, COUNT(*) AS article_count
                 FROM work_sdgs ws
                 JOIN publications p ON p.doi = ws.doi
                 WHERE p.publication_year >= ?' . $sdgWhere . '
                 GROUP BY p.publication_year, ws.sdg_number
                 ORDER BY p.publication_year ASC, article_count DESC'
            );
            $stmt->execute($params);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

            if (!empty($rows)) {
                return assembleClusterTimeline($rows);
            }
        } catch (Exception $e) {
            // Fall through to sample data
        }
    }

    return \Sciecola\Support\EmptyData::like(getSampleClusterTimeline($startYear));
}

/**
 * Transformasi baris [year, sdg_number, article_count] menjadi struktur timeline
 * yang dipakai chart frontend ({year, sdg1, sdg2, ...}).
 */
function assembleClusterTimeline(array $rows): array
{
    $yearData  = [];
    $sdgTotals = [];

    foreach ($rows as $row) {
        $y = $row['year'];
        $s = (int) $row['sdg_number'];
        if (!isset($yearData[$y])) {
            $yearData[$y] = ['year' => (string) $y];
        }
        $yearData[$y]["sdg{$s}"] = (int) $row['article_count'];
        $sdgTotals[$s]           = ($sdgTotals[$s] ?? 0) + (int) $row['article_count'];
    }
    arsort($sdgTotals);

    return [
        'timeline'   => array_values($yearData),
        'top_sdgs'   => array_slice(array_keys($sdgTotals), 0, 5),
        'sdg_totals' => $sdgTotals,
    ];
}

/**
 * Data sampel ketika DB belum berisi publikasi terklasifikasi SDG.
 */
function getSampleClusterTimeline(int $startYear): array
{
    $timeline = [];
    for ($y = $startYear; $y <= (int) date('Y'); $y++) {
        $base = 100 + ($y - $startYear) * 80;
        $timeline[] = [
            'year' => (string) $y,
            'sdg3' => $base + 80, 'sdg4' => $base + 60, 'sdg13' => $base + 55,
            'sdg9' => $base + 40, 'sdg11' => $base + 35,
        ];
    }
    return [
        'timeline'   => $timeline,
        'top_sdgs'   => [3, 4, 13, 9, 11],
        'sdg_totals' => [3 => 4623, 4 => 3812, 13 => 3263, 9 => 2865, 11 => 2421],
    ];
}

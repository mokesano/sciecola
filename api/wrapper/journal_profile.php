<?php
declare(strict_types=1);

/**
 * @file api/wrapper/journal_profile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Journal Profile API - Aggregates journal metrics with SDG classification.
 * 
 * Combines data from:
 * - Scopus journal-checker: Journal metrics (CiteScore, Quartile, SJR, SNIP)
 * - SDG Classification API: Article distribution by SDGs (optional)
 *
 * Response includes: journal info, metrics, coverage, SDG distribution
 *
 * @author Rochmady and Claude Code
 * @version 1.0.0
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
if (!defined('DB_DATABASE')) require_once ROOT_PATH . '/config/config.php';
require_once ROOT_PATH . '/includes/autoload.php';

try {
    // Validate ISSN parameter
    if (!isset($_GET['issn']) || empty(trim($_GET['issn']))) {
        throw new Exception('Parameter ISSN tidak boleh kosong', 400);
    }

    $issn = strtoupper(trim($_GET['issn']));

    // Clean ISSN format (remove dashes, accept with or without). Digit terakhir boleh "X".
    $cleanIssn = str_replace('-', '', $issn);
    if (!preg_match('/^\d{7}[\dX]$/', $cleanIssn)) {
        throw new Exception('Format ISSN tidak valid. ISSN harus berformat XXXX-XXXX', 400);
    }

    // Step 1: Metrik Scopus (boleh gagal: banyak jurnal nasional tidak terindeks Scopus)
    $scopusData  = null;
    $scopusError = null;
    try {
        $scopusData = fetchScopusJournalMetrics($issn);
    } catch (Exception $e) {
        $scopusError = $e;
    }

    // Step 2: Data nyata dari database Sciecola (artikel, penulis, sitasi, SDG, tren)
    $localData = fetchLocalJournalData($issn);

    if ($scopusData === null && $localData === null) {
        throw $scopusError ?? new Exception('Jurnal tidak ditemukan', 404);
    }
    $fromScopus = $scopusData !== null;
    if ($scopusData === null) {
        $scopusData = emptyScopusData($issn, $localData);
    }

    // Step 3: Build unified response
    $response = buildJournalProfileResponse($scopusData, $localData ?? [], $fromScopus);

    http_response_code(200);
    echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

} catch (Exception $e) {
    http_response_code($e->getCode() ?: 400);
    echo json_encode([
        'status'    => 'error',
        'code'      => $e->getCode() ?: 400,
        'message'   => $e->getMessage(),
        'timestamp' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
}

// =====================================================================
// HELPER FUNCTIONS
// =====================================================================

/**
 * Fetch Scopus journal metrics.
 * Dulu lebih dulu memanggil http://localhost/api/scopus/journal-checker.php dan melempar error
 * bila gagal — di cPanel URL itu tidak ada, sehingga halaman jurnal selalu error 500 sebelum
 * sempat memakai jalur langsung di bawah. Kini langsung memakai jalur langsung.
 */
function fetchScopusJournalMetrics($issn) {
    // Format ISSN with dash for Scopus API
    $formattedIssn = substr(str_replace('-', '', $issn), 0, 4) . '-' . substr(str_replace('-', '', $issn), 4);
    return fetchScopusMetricsDirectly($formattedIssn);
}

/**
 * Call ScopusAPI class directly from journal-checker.php
 */
function fetchScopusMetricsDirectly($issn) {
    // Include the ScopusAPI class
    $journalCheckerPath = dirname(__DIR__) . '/../api/scopus/journal-checker.php';

    if (!file_exists($journalCheckerPath)) {
        throw new Exception('Journal checker API tidak ditemukan', 500);
    }

    // API key Scopus hanya dari environment (.env). Dulu ada key tertanam di kode ini —
    // key tersebut sebaiknya dicabut/diganti di portal Elsevier.
    $scopusApiKey = getenv('SCOPUS_API_KEY') ?: '';
    if ($scopusApiKey === '') {
        // Tanpa key lokal: pakai sangia-apis (menyimpan key Scopus di servernya sendiri)
        $res = \Sciecola\Integration\SangiaApiClient::journalMetrics($issn);
        if ($res) {
            // metrik yang diambil langsung juga disimpan ke tabel journals
            \Sciecola\Journal\JournalMetrics::rememberScopus($issn, $res);
            return mapSangiaJournalMetrics($res, $issn);
        }
        throw new Exception('Metrik Scopus tidak tersedia (SCOPUS_API_KEY / SANGIA_API_KEY belum diatur)', 503);
    }

    // We'll use output buffering to capture and parse
    // But first, let's create a simple cURL wrapper for Scopus API
    return fetchScopusDirectlyViaCurl($issn, $scopusApiKey);
}

/**
 * Fetch Scopus data directly via cURL
 */
function fetchScopusDirectlyViaCurl($issn, $apiKey) {
    // Clean ISSN
    $cleanIssn = str_replace('-', '', $issn);

    // Scopus API endpoint
    $url = "https://api.elsevier.com/content/serial/title/issn/" . $cleanIssn;

    $headers = [
        'Accept: application/json',
        'X-ELS-APIKey: ' . $apiKey,
        'User-Agent: JournalProfileAPI/1.0',
    ];

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER     => $headers,
        CURLOPT_TIMEOUT        => 10,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_FOLLOWLOCATION => true,
    ]);

    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    curl_close($ch);

    if ($error) {
        throw new Exception('Connection error: ' . $error, 500);
    }

    if ($httpCode === 401) {
        throw new Exception('Invalid Scopus API Key', 401);
    }

    if ($httpCode === 404) {
        throw new Exception('Jurnal dengan ISSN ' . $issn . ' tidak ditemukan di Scopus', 404);
    }

    if ($httpCode !== 200) {
        throw new Exception('Scopus API error: HTTP ' . $httpCode, 500);
    }

    $data = json_decode($response, true);
    if (!$data) {
        throw new Exception('Invalid JSON response from Scopus API', 500);
    }

    // Parse Scopus response
    return parseScopusResponse($data, $issn);
}

/**
 * Parse Scopus API response and extract journal metrics
 */
function parseScopusResponse($data, $originalIssn) {
    if (!isset($data['serial-metadata-response']['entry'][0])) {
        throw new Exception('Jurnal tidak ditemukan di Scopus', 404);
    }

    $entry = $data['serial-metadata-response']['entry'][0];

    return [
        'success'           => true,
        'issn'              => $originalIssn,
        'title'             => $entry['dc:title'] ?? 'N/A',
        'publisher'         => $entry['dc:publisher'] ?? 'N/A',
        'scopus_id'         => $entry['source-id'] ?? null,
        'subject_areas'     => extractSubjectAreas($entry),
        'citescore'         => extractCiteScore($entry),
        'citescore_year'    => extractCiteScoreYear($entry),
        'quartile'          => extractQuartile($entry),
        'quartile_year'     => extractQuartileYear($entry),
        'sjr'               => extractSJR($entry),
        'snip'              => extractSNIP($entry),
        'coverage_start'    => extractCoverageStart($entry),
        'coverage_end'      => extractCoverageEnd($entry),
        'open_access'       => extractOpenAccessStatus($entry),
        'country'           => extractCountry($entry),
        'publication_type'  => extractPublicationType($entry),
    ];
}

/**
 * Extract subject areas from Scopus response
 */
function extractSubjectAreas($entry) {
    $subjects = [];

    if (isset($entry['subject-area']) && is_array($entry['subject-area'])) {
        foreach ($entry['subject-area'] as $subject) {
            if (is_array($subject) && isset($subject['$'])) {
                $subjects[] = $subject['$'];
            } elseif (is_string($subject)) {
                $subjects[] = $subject;
            }
        }
    }

    return $subjects;
}

/**
 * Extract CiteScore from response
 */
function extractCiteScore($entry) {
    if (isset($entry['citeScoreYearInfoList']['citeScoreCurrentMetric'])) {
        return (float)$entry['citeScoreYearInfoList']['citeScoreCurrentMetric'];
    }
    return null;
}

/**
 * Extract CiteScore year
 */
function extractCiteScoreYear($entry) {
    if (isset($entry['citeScoreYearInfoList']['citeScoreCurrentMetricYear'])) {
        return (int)$entry['citeScoreYearInfoList']['citeScoreCurrentMetricYear'];
    }
    return null;
}

/**
 * Extract Quartile from SJR data
 */
function extractQuartile($entry) {
    if (isset($entry['SJRList']['SJR'])) {
        $sjrList = $entry['SJRList']['SJR'];
        if (is_array($sjrList) && !empty($sjrList)) {
            $latest = end($sjrList);
            if (isset($latest['quartile'])) {
                return $latest['quartile'];
            }
        }
    }
    return null;
}

/**
 * Extract Quartile year
 */
function extractQuartileYear($entry) {
    if (isset($entry['SJRList']['SJR'])) {
        $sjrList = $entry['SJRList']['SJR'];
        if (is_array($sjrList) && !empty($sjrList)) {
            $latest = end($sjrList);
            if (isset($latest['@year'])) {
                return (int)$latest['@year'];
            }
        }
    }
    return null;
}

/**
 * Extract SJR
 */
function extractSJR($entry) {
    if (isset($entry['SJRList']['SJR'])) {
        $sjrList = $entry['SJRList']['SJR'];
        if (is_array($sjrList) && !empty($sjrList)) {
            $latest = end($sjrList);
            if (isset($latest['$'])) {
                return (float)$latest['$'];
            }
        }
    }
    return null;
}

/**
 * Extract SNIP
 */
function extractSNIP($entry) {
    if (isset($entry['SNIPList']['SNIP'])) {
        $snipList = $entry['SNIPList']['SNIP'];
        if (is_array($snipList) && !empty($snipList)) {
            $latest = end($snipList);
            if (isset($latest['$'])) {
                return (float)$latest['$'];
            }
        }
    }
    return null;
}

/**
 * Extract coverage start year
 */
function extractCoverageStart($entry) {
    if (isset($entry['coverageStartYear'])) {
        return (int)$entry['coverageStartYear'];
    }
    return null;
}

/**
 * Extract coverage end year
 */
function extractCoverageEnd($entry) {
    if (isset($entry['coverageEndYear'])) {
        return (int)$entry['coverageEndYear'];
    }
    return null;
}

/**
 * Extract open access status
 */
function extractOpenAccessStatus($entry) {
    if (isset($entry['openAccess']['openAccessStatus'])) {
        return strtolower($entry['openAccess']['openAccessStatus']) === 'all' || strtolower($entry['openAccess']['openAccessStatus']) === 'hybrid';
    }
    return false;
}

/**
 * Extract country
 */
function extractCountry($entry) {
    if (isset($entry['dc:coverage'])) {
        return $entry['dc:coverage'];
    }
    return null;
}

/**
 * Extract publication type
 */
function extractPublicationType($entry) {
    if (isset($entry['publicationType']['$'])) {
        return $entry['publicationType']['$'];
    }
    return 'Journal';
}

/**
 * Gabungkan metrik Scopus (bila ada) dengan data nyata Sciecola menjadi respons profil jurnal.
 *
 * Hanya data yang benar-benar diketahui yang diisi; sisanya null (dulu ada nilai karangan seperti
 * language "English", frequency "Regular", established = tahun ini, eissn = issn).
 *  - sources.scopus : metrik dari Scopus/sangia-apis berhasil diambil
 *  - sources.local  : jurnal ada di database Sciecola (artikel, SDG, sitasi, penulis)
 */
function buildJournalProfileResponse($scopusData, $sdgData = [], bool $fromScopus = true) {
    if (empty($scopusData['success'])) {
        throw new Exception($scopusData['error'] ?? 'Failed to fetch journal data', 500);
    }
    $local = $sdgData['journal'] ?? [];
    $real  = fn ($v) => ($v === null || $v === '' || $v === 'N/A') ? null : $v;

    $pIssn = \Sciecola\Journal\IssnResolver::normalize($local['issn'] ?? null)
        ?? \Sciecola\Journal\IssnResolver::normalize($scopusData['issn'] ?? null);
    $eIssn = \Sciecola\Journal\IssnResolver::normalize($local['e_issn'] ?? null);
    if ($eIssn === $pIssn) {
        $eIssn = null;
    }

    $articles  = (int) ($sdgData['total_articles'] ?? 0);
    $citations = (int) ($sdgData['total_citations'] ?? 0);
    $sdgDistribution = $sdgData['sdg_distribution'] ?? [];
    $subjects  = array_values(array_filter((array) ($scopusData['subject_areas'] ?? [])));

    return [
        'status'             => 'success',
        'id'                 => $pIssn ?? $eIssn,
        'name'               => $real($scopusData['title'] ?? null) ?? $real($local['title'] ?? null) ?? 'Unknown Journal',
        'issn'               => $pIssn ?? $eIssn,
        'pissn'              => $pIssn,
        'eissn'              => $eIssn,
        'publisher'          => $real($scopusData['publisher'] ?? null) ?? $real($local['publisher'] ?? null),
        'website'            => null,
        'subject'            => $subjects[0] ?? null,
        'country'            => $real($scopusData['country'] ?? null) ?? $real($local['country'] ?? null),

        // Data Sciecola (artikel yang dipetakan ke SDG)
        'totalArticles'      => $articles,
        'articlesWithSdg'    => (int) ($sdgData['articles_with_sdg'] ?? 0),
        'totalAuthors'       => (int) ($sdgData['total_authors'] ?? 0),
        'totalCitations'     => $citations,
        'citationsPerArticle' => $articles > 0 ? round($citations / $articles, 2) : null,
        'hIndex'             => $sdgData['h_index'] ?? null,
        'sdgsCovered'        => count($sdgDistribution),
        'firstYear'          => $sdgData['first_year'] ?? null,
        'lastYear'           => $sdgData['last_year'] ?? null,

        // Metrik Scopus (null bila tidak tersedia)
        'citescore'          => $scopusData['citescore'] ?? null,
        'citeScoreYear'      => $scopusData['citescore_year'] ?? null,
        'quartile'           => $real($scopusData['quartile'] ?? null),
        'quartileYear'       => $scopusData['quartile_year'] ?? null,
        'sjr'                => $scopusData['sjr'] ?? null,
        'snip'               => $scopusData['snip'] ?? null,
        'coverageStart'      => $scopusData['coverage_start'] ?? null,
        'coverageEnd'        => $scopusData['coverage_end'] ?? null,
        'openAccess'         => $fromScopus ? ($scopusData['open_access'] ?? null) : null,
        'publicationType'    => $fromScopus ? $real($scopusData['publication_type'] ?? null) : null,
        'scopusId'           => $scopusData['scopus_id'] ?? ($local['scopus_source_id'] ?? null),
        'sintaGrade'         => $real($local['sinta_grade'] ?? null),
        'subjectAreas'       => $subjects,

        'sdgDistribution'    => $sdgDistribution,
        'publicationTrend'   => $sdgData['publication_trend'] ?? [],
        'topArticles'        => $sdgData['top_articles'] ?? [],
        'topAuthors'         => $sdgData['top_authors'] ?? [],
        'indexing'           => !empty($scopusData['scopus_id']) || ($fromScopus && $scopusData['citescore'] !== null) ? ['Scopus'] : [],

        'sources'            => ['scopus' => $fromScopus, 'local' => !empty($local)],
        'timestamp'          => date('c'),
        'api_version'        => 'v1.1.0',
    ];
}

/**
 * Generate sample SDG distribution
 */
function generateSampleSDGDistribution() {
    return [
        ['name' => 'Climate Action', 'value' => 15, 'color' => '#10b981', 'sdg' => 13],
        ['name' => 'Sustainable Cities', 'value' => 12, 'color' => '#f59e0b', 'sdg' => 11],
        ['name' => 'Good Health', 'value' => 10, 'color' => '#ef4444', 'sdg' => 3],
        ['name' => 'Clean Energy', 'value' => 8, 'color' => '#fbbf24', 'sdg' => 7],
        ['name' => 'Quality Education', 'value' => 6, 'color' => '#3b82f6', 'sdg' => 4],
        ['name' => 'Others', 'value' => 10, 'color' => '#6b7280', 'sdg' => 0],
    ];
}

/**
 * Generate sample publication trend
 */
function generateSamplePublicationTrend() {
    $trend = [];
    $currentYear = (int)date('Y');

    for ($i = 6; $i >= 0; $i--) {
        $year = $currentYear - $i;
        $trend[] = [
            'year'  => (string)$year,
            'count' => 40 + ($i * 8),
        ];
    }

    return $trend;
}

/**
 * Generate sample citation trend
 */
function generateSampleCitationTrend() {
    $trend = [];
    $currentYear = (int)date('Y');

    for ($i = 6; $i >= 0; $i--) {
        $year = $currentYear - $i;
        $trend[] = [
            'year'      => (string)$year,
            'citations' => 300 + ($i * 150),
        ];
    }

    return $trend;
}

/**
 * Sanitize ID from journal name
 */
function sanitizeId($name) {
    $id = strtolower($name);
    $id = preg_replace('/[^a-z0-9]+/', '-', $id);
    $id = trim($id, '-');
    return $id;
}

/**
 * Data jurnal dari database Sciecola berdasarkan ISSN (cetak atau elektronik).
 * Semua angka dihitung dari artikel jurnal yang tersimpan di Sciecola (tabel publications,
 * work_sdgs, publication_authors), bukan dari Scopus.
 * @return array|null null bila jurnal tidak ada di database
 */
function fetchLocalJournalData($issn) {
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) return null;
    $clean = strtoupper(str_replace('-', '', $issn));
    $dash  = substr($clean, 0, 4) . '-' . substr($clean, 4);
    try {
        $st = $pdo->prepare('SELECT * FROM journals WHERE issn IN (?, ?) OR e_issn IN (?, ?) LIMIT 1');
        $st->execute([$dash, $clean, $dash, $clean]);
        $j = $st->fetch(PDO::FETCH_ASSOC);
        if (!$j) return null;
        $jid = (int) $j['id'];

        // Sitasi per artikel → total, h-index (h artikel dengan ≥ h sitasi)
        $cs = $pdo->prepare('SELECT citation_count FROM publications WHERE journal_id = ? ORDER BY citation_count DESC');
        $cs->execute([$jid]);
        $cites = array_map('intval', $cs->fetchAll(PDO::FETCH_COLUMN));
        $h = 0;
        foreach ($cites as $i => $c) {
            if ($c >= $i + 1) $h = $i + 1; else break;
        }

        $au = $pdo->prepare('SELECT COUNT(DISTINCT pa.name) FROM publication_authors pa JOIN publications p ON p.doi = pa.doi WHERE p.journal_id = ?');
        $au->execute([$jid]);

        $withSdg = $pdo->prepare('SELECT COUNT(DISTINCT ws.doi) FROM work_sdgs ws JOIN publications p ON p.doi = ws.doi WHERE p.journal_id = ?');
        $withSdg->execute([$jid]);
        $articlesWithSdg = (int) $withSdg->fetchColumn();

        // Per tahun terbit: jumlah artikel, artikel ber-SDG, sitasi
        $tr = $pdo->prepare(
            'SELECT p.publication_year AS y, COUNT(*) AS n, COALESCE(SUM(p.citation_count), 0) AS c,
                    SUM(CASE WHEN EXISTS (SELECT 1 FROM work_sdgs ws WHERE ws.doi = p.doi) THEN 1 ELSE 0 END) AS s
             FROM publications p
             WHERE p.journal_id = ? AND p.publication_year IS NOT NULL
             GROUP BY p.publication_year ORDER BY p.publication_year'
        );
        $tr->execute([$jid]);
        $trend = array_map(fn ($r) => [
            'year'      => (string) $r['y'],
            'articles'  => (int) $r['n'],
            'withSdg'   => (int) $r['s'],
            'citations' => (int) $r['c'],
        ], $tr->fetchAll(PDO::FETCH_ASSOC));

        // SDG: jumlah artikel per SDG; share = bagian dari artikel jurnal (satu artikel bisa >1 SDG)
        $sd = $pdo->prepare('SELECT ws.sdg_number AS sdg, COUNT(DISTINCT ws.doi) AS n FROM work_sdgs ws JOIN publications p ON p.doi = ws.doi WHERE p.journal_id = ? GROUP BY ws.sdg_number ORDER BY n DESC, ws.sdg_number');
        $sd->execute([$jid]);
        $rows = $sd->fetchAll(PDO::FETCH_ASSOC);
        $labelSum = max(1, array_sum(array_column($rows, 'n')));
        $total = max(1, count($cites));
        $dist = array_map(fn ($r) => [
            'sdg'   => (int) $r['sdg'],
            'name'  => 'SDG ' . (int) $r['sdg'],
            'value' => (int) round($r['n'] / $labelSum * 100),   // % dari seluruh label SDG
            'share' => round($r['n'] / $total * 100, 1),          // % dari artikel jurnal
            'count' => (int) $r['n'],
        ], $rows);

        // Artikel paling banyak disitasi + penulis + SDG-nya
        $ta = $pdo->prepare('SELECT doi, title, publication_year, citation_count FROM publications WHERE journal_id = ? ORDER BY citation_count DESC, publication_year DESC, doi LIMIT 10');
        $ta->execute([$jid]);
        $topRows = $ta->fetchAll(PDO::FETCH_ASSOC);
        $authSt = $pdo->prepare('SELECT name, orcid FROM publication_authors WHERE doi = ? ORDER BY sequence, id LIMIT 4');
        $sdgSt  = $pdo->prepare('SELECT DISTINCT sdg_number FROM work_sdgs WHERE doi = ? ORDER BY sdg_number');
        $top = [];
        foreach ($topRows as $r) {
            $authSt->execute([$r['doi']]);
            $sdgSt->execute([$r['doi']]);
            $top[] = [
                'doi'       => $r['doi'],
                'title'     => $r['title'],
                'year'      => $r['publication_year'] !== null ? (int) $r['publication_year'] : null,
                'citations' => (int) $r['citation_count'],
                'authors'   => array_map(fn ($a) => ['name' => $a['name'], 'orcid' => $a['orcid'] ?: null], $authSt->fetchAll(PDO::FETCH_ASSOC)),
                'sdgs'      => array_map('intval', $sdgSt->fetchAll(PDO::FETCH_COLUMN)),
            ];
        }

        // Penulis dengan artikel terbanyak di jurnal ini
        $tp = $pdo->prepare(
            'SELECT pa.name, MAX(pa.orcid) AS orcid, COUNT(DISTINCT pa.doi) AS n
             FROM publication_authors pa JOIN publications p ON p.doi = pa.doi
             WHERE p.journal_id = ?
             GROUP BY pa.name ORDER BY n DESC, pa.name LIMIT 8'
        );
        $tp->execute([$jid]);
        $authors = array_map(fn ($r) => ['name' => $r['name'], 'orcid' => $r['orcid'] ?: null, 'articles' => (int) $r['n']], $tp->fetchAll(PDO::FETCH_ASSOC));

        $years = array_map(fn ($t) => (int) $t['year'], $trend);

        return [
            'journal'           => $j,
            'total_articles'    => count($cites),
            'articles_with_sdg' => $articlesWithSdg,
            'total_citations'   => array_sum($cites),
            'total_authors'     => (int) $au->fetchColumn(),
            'h_index'           => $h,
            'first_year'        => $years ? min($years) : null,
            'last_year'         => $years ? max($years) : null,
            'publication_trend' => $trend,
            'sdg_distribution'  => $dist,
            'top_articles'      => $top,
            'top_authors'       => $authors,
        ];
    } catch (Throwable $e) {
        error_log('[journal_profile] data lokal: ' . $e->getMessage());
        return null;
    }
}

/** Kerangka data Scopus kosong untuk jurnal yang hanya ada di database lokal. */
function emptyScopusData($issn, array $local) {
    $j = $local['journal'] ?? [];
    return [
        'success' => true, 'issn' => $j['issn'] ?? $issn, 'title' => $j['title'] ?? 'Unknown Journal',
        'publisher' => $j['publisher'] ?? null, 'scopus_id' => null, 'subject_areas' => [],
        'citescore' => isset($j['cite_score']) ? (float) $j['cite_score'] : null, 'citescore_year' => null,
        'quartile' => isset($j['quartile']) ? 'Q' . (int) $j['quartile'] : null, 'quartile_year' => null,
        'sjr' => isset($j['sjr_score']) ? (float) $j['sjr_score'] : null, 'snip' => isset($j['snip_score']) ? (float) $j['snip_score'] : null,
        'coverage_start' => null, 'coverage_end' => null, 'open_access' => null,
        'country' => $j['country'] ?? null, 'publication_type' => 'Journal',
    ];
}

/** Memetakan respons sangia-apis /api/v1/journal/metrics ke bentuk parseScopusResponse(). */
function mapSangiaJournalMetrics(array $res, $issn) {
    $j = $res['journal'] ?? [];
    $m = $res['metrics'] ?? [];
    return [
        'success' => true, 'issn' => $j['issn_print'] ?? $issn, 'title' => $j['title'] ?? 'N/A',
        'publisher' => $j['publisher'] ?? 'N/A', 'scopus_id' => null,
        'subject_areas' => array_values(array_filter(array_map(fn ($a) => $a['name'] ?? null, $m['subject_areas'] ?? []))),
        'citescore' => $m['citescore'] ?? null, 'citescore_year' => null,
        'quartile' => $m['quartile'] ?? null, 'quartile_year' => null,
        'sjr' => $m['sjr'] ?? null, 'snip' => $m['snip'] ?? null,
        'coverage_start' => null, 'coverage_end' => null,
        'open_access' => $j['open_access'] ?? null, 'country' => null,
        'publication_type' => $j['publication_type'] ?? 'Journal',
    ];
}

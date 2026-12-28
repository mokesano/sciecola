<?php
declare(strict_types=1);

/**
 * @file api/wrapper/article_profile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Article Profile API - Aggregates DOI article data with SDG classification and journal metrics.
 *
 * GET /api/article_profile.php?doi=10.xxxx/…[&refresh=true]
 * GET /api/article_profile.php?doi=10.xxxx/…&citations=1
 *     daftar pengutip & referensi tersimpan (citation_links), 200 pertama masing-masing. Bila
 *     daftar lengkap artikel ini belum pernah / sudah lebih dari CITATIONS_FULL_DAYS hari
 *     diambil, sangia-apis GET /api/v1/citation/doi?limit=0 (semua sumber, semua pengutip)
 *     dipanggil dulu dan hasilnya disimpan ke database; sisa pengutip OpenAlex yang belum
 *     terambil dilanjutkan cron aplikasi. Dipanggil halaman artikel setelah profil tampil.
 * GET /api/article_profile.php?doi=…&citations=1[&limit=10..200]
 *     seperti di atas; limit = jumlah butir pertama tiap daftar (bawaan 200).
 * GET /api/article_profile.php?doi=…&citations=1&kind=cited_by|references&offset=N[&limit=10..200]
 *     satu halaman dari daftar tersimpan (pagination daftar referensi & kutipan; bawaan 200).
 * Butir daftar dilengkapi data bibliografi (authors, journal, volume, issue, pages) oleh
 * src/Citation/CitationMeta.php: dari database bila artikelnya ada di Sciecola, selain itu dari
 * Crossref (disimpan di tabel citation_meta).
 *
 * Afiliasi penulis (authors[].aff = nomor indeks, affiliations = daftar indeks bernomor) dari
 * publication_affiliations (harvester afiliasi Sangia APIs; institusi disinkronkan dengan ROR).
 *
 * Sumber data:
 * - Database Sciecola (publications, publication_authors, work_sdgs, journals) bila DOI tersimpan
 * - Mesin SDG lokal (SdgEngine) bila DOI belum ada; hasilnya disimpan ke database lalu dibaca ulang
 * - ISSN jurnal: database (journals.issn/e_issn), atau Crossref bila belum ada
 * - Metrik jurnal (CiteScore, kuartil, SJR, SNIP): tabel journals, diisi cron aplikasi
 *   (src/Journal/JournalMetrics.php). Hanya jurnal yang belum pernah diperiksa yang diambil
 *   langsung dari sangia-apis /api/v1/journal/metrics, dan hasilnya disimpan.
 *
 * Hanya data yang diketahui yang dikirim; yang tidak diketahui bernilai null. Dulu ada nilai
 * karangan: articleType "Research Article", language "English", afiliasi "External Author",
 * hIndex/views/downloads/altmetric 0.
 *
 * @version 1.1.0
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
if (!defined('DB_DATABASE')) require_once ROOT_PATH . '/config/config.php';
require_once ROOT_PATH . '/includes/autoload.php';

/** Hari sebelum daftar pengutip lengkap satu artikel diambil ulang dari semua sumber. */
const CITATIONS_FULL_DAYS = 7;

try {
    if (!isset($_GET['doi']) || trim((string) $_GET['doi']) === '') {
        throw new Exception('Parameter DOI tidak boleh kosong', 400);
    }
    $doi = trim((string) $_GET['doi']);
    $force_refresh = isset($_GET['refresh']) && $_GET['refresh'] === 'true';

    $doi = preg_replace('/^https?:\/\/(dx\.)?doi\.org\//i', '', $doi);
    $doi = trim(preg_replace('/^doi:/i', '', $doi));
    if (!preg_match('/^10\.\d{4,}\//', $doi)) {
        throw new Exception('Format DOI tidak valid. DOI harus diawali dengan "10.xxxx/"', 400);
    }

    if (($_GET['citations'] ?? '') === '1') {
        $kind = in_array($_GET['kind'] ?? '', ['cited_by', 'references'], true) ? (string) $_GET['kind'] : null;
        $limit = max(1, min(200, (int) ($_GET['limit'] ?? 200)));
        $out = $kind === null
            ? articleCitationLinks(strtolower($doi), $limit)
            : articleCitationPage(strtolower($doi), $kind, max(0, (int) ($_GET['offset'] ?? 0)), $limit);
        echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        exit;
    }

    @set_time_limit(60);
    $article = getArticleData($doi, $force_refresh);

    // ISSN jurnal: database dulu, Crossref bila belum ada; lalu metrik Scopus.
    $journalMetrics = [];
    if (!empty($article['journal']['name'])) {
        if (empty($article['journal']['issn'])) {
            $cr = \Sciecola\Journal\IssnResolver::fromCrossref($doi);
            if ($cr) {
                $article['journal']['issn']  = $cr['print'] ?? $cr['electronic'];
                $article['journal']['eissn'] = $article['journal']['eissn'] ?? ($cr['print'] ? $cr['electronic'] : null);
            }
        }
        // Metrik tersimpan dipakai; hanya jurnal yang belum pernah diperiksa yang diambil langsung.
        if (!empty($article['journal']['issn']) && empty($article['journal']['metrics_checked'])) {
            $journalMetrics = fetchScopusJournalData($article['journal']['issn']);
        }
    }

    echo json_encode(buildArticleProfileResponse($article, $journalMetrics), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

} catch (Exception $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 400);
    echo json_encode([
        'status'    => 'error',
        'code'      => $code ?: 400,
        'message'   => $e->getMessage(),
        'timestamp' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
}

// =====================================================================
// HELPER FUNCTIONS
// =====================================================================

/**
 * Pengutip & referensi tersimpan untuk satu artikel; bila daftar lengkapnya belum ada atau
 * sudah lama, diambil lebih dulu lewat sangia-apis /api/v1/citation/doi dan disimpan.
 */
function articleCitationLinks(string $doi, int $limit = 200): array {
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        return ['status' => 'error', 'message' => 'Database tidak tersedia'];
    }
    @set_time_limit(90);
    $store = new \Sciecola\Citation\CitationStore($pdo);
    $st = $pdo->prepare('SELECT citations_full_at, citation_count, citations_by_year FROM publications WHERE doi = ?');
    $st->execute([$doi]);
    $p = $st->fetch(PDO::FETCH_ASSOC);
    $fetched = false;
    $error = null;
    if ($p && \Sciecola\Integration\SangiaApiClient::configured()
        && (empty($p['citations_full_at']) || strtotime((string) $p['citations_full_at']) < time() - CITATIONS_FULL_DAYS * 86400)) {
        if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
        $r = \Sciecola\Integration\SangiaApiClient::citations($doi, 0); // 0 = semua pengutip
        if ($r['code'] === 200 && ($r['data']['status'] ?? '') === 'success') {
            try {
                $store->saveFull($doi, $r['data']);
                $fetched = true;
            } catch (Throwable $e) {
                error_log('[article_profile] citations ' . $doi . ': ' . $e->getMessage());
                $error = 'save';
            }
        } elseif ($r['code'] === 404) {
            $store->markPublication($doi, 'not_found');
            $pdo->prepare('UPDATE publications SET citations_full_at = ? WHERE doi = ?')->execute([date('Y-m-d H:i:s'), $doi]);
        } else {
            $error = 'unavailable';
        }
        $st->execute([$doi]);
        $p = $st->fetch(PDO::FETCH_ASSOC);
    }
    $links = $store->linksFor($doi, $limit);
    $links['cited_by']   = \Sciecola\Citation\CitationMeta::enrich($pdo, $links['cited_by'], 8.0);
    $links['references'] = \Sciecola\Citation\CitationMeta::enrich($pdo, $links['references'], 8.0);
    $byYear = $p ? json_decode((string) ($p['citations_by_year'] ?? ''), true) : null;
    return [
        'status'          => 'success',
        'doi'             => $doi,
        'citations'       => $p ? (int) $p['citation_count'] : null,
        'citationsByYear' => is_array($byYear) && $byYear ? $byYear : null,
        'citedBy'         => $links['cited_by'],
        'citedByTotal'    => $links['cited_by_total'],
        'references'      => $links['references'],
        'referencesTotal' => $links['references_total'],
        'fetchedAt'       => $p['citations_full_at'] ?? null,
        'refreshed'       => $fetched,
        'error'           => $error,
    ];
}

/** Satu halaman (≤ 200) dari pengutip atau referensi tersimpan. */
function articleCitationPage(string $doi, string $kind, int $offset, int $limit = 200): array {
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        return ['status' => 'error', 'message' => 'Database tidak tersedia'];
    }
    $links = (new \Sciecola\Citation\CitationStore($pdo))->linksFor($doi, $limit, $offset, $kind);
    $links[$kind] = \Sciecola\Citation\CitationMeta::enrich($pdo, $links[$kind]);
    return [
        'status' => 'success',
        'doi'    => $doi,
        'kind'   => $kind,
        'offset' => $offset,
        'limit'  => $limit,
        'items'  => $links[$kind],
        'total'  => $links[$kind . '_total'],
    ];
}

/**
 * Afiliasi penulis untuk satu artikel dari publication_affiliations. Institusi yang sama dipakai
 * bersama (satu nomor indeks), urut menurut kemunculan pertama pada urutan penulis.
 * author_position (0-based, urutan authorships) dicocokkan ke publication_authors.sequence (1-based),
 * cadangannya nama penulis. Tabel belum dibuat harvester → tanpa afiliasi.
 * @return array{0:array,1:list<array{n:int,name:string,code:?string,rorId:?string,country:?string,city:?string}>}
 */
function articleAffiliations(PDO $pdo, string $doi, array $authors): array {
    try {
        \Sciecola\Institution\PublicCode::ensure($pdo);
        $merged = \Sciecola\Institution\Canonical::ready($pdo);
        $code = \Sciecola\Institution\PublicCode::COLUMN;
        $st = $pdo->prepare(
            'SELECT pa.author_position, pa.author_name, pa.raw_name, pa.country AS raw_country,
                    COALESCE(m.id, i.id) AS inst_id, COALESCE(m.name, i.name) AS name, COALESCE(m.' . $code . ', i.' . $code . ') AS code,
                    COALESCE(m.ror_id, i.ror_id) AS ror_id, COALESCE(m.country, i.country) AS country, COALESCE(m.city, i.city) AS city
               FROM publication_affiliations pa
               LEFT JOIN institutions i ON i.id = pa.institution_id
               LEFT JOIN institutions m ON ' . ($merged ? 'm.id = i.merged_into' : '1 = 0') . '
              WHERE pa.doi = ? ORDER BY pa.author_position, pa.id'
        );
        $st->execute([strtolower($doi)]);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        return [$authors, []];
    }
    if ($rows === []) {
        return [$authors, []];
    }
    $norm = static fn ($s) => trim(preg_replace('/\s+/', ' ', preg_replace('/[^\p{L}\p{N} ]+/u', ' ', mb_strtolower((string) $s)) ?? '') ?? '');
    $byPos = [];
    $byName = [];
    foreach ($authors as $k => $p) {
        $byPos[(int) ($p['position'] ?? 0)] = $k;
        $byName[$norm($p['name'] ?? '')] ??= $k;
    }
    $perAuthor = [];
    $info = [];
    foreach ($rows as $r) {
        $name = trim((string) ($r['name'] ?? '')) ?: trim((string) ($r['raw_name'] ?? ''));
        if ($name === '') {
            continue;
        }
        $k = $byPos[(int) $r['author_position'] + 1] ?? $byName[$norm($r['author_name'] ?? '')] ?? null;
        if ($k === null) {
            continue;
        }
        $key = $r['inst_id'] !== null ? 'i' . $r['inst_id'] : 'r' . $norm($name);
        $info[$key] ??= [
            'name' => $name, 'code' => !empty($r['code']) ? (string) $r['code'] : null,
            'rorId' => !empty($r['ror_id']) ? (string) $r['ror_id'] : null,
            'country' => !empty($r['country']) ? (string) $r['country'] : (!empty($r['raw_country']) ? (string) $r['raw_country'] : null),
            'city' => !empty($r['city']) ? (string) $r['city'] : null,
        ];
        $perAuthor[$k][$key] = true;
    }
    // nomor indeks menurut urutan penulis
    $index = [];
    foreach (array_keys($authors) as $k) {
        foreach (array_keys($perAuthor[$k] ?? []) as $key) {
            $index[$key] ??= count($index) + 1;
        }
    }
    foreach ($authors as $k => &$p) {
        $p['aff'] = array_map(static fn ($key) => $index[$key], array_keys($perAuthor[$k] ?? []));
    }
    unset($p);
    $list = [];
    foreach ($index as $key => $n) {
        $list[] = ['n' => $n] + $info[$key];
    }
    return [$authors, $list];
}

/**
 * Data artikel + klasifikasi SDG.
 * 1) Database bila DOI sudah tersimpan (dan sudah diklasifikasi atau punya abstrak).
 * 2) Mesin SDG lokal (SdgEngine); hasilnya disimpan ke database lalu dibaca ulang dari sana,
 *    sehingga bentuk datanya sama. SDG kandidat (dievaluasi tetapi di bawah ambang) hanya
 *    tersedia dari jalur ini, karena database menyimpan SDG yang ditetapkan saja.
 */
function getArticleData($doi, $force_refresh = false) {
    $doi = strtolower($doi);

    if (!$force_refresh && ($fromDb = getArticleFromDatabase($doi)) !== null) {
        return $fromDb;
    }

    try {
        $data = \Sciecola\Sdg\SdgEngine::doi($doi, (bool) $force_refresh);
    } catch (Throwable $e) {
        $code = (int) $e->getCode();
        throw new Exception('Analisis SDG gagal: ' . $e->getMessage(), $code >= 400 && $code < 600 ? $code : 502);
    }

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo !== null) {
        try {
            (new \Sciecola\Cache\CacheMigrator($pdo, ROOT_PATH . '/cache'))->migrateData($data, 'article_profile:' . $doi);
        } catch (Throwable $e) {
            // tampilan tetap jalan walau penyimpanan gagal
        }
    }

    $article = getArticleFromDatabase($doi, true) ?? articleFromEngine($data);
    $article['candidates'] = sdgCandidates($data, array_column($article['sdgs'], 'sdg'));
    $article['data_source'] = 'engine';
    return $article;
}

/** Ringkas analisis satu SDG dari mesin (score, level, komponen, bukti). */
function summarizeAnalysis(?array $a): array {
    if (!$a) return ['level' => null, 'components' => null, 'evidence' => [], 'causal' => []];
    $c = $a['components'] ?? [];
    return [
        'level'      => $a['confidence_level'] ?? null,
        'components' => $c ? [
            'keyword'     => isset($c['keyword_score']) ? (float) $c['keyword_score'] : null,
            'similarity'  => isset($c['similarity_score']) ? (float) $c['similarity_score'] : null,
            'substantive' => isset($c['substantive_score']) ? (float) $c['substantive_score'] : null,
            'causal'      => isset($c['causal_score']) ? (float) $c['causal_score'] : null,
        ] : null,
        'evidence'   => array_slice(array_map(fn ($m) => [
            'keyword' => (string) ($m['keyword'] ?? ''),
            'context' => cleanContext((string) ($m['context'] ?? '')),
        ], (array) ($a['evidence']['keyword_matches'] ?? [])), 0, 6),
        // Mesin (detectCausalRelationship) mengirim tiap bukti sebagai array {type, pattern, context},
        // bukan string; strval() pada array memicu "Array to string conversion" dan teks "Array".
        'causal'     => array_slice(array_values(array_filter(array_map(
            fn ($e) => cleanContext(is_array($e) ? (string) ($e['context'] ?? '') : (string) $e),
            (array) ($a['evidence']['causal_relationship'] ?? [])
        ), fn ($s) => $s !== '')), 0, 3),
    ];
}

/** Konteks bukti dari mesin berisi <strong>…</strong>; kirim sebagai teks dengan penanda [[…]]. */
function cleanContext(string $s): string {
    $s = preg_replace('#<strong>(.*?)</strong>#i', '[[$1]]', $s);
    return trim(html_entity_decode(strip_tags((string) $s), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
}

/** SDG yang dianalisis mesin tetapi tidak ditetapkan (di bawah ambang). */
function sdgCandidates(array $data, array $assigned): array {
    $out = [];
    foreach ((array) ($data['detailed_analysis'] ?? []) as $key => $a) {
        $n = (int) preg_replace('/\D/', '', (string) $key);
        if ($n < 1 || $n > 17 || in_array($n, $assigned, true)) continue;
        $out[] = ['sdg' => $n, 'score' => isset($a['score']) ? (float) $a['score'] : null, 'level' => $a['confidence_level'] ?? null];
    }
    usort($out, fn ($x, $y) => ($y['score'] ?? 0) <=> ($x['score'] ?? 0));
    return $out;
}

/** Bentuk artikel dari keluaran mesin bila database tidak bisa dipakai. */
function articleFromEngine(array $d): array {
    $sdgs = [];
    foreach ((array) ($d['sdgs'] ?? []) as $code) {
        $n = (int) preg_replace('/\D/', '', (string) $code);
        if ($n < 1 || $n > 17) continue;
        $key = 'SDG' . $n;
        $sdgs[] = ['sdg' => $n, 'confidence' => isset($d['sdg_confidence'][$key]) ? (float) $d['sdg_confidence'][$key] : null,
                   'contributorType' => $d['contributor_types'][$key] ?? null, 'pathway' => $d['contribution_pathways'][$key] ?? null]
                 + summarizeAnalysis($d['detailed_analysis'][$key] ?? null);
    }
    $authors = [];
    foreach ((array) ($d['authors'] ?? []) as $i => $a) {
        $authors[] = ['name' => is_array($a) ? (string) ($a['name'] ?? '') : (string) $a, 'orcid' => is_array($a) ? ($a['orcid'] ?? null) : null,
                      'position' => $i + 1, 'corresponding' => false];
    }
    return [
        'doi' => $d['doi'] ?? null, 'title' => $d['title'] ?? null, 'abstract' => $d['abstract'] ?? null,
        'type' => null, 'published_date' => $d['published_date'] ?? null,
        'year' => !empty($d['published_date']) ? (int) substr((string) $d['published_date'], 0, 4) : null,
        'volume' => null, 'issue' => null, 'pages' => null, 'publisher' => $d['publisher'] ?? null,
        'authors' => $authors,
        'journal' => ['name' => $d['journal'] ?? null, 'issn' => null, 'eissn' => null, 'in_sciecola' => false],
        'citations' => (int) ($d['cited_by_count'] ?? 0), 'citation_sources' => null, 'citation_rank' => null,
        'sdgs' => $sdgs, 'related' => [], 'classified_at' => null, 'sdg_version' => null,
    ];
}

/**
 * Artikel dari database. null bila DOI belum tersimpan, atau tersimpan tetapi belum pernah
 * diklasifikasi dan tidak punya abstrak (maka mesin dijalankan). $any = true: kembalikan
 * data walau belum diklasifikasi (dipakai setelah mesin selesai).
 */
function getArticleFromDatabase($doi, bool $any = false) {
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) return null;
    try {
        \Sciecola\Citation\CitationSchema::ensure($pdo); // kolom journals.metrics_checked_at dkk.
    } catch (Throwable $e) {
        error_log('[article_profile] schema: ' . $e->getMessage());
    }
    try {
        $st = $pdo->prepare(
            'SELECT p.*, j.title AS journal_title, j.issn AS j_issn, j.e_issn AS j_eissn, j.quartile AS j_quartile,
                    j.cite_score AS j_citescore, j.sjr_score AS j_sjr, j.snip_score AS j_snip, j.sinta_grade AS j_sinta,
                    j.metrics_checked_at AS j_mchecked, j.publisher AS j_publisher, j.quartile_year AS j_qyear,
                    j.scopus_subjects AS j_subjects
             FROM publications p LEFT JOIN journals j ON j.id = p.journal_id WHERE p.doi = ?'
        );
        $st->execute([$doi]);
        $p = $st->fetch(PDO::FETCH_ASSOC);
        if (!$p) return null;

        $st = $pdo->prepare('SELECT sdg_number, sdg_version, confidence, classification_detail, classified_at FROM work_sdgs WHERE doi = ? ORDER BY confidence DESC, sdg_number');
        $st->execute([$doi]);
        $sdgRows = $st->fetchAll(PDO::FETCH_ASSOC);
        if (!$any && $sdgRows === [] && trim((string) $p['abstract']) === '') {
            return null;
        }

        $sdgs = []; $seen = []; $classifiedAt = null; $version = null;
        foreach ($sdgRows as $r) {
            $n = (int) $r['sdg_number'];
            if (isset($seen[$n])) continue; // versi klasifikasi lain untuk SDG yang sama
            $seen[$n] = true;
            $detail = json_decode((string) $r['classification_detail'], true) ?: [];
            $sdgs[] = [
                'sdg'             => $n,
                'confidence'      => $r['confidence'] !== null ? (float) $r['confidence'] : null,
                'contributorType' => $detail['contributor_type'] ?? null,
                'pathway'         => $detail['contribution_pathway'] ?? null,
            ] + summarizeAnalysis($detail['analysis'] ?? null);
            $classifiedAt = max((string) $classifiedAt, (string) $r['classified_at']) ?: null;
            $version ??= $r['sdg_version'];
        }

        $st = $pdo->prepare('SELECT name, orcid, sequence, is_corresponding FROM publication_authors WHERE doi = ? ORDER BY sequence, id');
        $st->execute([$doi]);
        $authors = array_map(fn ($a) => [
            'name' => $a['name'], 'orcid' => $a['orcid'] ?: null,
            'position' => (int) $a['sequence'], 'corresponding' => (bool) $a['is_corresponding'],
        ], $st->fetchAll(PDO::FETCH_ASSOC));

        $raw = json_decode((string) $p['raw_data_json'], true) ?: [];
        $sources = json_decode((string) ($p['citation_sources'] ?? ''), true);
        $year = $p['publication_year'] !== null ? (int) $p['publication_year'] : null;

        // Peringkat sitasi di antara artikel Sciecola yang terbit pada tahun yang sama.
        $rank = null;
        if ($year !== null) {
            $st = $pdo->prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN citation_count < ? THEN 1 ELSE 0 END) AS below FROM publications WHERE publication_year = ?');
            $st->execute([(int) $p['citation_count'], $year]);
            $c = $st->fetch(PDO::FETCH_ASSOC);
            if ((int) $c['n'] > 1) {
                $rank = ['year' => $year, 'cohort' => (int) $c['n'], 'percentile' => (int) round((int) $c['below'] / ((int) $c['n'] - 1) * 100)];
            }
        }

        // Artikel terkait: berbagi SDG terbanyak; jurnal yang sama didahulukan.
        $related = [];
        $nums = array_column($sdgs, 'sdg');
        if ($nums) {
            $place = implode(',', array_fill(0, count($nums), '?'));
            $st = $pdo->prepare(
                "SELECT p.doi, p.title, p.publication_year, p.citation_count, j.title AS journal,
                        COUNT(DISTINCT ws.sdg_number) AS shared,
                        CASE WHEN p.journal_id = ? THEN 1 ELSE 0 END AS same_journal
                 FROM work_sdgs ws JOIN publications p ON p.doi = ws.doi LEFT JOIN journals j ON j.id = p.journal_id
                 WHERE ws.sdg_number IN ($place) AND ws.doi <> ?
                 GROUP BY p.doi, p.title, p.publication_year, p.citation_count, j.title, p.journal_id
                 ORDER BY shared DESC, same_journal DESC, p.citation_count DESC, p.doi
                 LIMIT 6"
            );
            $st->execute(array_merge([(int) ($p['journal_id'] ?? 0)], $nums, [$doi]));
            $rows = $st->fetchAll(PDO::FETCH_ASSOC);
            $sd = $pdo->prepare('SELECT DISTINCT sdg_number FROM work_sdgs WHERE doi = ? ORDER BY sdg_number');
            foreach ($rows as $r) {
                $sd->execute([$r['doi']]);
                $related[] = [
                    'doi' => $r['doi'], 'title' => $r['title'],
                    'year' => $r['publication_year'] !== null ? (int) $r['publication_year'] : null,
                    'citations' => (int) $r['citation_count'], 'journal' => $r['journal'] ?: null,
                    'shared' => (int) $r['shared'], 'sameJournal' => (bool) $r['same_journal'],
                    'sdgs' => array_map('intval', $sd->fetchAll(PDO::FETCH_COLUMN)),
                ];
            }
        }

        $norm = fn ($v) => \Sciecola\Journal\IssnResolver::normalize($v);
        return [
            'doi'              => $p['doi'],
            'title'            => $p['title'],
            'abstract'         => $p['abstract'] ?: null,
            'type'             => $p['type'] ?: null,
            'published_date'   => $raw['published_date'] ?? null,
            'year'             => $year,
            'volume'           => $p['volume'] ?: null,
            'issue'            => $p['issue'] ?: null,
            'pages'            => $p['pages'] ?: null,
            'publisher'        => $p['publisher'] ?: null,
            'authors'          => $authors,
            'journal'          => [
                'name'        => $p['journal_title'] ?: null,
                'issn'        => $norm($p['j_issn'] ?? null) ?? $norm($p['j_eissn'] ?? null),
                'eissn'       => $norm($p['j_issn'] ?? null) ? $norm($p['j_eissn'] ?? null) : null,
                'quartile'    => !empty($p['j_quartile']) ? 'Q' . (int) $p['j_quartile'] : null,
                'quartile_year' => isset($p['j_qyear']) ? (int) $p['j_qyear'] : null,
                'subjects'    => is_string($p['j_subjects'] ?? null) ? (json_decode($p['j_subjects'], true) ?: []) : [],
                'publisher'   => $p['j_publisher'] ?: null,
                'citescore'   => $p['j_citescore'] !== null ? (float) $p['j_citescore'] : null,
                'sjr'         => $p['j_sjr'] !== null ? (float) $p['j_sjr'] : null,
                'snip'        => $p['j_snip'] !== null ? (float) $p['j_snip'] : null,
                'sinta'       => $p['j_sinta'] ?: null,
                'in_sciecola' => !empty($p['journal_id']),
                'metrics_checked' => !empty($p['j_mchecked']),
            ],
            'citations'        => (int) $p['citation_count'],
            'citation_sources' => is_array($sources) && $sources ? array_map('intval', $sources) : null,
            'citation_rank'    => $rank,
            'sdgs'             => $sdgs,
            'related'          => $related,
            'classified_at'    => $classifiedAt,
            'sdg_version'      => $version,
            'data_source'      => 'database',
        ];
    } catch (Throwable $e) {
        error_log('[article_profile] database: ' . $e->getMessage());
        return null;
    }
}

/**
 * Metrik jurnal dari sangia-apis (GET /api/v1/journal/metrics). [] bila tidak tersedia.
 */
function fetchScopusJournalData($issn) {
    if (empty($issn)) return [];
    try {
        $res = \Sciecola\Integration\SangiaApiClient::journalMetrics($issn);
    } catch (Throwable $e) {
        return [];
    }
    if (!$res) return [];
    \Sciecola\Journal\JournalMetrics::rememberScopus((string) $issn, $res);
    $m = $res['metrics'] ?? [];
    return [
        'quartile'  => $m['quartile'] ?? null,
        'quartile_year' => $m['quartile_year'] ?? null,
        'subjects'  => \Sciecola\Journal\JournalMetrics::subjects($m),
        'publisher' => $res['journal']['publisher'] ?? null,
        'citescore' => $m['citescore'] ?? null,
        'sjr'       => $m['sjr'] ?? null,
        'snip'      => $m['snip'] ?? null,
    ];
}

/** Respons profil artikel. Metrik Scopus menimpa nilai jurnal dari database bila tersedia. */
function buildArticleProfileResponse(array $a, array $scopus = []) {
    $j = $a['journal'] ?? [];
    $q = $scopus['quartile'] ?? $j['quartile'] ?? null;
    if (is_numeric($q)) $q = 'Q' . (int) $q;

    $sdgs = array_map(fn ($s) => $s + ['name' => getSdgName($s['sdg']), 'color' => getSdgColor($s['sdg'])], $a['sdgs'] ?? []);
    usort($sdgs, fn ($x, $y) => ($y['confidence'] ?? -1) <=> ($x['confidence'] ?? -1));

    $keywords = [];
    foreach ($sdgs as $s) {
        foreach ($s['evidence'] as $e) {
            if ($e['keyword'] !== '') $keywords[strtolower($e['keyword'])] = $e['keyword'];
        }
    }

    // sangiaid tiap penulis: milik ORCID-nya, atau sangiaid penulis (per nama) bila tanpa ORCID,
    // sehingga setiap penulis punya profil yang bisa dibuka (/orcid/… atau /sangiaid/…).
    $authors = (array) ($a['authors'] ?? []);
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo !== null && $authors) {
        try {
            $byOrcid = \Sciecola\Researcher\SangiaId::forOrcids($pdo, array_filter(array_column($authors, 'orcid')));
            $byName  = \Sciecola\Researcher\SangiaId::forNames($pdo, array_column(array_filter($authors, fn ($p) => empty($p['orcid'])), 'name'));
            foreach ($authors as &$p) {
                $o = !empty($p['orcid']) ? strtoupper((string) $p['orcid']) : null;
                $p['sangiaId'] = $o !== null ? ($byOrcid[$o] ?? null) : ($byName[(string) ($p['name'] ?? '')] ?? null);
            }
            unset($p);
        } catch (Throwable $e) {
            error_log('[article_profile] sangiaid: ' . $e->getMessage());
        }
    }
    [$authors, $affiliations] = $pdo !== null && $authors ? articleAffiliations($pdo, (string) $a['doi'], $authors) : [$authors, []];

    return [
        'status'          => 'success',
        'doi'             => $a['doi'],
        'title'           => $a['title'],
        'abstract'        => $a['abstract'],
        'type'            => $a['type'],
        'publishedDate'   => $a['published_date'],
        'year'            => $a['year'],
        'volume'          => $a['volume'],
        'issue'           => $a['issue'],
        'pages'           => $a['pages'],
        'publisher'       => $a['publisher'],
        'authors'         => $authors,
        'affiliations'    => $affiliations,
        'journal'         => [
            'name'       => $j['name'] ?? null,
            'issn'       => $j['issn'] ?? null,
            'eissn'      => $j['eissn'] ?? null,
            // Kuartil Scopus berbasis subjek: quartile = terbaik, subjectQuartiles = per subjek
            'quartile'   => $q,
            'quartileYear' => $scopus['quartile_year'] ?? $j['quartile_year'] ?? null,
            'subjectQuartiles' => array_values($scopus['subjects'] ?? $j['subjects'] ?? []),
            'publisher'  => $scopus['publisher'] ?? $j['publisher'] ?? null,
            'citescore'  => $scopus['citescore'] ?? $j['citescore'] ?? null,
            'sjr'        => $scopus['sjr'] ?? $j['sjr'] ?? null,
            'snip'       => $scopus['snip'] ?? $j['snip'] ?? null,
            'sinta'      => $j['sinta'] ?? null,
            'inSciecola' => (bool) ($j['in_sciecola'] ?? false),
            // metrik Scopus tersimpan (cron aplikasi) juga dihitung
            'scopus'     => (bool) $scopus || ($j['citescore'] ?? null) !== null || ($j['sjr'] ?? null) !== null || !empty($j['quartile']),
        ],
        'citations'       => (int) $a['citations'],
        'citationSources' => $a['citation_sources'],
        'citationRank'    => $a['citation_rank'],
        'sdgs'            => $sdgs,
        'candidates'      => array_map(fn ($c) => $c + ['name' => getSdgName($c['sdg'])], $a['candidates'] ?? []),
        'keywords'        => array_values(array_slice($keywords, 0, 15)),
        'related'         => $a['related'],
        'classifiedAt'    => $a['classified_at'],
        'sdgVersion'      => $a['sdg_version'],
        'dataSource'      => $a['data_source'] ?? null,
        'timestamp'       => date('c'),
        'api_version'     => 'v1.1.0',
    ];
}

/**
 * Get SDG name by number
 */
function getSdgName($sdgNum) {
    $names = [
        1  => 'No Poverty',
        2  => 'Zero Hunger',
        3  => 'Good Health & Well-being',
        4  => 'Quality Education',
        5  => 'Gender Equality',
        6  => 'Clean Water & Sanitation',
        7  => 'Affordable & Clean Energy',
        8  => 'Decent Work & Economic Growth',
        9  => 'Industry, Innovation & Infrastructure',
        10 => 'Reduced Inequalities',
        11 => 'Sustainable Cities & Communities',
        12 => 'Responsible Consumption & Production',
        13 => 'Climate Action',
        14 => 'Life Below Water',
        15 => 'Life on Land',
        16 => 'Peace, Justice & Strong Institutions',
        17 => 'Partnerships for the Goals',
    ];
    return $names[$sdgNum] ?? "SDG {$sdgNum}";
}

/**
 * Get SDG color by number
 */
function getSdgColor($sdgNum) {
    $colors = [
        1  => '#e5243b',
        2  => '#dda63b',
        3  => '#4c9f38',
        4  => '#c6192b',
        5  => '#dd3e39',
        6  => '#26bde2',
        7  => '#fccc0a',
        8  => '#a21942',
        9  => '#dd5e89',
        10 => '#dd3e39',
        11 => '#fd6d3d',
        12 => '#bf8b2e',
        13 => '#407d52',
        14 => '#0a97d9',
        15 => '#56c596',
        16 => '#002449',
        17 => '#19486a',
    ];
    return $colors[$sdgNum] ?? '#999999';
}

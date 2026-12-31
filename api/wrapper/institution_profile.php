<?php
declare(strict_types=1);

/**
 * @file api/wrapper/institution_profile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Institution Profile API - Aggregates institution metrics with SDG classification.
 * 
 * Endpoint:
 * GET /api/institution_profile.php?id={kode publik 11 digit}
 *
 * Hanya kode publik (src/Institution/PublicCode.php) yang diterima; id angka urut tidak lagi
 * bisa dipakai dari luar. Semua angka dihitung dari data Sciecola (peneliti yang berafiliasi →
 * publikasi mereka → SDG), bukan dari institution_stats / institution_publication_trend yang
 * tidak pernah diisi untuk institusi hasil migrasi. Tidak ada lagi profil contoh (MIT).
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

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
    $code = trim((string) ($_GET['id'] ?? ''));
    if (!PublicCode::valid($code)) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'Kode institusi harus 11 angka']);
        exit;
    }
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }
    $id = PublicCode::resolve($pdo, $code);
    if ($id === null) {
        http_response_code(404);
        echo json_encode(['status' => 'error', 'message' => 'Institusi tidak ditemukan']);
        exit;
    }
    echo json_encode(getInstitutionProfile($pdo, $id), JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    $c = (int) $e->getCode();
    http_response_code($c >= 400 && $c < 600 ? $c : 500);
    error_log('[institution_profile] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $c === 503 ? $e->getMessage() : 'Profil institusi gagal dimuat']);
}

function profileNz($v): ?int {
    return $v === null || $v === '' || (int) $v === 0 ? null : (int) $v;
}

function getInstitutionProfile(PDO $pdo, int $id): array {
    $st = $pdo->prepare('SELECT * FROM institutions WHERE id = ?');
    $st->execute([$id]);
    $inst = $st->fetch(PDO::FETCH_ASSOC);

    // Publikasi unik institusi: DOI yang salah satu penulisnya peneliti berafiliasi ke institusi ini.
    // Keanggotaan = afiliasi utama + semua afiliasi artikel terbaru (peneliti berafiliasi ganda
    // terhitung di setiap institusinya) — Sciecola\Institution\Canonical::membersSql.
    $members = \Sciecola\Institution\Canonical::membersSql($pdo);
    $pubSql = 'SELECT DISTINCT p.doi, p.title, p.publication_year, p.citation_count, p.journal_id
               FROM (' . $members . ') m
               JOIN publication_authors pa ON pa.orcid = m.orcid
               JOIN publications p ON p.doi = pa.doi
               WHERE m.institution_id = ?';
    $st = $pdo->prepare($pubSql . ' ORDER BY p.citation_count DESC, p.publication_year DESC, p.doi');
    $st->execute([$id]);
    $pubs = $st->fetchAll(PDO::FETCH_ASSOC);
    $dois = array_column($pubs, 'doi');

    // h-index & i10 dari sitasi publikasi unik
    $h = 0; $i10 = 0;
    foreach ($pubs as $k => $p) {
        $c = (int) $p['citation_count'];
        if ($c >= $k + 1) $h = $k + 1;
        if ($c >= 10) $i10++;
    }
    $citations = array_sum(array_map(fn ($p) => (int) $p['citation_count'], $pubs));

    // SDG per publikasi
    $sdgOf = [];
    if ($dois) {
        foreach (array_chunk($dois, 500) as $chunk) {
            $place = implode(',', array_fill(0, count($chunk), '?'));
            $q = $pdo->prepare("SELECT DISTINCT doi, sdg_number FROM work_sdgs WHERE doi IN ($place)");
            $q->execute($chunk);
            foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $sdgOf[$r['doi']][] = (int) $r['sdg_number'];
            }
        }
    }
    $total = count($pubs);
    $sdgCount = [];
    $years = [];
    foreach ($pubs as $p) {
        foreach (array_unique($sdgOf[$p['doi']] ?? []) as $n) $sdgCount[$n] = ($sdgCount[$n] ?? 0) + 1;
        if ($p['publication_year'] !== null) {
            $y = (int) $p['publication_year'];
            $years[$y] ??= ['year' => $y, 'publications' => 0, 'withSdg' => 0, 'citations' => 0];
            $years[$y]['publications']++;
            $years[$y]['citations'] += (int) $p['citation_count'];
            if (!empty($sdgOf[$p['doi']])) $years[$y]['withSdg']++;
        }
    }
    ksort($years);
    arsort($sdgCount);
    $sdgList = [];
    foreach ($sdgCount as $n => $c) {
        $sdgList[] = ['sdg' => (int) $n, 'articles' => $c, 'share' => $total ? round($c / $total * 100, 1) : 0];
    }
    $withSdg = count(array_filter($pubs, fn ($p) => !empty($sdgOf[$p['doi']])));

    // Peneliti berafiliasi: artikel & sitasi di Sciecola. h-index dihitung dari publikasi tercatat
    // (Metrics::all, sumber yang sama dengan /researchers, Leaderboard, Top Researchers, dan panel
    // Hirsch) — kolom researchers.h_index sering kosong untuk peneliti hasil migrasi sehingga
    // sebelumnya tampil "—".
    $st = $pdo->prepare(
        'SELECT r.orcid, r.name, r.h_index, COUNT(DISTINCT p.doi) AS n, COALESCE(SUM(p.citation_count), 0) AS c
         FROM researchers r
         JOIN (' . $members . ') m ON m.orcid = r.orcid
         LEFT JOIN publication_authors pa ON pa.orcid = r.orcid
         LEFT JOIN publications p ON p.doi = pa.doi
         WHERE m.institution_id = ?
         GROUP BY r.orcid, r.name, r.h_index
         ORDER BY n DESC, c DESC, r.name
         LIMIT 12'
    );
    $st->execute([$id]);
    $metrics = \Sciecola\Researcher\Metrics::all($pdo);
    $researchers = array_map(fn ($r) => [
        'orcid' => $r['orcid'], 'name' => $r['name'], 'articles' => (int) $r['n'],
        'citations' => (int) $r['c'],
        // null hanya bila peneliti belum punya publikasi tercatat; 0 adalah nilai sah.
        'hIndex' => isset($metrics[strtoupper((string) $r['orcid'])]) ? (int) $metrics[strtoupper((string) $r['orcid'])]['h'] : null,
    ], $st->fetchAll(PDO::FETCH_ASSOC));
    $st = $pdo->prepare('SELECT COUNT(DISTINCT m.orcid) FROM (' . $members . ') m WHERE m.institution_id = ?');
    $st->execute([$id]);
    $researcherTotal = (int) $st->fetchColumn();

    // Jurnal: semua jurnal publikasi institusi
    $journalCount = [];
    foreach ($pubs as $p) if ($p['journal_id'] !== null) $journalCount[(int) $p['journal_id']] = ($journalCount[(int) $p['journal_id']] ?? 0) + 1;
    arsort($journalCount);
    $journals = [];
    $jq = $pdo->prepare('SELECT title, issn, e_issn FROM journals WHERE id = ?');
    foreach (array_slice($journalCount, 0, 8, true) as $jid => $n) {
        $jq->execute([$jid]);
        if ($j = $jq->fetch(PDO::FETCH_ASSOC)) {
            $journals[] = [
                'name' => $j['title'], 'articles' => $n,
                'issn' => \Sciecola\Journal\IssnResolver::normalize($j['issn']) ?? \Sciecola\Journal\IssnResolver::normalize($j['e_issn']),
            ];
        }
    }

    // Publikasi teratas (unik) + jurnal + SDG
    $jt = $pdo->prepare('SELECT title, issn, e_issn FROM journals WHERE id = ?');
    $top = [];
    foreach (array_slice($pubs, 0, 10) as $p) {
        $jn = null; $ji = null;
        if ($p['journal_id'] !== null) {
            $jt->execute([(int) $p['journal_id']]);
            if ($j = $jt->fetch(PDO::FETCH_ASSOC)) {
                $jn = $j['title'];
                $ji = \Sciecola\Journal\IssnResolver::normalize($j['issn']) ?? \Sciecola\Journal\IssnResolver::normalize($j['e_issn']);
            }
        }
        $top[] = [
            'doi' => $p['doi'], 'title' => $p['title'],
            'year' => $p['publication_year'] !== null ? (int) $p['publication_year'] : null,
            'citations' => (int) $p['citation_count'], 'journal' => $jn, 'journalIssn' => $ji,
            'sdgs' => array_values(array_unique($sdgOf[$p['doi']] ?? [])),
        ];
    }

    // Kolaborasi: institusi lain yang penelitinya menulis bersama pada DOI yang sama
    $st = $pdo->prepare(
        'SELECT i2.' . PublicCode::COLUMN . ' AS code, i2.name, i2.country, COUNT(DISTINCT pa2.doi) AS shared
         FROM (' . $pubSql . ') mine
         JOIN publication_authors pa2 ON pa2.doi = mine.doi
         JOIN (' . $members . ') r2 ON r2.orcid = pa2.orcid
         JOIN institutions i2 ON i2.id = r2.institution_id
         WHERE r2.institution_id <> ?
         GROUP BY i2.id, i2.' . PublicCode::COLUMN . ', i2.name, i2.country
         ORDER BY shared DESC, i2.name
         LIMIT 10'
    );
    $st->execute([$id, $id]);
    $collab = array_map(fn ($r) => ['id' => $r['code'], 'name' => $r['name'], 'country' => $r['country'] ?: null, 'shared' => (int) $r['shared']],
        $st->fetchAll(PDO::FETCH_ASSOC));

    $st = $pdo->prepare(
        'SELECT COUNT(DISTINCT r2.institution_id)
         FROM (' . $pubSql . ') mine
         JOIN publication_authors pa2 ON pa2.doi = mine.doi
         JOIN (' . $members . ') r2 ON r2.orcid = pa2.orcid
         WHERE r2.institution_id <> ?'
    );
    $st->execute([$id, $id]);
    $collabTotal = (int) $st->fetchColumn();

    $news = [];
    try {
        $st = $pdo->prepare('SELECT title, description, image_url, category, news_date FROM institution_news WHERE institution_id = ? ORDER BY news_date DESC LIMIT 5');
        $st->execute([$id]);
        $news = array_map(fn ($r) => [
            'title' => $r['title'], 'description' => mb_substr((string) $r['description'], 0, 200),
            'image' => $r['image_url'] ?: null, 'category' => $r['category'] ?: null, 'date' => $r['news_date'],
        ], $st->fetchAll(PDO::FETCH_ASSOC));
    } catch (Throwable) {
        // tabel institution_news belum ada
    }

    $yearKeys = array_keys($years);
    return [
        'status' => 'success',
        'institution' => [
            'id'          => $inst[PublicCode::COLUMN],
            'name'        => $inst['name'],
            'acronym'     => $inst['acronym'] ?: null,
            'type'        => ($inst['type'] ?? null) ?: null,
            'country'     => $inst['country'] ?: null,
            'city'        => $inst['city'] ?: null,
            'website'     => $inst['website_url'] ?: null,
            'logo'        => ($inst['logo_url'] ?? null) ?: null,
            'motto'       => ($inst['motto'] ?? null) ?: null,
            'rector'      => ($inst['rector_name'] ?? null) ?: null,
            'established' => profileNz($inst['established_year'] ?? null),
            'faculties'   => profileNz($inst['faculties_count'] ?? null),
            'students'    => profileNz($inst['students_count'] ?? null),
            'lecturers'   => profileNz($inst['lecturers_count'] ?? null),
            'rorId'       => ($inst['ror_id'] ?? null) ?: null,
            'scopusId'    => ($inst['scopus_affil_id'] ?? null) ?: null,
        ],
        'statistics' => [
            'researchers'    => $researcherTotal,
            'publications'   => $total,
            'withSdg'        => $withSdg,
            'citations'      => $citations,
            'cpp'            => $total ? round($citations / $total, 2) : null,
            'hIndex'         => $h,
            'i10Index'       => $i10,
            'sdgCount'       => count($sdgList),
            'journals'       => count($journalCount),
            'collaborations' => $collabTotal,
            'firstYear'      => $yearKeys ? min($yearKeys) : null,
            'lastYear'       => $yearKeys ? max($yearKeys) : null,
        ],
        'publication_trend' => array_values($years),
        'sdgs'              => $sdgList,
        'top_researchers'   => $researchers,
        'top_publications'  => $top,
        'journals'          => $journals,
        'collaborators'     => $collab,
        'news'              => $news,
        'timestamp'         => date('c'),
    ];
}

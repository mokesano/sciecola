<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Throwable;

/**
 * @file src/Researcher/HirschAnalysis.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Konteks h-index & i10-index seorang peneliti atau institusi (panel samping kurva Hirsch,
 *        api/wrapper/researcher_hirsch.php) — dihitung dari karya ber-DOI di database Sciecola.
 *
 * Menjawab "mengapa nilainya demikian" dan menambal tiga keterbatasan kurva Hirsch biasa:
 *  1. Umur karya & bidang ilmu — setiap karya dibandingkan dengan rata-rata sitasi karya di
 *     database Sciecola yang terbit di TAHUN YANG SAMA dan di BIDANG YANG SAMA (area subjek
 *     Scopus/ASJC jurnalnya; bila tidak diketahui → semua bidang tahun itu). Hasilnya indeks
 *     sitasi relatif (RCI: 1 = setara rata-rata seangkatan sebidang), rata-ratanya (MNCS), dan
 *     porsi karya di atas rata-rata. Ditambah m-quotient (h / lama berkarya, Hirsch 2005).
 *  2. Arah waktu — h-index, i10-index, dan sitasi yang diterima per tahun. Sitasi kumulatif
 *     sebuah karya pada akhir tahun Y = sitasi sekarang − sitasi yang datang setelah Y
 *     (publications.citations_by_year dari OpenAlex; cadangan citation_links.citing_year).
 *     Porsi sitasi yang tahunnya diketahui dilaporkan sebagai cakupan.
 *  3. Jumlah dokumen pengutip yang berbeda (citation_links) di samping jumlah sitasi.
 * Pembanding (baseline) disimpan di analytics_snapshots (snapshot_type citation_baseline) 24 jam.
 */
final class HirschAnalysis
{
    /** Area subjek ASJC (dua digit pertama kode subjek Scopus). */
    public const ASJC = [
        '10' => 'Multidisciplinary', '11' => 'Agricultural and Biological Sciences', '12' => 'Arts and Humanities',
        '13' => 'Biochemistry, Genetics and Molecular Biology', '14' => 'Business, Management and Accounting',
        '15' => 'Chemical Engineering', '16' => 'Chemistry', '17' => 'Computer Science', '18' => 'Decision Sciences',
        '19' => 'Earth and Planetary Sciences', '20' => 'Economics, Econometrics and Finance', '21' => 'Energy',
        '22' => 'Engineering', '23' => 'Environmental Science', '24' => 'Immunology and Microbiology',
        '25' => 'Materials Science', '26' => 'Mathematics', '27' => 'Medicine', '28' => 'Neuroscience', '29' => 'Nursing',
        '30' => 'Pharmacology, Toxicology and Pharmaceutics', '31' => 'Physics and Astronomy', '32' => 'Psychology',
        '33' => 'Social Sciences', '34' => 'Veterinary', '35' => 'Dentistry', '36' => 'Health Professions',
    ];
    /** Karya minimal dalam satu kelompok tahun×bidang agar rata-ratanya dipakai sebagai pembanding. */
    private const MIN_BASELINE = 10;
    private const MAX_CURVE = 500;

    /** @return array<string,mixed>|null null bila peneliti tidak punya karya ber-DOI di database */
    public static function forOrcid(PDO $pdo, string $orcid, bool $hideTitles = false): ?array
    {
        $st = $pdo->prepare(
            'SELECT DISTINCT p.doi, p.title, p.publication_year, p.citation_count, p.citations_by_year, p.journal_id
               FROM publication_authors pa JOIN publications p ON p.doi = pa.doi WHERE pa.orcid = ?'
        );
        $st->execute([strtoupper($orcid)]);
        return self::analyze($pdo, $st->fetchAll(PDO::FETCH_ASSOC), $hideTitles);
    }

    /** Institusi: karya peneliti anggotanya (afiliasi utama + artikel terbaru) dan karya ber-afiliasi institusi itu. */
    public static function forInstitution(PDO $pdo, int $institutionId): ?array
    {
        $members = class_exists(\Sciecola\Institution\Canonical::class)
            ? \Sciecola\Institution\Canonical::membersSql($pdo)
            : 'SELECT orcid, institution_id FROM researchers WHERE institution_id IS NOT NULL';
        $sql = 'SELECT DISTINCT p.doi, p.title, p.publication_year, p.citation_count, p.citations_by_year, p.journal_id
                  FROM (' . $members . ') m JOIN publication_authors pa ON pa.orcid = m.orcid JOIN publications p ON p.doi = pa.doi
                 WHERE m.institution_id = ?';
        $rows = [];
        $st = $pdo->prepare($sql);
        $st->execute([$institutionId]);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $rows[$r['doi']] = $r;
        }
        try {
            $st = $pdo->prepare(
                'SELECT DISTINCT p.doi, p.title, p.publication_year, p.citation_count, p.citations_by_year, p.journal_id
                   FROM publication_affiliations pf JOIN publications p ON p.doi = pf.doi WHERE pf.institution_id = ?'
            );
            $st->execute([$institutionId]);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $rows[$r['doi']] ??= $r;
            }
        } catch (Throwable) {
            // tabel afiliasi artikel dibuat harvester Sangia APIs
        }
        return self::analyze($pdo, array_values($rows), false);
    }

    /**
     * @param list<array<string,mixed>> $rows doi, title, publication_year, citation_count, citations_by_year, journal_id
     * @return array<string,mixed>|null
     */
    public static function analyze(PDO $pdo, array $rows, bool $hideTitles): ?array
    {
        if ($rows === []) {
            return null;
        }
        $now = (int) date('Y');
        [$base, $journalField] = self::baselines($pdo);

        $works = [];
        foreach ($rows as $r) {
            $y = (int) ($r['publication_year'] ?? 0);
            $y = $y >= 1900 && $y <= $now ? $y : null;
            $c = max(0, (int) ($r['citation_count'] ?? 0));
            $field = $r['journal_id'] !== null ? ($journalField[(int) $r['journal_id']] ?? null) : null;
            $expected = null;
            $ref = null;
            if ($y !== null) {
                if ($field !== null && ($base[$y][$field][0] ?? 0) >= self::MIN_BASELINE) {
                    $expected = $base[$y][$field][1] / $base[$y][$field][0];
                    $ref = 'field';
                } elseif (($base[$y]['*'][0] ?? 0) >= self::MIN_BASELINE) {
                    $expected = $base[$y]['*'][1] / $base[$y]['*'][0];
                    $ref = 'year';
                }
            }
            $byYear = [];
            $raw = json_decode((string) ($r['citations_by_year'] ?? ''), true);
            if (is_array($raw)) {
                foreach ($raw as $yy => $n) {
                    if (is_numeric($yy) && (int) $n > 0) {
                        $byYear[(int) $yy] = (int) $n;
                    }
                }
            }
            $works[strtolower((string) $r['doi'])] = [
                'doi' => strtolower((string) $r['doi']), 'title' => $hideTitles ? null : (string) ($r['title'] ?? ''),
                'year' => $y, 'citations' => $c, 'field' => $field, 'refType' => $ref,
                'expected' => $expected !== null ? round($expected, 2) : null,
                'rci' => $expected !== null && $expected > 0 ? round($c / $expected, 2) : null,
                'byYear' => $byYear,
            ];
        }

        // Dokumen pengutip yang berbeda + cadangan tahun sitasi dari citation_links
        $citing = ['documents' => null, 'links' => null];
        try {
            $dois = array_keys($works);
            $docs = [];
            $links = 0;
            foreach (array_chunk($dois, 400) as $chunk) {
                $st = $pdo->prepare('SELECT citing_doi, cited_doi, citing_year FROM citation_links WHERE cited_doi IN (' . implode(',', array_fill(0, count($chunk), '?')) . ')');
                $st->execute($chunk);
                $fromLinks = [];
                while ($l = $st->fetch(PDO::FETCH_NUM)) {
                    $docs[strtolower((string) $l[0])] = true;
                    $links++;
                    $cd = strtolower((string) $l[1]);
                    if ($l[2] !== null && isset($works[$cd]) && $works[$cd]['byYear'] === []) {
                        $fromLinks[$cd][(int) $l[2]] = ($fromLinks[$cd][(int) $l[2]] ?? 0) + 1;
                    }
                }
                foreach ($fromLinks as $cd => $by) {
                    $works[$cd]['byYear'] = $by;
                    $works[$cd]['yearSource'] = 'links';
                }
            }
            $citing = ['documents' => count($docs), 'links' => $links];
        } catch (Throwable) {
            // tabel citation_links belum ada
        }

        $list = array_values($works);
        usort($list, static fn ($a, $b) => $b['citations'] <=> $a['citations'] ?: (int) $b['year'] <=> (int) $a['year']);
        $cites = array_column($list, 'citations');
        $h = Metrics::hIndex($cites);
        $i10 = count(array_filter($cites, static fn ($c) => $c >= 10));
        $total = array_sum($cites);
        $years = array_filter(array_column($list, 'year'));
        $first = $years ? min($years) : null;

        // Menuju h+1: karya peringkat 1..h+1 yang sitasinya masih di bawah h+1
        $need = 0;
        $candidates = [];
        foreach (array_slice($list, 0, $h + 1) as $i => $w) {
            if ($w['citations'] < $h + 1) {
                $need += $h + 1 - $w['citations'];
                $candidates[] = ['rank' => $i + 1, 'doi' => $hideTitles ? null : $w['doi'], 'title' => $w['title'],
                                 'citations' => $w['citations'], 'gap' => $h + 1 - $w['citations']];
            }
        }
        $nearI10 = [];
        foreach ($list as $w) {
            if ($w['citations'] >= 7 && $w['citations'] < 10) {
                $nearI10[] = ['doi' => $hideTitles ? null : $w['doi'], 'title' => $w['title'], 'citations' => $w['citations'], 'gap' => 10 - $w['citations']];
            }
        }

        // Normalisasi umur & bidang
        $rcis = array_values(array_filter(array_column($list, 'rci'), static fn ($v) => $v !== null));
        $byField = [];
        foreach ($list as $w) {
            $k = $w['field'] ?? '';
            $byField[$k] ??= ['field' => $w['field'], 'name' => $w['field'] !== null ? (self::ASJC[$w['field']] ?? $w['field']) : null, 'works' => 0, 'citations' => 0, 'rciSum' => 0.0, 'rciN' => 0];
            $byField[$k]['works']++;
            $byField[$k]['citations'] += $w['citations'];
            if ($w['rci'] !== null) {
                $byField[$k]['rciSum'] += $w['rci'];
                $byField[$k]['rciN']++;
            }
        }
        $fields = array_map(static fn ($f) => ['field' => $f['field'], 'name' => $f['name'], 'works' => $f['works'], 'citations' => $f['citations'],
                                               'mncs' => $f['rciN'] ? round($f['rciSum'] / $f['rciN'], 2) : null], array_values($byField));
        usort($fields, static fn ($a, $b) => $b['works'] <=> $a['works']);

        // Arah waktu
        $timeline = [];
        $withYears = 0;
        foreach ($list as $w) {
            if ($w['byYear'] !== []) {
                $withYears += $w['citations'];
            }
        }
        if ($first !== null) {
            for ($y = $first; $y <= $now; $y++) {
                $cum = [];
                $received = 0;
                $published = 0;
                foreach ($list as $w) {
                    if ($w['year'] === null || $w['year'] > $y) {
                        continue;
                    }
                    if ($w['year'] === $y) {
                        $published++;
                    }
                    $later = 0;
                    foreach ($w['byYear'] as $yy => $n) {
                        if ($yy > $y) {
                            $later += $n;
                        }
                    }
                    $cum[] = max(0, $w['citations'] - $later);
                    $received += $w['byYear'][$y] ?? 0;
                }
                $timeline[] = [
                    'year' => $y, 'h' => Metrics::hIndex($cum), 'i10' => count(array_filter($cum, static fn ($c) => $c >= 10)),
                    'citations' => $received, 'works' => $published, 'partial' => $y === $now,
                ];
            }
        }

        $curve = [];
        foreach (array_slice($list, 0, self::MAX_CURVE) as $i => $w) {
            $curve[] = ['rank' => $i + 1, 'citations' => $w['citations'], 'year' => $w['year'], 'title' => $w['title'],
                        'doi' => $hideTitles ? null : $w['doi'], 'rci' => $w['rci'], 'expected' => $w['expected'],
                        'field' => $w['field'], 'refType' => $w['refType']];
        }

        return [
            'stats' => [
                'works' => count($list), 'citations' => $total, 'hIndex' => $h, 'i10' => $i10,
                'citingDocuments' => $citing['documents'], 'citationLinks' => $citing['links'],
                'firstYear' => $first, 'mQuotient' => $first !== null ? round($h / max(1, $now - $first + 1), 2) : null,
                'mncs' => $rcis ? round(array_sum($rcis) / count($rcis), 2) : null,
                'aboveAverage' => $rcis ? round(count(array_filter($rcis, static fn ($v) => $v > 1)) / count($rcis) * 100, 1) : null,
                'normalized' => count($rcis),
                'yearCoverage' => $total > 0 ? round($withYears / $total * 100, 1) : null,
                'nextH' => ['need' => $need, 'candidates' => array_slice($candidates, 0, 5)],
                'nearI10' => array_slice($nearI10, 0, 5),
            ],
            'curve'    => $curve,
            'fields'   => array_slice($fields, 0, 8),
            'timeline' => $timeline,
        ];
    }

    /**
     * Rata-rata sitasi per (tahun terbit, area subjek) dari seluruh publikasi di database.
     * @return array{0: array<int, array<string, array{0:int,1:int}>>, 1: array<int,string>} [baseline, journal_id → area]
     */
    public static function baselines(PDO $pdo): array
    {
        static $memo = null;
        if ($memo !== null) {
            return $memo;
        }
        try {
            $st = $pdo->prepare("SELECT data_json FROM analytics_snapshots WHERE snapshot_type = 'citation_baseline' AND entity_type = 'global'
                                   AND entity_id = 'global' AND computed_at > ? ORDER BY computed_at DESC LIMIT 1");
            $st->execute([date('Y-m-d H:i:s', time() - 86400)]);
            $cached = $st->fetchColumn();
            if ($cached !== false) {
                $d = json_decode((string) $cached, true);
                if (isset($d['base'], $d['jf'])) {
                    $base = [];
                    foreach ($d['base'] as $y => $fs) {
                        $base[(int) $y] = $fs;
                    }
                    $jf = [];
                    foreach ($d['jf'] as $id => $f) {
                        $jf[(int) $id] = (string) $f;
                    }
                    return $memo = [$base, $jf];
                }
            }
        } catch (Throwable) {
        }

        $jf = [];
        try {
            foreach ($pdo->query('SELECT id, scopus_subjects FROM journals WHERE scopus_subjects IS NOT NULL')->fetchAll(PDO::FETCH_NUM) as [$id, $json]) {
                $subjects = json_decode((string) $json, true);
                $code = is_array($subjects) ? (string) ($subjects[0]['code'] ?? '') : '';
                if (preg_match('/^(\d{2})\d{2}$/', $code, $m) && isset(self::ASJC[$m[1]])) {
                    $jf[(int) $id] = $m[1];
                }
            }
        } catch (Throwable) {
            // kolom scopus_subjects belum ada → pembanding per tahun saja
        }
        $base = [];
        $st = $pdo->query('SELECT publication_year, journal_id, COUNT(*), SUM(citation_count) FROM publications
                            WHERE publication_year IS NOT NULL GROUP BY publication_year, journal_id');
        while ($r = $st->fetch(PDO::FETCH_NUM)) {
            $y = (int) $r[0];
            $n = (int) $r[2];
            $c = (int) $r[3];
            $base[$y]['*'][0] = ($base[$y]['*'][0] ?? 0) + $n;
            $base[$y]['*'][1] = ($base[$y]['*'][1] ?? 0) + $c;
            $f = $r[1] !== null ? ($jf[(int) $r[1]] ?? null) : null;
            if ($f !== null) {
                $base[$y][$f][0] = ($base[$y][$f][0] ?? 0) + $n;
                $base[$y][$f][1] = ($base[$y][$f][1] ?? 0) + $c;
            }
        }
        try {
            $pdo->prepare("INSERT INTO analytics_snapshots (snapshot_type, entity_type, entity_id, period, data_json) VALUES ('citation_baseline', 'global', 'global', ?, ?)")
                ->execute([date('Y-m-d'), json_encode(['base' => $base, 'jf' => $jf])]);
        } catch (Throwable) {
        }
        return $memo = [$base, $jf];
    }
}

<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Sciecola\Support\CountryGroups;
use Throwable;

/**
 * @file src/Researcher/Ranking.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Data peringkat untuk /top-researchers dan /leaderboard: peneliti, institusi, jurnal.
 *
 * Semua metrik dihitung langsung dari publikasi tercatat (satu DOI dihitung sekali per entitas):
 *   publication_authors (orcid, doi) → publications (sitasi, tahun, jurnal) → work_sdgs.
 * Kolom tersimpan researchers.h_index/citation_count tidak dipakai (sering kosong untuk data
 * migrasi). Negara dinormalkan ke ISO2 (CountryGroups) agar filter kelompok — OECD, BRICS, EU,
 * G7, G20, ASEAN, APEC, lima benua — bekerja untuk kode maupun nama negara.
 *
 * Skor utama peneliti = Sangia Wizdam Score (WizdamScore): hasil sangia-apis yang tersimpan,
 * atau perkiraan dengan rumus yang sama bila peneliti belum pernah dihitung. `score` memuat
 * kontribusi berbobot tiap pilar (akademik, sosial, ekonomi, SDG) dan totalnya.
 */
final class Ranking
{
    /** Sitasi per publikasi hanya dihitung bila publikasi ≥ batas ini (menghindari angka besar dari n kecil). */
    public const CPP_MIN = 5;

    /** @var array<string,mixed> */
    private static array $base = [];

    /** Data dasar sekali per permintaan. */
    private static function base(PDO $pdo): array
    {
        if (self::$base) {
            return self::$base;
        }
        $docs = [];   // doi → [cites, year, journal_id]
        foreach ($pdo->query('SELECT doi, citation_count, publication_year, journal_id FROM publications')->fetchAll(PDO::FETCH_NUM) as [$doi, $c, $y, $j]) {
            $docs[strtolower((string) $doi)] = [(int) $c, $y !== null ? (int) $y : null, $j !== null ? (int) $j : null];
        }
        $byOrcid = []; // orcid → [doi => true]
        $byDoi = [];   // doi → [orcid…]
        foreach ($pdo->query('SELECT DISTINCT orcid, doi FROM publication_authors WHERE orcid IS NOT NULL')->fetchAll(PDO::FETCH_NUM) as [$o, $doi]) {
            $o = strtoupper((string) $o);
            $doi = strtolower((string) $doi);
            if (!isset($docs[$doi])) {
                continue;
            }
            $byOrcid[$o][$doi] = true;
            $byDoi[$doi][] = $o;
        }
        $sdg = []; // doi → [sdg => keyakinan tertinggi (0–1) atau null]
        try {
            foreach ($pdo->query('SELECT doi, sdg_number, MAX(confidence) FROM work_sdgs GROUP BY doi, sdg_number')->fetchAll(PDO::FETCH_NUM) as [$doi, $n, $conf]) {
                $n = (int) $n;
                if ($n >= 1 && $n <= 17) {
                    $sdg[strtolower((string) $doi)][$n] = $conf !== null ? (float) $conf : null;
                }
            }
        } catch (Throwable) {
        }
        return self::$base = compact('docs', 'byOrcid', 'byDoi', 'sdg');
    }

    /** Agregat sekumpulan DOI. */
    private static function agg(array $dois, array $b): array
    {
        $cites = [];
        $years = [];
        $withSdg = 0;
        $perSdg = [];
        foreach ($dois as $doi) {
            [$c, $y] = $b['docs'][$doi];
            $cites[] = $c;
            if ($y !== null && $y >= 1900 && $y <= 2100) $years[] = $y;
            if (!empty($b['sdg'][$doi])) {
                $withSdg++;
                foreach (array_keys($b['sdg'][$doi]) as $n) $perSdg[$n] = ($perSdg[$n] ?? 0) + 1;
            }
        }
        arsort($perSdg);
        $n = count($cites);
        $total = array_sum($cites);
        return [
            'publications' => $n,
            'citations'    => $total,
            'hIndex'       => Metrics::hIndex($cites),
            'i10'          => count(array_filter($cites, static fn ($c) => $c >= 10)),
            'cpp'          => $n >= self::CPP_MIN ? round($total / $n, 2) : null,
            'firstYear'    => $years ? min($years) : null,
            'lastYear'     => $years ? max($years) : null,
            'withSdg'      => $withSdg,
            'sdgShare'     => $n ? round($withSdg / $n * 100, 1) : null,
            'sdgs'         => array_map(static fn ($s, $c) => ['sdg' => (int) $s, 'works' => $c], array_slice(array_keys($perSdg), 0, 3), array_slice(array_values($perSdg), 0, 3)),
            '_sdgSet'      => array_map('intval', array_keys($perSdg)),
        ];
    }

    /**
     * Peneliti ber-ORCID dengan ≥ 1 publikasi tercatat (profil privat disaring).
     *
     * @return list<array<string,mixed>>
     */
    public static function researchers(PDO $pdo): array
    {
        $b = self::base($pdo);
        SangiaId::ensure($pdo);
        \Sciecola\Institution\PublicCode::ensure($pdo); // kolom public_code dipakai di bawah
        $hidden = \Sciecola\Auth\ProfilePrivacy::privateOrcids($pdo);
        $linked = SangiaId::linkedOrcids($pdo);

        $meta = [];
        foreach ($pdo->query(
            'SELECT r.orcid, r.name, r.country, i.name AS inst, i.public_code, i.country AS inst_country, s.sangia_id
             FROM researchers r
             LEFT JOIN institutions i ON i.id = r.institution_id
             LEFT JOIN ' . SangiaId::TABLE . ' s ON s.orcid = r.orcid'
        )->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $meta[strtoupper((string) $r['orcid'])] = $r;
        }

        $rows = [];
        foreach ($b['byOrcid'] as $orcid => $set) {
            $r = $meta[$orcid] ?? null;
            if (!$r || isset($hidden[$orcid])) {
                continue;
            }
            $raw = ($r['country'] ?: $r['inst_country']) ?: null;
            $name = trim((string) $r['name']);
            $rows[$orcid] = [
                'id'          => $r['sangia_id'] ? (string) $r['sangia_id'] : null,
                'orcid'       => $orcid,
                'name'        => ($name === '' || strtoupper($name) === $orcid) ? null : $name,
                'verified'    => isset($linked[$orcid]),
                'institution' => $r['inst'] ? ['name' => (string) $r['inst'], 'code' => $r['public_code'] ? (string) $r['public_code'] : null] : null,
                'country'     => CountryGroups::iso($raw),
                'countryRaw'  => $raw,
            ] + self::agg(array_keys($set), $b);
        }

        // Jejaring: rekan penulis ber-ORCID yang berbeda, dan berapa yang dari negara lain.
        foreach ($rows as $orcid => &$x) {
            $co = [];
            foreach (array_keys($b['byOrcid'][$orcid]) as $doi) {
                foreach ($b['byDoi'][$doi] as $o) {
                    if ($o !== $orcid) $co[$o] = true;
                }
            }
            $intl = 0;
            $known = 0;
            foreach (array_keys($co) as $o) {
                $c = isset($meta[$o]) ? CountryGroups::iso(($meta[$o]['country'] ?: $meta[$o]['inst_country']) ?: null) : null;
                if ($c !== null && $x['country'] !== null) {
                    $known++;
                    if ($c !== $x['country']) $intl++;
                }
            }
            $x['coauthors'] = count($co);
            $x['intlCoauthors'] = $intl;
            $x['intlShare'] = $known ? round($intl / $known * 100, 1) : null;
        }
        unset($x);

        // Sangia Wizdam Score: tersimpan dari sangia-apis, atau perkiraan dengan rumus yang sama.
        foreach ($rows as $orcid => &$x) {
            $works = [];
            foreach (array_keys($b['byOrcid'][$orcid]) as $doi) {
                $works[] = ['year' => $b['docs'][$doi][1], 'cites' => $b['docs'][$doi][0], 'sdg' => $b['sdg'][$doi] ?? []];
            }
            $w = WizdamScore::forResearcher($pdo, $orcid, $works);
            $x['score'] = $w['contrib'] + ['total' => $w['score']];
            $x['wizdam'] = ['score' => $w['score'], 'pillars' => $w['pillars'], 'source' => $w['source'], 'missing' => $w['missing'], 'calculatedAt' => $w['calculatedAt']];
        }
        unset($x);
        return array_values($rows);
    }

    /** @return list<array<string,mixed>> institusi dengan ≥ 1 publikasi tercatat */
    public static function institutions(PDO $pdo): array
    {
        $b = self::base($pdo);
        \Sciecola\Institution\PublicCode::ensure($pdo);
        $members = [];
        // semua afiliasi peneliti (utama + artikel terbaru): berafiliasi ganda terhitung di keduanya
        foreach ($pdo->query(\Sciecola\Institution\Canonical::membersSql($pdo))->fetchAll(PDO::FETCH_NUM) as [$o, $iid]) {
            $members[(int) $iid][] = strtoupper((string) $o);
        }
        $rows = [];
        foreach ($pdo->query('SELECT id, name, acronym, country, public_code FROM institutions')->fetchAll(PDO::FETCH_ASSOC) as $i) {
            $docs = [];
            foreach ($members[(int) $i['id']] ?? [] as $o) {
                $docs += $b['byOrcid'][$o] ?? [];
            }
            if (!$docs) {
                continue;
            }
            $rows[] = [
                'id'          => $i['public_code'] ? (string) $i['public_code'] : null,
                'name'        => (string) $i['name'],
                'acronym'     => $i['acronym'] ?: null,
                'country'     => CountryGroups::iso($i['country']),
                'countryRaw'  => $i['country'] ?: null,
                'researchers' => count($members[(int) $i['id']]),
            ] + self::agg(array_keys($docs), $b);
        }
        return $rows;
    }

    /** @return list<array<string,mixed>> jurnal dengan ≥ 1 artikel tercatat */
    public static function journals(PDO $pdo): array
    {
        $b = self::base($pdo);
        $byJournal = [];
        foreach ($b['docs'] as $doi => [, , $j]) {
            if ($j !== null) $byJournal[$j][] = $doi;
        }
        $rows = [];
        foreach ($pdo->query('SELECT id, title, issn, e_issn, publisher, country, cite_score, sjr_score, quartile, sinta_grade FROM journals')->fetchAll(PDO::FETCH_ASSOC) as $j) {
            $dois = $byJournal[(int) $j['id']] ?? [];
            if (!$dois) {
                continue;
            }
            $a = self::agg($dois, $b);
            $rows[] = [
                'id'         => ($j['issn'] ?: $j['e_issn']) ?: null,
                'name'       => (string) $j['title'],
                'publisher'  => $j['publisher'] ?: null,
                'country'    => CountryGroups::iso($j['country']),
                'countryRaw' => $j['country'] ?: null,
                'citescore'  => $j['cite_score'] !== null ? round((float) $j['cite_score'], 2) : null,
                'sjr'        => $j['sjr_score'] !== null ? round((float) $j['sjr_score'], 3) : null,
                'quartile'   => $j['quartile'] !== null ? (int) $j['quartile'] : null,
                'sinta'      => $j['sinta_grade'] ?: null,
                'articles'   => $a['publications'],
            ] + $a;
        }
        return $rows;
    }

    /**
     * Saring baris menurut kelompok, negara (ISO2), SDG, teks, dan benua (bisa digabung dengan blok).
     *
     * @param list<array<string,mixed>> $rows
     * @return list<array<string,mixed>>
     */
    public static function filter(array $rows, string $group, string $country, int $sdg, string $search = '', string $continent = ''): array
    {
        $search = mb_strtolower(trim($search));
        return array_values(array_filter($rows, static function (array $x) use ($group, $country, $sdg, $search, $continent): bool {
            if ($group !== '' && !CountryGroups::in($x['country'], $group)) return false;
            if ($continent !== '' && !CountryGroups::in($x['country'], $continent)) return false;
            if ($country !== '' && $x['country'] !== $country) return false;
            if ($sdg >= 1 && $sdg <= 17 && !in_array($sdg, $x['_sdgSet'], true)) return false;
            if ($search !== '') {
                $hay = mb_strtolower(implode(' ', [$x['name'] ?? '', $x['orcid'] ?? '', $x['institution']['name'] ?? '', $x['acronym'] ?? '', $x['id'] ?? '']));
                if (!str_contains($hay, $search)) return false;
            }
            return true;
        }));
    }

    /**
     * Urutkan menurun menurut metrik (null di belakang), lalu sitasi, lalu nama.
     *
     * @param list<array<string,mixed>> $rows
     * @param callable(array):(int|float|null) $value
     * @return list<array<string,mixed>>
     */
    public static function sort(array $rows, callable $value): array
    {
        usort($rows, static function ($a, $b) use ($value) {
            $va = $value($a);
            $vb = $value($b);
            if ($va === null || $vb === null) {
                if ($va !== $vb) return $va === null ? 1 : -1;
            } elseif ($va != $vb) {
                return $vb <=> $va;
            }
            return [$b['citations'], $b['publications']] <=> [$a['citations'], $a['publications']]
                ?: strcasecmp((string) ($a['name'] ?? ''), (string) ($b['name'] ?? ''));
        });
        return $rows;
    }

    /**
     * Jumlah entitas per kelompok, dan per negara.
     *
     * @return array{groups:list<array{id:string,kind:string,count:int}>,countries:array<string,int>}
     */
    public static function facets(array $rows): array
    {
        $groups = [];
        foreach (CountryGroups::ids() as $g) {
            $groups[$g] = 0;
        }
        $countries = [];
        foreach ($rows as $x) {
            foreach (CountryGroups::of($x['country']) as $g) $groups[$g]++;
            if ($x['country']) $countries[$x['country']] = ($countries[$x['country']] ?? 0) + 1;
        }
        arsort($countries);
        return [
            'groups' => array_map(static fn ($g, $n) => ['id' => $g, 'kind' => CountryGroups::kind($g), 'count' => $n], array_keys($groups), array_values($groups)), // $g Error: Expected type 'string'. Found 'int'.
            'countries' => $countries,
        ];
    }

    /** Ambil n titik kuantil dari nilai (untuk diagram sebaran) agar ukurannya tetap kecil. */
    public static function sample(array $values, int $n = 120): array
    {
        rsort($values);
        $m = count($values);
        if ($m <= $n) return array_values($values);
        $out = [];
        for ($i = 0; $i < $n; $i++) $out[] = $values[(int) round($i * ($m - 1) / ($n - 1))];
        return $out;
    }

    public static function median(array $v): ?float
    {
        if (!$v) return null;
        sort($v);
        $n = count($v);
        return $n % 2 ? (float) $v[intdiv($n, 2)] : ($v[$n / 2 - 1] + $v[$n / 2]) / 2;
    }

    public static function strip(array $x): array
    {
        unset($x['_sdgSet']);
        return $x;
    }

    /**
     * Tiga karya paling disitasi untuk sejumlah peneliti.
     *
     * @param list<string> $orcids
     * @return array<string,list<array<string,mixed>>>
     */
    public static function topWorks(PDO $pdo, array $orcids, int $n = 3): array
    {
        $b = self::base($pdo);
        $want = [];
        $pick = [];
        foreach ($orcids as $o) {
            $dois = array_keys($b['byOrcid'][$o] ?? []);
            usort($dois, static fn ($x, $y) => $b['docs'][$y][0] <=> $b['docs'][$x][0]);
            $pick[$o] = array_slice($dois, 0, $n);
            foreach ($pick[$o] as $d) $want[$d] = true;
        }
        $info = [];
        foreach (array_chunk(array_keys($want), 400) as $chunk) {
            $st = $pdo->prepare('SELECT p.doi, p.title, p.publication_year, p.citation_count, j.title AS journal, COALESCE(j.issn, j.e_issn) AS issn
                                 FROM publications p LEFT JOIN journals j ON j.id = p.journal_id
                                 WHERE LOWER(p.doi) IN (' . implode(',', array_fill(0, count($chunk), '?')) . ')');
            $st->execute($chunk);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $info[strtolower((string) $r['doi'])] = [
                    'doi' => (string) $r['doi'], 'title' => (string) $r['title'], 'year' => $r['publication_year'] !== null ? (int) $r['publication_year'] : null,
                    'citations' => (int) $r['citation_count'], 'journal' => $r['journal'] ?: null, 'issn' => $r['issn'] ?: null,
                    'sdgs' => array_map('intval', array_keys($b['sdg'][strtolower((string) $r['doi'])] ?? [])),
                ];
            }
        }
        $out = [];
        foreach ($pick as $o => $dois) {
            $out[$o] = array_values(array_filter(array_map(static fn ($d) => $info[$d] ?? null, $dois)));
        }
        return $out;
    }
}

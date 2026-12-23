<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Throwable;

/**
 * @file src/Researcher/Metrics.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Metrik bibliometrik per peneliti, dihitung langsung dari publikasi tercatat di Sciecola.
 *
 * Jalur data: publication_authors.orcid → publications (sitasi, tahun) → work_sdgs.
 * Satu DOI dihitung sekali per peneliti. Kolom researchers.h_index / citation_count tidak dipakai
 * karena tidak selalu diisi untuk peneliti hasil migrasi.
 */
final class Metrics
{
    /** @var array<string,array<string,mixed>>|null */
    private static ?array $cache = null;

    /**
     * @return array<string,array{pubs:int,cites:int,h:int,i10:int,first:?int,last:?int,withSdg:int,sdg:array<int,int>}>
     *         dikunci ORCID huruf besar
     */
    public static function all(PDO $pdo): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }
        $works = []; // orcid → doi → [cites, year]
        try {
            $st = $pdo->query(
                'SELECT DISTINCT pa.orcid, p.doi, p.citation_count, p.publication_year
                 FROM publication_authors pa JOIN publications p ON p.doi = pa.doi
                 WHERE pa.orcid IS NOT NULL'
            );
            foreach ($st->fetchAll(PDO::FETCH_NUM) as [$orcid, $doi, $cites, $year]) {
                $works[strtoupper((string) $orcid)][(string) $doi] = [(int) $cites, $year !== null ? (int) $year : null];
            }
        } catch (Throwable) {
            return self::$cache = [];
        }

        $sdg = []; // orcid → doi → [sdg…]
        try {
            $st = $pdo->query(
                'SELECT DISTINCT pa.orcid, ws.doi, ws.sdg_number
                 FROM publication_authors pa JOIN work_sdgs ws ON ws.doi = pa.doi
                 WHERE pa.orcid IS NOT NULL'
            );
            foreach ($st->fetchAll(PDO::FETCH_NUM) as [$orcid, $doi, $n]) {
                $n = (int) $n;
                if ($n >= 1 && $n <= 17) {
                    $sdg[strtoupper((string) $orcid)][(string) $doi][$n] = true;
                }
            }
        } catch (Throwable) {
        }

        $out = [];
        foreach ($works as $orcid => $docs) {
            $cites = array_map(static fn ($w) => $w[0], $docs);
            $years = array_filter(array_map(static fn ($w) => $w[1], $docs), static fn ($y) => $y !== null && $y >= 1900 && $y <= 2100);
            $perSdg = [];
            $withSdg = 0;
            foreach ($sdg[$orcid] ?? [] as $doi => $set) {
                if (!isset($docs[$doi])) {
                    continue;
                }
                $withSdg++;
                foreach (array_keys($set) as $n) {
                    $perSdg[$n] = ($perSdg[$n] ?? 0) + 1;
                }
            }
            arsort($perSdg);
            $out[$orcid] = [
                'pubs'    => count($docs),
                'cites'   => array_sum($cites),
                'h'       => self::hIndex($cites),
                'i10'     => count(array_filter($cites, static fn ($c) => $c >= 10)),
                'first'   => $years ? min($years) : null,
                'last'    => $years ? max($years) : null,
                'withSdg' => $withSdg,
                'sdg'     => $perSdg,
            ];
        }
        return self::$cache = $out;
    }

    /** @param list<int>|array<int> $cites */
    public static function hIndex(array $cites): int
    {
        $cites = array_values($cites);
        rsort($cites);
        $h = 0;
        foreach ($cites as $i => $c) {
            if ($c >= $i + 1) {
                $h = $i + 1;
            } else {
                break;
            }
        }
        return $h;
    }

    /**
     * Persentil sitasi seorang peneliti di antara peneliti Sciecola yang punya publikasi:
     * persentase peneliti dengan sitasi lebih rendah. null bila datanya belum ada.
     */
    public static function citationPercentile(PDO $pdo, string $orcid): ?array
    {
        $all = self::all($pdo);
        $me = $all[strtoupper($orcid)] ?? null;
        if (!$me) {
            return null;
        }
        $n = count($all);
        if ($n < 2) {
            return ['pct' => null, 'rank' => 1, 'of' => $n];
        }
        $lower = 0;
        $higher = 0;
        foreach ($all as $m) {
            if ($m['cites'] < $me['cites']) {
                $lower++;
            } elseif ($m['cites'] > $me['cites']) {
                $higher++;
            }
        }
        return ['pct' => round($lower / ($n - 1) * 100, 1), 'rank' => $higher + 1, 'of' => $n];
    }
}

<?php

declare(strict_types=1);

namespace Sciecola\Institution;

use PDO;
use Throwable;

/**
 * @file src/Institution/Canonical.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Institusi kanonik (ROR) dan afiliasi peneliti dari artikel terbaru — data yang diisi
 *        harvester Sangia APIs (tugas "affiliations" dan "ror"; wizdam-apis src/Harvest/AffiliationSchema.php).
 *
 *  - institutions.merged_into: institusi duplikat (ROR sama, mis. "Universitas Hasanuddin" dan
 *    "Hasanuddin University") menunjuk ke institusi kanonik. Baris duplikat tidak tampil di
 *    daftar; tautan /institutions/<kode> lamanya diarahkan ke institusi kanonik.
 *  - researcher_affiliations: afiliasi peneliti menurut artikel terbitan paling baru (bisa lebih
 *    dari satu). Bila belum ada (harvester belum memeriksa artikelnya), Sciecola tetap memakai
 *    afiliasi ORCID.
 * Semua fungsi aman sebelum harvester membuat tabel/kolomnya (mengembalikan nilai bawaan).
 */
final class Canonical
{
    private static ?bool $merged = null;
    private static ?bool $aliases = null;

    /** Kolom institutions.merged_into sudah ada. */
    public static function ready(PDO $pdo): bool
    {
        if (self::$merged === null) {
            try {
                self::$merged = $pdo->query('SELECT merged_into FROM institutions WHERE 1 = 0') !== false;
            } catch (Throwable) {
                self::$merged = false;
            }
        }
        return self::$merged;
    }

    /** Syarat SQL "institusi kanonik saja" untuk alias tabel $t (mis. 'i'). */
    public static function activeSql(PDO $pdo, string $t = 'i'): string
    {
        $col = $t !== '' ? $t . '.merged_into' : 'merged_into';
        return self::ready($pdo) ? $col . ' IS NULL' : '1 = 1';
    }

    /** Tabel institution_aliases sudah ada. */
    public static function aliasesReady(PDO $pdo): bool
    {
        if (self::$aliases === null) {
            try {
                self::$aliases = $pdo->query('SELECT alias FROM institution_aliases WHERE 1 = 0') !== false;
            } catch (Throwable) {
                self::$aliases = false;
            }
        }
        return self::$aliases;
    }

    /** Syarat SQL pencarian nama lain (institution_aliases) untuk kolom id $idCol; '' bila tabel belum ada. */
    public static function aliasSearchSql(PDO $pdo, string $idCol): string
    {
        return self::aliasesReady($pdo) ? $idCol . ' IN (SELECT institution_id FROM institution_aliases WHERE alias LIKE ?)' : '';
    }

    /**
     * Tabel turunan keanggotaan peneliti–institusi (kolom orcid, institution_id): afiliasi utama
     * (researchers.institution_id) DIGABUNG dengan semua afiliasi pada artikel terbaru
     * (researcher_affiliations), sehingga peneliti dengan dua afiliasi terhitung di kedua
     * institusinya. Tanpa tabel researcher_affiliations: afiliasi utama saja.
     * Pakai sebagai "FROM (" . Canonical::membersSql($pdo) . ") m".
     */
    public static function membersSql(PDO $pdo): string
    {
        $primary = 'SELECT orcid, institution_id FROM researchers WHERE institution_id IS NOT NULL';
        return self::currentReady($pdo)
            ? $primary . ' UNION SELECT orcid, institution_id FROM researcher_affiliations WHERE institution_id IS NOT NULL'
            : $primary;
    }

    private static ?bool $current = null;

    /** Tabel researcher_affiliations sudah ada. */
    public static function currentReady(PDO $pdo): bool
    {
        if (self::$current === null) {
            try {
                self::$current = $pdo->query('SELECT orcid FROM researcher_affiliations WHERE 1 = 0') !== false;
            } catch (Throwable) {
                self::$current = false;
            }
        }
        return self::$current;
    }

    /** Ikuti merged_into sampai institusi kanonik. */
    public static function resolve(PDO $pdo, int $id): int
    {
        if (!self::ready($pdo)) {
            return $id;
        }
        $st = $pdo->prepare('SELECT merged_into FROM institutions WHERE id = ?');
        for ($i = 0; $i < 6; $i++) {
            $st->execute([$id]);
            $next = $st->fetchColumn();
            if ($next === false || $next === null || (int) $next === $id) {
                break;
            }
            $id = (int) $next;
        }
        return $id;
    }

    /**
     * Afiliasi peneliti dari artikel terbaru.
     * @return array{doi:string,year:?int,items:list<array{name:string,code:?string,rorId:?string,country:?string,city:?string}>}|null
     */
    public static function affiliations(PDO $pdo, string $orcid): ?array
    {
        try {
            PublicCode::ensure($pdo);
            $st = $pdo->prepare(
                'SELECT ra.doi, ra.publication_year, ra.raw_name, i.name, i.' . PublicCode::COLUMN . ' AS code, i.ror_id, i.country, i.city
                 FROM researcher_affiliations ra
                 LEFT JOIN institutions i ON i.id = ra.institution_id
                 WHERE ra.orcid = ? ORDER BY ra.ord'
            );
            $st->execute([strtoupper($orcid)]);
            $rows = $st->fetchAll(PDO::FETCH_ASSOC);
        } catch (Throwable) {
            return null; // tabel belum dibuat harvester
        }
        $items = [];
        foreach ($rows as $r) {
            $name = trim((string) ($r['name'] ?? '')) ?: trim((string) ($r['raw_name'] ?? ''));
            if ($name === '') {
                continue;
            }
            $items[] = [
                'name'    => $name,
                'code'    => !empty($r['code']) ? (string) $r['code'] : null,
                'rorId'   => !empty($r['ror_id']) ? (string) $r['ror_id'] : null,
                'country' => !empty($r['country']) ? (string) $r['country'] : null,
                'city'    => !empty($r['city']) ? (string) $r['city'] : null,
            ];
        }
        if ($items === []) {
            return null;
        }
        return [
            'doi'   => (string) $rows[0]['doi'],
            'year'  => $rows[0]['publication_year'] !== null ? (int) $rows[0]['publication_year'] : null,
            'items' => $items,
        ];
    }
}

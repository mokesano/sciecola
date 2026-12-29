<?php

declare(strict_types=1);

namespace Sciecola\Team;

use PDO;
use Sciecola\Auth\ProfilePrivacy;
use Sciecola\Researcher\Metrics;
use Sciecola\Researcher\SangiaId;
use Throwable;

/**
 * @file src/Team/TeamEnrich.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Data peneliti untuk anggota tim (/about/teams, /about/teams/:slug): institusi, negara,
 *        sangiaid, status terverifikasi, biografi & kata kunci, dan metrik bibliometrik.
 *
 * Biografi dan kata kunci diambil dari researchers.profile_cache_json — sumber yang sama dengan
 * Profil Saya dan profil peneliti (/orcid/:id) — sehingga tidak perlu diketik ulang di admin tim.
 *
 * Metrik memakai Metrics::all() — sumber yang sama dengan direktori /researchers — sehingga angka
 * di halaman tim sama dengan angka di profil peneliti. Peneliti yang menyetel profilnya privat
 * tidak ditampilkan metriknya.
 */
final class TeamEnrich
{
    /**
     * @param list<string> $orcids
     * @return array<string,array<string,mixed>> ORCID huruf besar → data tambahan
     */
    public static function forOrcids(PDO $pdo, array $orcids, bool $withMetrics = true): array
    {
        $orcids = array_values(array_unique(array_filter(array_map(static fn ($o) => strtoupper(trim((string) $o)), $orcids))));
        if ($orcids === []) {
            return [];
        }
        $out = [];
        foreach ($orcids as $o) {
            $out[$o] = [
                'institution' => null, 'country' => null, 'sangiaId' => null, 'verified' => false,
                'biography' => null, 'keywords' => [], 'metrics' => null,
            ];
        }

        try {
            $in = implode(',', array_fill(0, count($orcids), '?'));
            $st = $pdo->prepare(
                "SELECT r.orcid, r.country, r.profile_cache_json, i.name AS inst_name, i.public_code AS inst_code, i.country AS inst_country
                 FROM researchers r
                 LEFT JOIN institutions i ON i.id = r.institution_id
                 WHERE UPPER(r.orcid) IN ($in)"
            );
            $st->execute($orcids);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $o = strtoupper((string) $r['orcid']);
                $out[$o]['institution'] = $r['inst_name']
                    ? ['name' => (string) $r['inst_name'], 'code' => $r['inst_code'] ? (string) $r['inst_code'] : null]
                    : null;
                $out[$o]['country'] = ($r['country'] ?: $r['inst_country']) ?: null;
                self::personal($out[$o], (string) ($r['profile_cache_json'] ?? ''));
            }
        } catch (Throwable $e) {
            // kolom institutions.public_code belum ada: ulangi tanpa kode institusi
            try {
                $in = implode(',', array_fill(0, count($orcids), '?'));
                $st = $pdo->prepare(
                    "SELECT r.orcid, r.country, r.profile_cache_json, i.name AS inst_name, i.country AS inst_country
                     FROM researchers r LEFT JOIN institutions i ON i.id = r.institution_id
                     WHERE UPPER(r.orcid) IN ($in)"
                );
                $st->execute($orcids);
                foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $o = strtoupper((string) $r['orcid']);
                    $out[$o]['institution'] = $r['inst_name'] ? ['name' => (string) $r['inst_name'], 'code' => null] : null;
                    $out[$o]['country'] = ($r['country'] ?: $r['inst_country']) ?: null;
                    self::personal($out[$o], (string) ($r['profile_cache_json'] ?? ''));
                }
            } catch (Throwable $e2) {
                error_log('[TeamEnrich] researchers: ' . $e2->getMessage());
            }
        }

        try {
            foreach (SangiaId::forOrcids($pdo, $orcids) as $o => $sid) {
                $out[$o]['sangiaId'] = $sid;
            }
            $linked = SangiaId::linkedOrcids($pdo);
            foreach ($orcids as $o) {
                $out[$o]['verified'] = isset($linked[$o]);
            }
        } catch (Throwable $e) {
            error_log('[TeamEnrich] sangiaid: ' . $e->getMessage());
        }

        if (!$withMetrics) {
            return $out;
        }
        try {
            $hidden = ProfilePrivacy::privateOrcids($pdo);
            $all    = Metrics::all($pdo);
            foreach ($orcids as $o) {
                if (isset($hidden[$o]) || !isset($all[$o])) {
                    continue;
                }
                $m = $all[$o];
                $sdgs = [];
                foreach (array_slice($m['sdg'] ?? [], 0, 5, true) as $n => $c) {
                    $sdgs[] = ['sdg' => (int) $n, 'articles' => (int) $c];
                }
                $pubs = (int) ($m['pubs'] ?? 0);
                $out[$o]['metrics'] = [
                    'publications' => $pubs,
                    'citations'    => (int) ($m['cites'] ?? 0),
                    'hIndex'       => (int) ($m['h'] ?? 0),
                    'i10'          => (int) ($m['i10'] ?? 0),
                    'firstYear'    => $m['first'] ?? null,
                    'lastYear'     => $m['last'] ?? null,
                    'sdgs'         => $sdgs,
                ];
            }
        } catch (Throwable $e) {
            error_log('[TeamEnrich] metrics: ' . $e->getMessage());
        }

        return $out;
    }

    /** Biografi & kata kunci peneliti dari profile_cache_json (bio, keywords). */
    private static function personal(array &$row, string $json): void
    {
        $p = json_decode($json, true);
        if (!is_array($p)) {
            return;
        }
        $bio = trim((string) ($p['bio'] ?? ''));
        $row['biography'] = $bio !== '' ? $bio : null;
        $kw = [];
        foreach ((array) ($p['keywords'] ?? []) as $k) {
            // ORCID sering menyimpan beberapa kata kunci dalam satu entri berpisah koma
            foreach (preg_split('/\s*[,;]\s*/', (string) $k) ?: [] as $part) {
                $part = trim($part);
                if ($part !== '' && !in_array(mb_strtolower($part), array_map('mb_strtolower', $kw), true)) {
                    $kw[] = $part;
                }
            }
        }
        $row['keywords'] = array_slice($kw, 0, 20);
    }
}

<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Throwable;

/**
 * @file src/Researcher/WizdamScore.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Sangia Wizdam Score untuk peringkat dan profil: hasil sangia-apis yang disimpan,
 *        atau perkiraan dengan rumus yang sama bila peneliti belum pernah dihitung.
 *
 * Sumber skor (gabungan):
 *  1. "api"      — hasil POST /api/v1/impact/calculate (SangiaApiClient::impact) yang disimpan
 *                  ke tabel researcher_wizdam_scores setiap kali profil ORCID dihitung
 *                  (ResearcherProfileService::build). Komposit disusun ulang dari pilar tersimpan
 *                  dengan bobot Admin saat ini, sehingga semua skor memakai bobot yang sama.
 *  2. "estimate" — perkiraan di Sciecola dengan rumus SangiaScoreEngine (wizdam-apis,
 *                  core/Modules/SangiaScore/SangiaScoreEngine.php), dari data Sciecola:
 *       Komposit = Akademik×w_a + Sosial×w_s + Ekonomi×w_e + SDG×w_sdg   (bobot: Admin → impact)
 *       Akademik = min(100, h×3,5)×0,45 + min(100, log10(sitasi+1)×25)×0,35 + min(100, karya×1,2)×0,20
 *                  (karya dibatasi 50 terbaru, seperti MAX_WORKS mesin)
 *       Sosial / Ekonomi = rata-rata isian peneliti 0–100 (ImpactInputs); tanpa isian = 0
 *       SDG      = (cakupan×0,4 + keyakinan rata-rata×0,6)×100, dari klasifikasi SDG tersimpan
 *                  (work_sdgs) pada 50 karya terbaru: keyakinan dirata-rata per SDG, 10 SDG
 *                  teratas, cakupan = min(1, jumlah SDG / 5).
 *     Bedanya dengan sangia-apis hanya pada pilar SDG: sangia-apis menganalisis ulang judul karya,
 *     perkiraan memakai klasifikasi SDG yang sudah tersimpan di Sciecola.
 */
final class WizdamScore
{
    public const TABLE    = 'researcher_wizdam_scores';
    public const PILLARS  = ['academic', 'social', 'economic', 'sdg'];
    public const DEFAULT_WEIGHTS = ['academic' => 0.40, 'social' => 0.25, 'economic' => 0.20, 'sdg' => 0.15];
    /** SangiaScoreEngine::MAX_WORKS */
    public const MAX_WORKS = 50;

    private static bool $ensured = false;
    /** @var array<string,array<string,mixed>>|null */
    private static ?array $stored = null;
    /** @var array<string,array<string,array<string,float>>>|null */
    private static ?array $inputs = null;
    /** @var array<string,float>|null */
    private static ?array $weights = null;

    /** Bobot Admin → Konfigurasi Sangia Wizdam Score (pecahan, total 1). */
    public static function weights(): array
    {
        if (self::$weights !== null) {
            return self::$weights;
        }
        $w = self::DEFAULT_WEIGHTS;
        try {
            $g = \Sciecola\Support\AppSettings::group('impact');
            foreach (self::PILLARS as $p) {
                if (isset($g[$p]) && is_numeric($g[$p])) $w[$p] = (float) $g[$p];
            }
        } catch (Throwable) {
        }
        return self::$weights = $w;
    }

    public static function ensure(PDO $pdo): void
    {
        if (self::$ensured) {
            return;
        }
        self::$ensured = true;
        try {
            $exists = $pdo->query('SELECT orcid FROM ' . self::TABLE . ' WHERE 1 = 0') !== false;
        } catch (Throwable) {
            $exists = false;
        }
        if (!$exists) {
            // Sintaks umum: diterima MySQL/MariaDB, PostgreSQL, dan SQLite.
            $pdo->exec('CREATE TABLE ' . self::TABLE . ' (
                orcid         VARCHAR(20)  NOT NULL PRIMARY KEY,
                composite     DECIMAL(6,2) NOT NULL,
                academic      DECIMAL(6,2) NOT NULL DEFAULT 0,
                social        DECIMAL(6,2) NOT NULL DEFAULT 0,
                economic      DECIMAL(6,2) NOT NULL DEFAULT 0,
                sdg           DECIMAL(6,2) NOT NULL DEFAULT 0,
                weights_json  TEXT         NULL,
                missing_json  TEXT         NULL,
                calculated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
            )');
        }
    }

    /** Simpan hasil sangia-apis (status success). Gagal simpan tidak menggagalkan profil. */
    public static function store(PDO $pdo, string $orcid, array $impact): void
    {
        if (($impact['status'] ?? '') !== 'success' || !is_numeric($impact['composite'] ?? null) || !is_array($impact['pillars'] ?? null)) {
            return;
        }
        $orcid = strtoupper(trim($orcid));
        try {
            self::ensure($pdo);
            $p = $impact['pillars'];
            $val = static fn (string $k): float => round(max(0.0, min(100.0, (float) (is_array($p[$k] ?? null) ? ($p[$k]['score'] ?? 0) : ($p[$k] ?? 0)))), 2);
            $row = [
                round((float) $impact['composite'], 2), $val('academic'), $val('social'), $val('economic'), $val('sdg'),
                json_encode($impact['weights'] ?? null), json_encode(array_values((array) ($impact['missing_pillars'] ?? []))),
                date('Y-m-d H:i:s'), $orcid,
            ];
            $upd = $pdo->prepare('UPDATE ' . self::TABLE . ' SET composite = ?, academic = ?, social = ?, economic = ?, sdg = ?,
                                  weights_json = ?, missing_json = ?, calculated_at = ? WHERE orcid = ?');
            $upd->execute($row);
            if ($upd->rowCount() === 0) {
                $chk = $pdo->prepare('SELECT 1 FROM ' . self::TABLE . ' WHERE orcid = ?');
                $chk->execute([$orcid]);
                if (!$chk->fetchColumn()) {
                    $pdo->prepare('INSERT INTO ' . self::TABLE . ' (composite, academic, social, economic, sdg, weights_json, missing_json, calculated_at, orcid)
                                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')->execute($row);
                }
            }
            if (self::$stored !== null) {
                self::$stored = null;
            }
        } catch (Throwable $e) {
            error_log('[WizdamScore] store: ' . $e->getMessage());
        }
    }

    /** @return array<string,array<string,mixed>> orcid → baris tersimpan */
    private static function stored(PDO $pdo): array
    {
        if (self::$stored !== null) {
            return self::$stored;
        }
        $out = [];
        try {
            self::ensure($pdo);
            foreach ($pdo->query('SELECT orcid, academic, social, economic, sdg, missing_json, calculated_at FROM ' . self::TABLE)->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $out[strtoupper((string) $r['orcid'])] = $r;
            }
        } catch (Throwable) {
        }
        return self::$stored = $out;
    }

    /** @return array<string,array<string,array<string,float>>> orcid → pilar → kunci → 0–100 */
    private static function inputs(PDO $pdo): array
    {
        if (self::$inputs !== null) {
            return self::$inputs;
        }
        $out = [];
        try {
            foreach ($pdo->query('SELECT orcid, input_type, field_key, value FROM researcher_impact_inputs')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $type = (string) $r['input_type'];
                $key = (string) $r['field_key'];
                if (isset(\Sciecola\Support\ImpactInputs::FIELDS[$type][$key])) {
                    $out[strtoupper((string) $r['orcid'])][$type][$key] = (float) $r['value'];
                }
            }
        } catch (Throwable) {
            // tabel belum ada: belum ada peneliti yang mengisi pilar sosial/ekonomi
        }
        return self::$inputs = $out;
    }

    /**
     * Skor satu peneliti: hasil sangia-apis tersimpan bila ada, selain itu perkiraan.
     *
     * @param list<array{year:?int,cites:int,sdg:array<int,?float>}> $works karya terbaru dulu
     * @return array<string,mixed>
     */
    public static function forResearcher(PDO $pdo, ?string $orcid, array $works): array
    {
        $orcid = $orcid !== null ? strtoupper($orcid) : null;
        $row = $orcid !== null ? (self::stored($pdo)[$orcid] ?? null) : null;
        if ($row) {
            $pillars = [];
            foreach (self::PILLARS as $p) $pillars[$p] = round((float) $row[$p], 2);
            $missing = json_decode((string) ($row['missing_json'] ?? ''), true);
            return self::shape($pillars, 'api', is_array($missing) ? $missing : [], (string) $row['calculated_at']);
        }
        return self::estimate($works, $orcid !== null ? (self::inputs($pdo)[$orcid] ?? []) : []);
    }

    /**
     * Karya tercatat (DOI unik) beserta keyakinan SDG tertinggi per SDG, untuk perkiraan.
     *
     * @param string $where  'orcid' atau 'name' (nama penulis persis, daftar varian)
     * @param list<string> $values
     * @return list<array{year:?int,cites:int,sdg:array<int,?float>}>
     */
    public static function works(PDO $pdo, string $where, array $values): array
    {
        $values = array_values(array_filter($values, static fn ($v) => $v !== ''));
        if (!$values) {
            return [];
        }
        $in = implode(',', array_fill(0, count($values), '?'));
        $cond = $where === 'orcid'
            ? "UPPER(pa.orcid) IN ($in)"
            : "pa.name IN ($in) AND (pa.orcid IS NULL OR pa.orcid = '')";
        $st = $pdo->prepare("SELECT DISTINCT p.doi, p.publication_year, p.citation_count FROM publications p
                             JOIN publication_authors pa ON pa.doi = p.doi WHERE $cond");
        $st->execute($where === 'orcid' ? array_map('strtoupper', $values) : $values);
        $works = [];
        foreach ($st->fetchAll(PDO::FETCH_NUM) as [$doi, $y, $c]) {
            $works[strtolower((string) $doi)] = ['year' => $y !== null ? (int) $y : null, 'cites' => (int) $c, 'sdg' => []];
        }
        foreach (array_chunk(array_keys($works), 400) as $chunk) {
            try {
                $st = $pdo->prepare('SELECT doi, sdg_number, MAX(confidence) FROM work_sdgs WHERE LOWER(doi) IN ('
                    . implode(',', array_fill(0, count($chunk), '?')) . ') GROUP BY doi, sdg_number');
                $st->execute($chunk);
                foreach ($st->fetchAll(PDO::FETCH_NUM) as [$doi, $n, $conf]) {
                    $n = (int) $n;
                    if ($n >= 1 && $n <= 17) $works[strtolower((string) $doi)]['sdg'][$n] = $conf !== null ? (float) $conf : null;
                }
            } catch (Throwable) {
            }
        }
        return array_values($works);
    }

    /** Skor satu peneliti ber-ORCID langsung dari database (profil, bila sangia-apis tidak menjawab). */
    public static function forOrcid(PDO $pdo, string $orcid): array
    {
        return self::forResearcher($pdo, $orcid, self::works($pdo, 'orcid', [$orcid]));
    }

    /**
     * Perkiraan dengan rumus SangiaScoreEngine.
     *
     * @param list<array{year:?int,cites:int,sdg:array<int,?float>}> $works
     * @param array<string,array<string,float>> $inputs pilar sosial/ekonomi (0–100 per kunci)
     */
    public static function estimate(array $works, array $inputs = []): array
    {
        usort($works, static fn ($a, $b) => ($b['year'] ?? 0) <=> ($a['year'] ?? 0));
        $cites = array_map(static fn ($w) => (int) $w['cites'], $works);
        $h = Metrics::hIndex($cites);
        $total = array_sum($cites);
        $recent = array_slice($works, 0, self::MAX_WORKS);

        $academic = round(
            min(100, $h * 3.5) * 0.45
            + min(100, $total > 0 ? log10($total + 1) * 25 : 0) * 0.35
            + min(100, count($recent) * 1.2) * 0.20,
            2
        );

        $per = [];
        foreach ($recent as $w) {
            foreach ($w['sdg'] as $n => $conf) {
                if ($conf !== null) $per[(int) $n][] = max(0.0, min(1.0, (float) $conf));
            }
        }
        $sdg = 0.0;
        if ($per) {
            $avg = array_map(static fn ($v) => array_sum($v) / count($v), $per);
            arsort($avg);
            $avg = array_slice($avg, 0, 10, true);
            $coverage = min(1.0, count($avg) / 5);
            $mean = max(0.0, min(1.0, array_sum($avg) / count($avg)));
            $sdg = round(min(100.0, ($coverage * 0.4 + $mean * 0.6) * 100), 2);
        }

        $avgOf = static fn (array $v): float => $v ? round(max(0.0, min(100.0, array_sum($v) / count($v))), 2) : 0.0;
        $social = $avgOf(array_values($inputs['social'] ?? []));
        $economic = $avgOf(array_values($inputs['economic'] ?? []));

        $missing = [];
        if (empty($inputs['social'])) $missing[] = 'social';
        if (empty($inputs['economic'])) $missing[] = 'economic';
        return self::shape(['academic' => $academic, 'social' => $social, 'economic' => $economic, 'sdg' => $sdg], 'estimate', $missing, null);
    }

    /** Bentuk seragam: score (komposit), pilar 0–100, kontribusi berbobot, sumber. */
    private static function shape(array $pillars, string $source, array $missing, ?string $at): array
    {
        $w = self::weights();
        $contrib = [];
        foreach (self::PILLARS as $p) $contrib[$p] = round($pillars[$p] * $w[$p], 2);
        return [
            'score'        => round(array_sum($contrib), 2),
            'pillars'      => $pillars,
            'contrib'      => $contrib,
            'source'       => $source,
            'missing'      => array_values(array_intersect(self::PILLARS, $missing)),
            'calculatedAt' => $at,
        ];
    }

    /** Untuk pengujian. */
    public static function forget(): void
    {
        self::$ensured = false;
        self::$stored = self::$inputs = self::$weights = null;
    }
}

<?php
declare(strict_types=1);

/**
 * @file src/Support/ImpactInputs.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * Data Pilar Sosial & Ekonomi Sangia Wizdam Score yang diisi peneliti sendiri
 * setelah membuat akun (tabel researcher_impact_inputs).
 *
 * Peneliti mengisi JUMLAH (mis. berapa kebijakan yang mengutip risetnya). Sangia APIs
 * meminta nilai 0–100 per metrik, jadi jumlah diubah dengan kurva logaritmik jenuh:
 *
 *     nilai = min(100, 100 × log10(1 + jumlah) / log10(1 + batas))
 *
 * "batas" = jumlah yang sudah dianggap maksimal (100). Kurva log membuat kenaikan awal
 * berarti (0→1 paten bernilai besar) tetapi tidak membiarkan satu angka ekstrem
 * mendominasi. Jumlah mentah ikut disimpan (raw_count) sehingga batas dapat diubah
 * kemudian tanpa meminta pengguna mengisi ulang.
 */

namespace Sciecola\Support;

use PDO;
use Sciecola\Database\Db;
use Throwable;

final class ImpactInputs
{
    /** input_type => field_key => batas (jumlah yang setara nilai 100) */
    public const FIELDS = [
        'social' => [
            'media_mentions'   => 50,   // penyebutan di media / blog / podcast
            'policy_citations' => 10,   // dokumen kebijakan yang mengutip
            'social_shares'    => 500,  // dibagikan di media sosial
            'news_coverage'    => 20,   // liputan berita
        ],
        'economic' => [
            'industry_adoption' => 5,   // mitra industri yang memakai hasil riset
            'patents'           => 5,   // paten terdaftar / granted
            'tech_transfer'     => 5,   // lisensi / perjanjian alih teknologi
            'startup_spinoffs'  => 3,   // startup / spin-off yang lahir dari riset
        ],
    ];

    public const MAX_COUNT = 1000000;

    private static bool $schemaReady = false;

    public static function normalize(string $type, string $key, int $count): float
    {
        $cap = self::FIELDS[$type][$key] ?? null;
        if ($cap === null || $count <= 0) {
            return 0.0;
        }
        return round(min(100.0, 100.0 * log10(1 + $count) / log10(1 + $cap)), 2);
    }

    /**
     * Isian peneliti, lengkap untuk formulir.
     *
     * @return array{social: array<string,array>, economic: array<string,array>, updated_at: ?string}
     */
    public static function forUser(string $orcid): array
    {
        $out = ['social' => [], 'economic' => [], 'updated_at' => null];
        foreach (self::FIELDS as $type => $fields) {
            foreach ($fields as $key => $cap) {
                $out[$type][$key] = ['count' => null, 'value' => null, 'cap' => $cap, 'verified' => false, 'source' => null, 'note' => ''];
            }
        }
        foreach (self::rows($orcid) as $r) {
            $type = (string) $r['input_type'];
            $key  = (string) $r['field_key'];
            if (!isset($out[$type][$key])) continue;
            $out[$type][$key]['count']    = $r['raw_count'] !== null ? (int) $r['raw_count'] : null;
            $out[$type][$key]['value']    = (float) $r['value'];
            $out[$type][$key]['verified'] = (bool) $r['verified'];
            $out[$type][$key]['source']   = (string) $r['source'];
            $out[$type][$key]['note']     = (string) ($r['note'] ?? '');
            if ($r['updated_at'] && ($out['updated_at'] === null || $r['updated_at'] > $out['updated_at'])) {
                $out['updated_at'] = (string) $r['updated_at'];
            }
        }
        return $out;
    }

    /**
     * Bentuk yang dikirim ke POST /api/v1/impact/calculate: {'social': {key: 0–100}, 'economic': {...}}.
     * Pilar yang belum diisi sama sekali dihilangkan agar Sangia APIs melaporkannya di missing_pillars.
     *
     * @return array{social?: array<string,float>, economic?: array<string,float>}
     */
    public static function forApi(string $orcid): array
    {
        $out = [];
        foreach (self::rows($orcid) as $r) {
            $type = (string) $r['input_type'];
            $key  = (string) $r['field_key'];
            if (!isset(self::FIELDS[$type][$key])) continue;
            $out[$type][$key] = (float) $r['value'];
        }
        return $out;
    }

    /**
     * Simpan isian peneliti. $input = ['social' => ['media_mentions' => 3, ...], 'economic' => [...],
     * 'notes' => ['patents' => 'ID paten ...']]. Nilai kosong/null menghapus baris.
     *
     * @return array{saved:int, removed:int}
     */
    public static function save(string $orcid, array $input): array
    {
        $pdo = Db::pdo();
        if ($pdo === null) {
            throw new \RuntimeException('Database belum dikonfigurasi.');
        }
        self::ensureSchema($pdo);

        $saved = $removed = 0;
        $notes = is_array($input['notes'] ?? null) ? $input['notes'] : [];
        $pdo->beginTransaction();
        try {
            foreach (self::FIELDS as $type => $fields) {
                $given = is_array($input[$type] ?? null) ? $input[$type] : [];
                foreach ($fields as $key => $_cap) {
                    if (!array_key_exists($key, $given)) continue; // tidak disentuh
                    $raw = $given[$key];
                    if ($raw === null || $raw === '') {
                        $del = $pdo->prepare('DELETE FROM researcher_impact_inputs WHERE orcid = ? AND input_type = ? AND field_key = ? AND source = ?');
                        $del->execute([$orcid, $type, $key, 'user_input']);
                        $removed += $del->rowCount();
                        continue;
                    }
                    if (!is_numeric($raw) || (float) $raw < 0 || (float) $raw != floor((float) $raw)) {
                        throw new \InvalidArgumentException("Nilai '$key' harus bilangan bulat ≥ 0.");
                    }
                    $count = min(self::MAX_COUNT, (int) $raw);
                    $note  = mb_substr(trim((string) ($notes[$key] ?? '')), 0, 500);
                    self::upsert($pdo, $orcid, $type, $key, $count, self::normalize($type, $key, $count), $note);
                    $saved++;
                }
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['saved' => $saved, 'removed' => $removed];
    }

    private static function upsert(PDO $pdo, string $orcid, string $type, string $key, int $count, float $value, string $note): void
    {
        // Isian pengguna mengganti nilai lama & mengembalikan status verifikasi ke "belum".
        $upd = $pdo->prepare('UPDATE researcher_impact_inputs
            SET raw_count = ?, value = ?, note = ?, source = ?, verified = 0, updated_at = CURRENT_TIMESTAMP
            WHERE orcid = ? AND input_type = ? AND field_key = ?');
        $upd->execute([$count, $value, $note, 'user_input', $orcid, $type, $key]);
        if ($upd->rowCount() > 0) return;

        $chk = $pdo->prepare('SELECT 1 FROM researcher_impact_inputs WHERE orcid = ? AND input_type = ? AND field_key = ?');
        $chk->execute([$orcid, $type, $key]);
        if ($chk->fetchColumn()) return; // baris ada dan nilainya sama persis

        $pdo->prepare('INSERT INTO researcher_impact_inputs (orcid, input_type, field_key, raw_count, value, note, source, verified)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
            ->execute([$orcid, $type, $key, $count, $value, $note, 'user_input']);
    }

    /** @return list<array<string,mixed>> */
    private static function rows(string $orcid): array
    {
        $pdo = Db::pdo();
        if ($pdo === null || $orcid === '') {
            return [];
        }
        try {
            self::ensureSchema($pdo);
            $st = $pdo->prepare('SELECT input_type, field_key, raw_count, value, note, source, verified, updated_at
                FROM researcher_impact_inputs WHERE orcid = ?');
            $st->execute([$orcid]);
            return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (Throwable $e) {
            error_log('[ImpactInputs] ' . $e->getMessage());
            return [];
        }
    }

    private static function ensureSchema(PDO $pdo): void
    {
        if (self::$schemaReady) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'mysql') {
            $pdo->exec("CREATE TABLE IF NOT EXISTS researcher_impact_inputs (
                id          INT PRIMARY KEY AUTO_INCREMENT,
                orcid       VARCHAR(19) NOT NULL,
                input_type  ENUM('social','economic') NOT NULL,
                field_key   VARCHAR(50) NOT NULL,
                raw_count   INT UNSIGNED NULL,
                value       DECIMAL(5,2) NOT NULL,
                note        VARCHAR(500) NOT NULL DEFAULT '',
                source      ENUM('user_input','crawler','admin','api') NOT NULL DEFAULT 'user_input',
                verified    TINYINT(1) NOT NULL DEFAULT 0,
                updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_orcid_type_field (orcid, input_type, field_key),
                KEY idx_orcid (orcid)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        } else {
            $ai = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'SERIAL PRIMARY KEY';
            $pdo->exec("CREATE TABLE IF NOT EXISTS researcher_impact_inputs (
                id {$ai},
                orcid VARCHAR(19) NOT NULL,
                input_type VARCHAR(10) NOT NULL,
                field_key VARCHAR(50) NOT NULL,
                raw_count INTEGER NULL,
                value DECIMAL(5,2) NOT NULL,
                note VARCHAR(500) NOT NULL DEFAULT '',
                source VARCHAR(12) NOT NULL DEFAULT 'user_input',
                verified SMALLINT NOT NULL DEFAULT 0,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (orcid, input_type, field_key)
            )");
        }
        self::$schemaReady = true;
    }

    /** Untuk pengujian. */
    public static function forget(): void
    {
        self::$schemaReady = false;
    }
}

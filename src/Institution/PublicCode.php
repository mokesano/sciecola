<?php

declare(strict_types=1);

namespace Sciecola\Institution;

use PDO;
use Throwable;

/**
 * @file src/Institution/PublicCode.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Kode publik institusi: 11 angka acak yang unik, dipakai di URL /institutions/{kode}.
 *
 * id internal (AUTO_INCREMENT 1, 2, 3, …) tidak lagi tampil di URL. Setiap institusi mendapat
 * kode acak 11 digit (angka pertama 1–9, mis. 48213097561) di kolom institutions.public_code.
 *
 *  - ensure(): menambah kolom + indeks unik bila belum ada (tanpa langkah manual di server),
 *    lalu mengisi kode untuk institusi yang belum punya — termasuk institusi baru yang dibuat
 *    CacheMigrator atau Admin. Dipanggil oleh endpoint institusi dan sitemap.
 *  - Kode tidak pernah berubah setelah diberikan, jadi tautan yang sudah dibagikan tetap berlaku.
 */
final class PublicCode
{
    public const COLUMN = 'public_code';
    private static bool $ensured = false;

    public static function valid(string $code): bool
    {
        return (bool) preg_match('/^[1-9]\d{10}$/', $code);
    }

    public static function generate(): string
    {
        return (string) random_int(10_000_000_000, 99_999_999_999);
    }

    /** Pastikan kolom ada dan semua institusi punya kode. Aman dipanggil berkali-kali. */
    public static function ensure(PDO $pdo): void
    {
        if (self::$ensured) {
            return;
        }
        try {
            $exists = $pdo->query('SELECT ' . self::COLUMN . ' FROM institutions WHERE 1 = 0') !== false;
        } catch (Throwable) {
            $exists = false;
        }
        if (!$exists) {
            // Dua langkah terpisah: diterima MySQL/MariaDB, PostgreSQL, dan SQLite.
            $pdo->exec('ALTER TABLE institutions ADD COLUMN ' . self::COLUMN . ' CHAR(11) NULL');
            $pdo->exec('CREATE UNIQUE INDEX uq_institutions_public_code ON institutions (' . self::COLUMN . ')');
        }

        $missing = $pdo->query('SELECT id FROM institutions WHERE ' . self::COLUMN . ' IS NULL ORDER BY id')
            ->fetchAll(PDO::FETCH_COLUMN);
        if ($missing) {
            $upd = $pdo->prepare('UPDATE institutions SET ' . self::COLUMN . ' = ? WHERE id = ? AND ' . self::COLUMN . ' IS NULL');
            foreach ($missing as $id) {
                for ($try = 0; $try < 5; $try++) {
                    try {
                        $upd->execute([self::generate(), (int) $id]);
                        break;
                    } catch (Throwable) {
                        // bentrok dengan kode yang sudah ada (indeks unik): coba angka lain
                    }
                }
            }
        }
        self::$ensured = true;
    }

    /**
     * id internal dari kode publik; null bila tidak ada. Kode institusi yang sudah digabung ke
     * institusi kanonik (ROR sama; Canonical) menghasilkan id institusi kanonik.
     */
    public static function resolve(PDO $pdo, string $code): ?int
    {
        if (!self::valid($code)) {
            return null;
        }
        self::ensure($pdo);
        $st = $pdo->prepare('SELECT id FROM institutions WHERE ' . self::COLUMN . ' = ?');
        $st->execute([$code]);
        $id = $st->fetchColumn();
        return $id === false ? null : Canonical::resolve($pdo, (int) $id);
    }
}

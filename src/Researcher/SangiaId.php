<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Throwable;

/**
 * @file src/Researcher/SangiaId.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief sangiaid: ID peneliti Sciecola berupa angka acak unik 8–11 digit (angka pertama 1–9).
 *
 * Setiap peneliti yang terdaftar di database mendapat satu sangiaid:
 *  - peneliti ber-ORCID (tabel researchers)      → baris dengan kolom orcid
 *  - akun terdaftar yang belum menautkan ORCID  → baris dengan kolom user_id (user_accounts.id)
 *
 * URL profil:
 *  - /orcid/{orcid}       untuk peneliti ber-ORCID (alamat utama, tidak berubah)
 *  - /sangiaid/{sangiaid} untuk akun tanpa ORCID; sangiaid milik peneliti ber-ORCID
 *                         diarahkan ke /orcid/{orcid}
 *
 * Tabel sangia_ids dibuat otomatis (tanpa langkah manual di server). sangiaid tidak pernah
 * berubah: bila akun tanpa ORCID kemudian menautkan ORCID, baris miliknya diberi ORCID itu
 * sehingga sangiaid lamanya tetap dipakai (bukan dibuatkan ID baru).
 */
final class SangiaId
{
    public const TABLE = 'sangia_ids';
    private static bool $ensured = false;

    public static function valid(string $id): bool
    {
        return (bool) preg_match('/^[1-9]\d{7,10}$/', $id);
    }

    /** Angka acak 8–11 digit. */
    public static function generate(): string
    {
        $len = random_int(8, 11);
        return (string) random_int(10 ** ($len - 1), 10 ** $len - 1);
    }

    /** Pastikan tabel ada dan setiap peneliti/akun punya sangiaid. Aman dipanggil berkali-kali. */
    public static function ensure(PDO $pdo): void
    {
        if (self::$ensured) {
            return;
        }
        self::$ensured = true;

        try {
            $exists = $pdo->query('SELECT sangia_id FROM ' . self::TABLE . ' WHERE 1 = 0') !== false;
        } catch (Throwable) {
            $exists = false;
        }
        if (!$exists) {
            // Sintaks umum: diterima MySQL/MariaDB, PostgreSQL, dan SQLite.
            $pdo->exec('CREATE TABLE ' . self::TABLE . ' (
                sangia_id  VARCHAR(11) NOT NULL PRIMARY KEY,
                orcid      VARCHAR(20) NULL,
                user_id    INTEGER     NULL,
                created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
            )');
            $pdo->exec('CREATE UNIQUE INDEX uq_sangia_ids_orcid ON ' . self::TABLE . ' (orcid)');
            $pdo->exec('CREATE UNIQUE INDEX uq_sangia_ids_user ON ' . self::TABLE . ' (user_id)');
        }

        // 1) Akun tanpa ORCID yang kemudian menautkan ORCID: baris miliknya mendapat ORCID itu.
        try {
            $rows = $pdo->query(
                "SELECT s.sangia_id, ua.orcid FROM " . self::TABLE . " s
                 JOIN user_accounts ua ON ua.id = s.user_id
                 WHERE s.orcid IS NULL AND ua.orcid IS NOT NULL AND ua.orcid <> ''"
            )->fetchAll(PDO::FETCH_ASSOC);
            foreach ($rows as $r) {
                $orcid = strtoupper((string) $r['orcid']);
                $taken = $pdo->prepare('SELECT 1 FROM ' . self::TABLE . ' WHERE orcid = ?');
                $taken->execute([$orcid]);
                if (!$taken->fetchColumn()) {
                    $pdo->prepare('UPDATE ' . self::TABLE . ' SET orcid = ? WHERE sangia_id = ?')->execute([$orcid, $r['sangia_id']]);
                }
            }
        } catch (Throwable) {
            // tabel user_accounts belum ada
        }

        // 2) Peneliti ber-ORCID yang belum punya sangiaid.
        try {
            $missing = $pdo->query(
                'SELECT r.orcid FROM researchers r
                 LEFT JOIN ' . self::TABLE . ' s ON s.orcid = r.orcid
                 WHERE s.sangia_id IS NULL'
            )->fetchAll(PDO::FETCH_COLUMN);
            foreach ($missing as $orcid) {
                self::insert($pdo, strtoupper((string) $orcid), null);
            }
        } catch (Throwable) {
        }

        // 3) Akun aktif tanpa ORCID yang belum punya sangiaid.
        try {
            $missing = $pdo->query(
                "SELECT ua.id FROM user_accounts ua
                 LEFT JOIN " . self::TABLE . " s ON s.user_id = ua.id
                 WHERE s.sangia_id IS NULL AND (ua.orcid IS NULL OR ua.orcid = '') AND ua.is_active = 1"
            )->fetchAll(PDO::FETCH_COLUMN);
            foreach ($missing as $uid) {
                self::insert($pdo, null, (int) $uid);
            }
        } catch (Throwable) {
        }
    }

    private static function insert(PDO $pdo, ?string $orcid, ?int $userId): void
    {
        $st = $pdo->prepare('INSERT INTO ' . self::TABLE . ' (sangia_id, orcid, user_id) VALUES (?, ?, ?)');
        for ($try = 0; $try < 6; $try++) {
            try {
                $st->execute([self::generate(), $orcid, $userId]);
                return;
            } catch (Throwable) {
                // bentrok dengan ID yang sudah ada: coba angka lain
            }
        }
    }

    /**
     * sangiaid → pemiliknya.
     *
     * @return array{sangia_id:string,orcid:?string,user_id:?int}|null
     */
    public static function resolve(PDO $pdo, string $id): ?array
    {
        if (!self::valid($id)) {
            return null;
        }
        self::ensure($pdo);
        $st = $pdo->prepare('SELECT sangia_id, orcid, user_id FROM ' . self::TABLE . ' WHERE sangia_id = ?');
        $st->execute([$id]);
        $r = $st->fetch(PDO::FETCH_ASSOC);
        if (!$r) {
            return null;
        }
        return [
            'sangia_id' => (string) $r['sangia_id'],
            'orcid'     => $r['orcid'] !== null && $r['orcid'] !== '' ? strtoupper((string) $r['orcid']) : null,
            'user_id'   => $r['user_id'] !== null ? (int) $r['user_id'] : null,
        ];
    }

    /** @var array<string,true>|null */
    private static ?array $linked = null;

    /**
     * Peneliti terverifikasi (lencana verifikasi): ORCID tertaut ke akun Sciecola aktif DAN
     * kepemilikannya dikonfirmasi lewat login ORCID (OAuth) — saat masuk/daftar dengan ORCID atau
     * lewat tombol "Hubungkan ORCID" di Pengaturan akun (user_security.orcid_verified = 1,
     * diisi api/wrapper/auth.php). ORCID yang diketik manual (hanya tersedia bila login ORCID
     * belum dikonfigurasi), peneliti ber-ORCID tanpa akun, dan akun tanpa ORCID tidak terverifikasi.
     *
     * @return array<string,true> ORCID huruf besar
     */
    public static function linkedOrcids(PDO $pdo): array
    {
        if (self::$linked !== null) {
            return self::$linked;
        }
        $out = [];
        try {
            foreach ($pdo->query(
                "SELECT ua.orcid FROM user_accounts ua
                 JOIN user_security us ON us.user_id = ua.id AND us.orcid_verified = 1
                 WHERE ua.orcid IS NOT NULL AND ua.orcid <> '' AND ua.is_active = 1"
            )->fetchAll(PDO::FETCH_COLUMN) as $o) {
                $out[strtoupper((string) $o)] = true;
            }
        } catch (Throwable) {
        }
        return self::$linked = $out;
    }

    public static function isVerified(PDO $pdo, ?string $orcid): bool
    {
        return $orcid !== null && isset(self::linkedOrcids($pdo)[strtoupper($orcid)]);
    }

    /** sangiaid milik satu ORCID (null bila belum ada). */
    public static function forOrcid(PDO $pdo, string $orcid): ?string
    {
        return self::forOrcids($pdo, [$orcid])[strtoupper($orcid)] ?? null;
    }

    /**
     * @param list<string> $orcids
     * @return array<string,string> ORCID (huruf besar) → sangiaid
     */
    public static function forOrcids(PDO $pdo, array $orcids): array
    {
        $orcids = array_values(array_unique(array_filter(array_map(static fn ($o) => strtoupper(trim((string) $o)), $orcids))));
        if ($orcids === []) {
            return [];
        }
        self::ensure($pdo);
        $out = [];
        foreach (array_chunk($orcids, 500) as $chunk) {
            $st = $pdo->prepare('SELECT orcid, sangia_id FROM ' . self::TABLE . ' WHERE orcid IN (' . implode(',', array_fill(0, count($chunk), '?')) . ')');
            $st->execute($chunk);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $out[strtoupper((string) $r['orcid'])] = (string) $r['sangia_id'];
            }
        }
        return $out;
    }
}

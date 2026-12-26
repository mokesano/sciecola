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
 *  - penulis yang hanya tercatat namanya di publication_authors (tanpa ORCID, tanpa akun)
 *    → tabel sangia_author_ids, satu sangiaid per nama ternormalisasi (nameKey: huruf kecil,
 *    tanpa aksen & tanda baca). Nama yang sama persis dianggap satu orang. ID dibuat saat
 *    penulis itu pertama kali ditampilkan (artikel, rekan penulis, atau profilnya).
 *
 * URL profil:
 *  - /orcid/{orcid}       untuk peneliti ber-ORCID (alamat utama, tidak berubah)
 *  - /sangiaid/{sangiaid} untuk akun tanpa ORCID dan penulis tanpa ORCID; sangiaid milik
 *                         peneliti ber-ORCID diarahkan ke /orcid/{orcid}, begitu pula sangiaid
 *                         penulis yang namanya cocok dengan tepat satu peneliti ber-ORCID
 *                         (profilnya "tergabung" ke profil ORCID itu)
 *
 * Tabel sangia_ids dibuat otomatis (tanpa langkah manual di server). sangiaid tidak pernah
 * berubah: bila akun tanpa ORCID kemudian menautkan ORCID, baris miliknya diberi ORCID itu
 * sehingga sangiaid lamanya tetap dipakai (bukan dibuatkan ID baru).
 */
final class SangiaId
{
    public const TABLE = 'sangia_ids';
    public const AUTHOR_TABLE = 'sangia_author_ids';
    /** Panjang maksimum nameKey (indeks unik MySQL utf8mb4 aman ≤ 191 karakter). */
    private const KEY_MAX = 190;
    private static bool $ensured = false;
    private static bool $authorsEnsured = false;
    /** @var array<string,list<string>>|null nameKey → ORCID peneliti dengan nama itu */
    private static ?array $orcidNames = null;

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
        self::alignCollation($pdo, self::TABLE);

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
                $st->execute([self::freshId($pdo), $orcid, $userId]);
                return;
            } catch (Throwable) {
                // bentrok dengan ID yang sudah ada: coba angka lain
            }
        }
    }

    /** Angka acak yang belum dipakai di tabel sangiaid peneliti maupun penulis. */
    private static function freshId(PDO $pdo): string
    {
        for ($try = 0; $try < 6; $try++) {
            $id = self::generate();
            $used = false;
            foreach ([self::TABLE, self::AUTHOR_TABLE] as $table) {
                try {
                    $st = $pdo->prepare("SELECT 1 FROM $table WHERE sangia_id = ?");
                    $st->execute([$id]);
                    $used = $used || (bool) $st->fetchColumn();
                } catch (Throwable) {
                    // tabel penulis belum dibuat
                }
            }
            if (!$used) {
                return $id;
            }
        }
        return self::generate();
    }

    /** Kunci nama penulis: huruf kecil, tanpa aksen dan tanda baca, spasi tunggal. */
    public static function nameKey(string $name): string
    {
        $s = trim($name);
        if (class_exists(\Normalizer::class)) {
            $s = (string) \Normalizer::normalize($s, \Normalizer::FORM_KD);
            $s = (string) preg_replace('/\p{Mn}+/u', '', $s);
        }
        $s = mb_strtolower($s);
        $s = (string) preg_replace('/[^\p{L}\p{N}]+/u', ' ', $s);
        return mb_substr(trim((string) preg_replace('/\s+/', ' ', $s)), 0, self::KEY_MAX);
    }

    private static function ensureAuthors(PDO $pdo): void
    {
        if (self::$authorsEnsured) {
            return;
        }
        self::$authorsEnsured = true;
        try {
            $exists = $pdo->query('SELECT sangia_id FROM ' . self::AUTHOR_TABLE . ' WHERE 1 = 0') !== false;
        } catch (Throwable) {
            $exists = false;
        }
        if (!$exists) {
            $pdo->exec('CREATE TABLE ' . self::AUTHOR_TABLE . ' (
                sangia_id  VARCHAR(11)  NOT NULL PRIMARY KEY,
                name_key   VARCHAR(190) NOT NULL,
                name       VARCHAR(255) NOT NULL,
                created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
            )');
            $pdo->exec('CREATE UNIQUE INDEX uq_sangia_author_key ON ' . self::AUTHOR_TABLE . ' (name_key)');
        }
        self::alignCollation($pdo, self::AUTHOR_TABLE);
    }

    /**
     * MySQL/MariaDB: samakan charset & collation tabel dengan tabel researchers (utf8mb4).
     *
     * Tabel dibuat dengan CREATE TABLE tanpa CHARSET, sehingga di hosting yang database-nya
     * berbawaan latin1 kolomnya ikut latin1. Nama penulis berhuruf di luar latin1 (ł, ø, ğ,
     * aksara non-Latin, …) yang dikirim sebagai string utf8mb4 lalu memicu
     * "SQLSTATE[HY000] 1271 Illegal mix of collations for operation 'in'" di forNames(), dan
     * JOIN orcid dengan researchers bisa gagal serupa. Diperiksa sekali per tabel (penanda di
     * cache/background), lalu ALTER TABLE … CONVERT TO bila perlu. Driver lain dilewati.
     */
    private static function alignCollation(PDO $pdo, string $table): void
    {
        try {
            if ((string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) !== 'mysql') {
                return;
            }
            $root = defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2);
            $marker = $root . '/cache/background/collation_' . $table . '.done';
            if (is_file($marker)) {
                return;
            }
            $q = $pdo->prepare('SELECT TABLE_NAME, TABLE_COLLATION FROM information_schema.TABLES
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?, ?)');
            $q->execute([$table, 'researchers']);
            $coll = [];
            foreach ($q->fetchAll(PDO::FETCH_NUM) as [$t, $c]) {
                $coll[strtolower((string) $t)] = (string) $c;
            }
            $want = $coll['researchers'] ?? '';
            if (!str_starts_with($want, 'utf8mb4')) {
                $want = 'utf8mb4_unicode_ci';
            }
            if (($coll[strtolower($table)] ?? $want) !== $want) {
                $pdo->exec('ALTER TABLE ' . $table . ' CONVERT TO CHARACTER SET utf8mb4 COLLATE ' . preg_replace('/[^a-z0-9_]/', '', $want));
                error_log("[SangiaId] {$table}: collation diubah ke {$want}");
            }
            if (!is_dir(dirname($marker))) {
                @mkdir(dirname($marker), 0775, true);
            }
            @file_put_contents($marker, date('c') . ' ' . $want);
        } catch (Throwable $e) {
            error_log("[SangiaId] alignCollation {$table}: " . $e->getMessage());
        }
    }

    /**
     * sangiaid penulis tanpa ORCID, dibuat bila belum ada.
     *
     * @param list<string> $names nama penulis seperti tercatat
     * @return array<string,string> nama (persis seperti masukan) → sangiaid
     */
    public static function forNames(PDO $pdo, array $names): array
    {
        $byKey = [];
        foreach ($names as $n) {
            $k = self::nameKey((string) $n);
            if ($k !== '') $byKey[$k][] = (string) $n;
        }
        if (!$byKey) {
            return [];
        }
        try {
            self::ensureAuthors($pdo);
            $have = [];
            foreach (array_chunk(array_keys($byKey), 400) as $chunk) {
                $st = $pdo->prepare('SELECT name_key, sangia_id FROM ' . self::AUTHOR_TABLE . ' WHERE name_key IN (' . implode(',', array_fill(0, count($chunk), '?')) . ')');
                $st->execute($chunk);
                foreach ($st->fetchAll(PDO::FETCH_NUM) as [$k, $id]) $have[(string) $k] = (string) $id;
            }
            $ins = $pdo->prepare('INSERT INTO ' . self::AUTHOR_TABLE . ' (sangia_id, name_key, name) VALUES (?, ?, ?)');
            $get = $pdo->prepare('SELECT sangia_id FROM ' . self::AUTHOR_TABLE . ' WHERE name_key = ?');
            foreach ($byKey as $k => $raw) {
                if (isset($have[$k])) continue;
                for ($try = 0; $try < 4 && !isset($have[$k]); $try++) {
                    try {
                        $id = self::freshId($pdo);
                        $ins->execute([$id, $k, mb_substr(trim($raw[0]), 0, 255)]);
                        $have[$k] = $id;
                    } catch (Throwable) {
                        // nama sudah dibuat permintaan lain, atau ID bentrok
                        $get->execute([$k]);
                        if ($id = $get->fetchColumn()) $have[$k] = (string) $id;
                    }
                }
            }
        } catch (Throwable $e) {
            error_log('[SangiaId] forNames: ' . $e->getMessage());
            return [];
        }
        $out = [];
        foreach ($byKey as $k => $raw) {
            if (!isset($have[$k])) continue;
            foreach ($raw as $n) $out[$n] = $have[$k];
        }
        return $out;
    }

    /**
     * ORCID peneliti yang namanya cocok persis (nameKey) dengan nama penulis — hanya bila
     * tepat satu peneliti ber-ORCID memakai nama itu; selain itu null (tidak digabung).
     */
    public static function orcidForNameKey(PDO $pdo, string $key): ?string
    {
        if (self::$orcidNames === null) {
            self::$orcidNames = [];
            try {
                foreach ($pdo->query('SELECT orcid, name, given_names, family_name FROM researchers')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $o = strtoupper((string) $r['orcid']);
                    foreach (array_unique(array_filter([
                        self::nameKey((string) $r['name']),
                        self::nameKey(trim(($r['given_names'] ?? '') . ' ' . ($r['family_name'] ?? ''))),
                    ])) as $k) {
                        self::$orcidNames[$k][$o] = $o;
                    }
                }
            } catch (Throwable) {
            }
        }
        $hit = self::$orcidNames[$key] ?? [];
        return count($hit) === 1 ? (string) reset($hit) : null;
    }

    /**
     * sangiaid → pemiliknya.
     *
     * @return array{sangia_id:string,orcid:?string,user_id:?int,name_key?:string,name?:string}|null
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
            // penulis tanpa ORCID (dikelompokkan per nama)
            try {
                self::ensureAuthors($pdo);
                $st = $pdo->prepare('SELECT sangia_id, name_key, name FROM ' . self::AUTHOR_TABLE . ' WHERE sangia_id = ?');
                $st->execute([$id]);
                $a = $st->fetch(PDO::FETCH_ASSOC);
            } catch (Throwable) {
                $a = null;
            }
            return $a ? [
                'sangia_id' => (string) $a['sangia_id'], 'orcid' => null, 'user_id' => null,
                'name_key'  => (string) $a['name_key'], 'name' => (string) $a['name'],
            ] : null;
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

<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use RuntimeException;
use Throwable;

/**
 * @file src/Researcher/ExternalIds.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief ID eksternal peneliti (Scopus, ResearcherID, SINTA, Google Scholar, Loop).
 *
 * Disimpan di tabel user_external_ids (db/schema.sql) dan dicerminkan ke kolom
 * researchers.scopus_id / sinta_id / researcher_id. Dipakai oleh:
 *   - api/wrapper/my_profile.php   (Manajemen ID Eksternal di /my-profile)
 *   - api/wrapper/profile_lookup.php (pencarian Scopus/SINTA/ResearcherID → profil ORCID di database)
 */
final class ExternalIds
{
    public const TABLE = 'user_external_ids';

    /** kunci frontend (MyProfile.jsx) → id_type di database */
    public const TYPES = [
        'scopusId'     => 'scopus',
        'researcherId' => 'researcher_id',
        'sintaId'      => 'sinta',
        'scholarId'    => 'google_scholar',
        'loopId'       => 'loop',
    ];

    /** format yang sama dengan validator profile_lookup.php / HeroSearch.jsx */
    private const PATTERNS = [
        'scopus'         => '/^\d{6,12}$/',
        'researcher_id'  => '/^[A-Z]{1,3}-\d{4}-\d{4}$/i',
        'sinta'          => '/^\d{4,10}$/',
        'google_scholar' => '/^[A-Za-z0-9_-]{12}$/',
        'loop'           => '/^\d{1,12}$/',
    ];

    /** id_type → kolom cermin di tabel researchers */
    private const COLUMNS = [
        'scopus'        => 'scopus_id',
        'researcher_id' => 'researcher_id',
        'sinta'         => 'sinta_id',
    ];

    /** tipe pencarian profile_lookup → id_type */
    public const LOOKUP = [
        'scopus'       => 'scopus',
        'sinta'        => 'sinta',
        'researcherid' => 'researcher_id',
    ];

    /** Label external_ids ORCID (personal_info.external_ids[].type) per id_type */
    private const ORCID_LABELS = [
        'scopus'        => ['scopus author id'],
        'researcher_id' => ['researcherid', 'researcher id', 'web of science researcherid'],
    ];

    /**
     * external-id-type ORCID (/v3.0/{orcid}/person → external-identifiers) → id_type Sciecola.
     * Tipe lain (Loop profile, ISNI, SciProfiles, Ciência ID, dst.) tetap ditampilkan apa adanya.
     */
    private const ORCID_TYPE_MAP = [
        'scopus author id'            => 'scopus',
        'researcherid'                => 'researcher_id',
        'researcher id'               => 'researcher_id',
        'web of science researcherid' => 'researcher_id',
        'loop profile'                => 'loop',
        'sinta id'                    => 'sinta',
        'sinta'                       => 'sinta',
        'google scholar'              => 'google_scholar',
    ];

    /** Tautan profil per id_type bila ORCID tidak memberi external-id-url */
    private const PROFILE_URLS = [
        'scopus'         => 'https://www.scopus.com/authid/detail.uri?authorId=%s',
        'researcher_id'  => 'https://www.webofscience.com/wos/author/record/%s',
        'sinta'          => 'https://sinta.kemdikbud.go.id/authors/profile/%s',
        'google_scholar' => 'https://scholar.google.com/citations?user=%s',
        'loop'           => 'https://loop.frontiersin.org/people/%s',
    ];

    private static bool $ensured = false;

    /**
     * Semua ID peneliti untuk profil: external-identifiers ORCID (personal_info.external_ids)
     * digabung dengan ID yang diatur pemilik di /my-profile (user_external_ids).
     * ID ORCID didahulukan; ID pemilik ditambahkan bila tipenya belum ada dari ORCID.
     *
     * @param list<array{type?:?string,value?:?string,url?:mixed}> $orcidIds
     * @param array<string, array{value:string}> $owned hasil forOrcid()
     * @return list<array{type:string,key:?string,value:string,url:?string,source:string}>
     */
    public static function merge(array $orcidIds, array $owned = []): array
    {
        $out  = [];
        $seen = [];
        foreach ($orcidIds as $e) {
            $label = trim((string) ($e['type'] ?? ''));
            $value = trim((string) ($e['value'] ?? ''));
            if ($label === '' || $value === '') {
                continue;
            }
            $key = self::ORCID_TYPE_MAP[strtolower($label)] ?? null;
            $url = $e['url'] ?? null;
            if (is_array($url)) { // ORCID v3: "external-id-url": {"value": "..."}
                $url = $url['value'] ?? null;
            }
            $url = is_string($url) && preg_match('~^https?://~i', $url) ? $url : null;
            $dup = strtolower(($key ?? $label) . '|' . $value);
            if (isset($seen[$dup])) {
                continue;
            }
            $seen[$dup] = true;
            $out[] = [
                'type'   => $label,
                'key'    => $key,
                'value'  => $value,
                'url'    => $url ?? ($key !== null && isset(self::PROFILE_URLS[$key]) ? sprintf(self::PROFILE_URLS[$key], rawurlencode($value)) : null),
                'source' => 'orcid',
            ];
        }
        $have = array_filter(array_column($out, 'key'));
        foreach ($owned as $frontKey => $row) {
            $key   = self::TYPES[$frontKey] ?? null;
            $value = trim((string) ($row['value'] ?? ''));
            if ($key === null || $value === '' || in_array($key, $have, true)) {
                continue;
            }
            $out[] = [
                'type'   => $key,
                'key'    => $key,
                'value'  => $value,
                'url'    => isset(self::PROFILE_URLS[$key]) ? sprintf(self::PROFILE_URLS[$key], rawurlencode($value)) : null,
                'source' => 'sciecola',
            ];
        }
        return $out;
    }

    /** Nilai pertama untuk id_type tertentu dari hasil merge(), null bila tidak ada. */
    public static function pick(array $merged, string $key): ?string
    {
        foreach ($merged as $e) {
            if (($e['key'] ?? null) === $key) {
                return $e['value'];
            }
        }
        return null;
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
            // Tabel ini sudah ada di db/schema.sql; dibuat di sini hanya bila skema belum diimpor.
            // Sintaks umum: diterima MySQL/MariaDB, PostgreSQL, dan SQLite.
            $pdo->exec('CREATE TABLE ' . self::TABLE . ' (
                orcid        VARCHAR(20)  NOT NULL,
                id_type      VARCHAR(30)  NOT NULL,
                external_id  VARCHAR(100) NOT NULL,
                sync_status  VARCHAR(20)  NOT NULL DEFAULT \'pending\',
                last_sync_at TIMESTAMP    NULL,
                created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (orcid, id_type)
            )');
        }
    }

    /** Pesan galat bila nilai tidak sesuai format, null bila sah. */
    public static function invalid(string $idType, string $value): ?string
    {
        $re = self::PATTERNS[$idType] ?? null;
        return ($re !== null && !preg_match($re, $value)) ? "Format {$idType} tidak valid: {$value}" : null;
    }

    /**
     * ID tersimpan milik satu ORCID.
     * @return array<string, array{value:string,status:string,lastSync:?string,updatedAt:?string}> kunci frontend
     */
    public static function forOrcid(PDO $pdo, string $orcid): array
    {
        self::ensure($pdo);
        $st = $pdo->prepare('SELECT id_type, external_id, sync_status, last_sync_at, updated_at FROM ' . self::TABLE . ' WHERE orcid = ?');
        $st->execute([strtoupper($orcid)]);
        $keys = array_flip(self::TYPES);
        $out  = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $key = $keys[$r['id_type']] ?? null;
            if ($key === null) {
                continue;
            }
            $out[$key] = [
                'value'     => (string) $r['external_id'],
                'status'    => (string) $r['sync_status'],
                'lastSync'  => $r['last_sync_at'] !== null ? (string) $r['last_sync_at'] : null,
                'updatedAt' => $r['updated_at'] !== null ? (string) $r['updated_at'] : null,
            ];
        }
        return $out;
    }

    /**
     * Menyimpan (nilai kosong = menghapus) ID milik ORCID yang login.
     * @param array<string,string> $values kunci frontend → nilai
     * @param list<string> $synced kunci frontend yang baru saja disinkronkan
     */
    public static function save(PDO $pdo, string $orcid, array $values, array $synced, string $name): array
    {
        self::ensure($pdo);
        $orcid = strtoupper($orcid);
        $now   = date('Y-m-d H:i:s');

        $clean = [];
        foreach ($values as $key => $value) {
            $type = self::TYPES[$key] ?? null;
            if ($type === null) {
                continue;
            }
            $value = trim((string) $value);
            if ($type === 'researcher_id') {
                $value = strtoupper($value);
            }
            if ($value !== '' && ($err = self::invalid($type, $value)) !== null) {
                throw new RuntimeException($err, 400);
            }
            $clean[$type] = $value;
        }

        self::ensureResearcher($pdo, $orcid, $name);

        $pdo->beginTransaction();
        try {
            $del = $pdo->prepare('DELETE FROM ' . self::TABLE . ' WHERE orcid = ? AND id_type = ?');
            $ins = $pdo->prepare('INSERT INTO ' . self::TABLE
                . ' (orcid, id_type, external_id, sync_status, last_sync_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
            foreach ($clean as $type => $value) {
                $del->execute([$orcid, $type]);
                if ($value !== '') {
                    $ins->execute([$orcid, $type, $value, 'pending', null, $now, $now]);
                }
                if (isset(self::COLUMNS[$type])) {
                    $pdo->prepare('UPDATE researchers SET ' . self::COLUMNS[$type] . ' = ? WHERE orcid = ?')
                        ->execute([$value !== '' ? $value : null, $orcid]);
                }
            }
            $mark = $pdo->prepare('UPDATE ' . self::TABLE . " SET sync_status = 'synced', last_sync_at = ?, updated_at = ? WHERE orcid = ? AND id_type = ?");
            foreach ($synced as $key) {
                if (isset(self::TYPES[$key])) {
                    $mark->execute([$now, $now, $orcid, self::TYPES[$key]]);
                }
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
        return self::forOrcid($pdo, $orcid);
    }

    /**
     * ORCID yang memiliki ID eksternal ini di database (null bila tidak ada).
     * Urutan: ID yang diatur pemilik → kolom researchers → external_ids dari profil ORCID tersimpan.
     */
    public static function resolve(PDO $pdo, string $lookupType, string $id): ?string
    {
        $type = self::LOOKUP[$lookupType] ?? null;
        if ($type === null) {
            return null;
        }
        $id = $type === 'researcher_id' ? strtoupper(trim($id)) : trim($id);

        try {
            self::ensure($pdo);
            $st = $pdo->prepare('SELECT orcid FROM ' . self::TABLE . ' WHERE id_type = ? AND UPPER(external_id) = ?');
            $st->execute([$type, strtoupper($id)]);
            $hit = $st->fetchColumn();
            if ($hit) {
                return strtoupper((string) $hit);
            }
        } catch (Throwable) {
        }

        try {
            $st = $pdo->prepare('SELECT orcid FROM researchers WHERE UPPER(' . self::COLUMNS[$type] . ') = ?');
            $st->execute([strtoupper($id)]);
            $hit = $st->fetchColumn();
            if ($hit) {
                return strtoupper((string) $hit);
            }
        } catch (Throwable) {
        }

        // ID dari ORCID (personal_info.external_ids) yang tersimpan di profile_cache_json
        $labels = self::ORCID_LABELS[$type] ?? null;
        if ($labels === null) {
            return null;
        }
        try {
            $st = $pdo->prepare('SELECT orcid, profile_cache_json FROM researchers WHERE profile_cache_json LIKE ?');
            $st->execute(['%' . $id . '%']);
            while ($r = $st->fetch(PDO::FETCH_ASSOC)) {
                $p = json_decode((string) $r['profile_cache_json'], true);
                foreach ((array) ($p['external_ids'] ?? []) as $ext) {
                    if (in_array(strtolower(trim((string) ($ext['type'] ?? ''))), $labels, true)
                        && strtoupper(trim((string) ($ext['value'] ?? ''))) === strtoupper($id)) {
                        return strtoupper((string) $r['orcid']);
                    }
                }
            }
        } catch (Throwable) {
        }
        return null;
    }

    /** Baris researchers diperlukan (FK user_external_ids → researchers.orcid pada skema MySQL). */
    private static function ensureResearcher(PDO $pdo, string $orcid, string $name): void
    {
        try {
            $st = $pdo->prepare('SELECT 1 FROM researchers WHERE orcid = ?');
            $st->execute([$orcid]);
            if ($st->fetchColumn()) {
                return;
            }
            $pdo->prepare('INSERT INTO researchers (orcid, name) VALUES (?, ?)')
                ->execute([$orcid, $name !== '' ? $name : $orcid]);
        } catch (Throwable) {
            // tabel researchers tidak ada / sudah dibuat proses lain: penyimpanan ID tetap dicoba
        }
    }
}

<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Sciecola\Integration\SangiaApiClient;
use Throwable;

/**
 * @file src/Researcher/ResearcherSources.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Afiliasi & bidang riset peneliti dari Scopus dan SINTA (lewat sangia-apis), untuk Profil Saya.
 *
 * ID diambil dari ID eksternal yang disimpan pemilik (user_external_ids) atau, untuk Scopus,
 * dari external_ids profil ORCID tersimpan. Hasil lookup disimpan di database
 * (researcher_external_profiles, src/Citation/CitationSchema.php), bukan berkas cache:
 *   - halaman membaca baris tersimpan; baris yang lebih tua dari FRESH (gagal: RETRY)
 *     diambil ulang;
 *   - cron aplikasi (step()) memperbarui semua peneliti ber-Scopus/SINTA di latar,
 *     sekaligus mengisi researchers.scopus_id / sinta_id.
 */
final class ResearcherSources
{
    private const FRESH     = 604800;  // 7 hari: dipakai halaman tanpa mengambil ulang
    private const REFRESH   = 2592000; // 30 hari: diperbarui cron
    private const RETRY     = 3600;    // 1 jam: lookup gagal dicoba lagi
    private const PER_STEP  = 10;

    /** @return list<array<string,mixed>> sumber yang punya data (kosong = tidak ditampilkan) */
    public static function forOrcid(PDO $pdo, string $orcid): array
    {
        $ids = [];
        try {
            $saved = ExternalIds::forOrcid($pdo, $orcid);
            foreach (['scopus' => 'scopusId', 'sinta' => 'sintaId'] as $type => $key) {
                if (!empty($saved[$key]['value'])) $ids[$type] = (string) $saved[$key]['value'];
            }
        } catch (Throwable) {
        }
        if (!isset($ids['scopus'])) {
            try {
                $st = $pdo->prepare('SELECT profile_cache_json FROM researchers WHERE orcid = ?');
                $st->execute([strtoupper($orcid)]);
                $p = json_decode((string) $st->fetchColumn(), true);
                foreach ((array) ($p['external_ids'] ?? []) as $ext) {
                    if (strcasecmp(trim((string) ($ext['type'] ?? '')), 'Scopus Author ID') === 0 && preg_match('/^\d{6,12}$/', (string) ($ext['value'] ?? ''))) {
                        $ids['scopus'] = (string) $ext['value'];
                        break;
                    }
                }
            } catch (Throwable) {
            }
        }

        $out = [];
        foreach ($ids as $type => $id) {
            $src = self::lookup($type, $id, $pdo, $orcid);
            if ($src !== null) $out[] = $src;
        }
        return $out;
    }

    /** @return array<string,mixed>|null */
    public static function lookup(string $type, string $id, ?PDO $pdo = null, ?string $orcid = null, int $maxAge = self::FRESH): ?array
    {
        $pdo ??= \Sciecola\Database\Db::pdo();
        $row = $pdo !== null ? self::stored($pdo, $type, $id) : null;
        if ($row !== null) {
            $age = time() - (int) strtotime((string) $row['fetched_at']);
            if ($age < ((int) $row['ok'] ? $maxAge : self::RETRY)) {
                return (int) $row['ok'] ? (json_decode((string) $row['data_json'], true) ?: null) : null;
            }
        }
        if (!SangiaApiClient::configured()) {
            return $row !== null && (int) $row['ok'] ? (json_decode((string) $row['data_json'], true) ?: null) : null;
        }

        $r    = SangiaApiClient::send('POST', '/api/v1/researcher/lookup/' . $type, ['id' => $id], [], 45);
        $res  = $r['data'];
        $data = $r['code'] === 200 && ($res['status'] ?? '') === 'success' && is_array($res['profile'] ?? null) ? self::normalize($type, $id, $res['profile']) : null;
        $gone = in_array($r['code'], [400, 404, 501], true); // tidak ada / tidak didukung: tandai

        if ($pdo !== null && ($data !== null || $gone || $row === null)) {
            self::store($pdo, $type, $id, $orcid, $data, $data === null ? ('HTTP ' . $r['code'] . ' ' . mb_substr((string) ($res['message'] ?? ''), 0, 200)) : null);
        }
        if ($data === null && $row !== null && (int) $row['ok'] && !$gone) {
            return json_decode((string) $row['data_json'], true) ?: null; // layanan sedang gagal: pakai data terakhir
        }
        return $data;
    }

    /** @return array{ok:int|string,data_json:?string,fetched_at:string}|null */
    private static function stored(PDO $pdo, string $type, string $id): ?array
    {
        try {
            \Sciecola\Citation\CitationSchema::ensure($pdo);
            $st = $pdo->prepare('SELECT ok, data_json, fetched_at FROM ' . \Sciecola\Citation\CitationSchema::PROFILES . ' WHERE source = ? AND external_id = ?');
            $st->execute([$type, $id]);
            $row = $st->fetch(PDO::FETCH_ASSOC);
            return $row ?: null;
        } catch (Throwable $e) {
            error_log('[ResearcherSources] read: ' . $e->getMessage());
            return null;
        }
    }

    private static function store(PDO $pdo, string $type, string $id, ?string $orcid, ?array $data, ?string $error): void
    {
        try {
            $t = \Sciecola\Citation\CitationSchema::PROFILES;
            $now = date('Y-m-d H:i:s');
            $json = $data !== null ? json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) : null;
            $up = $pdo->prepare("UPDATE {$t} SET orcid = COALESCE(?, orcid), ok = ?, data_json = COALESCE(?, data_json), error = ?, fetched_at = ? WHERE source = ? AND external_id = ?");
            $up->execute([$orcid ? strtoupper($orcid) : null, $data !== null ? 1 : 0, $json, $error, $now, $type, $id]);
            if ($up->rowCount() === 0) {
                $pdo->prepare("INSERT INTO {$t} (source, external_id, orcid, ok, data_json, error, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
                    ->execute([$type, $id, $orcid ? strtoupper($orcid) : null, $data !== null ? 1 : 0, $json, $error, $now]);
            }
            if ($orcid && $data !== null) {
                $col = $type === 'sinta' ? 'sinta_id' : 'scopus_id';
                $pdo->prepare("UPDATE researchers SET {$col} = ? WHERE orcid = ? AND ({$col} IS NULL OR {$col} = '')")
                    ->execute([$id, strtoupper($orcid)]);
            }
        } catch (Throwable $e) {
            error_log('[ResearcherSources] store: ' . $e->getMessage());
        }
    }

    /**
     * Cron aplikasi: perbarui profil Scopus/SINTA peneliti yang ID-nya diketahui.
     * @return array{ran:bool, checked:int, ok:int, failed:int}
     */
    public static function step(PDO $pdo, float $budget = 25.0): array
    {
        $out = ['ran' => false, 'checked' => 0, 'ok' => 0, 'failed' => 0];
        if (!SangiaApiClient::configured()) {
            return $out + ['error' => 'sangia-apis belum dikonfigurasi'];
        }
        \Sciecola\Citation\CitationSchema::ensure($pdo);
        $deadline = microtime(true) + $budget;

        // Scopus Author ID dari profil ORCID tersimpan → researchers.scopus_id (sekali per peneliti)
        try {
            $st = $pdo->query("SELECT orcid, profile_cache_json FROM researchers
                WHERE (scopus_id IS NULL OR scopus_id = '') AND profile_cache_json LIKE '%Scopus Author ID%' LIMIT 300");
            $set = $pdo->prepare('UPDATE researchers SET scopus_id = ? WHERE orcid = ?');
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $p = json_decode((string) $r['profile_cache_json'], true);
                foreach ((array) ($p['external_ids'] ?? []) as $ext) {
                    if (strcasecmp(trim((string) ($ext['type'] ?? '')), 'Scopus Author ID') === 0 && preg_match('/^\d{6,12}$/', (string) ($ext['value'] ?? ''))) {
                        $set->execute([(string) $ext['value'], $r['orcid']]);
                        break;
                    }
                }
            }
        } catch (Throwable $e) {
            error_log('[ResearcherSources] scopus_id: ' . $e->getMessage());
        }

        // Kandidat: ID yang diisi pemilik + researchers.scopus_id
        $cand = [];
        try {
            foreach ($pdo->query("SELECT orcid, id_type, external_id FROM user_external_ids WHERE id_type IN ('scopus','sinta')")->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $cand[$r['id_type'] . ':' . $r['external_id']] = [$r['id_type'], (string) $r['external_id'], (string) $r['orcid']];
            }
        } catch (Throwable) {
        }
        foreach ($pdo->query("SELECT orcid, scopus_id FROM researchers WHERE scopus_id IS NOT NULL AND scopus_id <> ''")->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $cand['scopus:' . $r['scopus_id']] ??= ['scopus', (string) $r['scopus_id'], (string) $r['orcid']];
        }
        if ($cand === []) {
            return $out;
        }

        // Yang belum pernah diambil dulu, lalu yang paling lama
        $fetched = [];
        foreach ($pdo->query('SELECT source, external_id, ok, fetched_at FROM ' . \Sciecola\Citation\CitationSchema::PROFILES)->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $fetched[$r['source'] . ':' . $r['external_id']] = [(int) $r['ok'], (int) strtotime((string) $r['fetched_at'])];
        }
        $due = [];
        foreach ($cand as $k => $c) {
            $f = $fetched[$k] ?? null;
            $age = $f ? time() - $f[1] : PHP_INT_MAX;
            if ($f === null || $age >= ($f[0] ? self::REFRESH : 86400)) {
                $due[$k] = $f ? $f[1] : 0;
            }
        }
        asort($due);
        foreach (array_slice(array_keys($due), 0, self::PER_STEP) as $k) {
            if (microtime(true) > $deadline) {
                break;
            }
            [$type, $id, $orcid] = $cand[$k];
            $out['ran'] = true;
            $out['checked']++;
            $data = self::lookup($type, $id, $pdo, $orcid, 0);
            $out[$data !== null ? 'ok' : 'failed']++;
        }
        return $out;
    }

    private static function score(mixed $s): ?float
    {
        if (is_array($s)) $s = $s['overall'] ?? null;
        return is_numeric($s) ? (float) $s : null;
    }

    /** Bentuk ringkas dan seragam; kolom kosong dibuang. */
    private static function normalize(string $type, string $id, array $p): ?array
    {
        $affiliation = trim((string) ($p['univ'] ?? ''));
        $subjects = array_values(array_unique(array_filter(array_map(
            static fn ($s) => trim(is_array($s) ? (string) ($s['name'] ?? $s['text'] ?? '') : (string) $s),
            (array) ($p['researchAreas'] ?? [])
        ))));
        $metrics = array_filter([
            'documents' => (int) ($p['publications'] ?? 0) ?: null,
            'citations' => (int) ($p['citations'] ?? 0) ?: null,
            'h_index'   => (int) ($p['hIndex'] ?? 0) ?: null,
        ], static fn ($v) => $v !== null);
        $url = $type === 'sinta'
            ? ($p['socialLinks']['sinta'] ?? 'https://sinta.kemdiktisaintek.go.id/authors/profile/' . rawurlencode($id))
            : ($p['socialLinks']['scopus'] ?? 'https://www.scopus.com/authid/detail.uri?authorId=' . rawurlencode($id));

        if ($affiliation === '' && $subjects === [] && $metrics === []) {
            return null;
        }
        return [
            'source'      => $type,
            'id'          => $id,
            'url'         => $url,
            'name'        => trim((string) ($p['name'] ?? '')) ?: null,
            'affiliation' => $affiliation !== '' ? $affiliation : null,
            'subjects'    => $subjects,
            'metrics'     => $metrics,
            'sinta_score' => $type === 'sinta' ? self::score($p['sinta']['score'] ?? null) : null,
        ];
    }
}

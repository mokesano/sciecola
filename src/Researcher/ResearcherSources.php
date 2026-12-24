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
 * dari external_ids profil ORCID tersimpan. Hasil disimpan di cache/external_profiles/ selama
 * CACHE_TTL agar halaman tidak menunggu situs luar setiap kali dibuka; kegagalan disimpan
 * FAIL_TTL agar tidak dicoba ulang terus-menerus.
 */
final class ResearcherSources
{
    private const CACHE_TTL = 604800; // 7 hari
    private const FAIL_TTL  = 3600;   // 1 jam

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
            $src = self::lookup($type, $id);
            if ($src !== null) $out[] = $src;
        }
        return $out;
    }

    /** @return array<string,mixed>|null */
    public static function lookup(string $type, string $id): ?array
    {
        $dir  = (defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2)) . '/cache/external_profiles';
        $file = $dir . '/' . $type . '_' . preg_replace('/[^A-Za-z0-9_-]/', '_', $id) . '.json';
        if (is_file($file)) {
            $c = json_decode((string) file_get_contents($file), true);
            $age = time() - (int) filemtime($file);
            if (is_array($c) && $age < (($c['ok'] ?? false) ? self::CACHE_TTL : self::FAIL_TTL)) {
                return ($c['ok'] ?? false) ? $c['data'] : null;
            }
        }
        if (!SangiaApiClient::configured()) {
            return null;
        }

        $res  = SangiaApiClient::request('POST', '/api/v1/researcher/lookup/' . $type, ['id' => $id], [], 45);
        $data = ($res['status'] ?? '') === 'success' && is_array($res['profile'] ?? null) ? self::normalize($type, $id, $res['profile']) : null;

        if (!is_dir($dir)) @mkdir($dir, 0755, true);
        @file_put_contents($file, json_encode(['ok' => $data !== null, 'data' => $data, 'at' => date('c')], JSON_UNESCAPED_UNICODE));
        return $data;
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

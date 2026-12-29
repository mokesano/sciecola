<?php

declare(strict_types=1);

namespace Sciecola\Integration;

/**
 * @file src/Integration/SangiaApiClient.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Klien server-side untuk sangia-apis (SANGIA_API_BASE + SANGIA_API_KEY).
 *
 * Mengikuti kontrak sangia-apis:
 *   - data dari database Sciecola dikirim sebagai supplied_works / supplied_person
 *     agar API tidak mengambil ulang dari ORCID;
 *   - endpoint ber-batch (impact/calculate) mengembalikan status "processing" + next_offset
 *     dan harus dipanggil ulang sampai "success".
 * Semua metode mengembalikan null bila API key belum diatur atau API gagal.
 */
final class SangiaApiClient
{
    public static function configured(): bool
    {
        return self::apiKey() !== '';
    }

    /**
     * Sangia Wizdam Score (POST /api/v1/impact/calculate), dengan loop batch.
     *
     * @param list<array<string,mixed>> $works  Karya Sciecola (title, doi, year, journal, contributors, …)
     */
    public static function impact(string $orcid, ?string $scopusId, array $works, array $person, float $timeBudget = 25.0): ?array
    {
        if (!self::configured()) {
            return null;
        }
        $supplied = [];
        foreach ($works as $w) { // semua karya peneliti (tanpa batas 200)
            $authors = array_map(static fn ($c) => is_array($c) ? (string) ($c['name'] ?? '') : (string) $c, $w['contributors'] ?? $w['authors'] ?? []);
            $supplied[] = [
                'title'            => (string) ($w['title'] ?? ''),
                'doi'              => $w['doi'] ?? null,
                'publication_year' => isset($w['year']) ? (int) $w['year'] : null,
                'type'             => $w['work_type'] ?? $w['type'] ?? null,
                'journal_title'    => $w['journal'] ?? null,
                'authors_string'   => implode(', ', array_filter($authors)),
            ];
        }
        if ($supplied === []) {
            return null;
        }

        // Metrik akademik dari database Sciecola (sitasi per karya). Tanpa ini pilar akademik
        // Sangia Wizdam Score hampir 0 bila peneliti tidak punya Scopus Author ID / data Scopus.
        $cites = array_map(
            static fn ($w) => (int) ($w['cited_by_count'] ?? $w['citations'] ?? 0),
            $works
        );
        rsort($cites);
        $hIndex = 0;
        foreach ($cites as $i => $c) {
            if ($c >= $i + 1) {
                $hIndex = $i + 1;
            } else {
                break;
            }
        }
        $totalCitations = array_sum($cites);

        $body = [
            'orcid'           => $orcid,
            'scopus_id'       => $scopusId,
            'batch_size'      => 50,
            // Bobot Sangia Wizdam Score dari Admin → Konfigurasi Sangia Wizdam Score.
            'weights'         => \Sciecola\Support\AppSettings::group('impact'),
            'supplied_works'  => $supplied,
            'supplied_person' => [
                'name'        => $person['name'] ?? null,
                'given_names' => $person['given_names'] ?? null,
                'family_name' => $person['family_name'] ?? null,
            ],
        ];
        // Pilar Sosial & Ekonomi: isian peneliti sendiri (Profil Saya → Dampak Sosial & Ekonomi),
        // sudah dinormalisasi 0–100. Pilar yang belum diisi tidak dikirim → muncul di missing_pillars.
        foreach (\Sciecola\Support\ImpactInputs::forApi($orcid) as $pillar => $values) {
            if ($values !== []) {
                $body[$pillar] = $values;
            }
        }
        if ($totalCitations > 0 || $hIndex > 0) {
            $body['supplied_scopus'] = [
                'author' => [
                    'h_index'        => $hIndex,
                    'citation_count' => $totalCitations,
                    'cited_by_count' => $totalCitations,
                    'source'         => 'sciecola_works',
                ],
                'publications' => [],
            ];
        }

        // Mesin memproses batch_size karya per permintaan; ulangi sampai semua karya selesai
        // (jumlah putaran mengikuti jumlah karya), dibatasi sisa waktu muat profil.
        $deadline = microtime(true) + $timeBudget;
        $offset   = 0;
        $rounds   = (int) ceil(count($supplied) / 50) + 2;
        for ($i = 0; $i < $rounds && microtime(true) < $deadline; $i++) {
            $res = self::request('POST', '/api/v1/impact/calculate', $body + ['offset' => $offset]);
            if ($res === null) {
                return null;
            }
            if (($res['status'] ?? '') === 'success') {
                return $res;
            }
            if (($res['status'] ?? '') !== 'processing' || !isset($res['next_offset'])) {
                return null;
            }
            $offset = (int) $res['next_offset'];
        }
        return null;
    }

    /** Metrik jurnal Scopus (GET /api/v1/journal/metrics?issn=). */
    public static function journalMetrics(string $issn): ?array
    {
        if (!self::configured() || $issn === '') {
            return null;
        }
        $res = self::request('GET', '/api/v1/journal/metrics', null, ['issn' => $issn]);
        return ($res['status'] ?? '') === 'success' ? $res : null;
    }

    /** @return array<string,mixed>|null */
    public static function request(string $method, string $endpoint, ?array $body = null, array $query = [], int $timeout = 60): ?array
    {
        $r = self::send($method, $endpoint, $body, $query, $timeout);
        return $r['code'] >= 400 || $r['code'] === 0 ? null : $r['data'];
    }

    /**
     * Seperti request(), tetapi kode HTTP ikut dikembalikan, supaya perayap latar bisa
     * membedakan "tidak ditemukan" (404, ditandai) dari "layanan tidak tersedia" (0/5xx, dicoba lagi).
     * @return array{code:int, data:?array}
     */
    public static function send(string $method, string $endpoint, ?array $body = null, array $query = [], int $timeout = 60): array
    {
        $url = rtrim(self::baseUrl(), '/') . $endpoint . ($query ? '?' . http_build_query($query) : '');
        $ch  = curl_init($url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'Accept: application/json',
                'X-API-Key: ' . self::apiKey(),
            ],
        ];
        if ($method === 'POST') {
            $opts[CURLOPT_POST]       = true;
            $opts[CURLOPT_POSTFIELDS] = json_encode($body ?? [], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        }
        curl_setopt_array($ch, $opts);
        $resp = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if (!is_string($resp) || $resp === '') {
            return ['code' => $code, 'data' => null];
        }
        $data = json_decode($resp, true);
        return ['code' => $code, 'data' => is_array($data) ? $data : null];
    }

    /**
     * Kutipan, referensi, dan halaman pertama pengutip untuk ≤50 DOI (POST /api/v1/citation/batch).
     * @param list<string> $dois
     * @return array{code:int, data:?array}
     */
    public static function citationBatch(array $dois, int $timeout = 85): array
    {
        return self::send('POST', '/api/v1/citation/batch', [
            'dois'       => array_values($dois),
            'references' => true,
            'citing'     => true,
        ], [], $timeout);
    }

    /** Halaman lanjutan pengutip satu DOI (GET /api/v1/citation/citing, OpenAlex cursor). */
    public static function citing(string $doi, string $cursor, ?string $openalexId = null, int $pages = 5, int $timeout = 110): array
    {
        return self::send('GET', '/api/v1/citation/citing', null, array_filter([
            'doi' => $doi, 'cursor' => $cursor, 'openalex_id' => $openalexId, 'pages' => $pages,
        ], static fn ($v) => $v !== null && $v !== ''), $timeout);
    }

    /** Kutipan & referensi satu DOI dari semua sumber (GET /api/v1/citation/doi); limit 0 = semua. */
    public static function citations(string $doi, int $limit = 0, int $timeout = 90): array
    {
        return self::send('GET', '/api/v1/citation/doi', null, ['doi' => $doi, 'limit' => $limit], $timeout);
    }

    /**
     * Cek kesehatan layanan (GET /health, tanpa kunci) untuk halaman /system-status.
     * @return array{code:int, ms:int}
     */
    public static function health(int $timeout = 6): array
    {
        $ch = curl_init(rtrim(self::baseUrl(), '/') . '/health');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => min(4, $timeout),
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
        ]);
        $t = microtime(true);
        curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return ['code' => $code, 'ms' => (int) round((microtime(true) - $t) * 1000)];
    }

    private static function apiKey(): string
    {
        return defined('SANGIA_API_KEY') ? (string) SANGIA_API_KEY : (string) (getenv('SANGIA_API_KEY') ?: '');
    }

    /** Alamat dasar sangia-apis (tanpa /api/v1), untuk pemanggil lain seperti HarvestBridge. */
    public static function base(): string
    {
        return self::baseUrl();
    }

    private static function baseUrl(): string
    {
        if (defined('SANGIA_API_BASE')) {
            return (string) SANGIA_API_BASE;
        }
        $base = rtrim((string) (getenv('SANGIA_API_BASE') ?: getenv('SANGIA_API_URL') ?: 'https://api.sangia.org'), '/');
        return (string) preg_replace('#/(api/)?v1$#', '', $base);
    }
}

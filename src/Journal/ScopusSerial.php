<?php

declare(strict_types=1);

namespace Sciecola\Journal;

/**
 * @file src/Journal/ScopusSerial.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Pembacaan respons Scopus Serial Title API — dipakai bila SCOPUS_API_KEY diatur di
 *        server Sciecola sendiri (api/wrapper/journal_profile.php). Tanpa kunci lokal, data yang
 *        sama datang dari sangia-apis GET /api/v1/journal/metrics (core/Modules/Journal/
 *        JournalModule.php di wizdam-apis), yang memakai logika pembacaan IDENTIK dengan kelas ini.
 *
 * Kuartil Scopus berbasis subjek, mengikuti api/scopus/journal-checker.php:
 *   subject-area (nama, kode ASJC) + citeScoreYearInfoList.citeScoreYearInfo[tahun Complete]
 *   → citeScoreInformationList[0].citeScoreInfo[].citeScoreSubjectRank[] {subjectCode, rank,
 *   percentile}; kuartil = persentil ≥75 Q1, ≥50 Q2, ≥25 Q3, selain itu Q4. Kuartil jurnal =
 *   kuartil terbaik di antara subjeknya (beserta subjek asalnya).
 */
final class ScopusSerial
{
    private const API_BASE = 'https://api.elsevier.com/content/serial/title';

    /**
     * Ambil view CITESCORE + STANDARD lalu baca (STANDARD, bukan ENHANCED: kunci Scopus kita tidak
     * berhak atas ENHANCED — selalu 401 — sedangkan field yang dibaca ada di STANDARD).
     * 404 dari view mana pun = jurnal tidak ada di Scopus, walaupun view lain 401.
     * @return array{journal:array,metrics:array}|null
     * @throws \RuntimeException kode 401/404/429/5xx
     */
    public static function fetch(string $issn, string $apiKey): ?array
    {
        $clean = preg_replace('/[^0-9X]/', '', strtoupper($issn));
        $get = static function (string $view) use ($clean, $apiKey): array {
            $ch = curl_init(self::API_BASE . '/issn/' . $clean . '?view=' . $view);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_HTTPHEADER => ['Accept: application/json', 'X-ELS-APIKey: ' . $apiKey],
                CURLOPT_USERAGENT => 'Sciecola-Journal/1.0',
            ]);
            $body = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            return [$code, is_string($body) ? json_decode($body, true) : null];
        };
        [$c1, $d1] = $get('CITESCORE');
        [$c2, $d2] = $get('STANDARD');
        $cs = self::entry($d1);
        $enh = self::entry($d2);
        if ($cs === [] && $enh === []) {
            $code = in_array(404, [$c1, $c2], true) ? 404 : (in_array(401, [$c1, $c2], true) ? 401 : (in_array(429, [$c1, $c2], true) ? 429 : max($c1, $c2)));
            throw new \RuntimeException('Scopus HTTP ' . $code, $code ?: 502);
        }
        $fmt = substr($clean, 0, 4) . '-' . substr($clean, 4);
        return self::parse($enh ?: $cs, $cs ?: $enh, $fmt);
    }

    /** entry[0] dari serial-metadata-response; [] bila kosong / tidak ditemukan. */
    public static function entry($data): array
    {
        $e = is_array($data) ? ($data['serial-metadata-response']['entry'][0] ?? []) : [];
        return (is_array($e) && !isset($e['error'])) ? $e : [];
    }

    /** Elemen JSON Scopus bisa berupa objek tunggal atau daftar: selalu jadikan daftar. */
    private static function listOf($v): array
    {
        if (!is_array($v) || $v === []) {
            return [];
        }
        return array_is_list($v) ? $v : [$v];
    }

    private static function num($v): ?float
    {
        return is_numeric($v) ? (float) $v : null;
    }

    /** Persentil CiteScore → kuartil Scopus. */
    public static function quartileFromPercentile(?float $p): ?string
    {
        if ($p === null) {
            return null;
        }
        return $p >= 75 ? 'Q1' : ($p >= 50 ? 'Q2' : ($p >= 25 ? 'Q3' : 'Q4'));
    }

    /** Nilai tahun terbaru dari daftar SJR/SNIP ({'@year','$'}). */
    private static function latestYearValue($list): array
    {
        $best = null;
        foreach (self::listOf($list) as $row) {
            if (!is_array($row) || !is_numeric($row['$'] ?? null)) {
                continue;
            }
            if ($best === null || (int) ($row['@year'] ?? 0) > (int) ($best['@year'] ?? 0)) {
                $best = $row;
            }
        }
        return [$best ? (float) $best['$'] : null, $best ? ((int) ($best['@year'] ?? 0) ?: null) : null];
    }

    /**
     * Peringkat per subjek dari tahun CiteScore terbaru yang berstatus Complete (bila tidak
     * ada, tahun terbaru apa pun). @return array{0: ?int, 1: array<string, array>}
     */
    private static function subjectRanks(array $cs): array
    {
        $years = self::listOf($cs['citeScoreYearInfoList']['citeScoreYearInfo'] ?? null);
        usort($years, static fn ($a, $b) => (int) ($b['@year'] ?? 0) <=> (int) ($a['@year'] ?? 0));
        $pick = null;
        foreach ($years as $y) {
            if (($y['@status'] ?? '') === 'Complete') { $pick = $y; break; }
        }
        $pick ??= $years[0] ?? null;
        if (!$pick) {
            return [null, []];
        }
        $infoList = self::listOf($pick['citeScoreInformationList'] ?? null);
        $infos = self::listOf($infoList[0]['citeScoreInfo'] ?? null);
        // Pilih baris docType "all" bila ada, selain itu baris pertama yang punya peringkat.
        usort($infos, static fn ($a, $b) => (int) (($b['docType'] ?? '') === 'all') <=> (int) (($a['docType'] ?? '') === 'all'));
        $ranks = [];
        foreach ($infos as $info) {
            foreach (self::listOf($info['citeScoreSubjectRank'] ?? null) as $r) {
                $code = (string) ($r['subjectCode'] ?? '');
                if ($code === '' || isset($ranks[$code])) {
                    continue;
                }
                $p = self::num($r['percentile'] ?? null);
                $ranks[$code] = [
                    'percentile' => $p,
                    'rank'       => is_numeric($r['rank'] ?? null) ? (int) $r['rank'] : null,
                    'total'      => is_numeric($r['totalJournals'] ?? null) ? (int) $r['totalJournals'] : null,
                    'name'       => $r['subjectName'] ?? null,
                ];
            }
            if ($ranks) {
                break;
            }
        }
        return [is_numeric($pick['@year'] ?? null) ? (int) $pick['@year'] : null, $ranks];
    }

    /** @param array $base entry view ENHANCED (metadata), $cs entry view CITESCORE (peringkat) */
    public static function parse(array $base, array $cs, string $issn): array
    {
        [$rankYear, $ranks] = self::subjectRanks($cs);
        if (!$ranks && $cs !== $base) {
            [$rankYear, $ranks] = self::subjectRanks($base);
        }

        $subjects = [];
        $seen = [];
        foreach (self::listOf($base['subject-area'] ?? ($cs['subject-area'] ?? null)) as $area) {
            $code = (string) ($area['@code'] ?? '');
            $r = $ranks[$code] ?? null;
            $subjects[] = [
                'name'       => (string) ($area['$'] ?? ($r['name'] ?? $code)),
                'code'       => $code,
                'abbrev'     => $area['@abbrev'] ?? null,
                'quartile'   => self::quartileFromPercentile($r['percentile'] ?? null),
                'percentile' => $r['percentile'] ?? null,
                'rank'       => $r['rank'] ?? null,
                'total'      => $r['total'] ?? null,
                'year'       => $r ? $rankYear : null,
            ];
            $seen[$code] = true;
        }
        // peringkat untuk kode yang tidak tercantum di subject-area
        foreach ($ranks as $code => $r) {
            if (isset($seen[$code])) {
                continue;
            }
            $subjects[] = [
                'name' => (string) ($r['name'] ?? $code), 'code' => (string) $code, 'abbrev' => null,
                'quartile' => self::quartileFromPercentile($r['percentile']), 'percentile' => $r['percentile'],
                'rank' => $r['rank'], 'total' => $r['total'], 'year' => $rankYear,
            ];
        }
        usort($subjects, static fn ($a, $b) => [$a['quartile'] === null, $a['quartile'], -($a['percentile'] ?? 0)]
            <=> [$b['quartile'] === null, $b['quartile'], -($b['percentile'] ?? 0)]);
        $best = ($subjects[0]['quartile'] ?? null) ? $subjects[0] : null;

        $cl = $cs['citeScoreYearInfoList'] ?? ($base['citeScoreYearInfoList'] ?? []);
        [$sjr, $sjrYear]   = self::latestYearValue($base['SJRList']['SJR'] ?? ($cs['SJRList']['SJR'] ?? null));
        [$snip, $snipYear] = self::latestYearValue($base['SNIPList']['SNIP'] ?? ($cs['SNIPList']['SNIP'] ?? null));
        $get = static fn (string $k) => $base[$k] ?? ($cs[$k] ?? null);

        return [
            'journal' => [
                'title'            => (string) ($get('dc:title') ?? ''),
                'issn_print'       => $get('prism:issn') ?? $issn,
                'issn_electronic'  => $get('prism:eIssn'),
                'publisher'        => $get('dc:publisher'),
                'scopus_source_id' => $get('source-id'),
                // API serial-title tidak menyediakan negara penerbit.
                'country'          => null,
                'open_access'      => $get('openaccess'),
                'publication_type' => $get('prism:aggregationType') ?? 'Journal',
                'active'           => ($get('active-or-inactiveDtxt') ?? 'Active') === 'Active',
                'coverage_start'   => is_numeric($get('coverageStartYear')) ? (int) $get('coverageStartYear') : null,
                'coverage_end'     => is_numeric($get('coverageEndYear')) ? (int) $get('coverageEndYear') : null,
            ],
            'metrics' => [
                'citescore'              => self::num($cl['citeScoreCurrentMetric'] ?? null),
                'citescore_year'         => is_numeric($cl['citeScoreCurrentMetricYear'] ?? null) ? (int) $cl['citeScoreCurrentMetricYear'] : null,
                'citescore_tracker'      => self::num($cl['citeScoreTracker'] ?? null),
                'citescore_tracker_year' => is_numeric($cl['citeScoreTrackerYear'] ?? null) ? (int) $cl['citeScoreTrackerYear'] : null,
                'sjr'                    => $sjr,
                'sjr_year'               => $sjrYear,
                'snip'                   => $snip,
                'snip_year'              => $snipYear,
                // kuartil terbaik di antara subjek (null bila Scopus tidak memberi peringkat)
                'quartile'               => $best['quartile'] ?? null,
                'quartile_year'          => $best['year'] ?? null,
                'percentile'             => $best['percentile'] ?? null,
                'best_subject'           => $best ? ['name' => $best['name'], 'code' => $best['code']] : null,
                'subject_areas'          => $subjects,
            ],
        ];
    }
}

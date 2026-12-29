<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;

/**
 * @file src/Researcher/SdgFocus.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Dasar penyematan satu SDG pada profil peneliti (panel samping kartu SDG,
 *        api/wrapper/researcher_sdg.php): karya mana yang terpetakan, seberapa yakin mesin SDG,
 *        tipe kontribusinya, jalur kontribusi, kata kunci bukti, dan perkembangannya per tahun.
 *
 * Sumber: work_sdgs.classification_detail (keluaran mesin SDG Sciecola) untuk karya peneliti
 * (publication_authors.orcid). Satu DOI memakai klasifikasi terbarunya untuk SDG itu.
 * Tipe kontribusi dominan memakai aturan mesin (api/sdgs/SDG_Classification_API.php):
 * Active ≥ 30% karya → kontributor aktif; Active + Relevant ≥ 50% → kontributor relevan; selain itu pembahas.
 */
final class SdgFocus
{
    private const TYPES = [
        'active contributor' => 'active', 'relevant contributor' => 'relevant',
        'discutor' => 'discussant', 'discussant' => 'discussant', 'not relevant' => 'not_relevant',
    ];

    /**
     * @param list<string> $dois karya peneliti (seperti di profil)
     * @return array<string,mixed>|null null bila tidak ada karya dengan SDG ini
     */
    public static function build(PDO $pdo, array $dois, int $sdg, bool $hideTitles = false): ?array
    {
        $dois = array_values(array_unique(array_filter(array_map('strval', $dois))));
        $allWorks = count($dois);
        $rows = [];
        foreach (array_chunk($dois, 400) as $chunk) {
            $st = $pdo->prepare(
                'SELECT ws.doi, ws.confidence, ws.classification_detail, ws.classified_at, p.title, p.publication_year, p.citation_count
                   FROM work_sdgs ws JOIN publications p ON p.doi = ws.doi
                  WHERE ws.sdg_number = ? AND ws.doi IN (' . implode(',', array_fill(0, count($chunk), '?')) . ')
                  ORDER BY ws.classified_at DESC'
            );
            $st->execute(array_merge([$sdg], $chunk));
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $rows[strtolower((string) $r['doi'])] ??= $r; // klasifikasi terbaru per DOI
            }
        }
        if ($rows === []) {
            return null;
        }

        $levels = ['high' => 0, 'middle' => 0, 'low' => 0];
        $types = ['active' => 0, 'relevant' => 0, 'discussant' => 0, 'not_relevant' => 0];
        $pathways = [];
        $keywords = [];
        $years = [];
        $comp = ['keyword' => [0.0, 0], 'similarity' => [0.0, 0], 'substantive' => [0.0, 0], 'causal' => [0.0, 0]];
        $works = [];
        $confSum = 0.0;
        $confN = 0;
        $cites = 0;
        foreach ($rows as $doi => $r) {
            $d = json_decode((string) ($r['classification_detail'] ?? ''), true) ?: [];
            $a = is_array($d['analysis'] ?? null) ? $d['analysis'] : [];
            $lv = strtolower((string) ($a['confidence_level'] ?? ''));
            $lv = $lv === 'high' ? 'high' : ($lv === 'middle' || $lv === 'medium' ? 'middle' : ($lv === 'low' ? 'low' : null));
            if ($lv !== null) {
                $levels[$lv]++;
            }
            $ctRaw = $d['contributor_type'] ?? null;
            $ct = is_array($ctRaw) ? (string) ($ctRaw['type'] ?? '') : (string) $ctRaw;
            $type = self::TYPES[strtolower(trim($ct))] ?? null;
            if ($type !== null) {
                $types[$type]++;
            }
            $pathway = trim((string) ($d['contribution_pathway'] ?? ''));
            if ($pathway !== '') {
                $pathways[$pathway] = ($pathways[$pathway] ?? 0) + 1;
            }
            $snippet = null;
            foreach ((array) ($a['evidence']['keyword_matches'] ?? []) as $m) {
                $k = mb_strtolower(trim((string) ($m['keyword'] ?? '')));
                if ($k !== '') {
                    $keywords[$k] = ($keywords[$k] ?? 0) + 1;
                }
                $snippet ??= self::clean((string) ($m['context'] ?? ''));
            }
            foreach (['keyword', 'similarity', 'substantive', 'causal'] as $c) {
                $v = $a['components'][$c . '_score'] ?? null;
                if (is_numeric($v)) {
                    $comp[$c][0] += (float) $v;
                    $comp[$c][1]++;
                }
            }
            $conf = $r['confidence'] !== null ? (float) $r['confidence'] : null;
            if ($conf !== null) {
                $confSum += $conf;
                $confN++;
            }
            $y = (int) ($r['publication_year'] ?? 0);
            if ($y >= 1900) {
                $years[$y] = ($years[$y] ?? 0) + 1;
            }
            $cites += (int) $r['citation_count'];
            $works[] = [
                'doi' => $hideTitles ? null : $doi, 'title' => $hideTitles ? null : (string) $r['title'],
                'year' => $y >= 1900 ? $y : null, 'citations' => (int) $r['citation_count'],
                'confidence' => $conf !== null ? round($conf, 3) : null, 'level' => $lv, 'type' => $type,
                'pathway' => $pathway !== '' ? $pathway : null, 'evidence' => $hideTitles ? null : $snippet,
            ];
        }
        usort($works, static fn ($a, $b) => ($b['confidence'] ?? 0) <=> ($a['confidence'] ?? 0) ?: $b['citations'] <=> $a['citations']);
        ksort($years);
        arsort($pathways);
        arsort($keywords);
        $n = count($rows);
        $known = array_sum($types);
        $dominant = null;
        if ($known > 0) {
            $dominant = $types['active'] / $known >= 0.3 ? 'active'
                : (($types['active'] + $types['relevant']) / $known >= 0.5 ? 'relevant' : 'discussant');
        }

        // SDG lain yang paling sering muncul bersama di karya-karya ini
        $co = [];
        $found = array_values(array_unique(array_map(static fn ($r) => (string) $r['doi'], $rows)));
        foreach (array_chunk($found, 400) as $chunk) {
            $q = $pdo->prepare('SELECT sdg_number, COUNT(DISTINCT doi) FROM work_sdgs WHERE sdg_number <> ? AND doi IN ('
                . implode(',', array_fill(0, count($chunk), '?')) . ') GROUP BY sdg_number');
            $q->execute(array_merge([$sdg], $chunk));
            foreach ($q->fetchAll(PDO::FETCH_NUM) as [$s, $c]) {
                $co[(int) $s] = ($co[(int) $s] ?? 0) + (int) $c;
            }
        }
        arsort($co);

        return [
            'sdg'   => $sdg,
            'stats' => [
                'works' => $n, 'allWorks' => $allWorks, 'share' => $allWorks > 0 ? round($n / $allWorks * 100, 1) : null,
                'citations' => $cites, 'avgConfidence' => $confN ? round($confSum / $confN, 3) : null,
                'firstYear' => $years ? min(array_keys($years)) : null, 'lastYear' => $years ? max(array_keys($years)) : null,
                'levels' => $levels, 'types' => $types, 'dominant' => $dominant,
            ],
            'components' => array_map(static fn ($c) => $c[1] ? round($c[0] / $c[1], 3) : null, $comp),
            'years'      => array_map(static fn ($y, $c) => ['year' => $y, 'works' => $c], array_keys($years), array_values($years)),
            'pathways'   => array_map(static fn ($p, $c) => ['text' => $p, 'works' => $c], array_slice(array_keys($pathways), 0, 5), array_slice(array_values($pathways), 0, 5)),
            'keywords'   => array_map(static fn ($k, $c) => ['keyword' => $k, 'works' => $c], array_slice(array_keys($keywords), 0, 15), array_slice(array_values($keywords), 0, 15)),
            'coSdgs'     => array_map(static fn ($s, $c) => ['sdg' => $s, 'works' => $c], array_slice(array_keys($co), 0, 5), array_slice(array_values($co), 0, 5)),
            'works'      => $works, // semua karya terpetakan; panel menampilkannya per halaman
        ];
    }

    /** Konteks bukti mesin berisi <strong>…</strong>; dikirim sebagai teks dengan penanda [[…]]. */
    private static function clean(string $s): ?string
    {
        $s = preg_replace('#<strong>(.*?)</strong>#i', '[[$1]]', $s) ?? $s;
        $s = trim(html_entity_decode(strip_tags($s), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        return $s !== '' ? mb_substr($s, 0, 400) : null;
    }
}

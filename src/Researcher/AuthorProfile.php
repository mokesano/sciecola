<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;

/**
 * @file src/Researcher/AuthorProfile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Profil penulis tanpa ORCID dan tanpa akun (/sangiaid/{sangiaid}).
 *
 * Penulis dikenali dari namanya di publication_authors (baris tanpa ORCID). Semua varian
 * penulisan yang nameKey-nya sama (huruf besar-kecil, aksen, tanda baca) dianggap satu orang
 * (SangiaId::nameKey). Profil disusun dengan analitik yang sama seperti profil ORCID
 * (ProfileInsight), plus Sangia Wizdam Score perkiraan (WizdamScore::estimate) — pilar sosial
 * dan ekonomi kosong karena penulis belum bisa mengisinya tanpa akun.
 * Profil ini tidak punya pemilik, sehingga tidak ada pengaturan privasi yang berlaku.
 */
final class AuthorProfile
{
    // Semua karya penulis dimuat & dihitung (tanpa batas jumlah); 200 hanya ukuran halaman daftar karya di antarmuka.
    private const CHUNK = 500;

    /**
     * @param array{sangia_id:string,name_key:string,name:string} $owner hasil SangiaId::resolve
     * @return array{profile:array<string,mixed>,insight:array<string,mixed>}|null
     */
    public static function build(PDO $pdo, array $owner): ?array
    {
        $key = (string) $owner['name_key'];
        $variants = [];
        foreach ($pdo->query("SELECT name, COUNT(*) FROM publication_authors WHERE (orcid IS NULL OR orcid = '') GROUP BY name")->fetchAll(PDO::FETCH_NUM) as [$n, $c]) {
            if (SangiaId::nameKey((string) $n) === $key) $variants[(string) $n] = (int) $c;
        }
        if (!$variants) {
            return null;
        }
        arsort($variants);
        $display = (string) array_key_first($variants);
        $names = array_keys($variants);

        $in = implode(',', array_fill(0, count($names), '?'));
        $st = $pdo->prepare(
            "SELECT DISTINCT p.doi, p.title, p.abstract, p.publication_year, p.type, p.citation_count, j.title AS journal
             FROM publications p
             JOIN publication_authors pa ON pa.doi = p.doi
             LEFT JOIN journals j ON j.id = p.journal_id
             WHERE pa.name IN ($in) AND (pa.orcid IS NULL OR pa.orcid = '')
             ORDER BY p.publication_year DESC"
        );
        $st->execute($names);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC);
        if (!$rows) {
            return null;
        }
        $authors = [];
        $sdgs = [];
        foreach (array_chunk(array_column($rows, 'doi'), self::CHUNK) as $dois) {
            $din = implode(',', array_fill(0, count($dois), '?'));
            $st = $pdo->prepare("SELECT doi, name, orcid FROM publication_authors WHERE doi IN ($din) ORDER BY doi, sequence");
            $st->execute($dois);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $a) {
                $self = trim((string) $a['orcid']) === '' && SangiaId::nameKey((string) $a['name']) === $key;
                // varian nama penulis ini ditulis seragam agar ProfileInsight mengenalinya sebagai dirinya
                $authors[$a['doi']][] = ['name' => $self ? $display : $a['name'], 'orcid' => $a['orcid'] ?: null];
            }
            try {
                $st = $pdo->prepare("SELECT doi, sdg_number FROM work_sdgs WHERE doi IN ($din) ORDER BY confidence DESC");
                $st->execute($dois);
                foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $s) $sdgs[$s['doi']][] = 'SDG' . (int) $s['sdg_number'];
            } catch (\Throwable) {
            }
        }

        $works = [];
        foreach ($rows as $p) {
            $works[] = [
                'title' => $p['title'], 'doi' => $p['doi'], 'abstract' => $p['abstract'] ?? '',
                'contributors' => $authors[$p['doi']] ?? [], 'journal' => $p['journal'] ?? '',
                'year' => $p['publication_year'] !== null ? (int) $p['publication_year'] : null,
                'work_type' => $p['type'], 'cited_by_count' => (int) $p['citation_count'],
                'sdgs' => array_values(array_unique($sdgs[$p['doi']] ?? [])),
            ];
        }

        $insight = ProfileInsight::build($pdo, '', $works, ['name' => $display], false, false, false);
        $insight['sangiaId'] = $owner['sangia_id'];
        $insight['verified'] = false;
        $insight['standing'] = null;
        $insight['institution'] = null;

        $cites = array_map(static fn ($w) => $w['cited_by_count'], $works);
        $wizdam = WizdamScore::estimate(WizdamScore::works($pdo, 'name', $names));
        $years = array_filter(array_column($works, 'year'));

        $profile = [
            'name'              => $display,
            'orcid'             => null,
            'sangiaId'          => $owner['sangia_id'],
            'nameVariants'      => $names,
            'publications'      => count($works),
            'citations'         => array_sum($cites),
            'hIndex'            => Metrics::hIndex($cites),
            'i10Index'          => count(array_filter($cites, static fn ($c) => $c >= 10)),
            'yearsActive'       => $years ? (min($years) === max($years) ? (string) min($years) : min($years) . '–' . max($years)) : 'N/A',
            'analysisComplete'  => true,
            'sangiaWizdamScore' => [
                'composite'    => $wizdam['score'],
                'pillars'      => $wizdam['pillars'],
                'source'       => $wizdam['source'],
                'weights'      => WizdamScore::weights(),
                'missing'      => $wizdam['missing'],
                'calculatedAt' => null,
            ],
            '_source_type'      => 'sangiaid',
            '_source_id'        => $owner['sangia_id'],
        ];
        return ['profile' => $profile, 'insight' => $insight];
    }
}

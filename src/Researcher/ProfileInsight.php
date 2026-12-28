<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Throwable;

/**
 * @file src/Researcher/ProfileInsight.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Analitik halaman profil peneliti (/orcid/{orcid}), dihitung dari daftar karya lengkap
 *        hasil ResearcherProfileService::build() sebelum daftar itu dibuang dari respons.
 *
 * Melengkapi `profile` (yang bentuknya dipakai juga oleh Dashboard/MyProfile) tanpa mengubahnya:
 *  - tren per tahun (publikasi, terpetakan SDG, sitasi), SDG per karya
 *    (kurva Hirsch kini di panel samping: src/Researcher/HirschAnalysis.php, fitur premium hirsch_analysis)
 *  - karya paling disitasi & terbaru (lengkap; halaman 10 per tampilan di frontend), venue (dengan ISSN)
 *  - jumlah dokumen pengutip yang berbeda (citation_links) di samping jumlah sitasi
 *  - rekan penulis TANPA peneliti itu sendiri (daftar collaborators lama ikut memuat dirinya)
 *  - sangiaid, institusi Sciecola (kode publik), posisi sitasi di antara peneliti Sciecola
 * Pengaturan privasi pemilik (ProfilePrivacy) tetap berlaku untuk daftar karya, rekan, dan afiliasi.
 */
final class ProfileInsight
{
    /**
     * @param list<array<string,mixed>> $works
     * @param array<string,mixed>       $profile profil yang sudah disaring ProfilePrivacy
     * @return array<string,mixed>
     */
    public static function build(?PDO $pdo, string $orcid, array $works, array $profile, bool $hidePubs, bool $hideCollab, bool $hideAff): array
    {
        $orcid = strtoupper($orcid);
        $selfNames = self::selfNames($pdo, $orcid, $profile);

        $years = [];
        $sdgWorks = [];
        $withSdg = 0;
        $cites = [];
        $list = [];
        $co = [];
        $venues = [];
        $firstAuthor = 0;
        $authorKnown = 0;
        foreach ($works as $w) {
            $c = (int) ($w['cited_by_count'] ?? $w['citations'] ?? 0);
            $y = (int) ($w['year'] ?? 0);
            $y = $y >= 1900 && $y <= 2100 ? $y : null;
            $sdgs = array_values(array_unique(array_filter(
                array_map(static fn ($s) => (int) preg_replace('/\D/', '', (string) $s), $w['sdgs'] ?? []),
                static fn ($n) => $n >= 1 && $n <= 17
            )));
            sort($sdgs);
            $cites[] = $c;
            if ($y !== null) {
                $years[$y] ??= ['year' => $y, 'publications' => 0, 'withSdg' => 0, 'citations' => 0];
                $years[$y]['publications']++;
                $years[$y]['citations'] += $c;
                if ($sdgs) $years[$y]['withSdg']++;
            }
            if ($sdgs) {
                $withSdg++;
                foreach ($sdgs as $n) $sdgWorks[$n] = ($sdgWorks[$n] ?? 0) + 1;
            }
            $journal = trim((string) ($w['journal'] ?? ''));
            if ($journal !== '') {
                $k = mb_strtolower($journal);
                $venues[$k] ??= ['title' => $journal, 'works' => 0, 'citations' => 0, 'dois' => []];
                $venues[$k]['works']++;
                $venues[$k]['citations'] += $c;
                if (!empty($w['doi'])) $venues[$k]['dois'][] = strtolower((string) $w['doi']);
            }

            // Rekan penulis (tanpa dirinya sendiri) dan posisi penulis pertama.
            $contrib = is_array($w['contributors'] ?? null) ? $w['contributors'] : [];
            $selfIdx = null;
            foreach ($contrib as $i => $p) {
                $po = strtoupper(trim((string) ($p['orcid'] ?? '')));
                $pn = self::norm((string) ($p['name'] ?? ''));
                if (($po !== '' && $po === $orcid) || ($pn !== '' && in_array($pn, $selfNames, true))) {
                    $selfIdx ??= $i;
                    continue;
                }
                if ($pn === '') continue;
                $key = $po !== '' ? $po : $pn;
                $co[$key] ??= ['name' => trim((string) $p['name']), 'orcid' => $po !== '' ? $po : null, 'works' => 0];
                $co[$key]['works']++;
            }
            if ($contrib && $selfIdx !== null) {
                $authorKnown++;
                if ($selfIdx === 0) $firstAuthor++;
            }

            $list[] = [
                'doi' => $w['doi'] ?? null, 'title' => (string) ($w['title'] ?? ''), 'year' => $y,
                'journal' => $journal !== '' ? $journal : null, 'citations' => $c, 'sdgs' => $sdgs,
                'authors' => count($contrib),
            ];
        }
        ksort($years);
        arsort($sdgWorks);
        $n = count($works);
        $total = array_sum($cites);
        $h = Metrics::hIndex($cites);

        $topCited = $list;
        usort($topCited, static fn ($a, $b) => $b['citations'] <=> $a['citations'] ?: (int) $b['year'] <=> (int) $a['year']);
        $recent = $list;
        usort($recent, static fn ($a, $b) => (int) $b['year'] <=> (int) $a['year'] ?: $b['citations'] <=> $a['citations']);


        uasort($co, static fn ($a, $b) => $b['works'] <=> $a['works'] ?: strcasecmp($a['name'], $b['name']));
        $coauthors = array_slice(array_values($co), 0, 16); // daftar lengkap: coauthorList() / api/wrapper/researcher_coauthors.php

        uasort($venues, static fn ($a, $b) => $b['works'] <=> $a['works'] ?: $b['citations'] <=> $a['citations']);
        $venueList = array_slice(array_values($venues), 0, 8);

        $sangiaId = null;
        $institution = null;
        $standing = null;
        $citingDocs = ['documents' => null, 'links' => null];
        if ($pdo) {
            try {
                $sangiaId = SangiaId::forOrcid($pdo, $orcid);
                $ids = SangiaId::forOrcids($pdo, array_filter(array_column($coauthors, 'orcid')));
                // rekan tanpa ORCID mendapat sangiaid penulis (per nama) agar profilnya bisa dibuka
                $byName = SangiaId::forNames($pdo, array_column(array_filter($coauthors, static fn ($c) => !$c['orcid']), 'name'));
                foreach ($coauthors as &$c) {
                    $c['sangiaId'] = $c['orcid'] ? ($ids[$c['orcid']] ?? null) : ($byName[$c['name']] ?? null);
                }
                unset($c);
            } catch (Throwable) {
            }
            // ISSN venue dari tabel journals (lewat DOI karya)
            try {
                foreach ($venueList as &$v) {
                    $v['issn'] = null;
                    $dois = array_slice(array_unique($v['dois']), 0, 50);
                    if ($dois) {
                        $st = $pdo->prepare('SELECT COALESCE(j.issn, j.e_issn) FROM publications p JOIN journals j ON j.id = p.journal_id
                                             WHERE LOWER(p.doi) IN (' . implode(',', array_fill(0, count($dois), '?')) . ') AND COALESCE(j.issn, j.e_issn) IS NOT NULL LIMIT 1');
                        $st->execute($dois);
                        $issn = $st->fetchColumn();
                        $v['issn'] = $issn ? (string) $issn : null;
                    }
                }
                unset($v);
            } catch (Throwable) {
            }
            if (!$hideAff) {
                try {
                    \Sciecola\Institution\PublicCode::ensure($pdo);
                    $st = $pdo->prepare('SELECT i.name, i.public_code FROM researchers r JOIN institutions i ON i.id = r.institution_id WHERE r.orcid = ?');
                    $st->execute([$orcid]);
                    if ($r = $st->fetch(PDO::FETCH_ASSOC)) {
                        $institution = ['name' => (string) $r['name'], 'code' => $r['public_code'] ? (string) $r['public_code'] : null];
                    }
                } catch (Throwable) {
                }
            }
            try {
                $standing = Metrics::citationPercentile($pdo, $orcid);
            } catch (Throwable) {
            }
            // Dokumen pengutip yang berbeda (satu dokumen bisa mengutip beberapa karya peneliti ini)
            try {
                $dois = array_values(array_unique(array_filter(array_map(static fn ($x) => $x['doi'] ? strtolower((string) $x['doi']) : null, $list))));
                if ($dois) {
                    $docs = [];
                    $links = 0;
                    foreach (array_chunk($dois, 400) as $chunk) {
                        $st = $pdo->prepare('SELECT citing_doi FROM citation_links WHERE cited_doi IN (' . implode(',', array_fill(0, count($chunk), '?')) . ')');
                        $st->execute($chunk);
                        while (($d = $st->fetchColumn()) !== false) {
                            $docs[strtolower((string) $d)] = true;
                            $links++;
                        }
                    }
                    $citingDocs = ['documents' => count($docs), 'links' => $links];
                }
            } catch (Throwable) {
                // tabel citation_links belum ada
            }
        }
        foreach ($venueList as &$v) {
            unset($v['dois']);
            $v['issn'] ??= null;
        }
        unset($v);

        $yearKeys = array_keys($years);
        return [
            'sangiaId'    => $sangiaId,
            // lencana verifikasi: ORCID ini tertaut ke akun Sciecola aktif
            'verified'    => $pdo ? SangiaId::isVerified($pdo, $orcid) : false,
            'institution' => $institution,
            'standing'    => $standing,
            'stats'       => [
                'analyzed'         => $n,
                'citations'        => $total,
                // dokumen berbeda yang mengutip karya-karya ini (terekam di citation_links) dan jumlah tautannya
                'citingDocuments'  => $citingDocs['documents'],
                'citationLinks'    => $citingDocs['links'],
                'hIndex'           => $h,
                'i10'              => count(array_filter($cites, static fn ($c) => $c >= 10)),
                'cpp'              => $n > 0 ? round($total / $n, 2) : null,
                'maxCited'         => $cites ? max($cites) : 0,
                'uncited'          => count(array_filter($cites, static fn ($c) => $c === 0)),
                'withSdg'          => $withSdg,
                'sdgShare'         => $n > 0 ? round($withSdg / $n * 100, 1) : null,
                'firstYear'        => $yearKeys ? min($yearKeys) : null,
                'lastYear'         => $yearKeys ? max($yearKeys) : null,
                'firstAuthorShare' => $authorKnown > 0 ? round($firstAuthor / $authorKnown * 100, 1) : null,
                'coauthors'        => $hideCollab ? null : count($co),
                'venues'           => count($venues),
            ],
            'yearly'    => array_values($years),
            'sdgs'      => array_map(static fn ($s, $c) => ['sdg' => (int) $s, 'works' => $c, 'share' => $n ? round($c / $n * 100, 1) : 0], array_keys($sdgWorks), array_values($sdgWorks)),
            // daftar lengkap; frontend menampilkan 10 per halaman (25–200 per halaman = fitur premium works_pagination)
            'topCited'  => $hidePubs ? [] : $topCited,
            'recent'    => $hidePubs ? [] : $recent,
            'coauthors' => $hideCollab ? [] : $coauthors,
            'venues'    => $hidePubs ? [] : $venueList,
            'hidden'    => ['publications' => $hidePubs, 'collaborations' => $hideCollab, 'affiliations' => $hideAff],
        ];
    }

    /** Nama-nama peneliti itu sendiri (dinormalkan), agar tidak terhitung sebagai rekan penulisnya. */
    public static function selfNames(?PDO $pdo, string $orcid, array $profile): array
    {
        $selfNames = array_filter(array_map([self::class, 'norm'], [$profile['name'] ?? '']));
        if ($pdo) {
            try {
                $st = $pdo->prepare('SELECT name, given_names, family_name FROM researchers WHERE orcid = ?');
                $st->execute([strtoupper($orcid)]);
                if ($r = $st->fetch(PDO::FETCH_ASSOC)) {
                    $selfNames[] = self::norm((string) $r['name']);
                    $selfNames[] = self::norm(trim(($r['given_names'] ?? '') . ' ' . ($r['family_name'] ?? '')));
                }
            } catch (Throwable) {
            }
        }
        return array_values(array_unique(array_filter($selfNames)));
    }

    /**
     * Semua rekan penulis (tanpa peneliti itu sendiri), terurut menurut jumlah karya bersama —
     * aturan yang sama dengan daftar 16 teratas di build().
     * @return list<array{name:string,orcid:?string,works:int,lastYear:?int}>
     */
    public static function coauthorList(string $orcid, array $works, array $selfNames): array
    {
        $orcid = strtoupper($orcid);
        $co = [];
        foreach ($works as $w) {
            $y = (int) ($w['year'] ?? 0);
            foreach ((is_array($w['contributors'] ?? null) ? $w['contributors'] : []) as $p) {
                $po = strtoupper(trim((string) ($p['orcid'] ?? '')));
                $pn = self::norm((string) ($p['name'] ?? ''));
                if (($po !== '' && $po === $orcid) || ($pn !== '' && in_array($pn, $selfNames, true)) || $pn === '') {
                    continue;
                }
                $key = $po !== '' ? $po : $pn;
                $co[$key] ??= ['name' => trim((string) $p['name']), 'orcid' => $po !== '' ? $po : null, 'works' => 0, 'lastYear' => null];
                $co[$key]['works']++;
                if ($y >= 1900 && $y > (int) $co[$key]['lastYear']) {
                    $co[$key]['lastYear'] = $y;
                }
            }
        }
        uasort($co, static fn ($a, $b) => $b['works'] <=> $a['works'] ?: strcasecmp($a['name'], $b['name']));
        return array_values($co);
    }

    /**
     * Jejaring ego rekan penulis: peneliti di tengah, $limit rekan teratas (karya bersama terbanyak),
     * dan garis antar-rekan yang pernah menulis bersama dalam karya peneliti ini.
     * @return array{nodes:list<array>,links:list<array{source:int,target:int,works:int}>,total:int}
     */
    public static function coauthorNetwork(string $orcid, array $works, array $selfNames, int $limit = 40): array
    {
        $all = self::coauthorList($orcid, $works, $selfNames);
        $top = array_slice($all, 0, max(5, min(80, $limit)));
        $index = [];
        foreach ($top as $i => $c) {
            $index[$c['orcid'] ?? self::norm($c['name'])] = $i + 1; // 0 = peneliti itu sendiri
        }
        $orcid = strtoupper($orcid);
        $pairs = [];
        foreach ($works as $w) {
            $ids = [];
            foreach ((is_array($w['contributors'] ?? null) ? $w['contributors'] : []) as $p) {
                $po = strtoupper(trim((string) ($p['orcid'] ?? '')));
                $key = $po !== '' ? $po : self::norm((string) ($p['name'] ?? ''));
                if (isset($index[$key])) {
                    $ids[$index[$key]] = true;
                }
            }
            $ids = array_keys($ids);
            sort($ids);
            $n = count($ids);
            for ($a = 0; $a < $n; $a++) {
                for ($b = $a + 1; $b < $n; $b++) {
                    $k = $ids[$a] . '-' . $ids[$b];
                    $pairs[$k] = ($pairs[$k] ?? 0) + 1;
                }
            }
        }
        $links = [];
        foreach ($top as $i => $c) {
            $links[] = ['source' => 0, 'target' => $i + 1, 'works' => (int) $c['works']];
        }
        foreach ($pairs as $k => $cnt) {
            [$a, $b] = array_map('intval', explode('-', $k));
            $links[] = ['source' => $a, 'target' => $b, 'works' => $cnt];
        }
        $nodes = array_map(static fn ($c, $i) => $c + ['id' => $i + 1], $top, array_keys($top));
        return ['nodes' => $nodes, 'links' => $links, 'total' => count($all)];
    }

    private static function norm(string $s): string
    {
        $s = mb_strtolower(trim($s));
        $s = preg_replace('/[^\p{L}\p{N} ]+/u', ' ', $s) ?? $s;
        return trim(preg_replace('/\s+/', ' ', $s) ?? $s);
    }
}

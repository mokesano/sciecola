<?php
declare(strict_types=1);

/**
 * @file api/wrapper/team_member_profile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Team Member Profile API — single team member with education + achievements.
 * Schema-aware: name comes from researchers via orcid FK.
 * 
 * Endpoints:
 * GET /api/wrapper/team_member_profile.php?id={id}  or  ?slug={slug}
 * Returns: { status, member{}, education[], achievements[] }
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    // Muat autoloader Sciecola\ sendiri agar berkas ini tetap jalan saat dipanggil langsung
    // (/api/wrapper/team_member_profile.php) tanpa melalui front controller.
    require_once ROOT_PATH . '/includes/autoload.php';

    $memberId = (int)($_GET['id'] ?? 0);
    $slug     = trim($_GET['slug'] ?? '');

    if (!$memberId && !$slug) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'Member ID or slug required']);
        exit;
    }

    echo json_encode(fetchMember($memberId, $slug), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}

function fetchMember(int $memberId, string $slug): array
{
    if (!defined('DB_HOST') || !DB_HOST) {
        return \Sciecola\Support\EmptyData::like(sampleProfile());
    }

    try {
        $pdo = \Sciecola\Database\Connection::getInstance()->getPdo();

        // Slug → id lewat TeamSlug::resolve: slug tersimpan, bentuk lama "tm-{id}", atau angka id.
        // Slug kosong diisi dulu agar respons membawa slug kanonik (frontend mengganti URL ke sana).
        \Sciecola\Team\TeamSlug::ensureAll($pdo);
        if ($memberId <= 0) {
            $memberId = \Sciecola\Team\TeamSlug::resolve($pdo, $slug);
        }
        if ($memberId <= 0) {
            http_response_code(404);
            return ['status' => 'error', 'message' => 'Team member not found'];
        }
        $where  = 'tm.id = ?';
        $param  = $memberId;

        $stmt = $pdo->prepare(
            "SELECT tm.id, tm.orcid, tm.slug, tm.code, tm.position, tm.bio,
                    tm.long_bio, tm.photo_url, tm.location, tm.joined_year,
                    tm.expertise, tm.social_links, tm.sdg_focus, tm.is_visible,
                    td.name AS department,
                    r.name AS researcher_name, r.email,
                    r.scopus_id, r.sinta_id, r.researcher_id
             FROM team_members tm
             LEFT JOIN team_departments td ON td.id = tm.department_id
             LEFT JOIN researchers r        ON r.orcid = tm.orcid
             WHERE $where AND tm.is_visible = 1
             LIMIT 1"
        );
        $stmt->execute([$param]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            http_response_code(404);
            return ['status' => 'error', 'message' => 'Team member not found'];
        }

        /* education — tabel opsional; bila belum ada, profil tetap tampil tanpa bagian ini */
        $education = [];
        try {
            $eduStmt = $pdo->prepare(
                "SELECT degree_level, field_of_study, institution, graduation_year, honors
                 FROM team_member_education
                 WHERE team_member_id = ?
                 ORDER BY graduation_year DESC"
            );
            $eduStmt->execute([$row['id']]);
            $education = array_map(fn (array $e): array => [
                'degree'      => $e['degree_level'],
                'field'       => $e['field_of_study'],
                'institution' => $e['institution'],
                'graduation'  => (int)$e['graduation_year'],
                'honors'      => $e['honors'],
            ], $eduStmt->fetchAll(PDO::FETCH_ASSOC));
        } catch (Throwable $e) {
            error_log('[team_member_profile] education: ' . $e->getMessage());
        }

        /* achievements — tabel opsional */
        $achievements = [];
        try {
            $achStmt = $pdo->prepare(
                "SELECT title, description, achievement_year, category, issuer, proof_url
                 FROM team_member_achievements
                 WHERE team_member_id = ?
                 ORDER BY achievement_year DESC"
            );
            $achStmt->execute([$row['id']]);
            $achievements = array_map(fn (array $a): array => [
                'title'       => $a['title'],
                'description' => $a['description'],
                'year'        => (int)$a['achievement_year'],
                'category'    => $a['category'],
                'issuer'      => $a['issuer'],
                'proof_url'   => $a['proof_url'],
            ], $achStmt->fetchAll(PDO::FETCH_ASSOC));
        } catch (Throwable $e) {
            error_log('[team_member_profile] achievements: ' . $e->getMessage());
        }

        $extra = \Sciecola\Team\TeamEnrich::forOrcids($pdo, [(string) $row['orcid']])[strtoupper((string) $row['orcid'])] ?? [];

        return [
            'status' => 'success',
            'member' => [
                'id'          => (int)$row['id'],
                'orcid'       => $row['orcid'],
                // Identifier peneliti lain, diambil dari tabel researchers lewat
                // FK orcid. Dikirim null bila kosong supaya frontend cukup
                // melewatinya tanpa perlu memeriksa string kosong.
                // Catatan: kolom DB bernama researcher_id, sedangkan key
                // response memakai `researcherid` agar sama dengan segmen route
                // /researcherid/:id dan penamaan di halaman lookup.
                'scopus_id'    => $row['scopus_id']     ?: null,
                'sinta_id'     => $row['sinta_id']      ?: null,
                'researcherid' => $row['researcher_id'] ?: null,
                'slug'        => $row['slug'] ?: 'tm-' . $row['id'],
                'code'        => $row['code'],
                'name'        => $row['researcher_name'] ?? 'Team Member',
                'position'    => $row['position'],
                // Isian admin bersifat opsional; bila kosong dipakai biografi peneliti sendiri
                // (TeamEnrich → profile_cache_json.bio, sumber yang sama dengan Profil Saya).
                'bio'         => $row['bio'],
                'long_bio'    => ($row['long_bio'] ?? '') !== '' ? $row['long_bio'] : ($extra['biography'] ?? null),
                'bio_source'  => ($row['long_bio'] ?? '') !== '' ? 'team' : (!empty($extra['biography']) ? 'researcher' : null),
                'photo'       => $row['photo_url'],
                'email'       => $row['email'],
                'location'    => $row['location'],
                'joined_year' => (int)($row['joined_year'] ?? 0),
                'department'  => $row['department'] ?? null,
                // Keahlian: isian admin; bila kosong, kata kunci riset dari profil peneliti.
                'expertise'   => ($row['expertise'] && json_decode($row['expertise'], true)) ? json_decode($row['expertise'], true) : ($extra['keywords'] ?? []),
                'social'      => $row['social_links'] ? json_decode($row['social_links'], true) : [],
                'sdg_focus'   => $row['sdg_focus']    ? json_decode($row['sdg_focus'], true)    : [],
            ] + $extra,
            'education'    => $education,
            'achievements' => $achievements,
        ];
    } catch (Throwable $e) {
        // Sebelumnya galat ditelan dan dibalas profil kosong berstatus success, sehingga halaman
        // tampil kosong tanpa jejak. Sekarang dicatat ke log dan dibalas sebagai galat.
        error_log('[team_member_profile] ' . $e->getMessage());
        http_response_code(500);
        return ['status' => 'error', 'message' => 'Profil anggota tim gagal dimuat'];
    }
}

function sampleProfile(): array
{
    return [
        'status' => 'success',
        'member' => [
            'id'=>1,'orcid'=>'0000-0001-0000-0001','slug'=>'budi-santoso','code'=>'TM-L001',
            'scopus_id'=>'57204244163','sinta_id'=>'6032151','researcherid'=>'S-9066-2016',
            'name'=>'Dr. Budi Santoso','position'=>'Director, SDG Research & Analytics',
            'bio'=>'Director, SDG Research & Analytics',
            'long_bio'=>'PhD in Computer Science. 15+ years experience in research analytics and SDG classification.',
            'photo'=>null,'email'=>'budi.santoso@example.org','location'=>'Jakarta, Indonesia',
            'joined_year'=>2020,'department'=>'Leadership',
            'expertise'=>['Research Analytics','AI/ML','SDG Methodology'],
            'social'=>[],'sdg_focus'=>[4,9,17],
        ],
        'education' => [
            ['degree'=>'PhD','field'=>'Computer Science','institution'=>'MIT','graduation'=>2009,'honors'=>'Cum Laude'],
            ['degree'=>'B.Tech','field'=>'Information Technology','institution'=>'Universitas Indonesia','graduation'=>2005,'honors'=>null],
        ],
        'achievements' => [
            ['title'=>'SDG Impact Award','description'=>'For development of innovative SDG classification methodology','year'=>2022,'category'=>'award','issuer'=>'UN SDGAA','proof_url'=>null],
        ],
    ];
}

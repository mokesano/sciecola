<?php
declare(strict_types=1);

/**
 * @file api/wrapper/admin_teams.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Admin Teams API — super admin CRUD for team_members.
 * 
 * Endpoints:
 *   GET    ?action=list                → all members incl. hidden
 *   GET    ?action=departments         → departments (untuk saran isian Department)
 *   GET    ?action=search_researchers&q=…  → ≥ 3 karakter nama atau ORCID; peneliti yang belum masuk
 *                                         tim (maks. 20), dengan saran department & jabatan dari data
 *                                         peneliti (isian pengguna di Profil Saya, lalu afiliasi ORCID)
 *   POST   ?action=create              → insert team member
 *   POST   ?action=update&id=N         → update existing
 *   POST   ?action=delete&id=N         → remove member
 *   POST   ?action=toggle_visibility&id=N
 *   POST   ?action=reorder             → { ids:[id,…] } urutan baru (hasil seret-lepas); display_order = posisi
 *
 * Slug: dibuat sistem dari nama peneliti (src/Team/TeamSlug.php) bila isian kosong; isian admin
 * dinormalkan (huruf kecil, tanda hubung) dan dijaga unik. display_order tidak diisi lewat form:
 * anggota baru masuk di urutan terakhir, lalu diatur dengan seret-lepas (action=reorder).
 *
 * Body (create/update) JSON:
 *   { orcid, department_id | department_name, position, bio, long_bio, photo_url,
 *     slug, code, location, joined_year,
 *     expertise:[...], social_links:{...}, sdg_focus:[...],
 *     display_order, is_visible }
 *   department_name: teks bebas; dicari di team_departments (tanpa beda huruf besar/kecil) dan
 *   dibuat bila belum ada.
 *
 * NOTE: This endpoint MUST be guarded by upstream auth (admin role).
 *       Frontend uses /admin route which already requires admin.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    // Endpoint admin: wajib token admin (X-Admin-Token = ADMIN_TOOL_TOKEN di .env)
    require_once ROOT_PATH . '/includes/autoload.php';
    \Sciecola\Auth\AdminGuard::require();

    $action = $_GET['action'] ?? 'list';
    $method = \Sciecola\Auth\AdminGuard::method();

    if ($method === 'GET') {
        switch ($action) {
            case 'list':         echo json_encode(listMembers());     break;
            case 'departments':  echo json_encode(listDepartments()); break;
            case 'search_researchers': echo json_encode(searchResearchers((string) ($_GET['q'] ?? ''))); break;
            default:
                http_response_code(400);
                echo json_encode(['status'=>'error','message'=>'Invalid GET action']);
        }
        exit;
    }

    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['status'=>'error','message'=>'Method not allowed']);
        exit;
    }

    $id   = (int)($_GET['id'] ?? 0);
    $body = json_decode(file_get_contents('php://input') ?: '', true) ?? [];

    switch ($action) {
        case 'create':              echo json_encode(createMember($body));         break;
        case 'update':              echo json_encode(updateMember($id, $body));    break;
        case 'delete':              echo json_encode(deleteMember($id));           break;
        case 'toggle_visibility':   echo json_encode(toggleVisibility($id));       break;
        case 'reorder':             echo json_encode(reorderMembers($body));       break;
        default:
            http_response_code(400);
            echo json_encode(['status'=>'error','message'=>'Invalid POST action']);
    }

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status'=>'error','message'=>$e->getMessage()]);
}

/* ─── helpers ────────────────────────────────────────────────────────────── */

function pdo(): PDO
{
    return \Sciecola\Database\Connection::getInstance()->getPdo();
}

function dbConfigured(): bool
{
    return defined('DB_HOST') && DB_HOST;
}

/* ─── list / departments ─────────────────────────────────────────────────── */

function listMembers(): array
{
    if (!dbConfigured()) {
        return ['status'=>'success','members'=>[]];
    }
    try {
        \Sciecola\Team\TeamSlug::ensureAll(pdo());
        $stmt = pdo()->query(
            "SELECT tm.id, tm.orcid, tm.slug, tm.code, tm.position, tm.bio,
                    tm.long_bio, tm.photo_url, tm.location, tm.joined_year,
                    tm.expertise, tm.social_links, tm.sdg_focus,
                    tm.display_order, tm.is_visible, tm.department_id,
                    td.name AS department,
                    r.name AS researcher_name
             FROM team_members tm
             LEFT JOIN team_departments td ON td.id = tm.department_id
             LEFT JOIN researchers r        ON r.orcid = tm.orcid
             ORDER BY tm.display_order ASC, tm.id ASC"
        );
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $members = array_map(fn (array $r): array => [
            'id'             => (int)$r['id'],
            'orcid'          => $r['orcid'],
            'name'           => $r['researcher_name'] ?? '(researcher missing)',
            'slug'           => $r['slug'],
            'code'           => $r['code'],
            'position'       => $r['position'],
            'bio'            => $r['bio'],
            'long_bio'       => $r['long_bio'],
            'photo_url'      => $r['photo_url'],
            'location'       => $r['location'],
            'joined_year'    => (int)($r['joined_year'] ?? 0),
            'department_id'  => (int)$r['department_id'],
            'department'     => $r['department'],
            'expertise'      => $r['expertise']     ? json_decode($r['expertise'], true)     : [],
            'social_links'   => $r['social_links']  ? json_decode($r['social_links'], true)  : [],
            'sdg_focus'      => $r['sdg_focus']     ? json_decode($r['sdg_focus'], true)     : [],
            'display_order'  => (int)$r['display_order'],
            'is_visible'     => (bool)$r['is_visible'],
        ], $rows);

        return ['status'=>'success','members'=>$members,'total'=>count($members)];
    } catch (Exception $e) {
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

function listDepartments(): array
{
    if (!dbConfigured()) {
        return ['status'=>'success','departments'=>[],'researchers'=>[]];
    }
    try {
        $pdo  = pdo();
        $depts = $pdo->query("SELECT id, name, description FROM team_departments ORDER BY name ASC")
                     ->fetchAll(PDO::FETCH_ASSOC);
        // Calon anggota dicari lewat ?action=search_researchers (≥ 3 karakter), bukan daftar tetap.
        $researchers = [];

        return [
            'status'      => 'success',
            'departments' => array_map(fn ($d): array => [
                'id' => (int)$d['id'],
                'name' => $d['name'],
                'description' => $d['description'],
            ], $depts),
            'researchers' => $researchers,
        ];
    } catch (Exception $e) {
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

/**
 * Cari peneliti (nama atau ORCID, ≥ 3 karakter) yang belum menjadi anggota tim.
 * Saran department/jabatan: isian pengguna di Profil Saya (cache/user_overlays/{orcid}.json),
 * lalu afiliasi ORCID terkini (researchers.profile_cache_json → affiliations).
 */
function searchResearchers(string $q): array
{
    $q = trim($q);
    if (mb_strlen($q) < 3) {
        return ['status'=>'success','researchers'=>[],'min'=>3];
    }
    if (!dbConfigured()) {
        return ['status'=>'success','researchers'=>[]];
    }
    try {
        $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($q)) . '%';
        $orcidLike = '%' . strtoupper(preg_replace('/[^0-9Xx-]/', '', $q)) . '%';
        $isOrcidish = preg_match('/^[0-9Xx-]{3,}$/', $q) === 1;
        $stmt = pdo()->prepare(
            "SELECT r.orcid, r.name, r.country, r.profile_cache_json, i.name AS institution
             FROM researchers r
             LEFT JOIN team_members tm ON tm.orcid = r.orcid
             LEFT JOIN institutions i  ON i.id = r.institution_id
             WHERE tm.id IS NULL AND (LOWER(r.name) LIKE ?" . ($isOrcidish ? " OR UPPER(r.orcid) LIKE ?" : '') . ")
             ORDER BY CASE WHEN LOWER(r.name) LIKE ? THEN 0 ELSE 1 END, r.name ASC
             LIMIT 20"
        );
        $starts = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($q)) . '%';
        $stmt->execute($isOrcidish ? [$like, $orcidLike, $starts] : [$like, $starts]);
        $out = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            [$dept, $role] = researcherDepartment((string) $r['orcid'], (string) ($r['profile_cache_json'] ?? ''));
            $out[] = [
                'orcid' => $r['orcid'], 'name' => $r['name'], 'country' => $r['country'],
                'institution' => $r['institution'], 'department' => $dept, 'position' => $role,
            ];
        }
        return ['status'=>'success','researchers'=>$out];
    } catch (Exception $e) {
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

/** @return array{0:?string,1:?string} [department, jabatan] dari data peneliti */
function researcherDepartment(string $orcid, string $cacheJson): array
{
    $dept = null;
    $role = null;
    $file = ROOT_PATH . '/cache/user_overlays/' . preg_replace('/[^a-zA-Z0-9_-]/', '_', $orcid) . '.json';
    if (is_file($file)) {
        $o = json_decode((string) @file_get_contents($file), true) ?: [];
        $dept = trim((string) ($o['department'] ?? '')) ?: null;
        $role = trim((string) ($o['title'] ?? '')) ?: null;
    }
    $affs = (json_decode($cacheJson, true) ?: [])['affiliations'] ?? [];
    if (is_array($affs)) {
        usort($affs, static fn ($a, $b) => (int) !empty($b['is_current']) <=> (int) !empty($a['is_current']));
        foreach ($affs as $a) {
            $dept ??= trim((string) ($a['department'] ?? '')) ?: null;
            $role ??= trim((string) ($a['role'] ?? '')) ?: null;
            if ($dept !== null && $role !== null) break;
        }
    }
    return [$dept, $role];
}

/** department_id, atau department_name (dicari tanpa beda huruf besar/kecil; dibuat bila belum ada). */
function resolveDepartment(array &$data): void
{
    $name = trim((string) ($data['department_name'] ?? ''));
    if ($name === '' || !dbConfigured()) {
        return;
    }
    $name = mb_substr($name, 0, 100);
    $pdo = pdo();
    $st = $pdo->prepare('SELECT id FROM team_departments WHERE LOWER(name) = LOWER(?) LIMIT 1');
    $st->execute([$name]);
    $id = $st->fetchColumn();
    if ($id === false) {
        $pdo->prepare('INSERT INTO team_departments (name) VALUES (?)')->execute([$name]);
        $id = $pdo->lastInsertId();
    }
    $data['department_id'] = (int) $id;
}

/* ─── create / update / delete ───────────────────────────────────────────── */

function validateMember(array $data, bool $isCreate = true): array
{
    $errors = [];
    if ($isCreate && empty($data['orcid']))       $errors['orcid']         = 'required';
    if (empty($data['department_id']))            $errors['department_id'] = 'required';
    if (empty($data['position']))                 $errors['position']      = 'required';
    return $errors;
}

function createMember(array $data): array
{
    resolveDepartment($data);
    $errors = validateMember($data, true);
    if ($errors) {
        http_response_code(422);
        return ['status'=>'error','errors'=>$errors];
    }
    if (!dbConfigured()) {
        return ['status'=>'success','message'=>'DB not configured (no-op)','id'=>null];
    }

    try {
        $pdo = pdo();
        // Slug dari isian admin (dinormalkan) atau dari nama peneliti; anggota baru di urutan terakhir.
        $name = $pdo->prepare('SELECT name FROM researchers WHERE orcid = ?');
        $name->execute([$data['orcid']]);
        $data['slug'] = \Sciecola\Team\TeamSlug::make($pdo, trim((string) ($data['slug'] ?? '')) ?: (string) ($name->fetchColumn() ?: ''));
        $data['display_order'] = (int) $pdo->query('SELECT COALESCE(MAX(display_order), 0) + 1 FROM team_members')->fetchColumn();
        $stmt = $pdo->prepare(
            "INSERT INTO team_members
                (orcid, department_id, position, bio, long_bio, photo_url,
                 slug, code, location, joined_year,
                 expertise, social_links, sdg_focus,
                 display_order, is_visible)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
        );
        $stmt->execute([
            $data['orcid'],
            (int)$data['department_id'],
            $data['position'],
            $data['bio']         ?? null,
            $data['long_bio']    ?? null,
            $data['photo_url']   ?? null,
            $data['slug']        ?? null,
            $data['code']        ?? null,
            $data['location']    ?? null,
            !empty($data['joined_year']) ? (int)$data['joined_year'] : null,
            !empty($data['expertise'])    ? json_encode($data['expertise'])    : null,
            !empty($data['social_links']) ? json_encode($data['social_links']) : null,
            !empty($data['sdg_focus'])    ? json_encode($data['sdg_focus'])    : null,
            (int)($data['display_order'] ?? 0),
            !empty($data['is_visible']) ? 1 : 0,
        ]);
        return ['status'=>'success','id'=>(int)$pdo->lastInsertId(),'slug'=>$data['slug'],'message'=>'Team member created'];
    } catch (Exception $e) {
        http_response_code(500);
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

function updateMember(int $id, array $data): array
{
    if ($id <= 0) {
        http_response_code(400);
        return ['status'=>'error','message'=>'id required'];
    }
    resolveDepartment($data);
    $errors = validateMember($data, false);
    if ($errors) {
        http_response_code(422);
        return ['status'=>'error','errors'=>$errors];
    }
    if (!dbConfigured()) {
        return ['status'=>'success','message'=>'DB not configured (no-op)'];
    }

    try {
        $pdo = pdo();
        // Slug kosong → dibuat ulang dari nama peneliti; isian admin dinormalkan dan dijaga unik.
        $slugIn = trim((string) ($data['slug'] ?? ''));
        if ($slugIn === '') {
            $nm = $pdo->prepare('SELECT r.name FROM team_members tm LEFT JOIN researchers r ON r.orcid = tm.orcid WHERE tm.id = ?');
            $nm->execute([$id]);
            $slugIn = (string) ($nm->fetchColumn() ?: '');
        }
        $data['slug'] = \Sciecola\Team\TeamSlug::make($pdo, $slugIn, $id, $id);
        // display_order tidak diubah lewat form (diatur dengan seret-lepas, action=reorder)
        $stmt = $pdo->prepare(
            "UPDATE team_members SET
                department_id = ?, position = ?, bio = ?, long_bio = ?, photo_url = ?,
                slug = ?, code = ?, location = ?, joined_year = ?,
                expertise = ?, social_links = ?, sdg_focus = ?,
                is_visible = ?
             WHERE id = ?"
        );
        $stmt->execute([
            (int)$data['department_id'],
            $data['position'],
            $data['bio']         ?? null,
            $data['long_bio']    ?? null,
            $data['photo_url']   ?? null,
            $data['slug']        ?? null,
            $data['code']        ?? null,
            $data['location']    ?? null,
            !empty($data['joined_year']) ? (int)$data['joined_year'] : null,
            !empty($data['expertise'])    ? json_encode($data['expertise'])    : null,
            !empty($data['social_links']) ? json_encode($data['social_links']) : null,
            !empty($data['sdg_focus'])    ? json_encode($data['sdg_focus'])    : null,
            !empty($data['is_visible']) ? 1 : 0,
            $id,
        ]);
        return ['status'=>'success','slug'=>$data['slug'],'message'=>'Team member updated'];
    } catch (Exception $e) {
        http_response_code(500);
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

function deleteMember(int $id): array
{
    if ($id <= 0) {
        http_response_code(400);
        return ['status'=>'error','message'=>'id required'];
    }
    if (!dbConfigured()) {
        return ['status'=>'success','message'=>'DB not configured (no-op)'];
    }
    try {
        pdo()->prepare("DELETE FROM team_members WHERE id = ?")->execute([$id]);
        return ['status'=>'success','message'=>'Team member deleted'];
    } catch (Exception $e) {
        http_response_code(500);
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

/** Urutan baru dari seret-lepas: { ids:[id,…] } → display_order = 1, 2, 3, … (dalam satu transaksi). */
function reorderMembers(array $body): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', is_array($body['ids'] ?? null) ? $body['ids'] : []), static fn ($v) => $v > 0)));
    if ($ids === []) {
        http_response_code(400);
        return ['status'=>'error','message'=>'ids required'];
    }
    if (!dbConfigured()) {
        return ['status'=>'success','message'=>'DB not configured (no-op)'];
    }
    $pdo = pdo();
    try {
        $pdo->beginTransaction();
        $st = $pdo->prepare('UPDATE team_members SET display_order = ? WHERE id = ?');
        foreach ($ids as $i => $id) {
            $st->execute([$i + 1, $id]);
        }
        $pdo->commit();
        return ['status'=>'success','message'=>'Order saved','count'=>count($ids)];
    } catch (Exception $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        http_response_code(500);
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

function toggleVisibility(int $id): array
{
    if ($id <= 0) {
        http_response_code(400);
        return ['status'=>'error','message'=>'id required'];
    }
    if (!dbConfigured()) {
        return ['status'=>'success','message'=>'DB not configured (no-op)'];
    }
    try {
        pdo()->prepare("UPDATE team_members SET is_visible = 1 - is_visible WHERE id = ?")
             ->execute([$id]);
        return ['status'=>'success','message'=>'Visibility toggled'];
    } catch (Exception $e) {
        http_response_code(500);
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

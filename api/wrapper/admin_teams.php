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
 *   GET    ?action=departments         → kelompok tim (alias lama; = taxonomy.groups)
 *   GET    ?action=taxonomy            → { groups:[{id,name,description,display_order,members}],
 *                                           positions:[{id,name,members}] } — data master admin
 *   POST   ?action=group_save          → { id?, name, description? }  buat / ganti nama kelompok
 *   POST   ?action=group_delete&id=N   → hapus kelompok tanpa anggota (409 in_use bila masih dipakai)
 *   POST   ?action=group_reorder       → { ids:[…] } urutan baris kelompok di halaman publik
 *   POST   ?action=position_save       → { id?, name }  buat / ganti nama jabatan (anggota ikut diperbarui)
 *   POST   ?action=position_delete&id=N → hapus jabatan yang tidak dipakai
 *   GET    ?action=search_researchers&q=…  → ≥ 3 karakter nama atau ORCID; peneliti yang belum masuk
 *                                         tim (maks. 20): identitas + biografi peneliti (pratinjau)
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
 *   { orcid, department_id, position, bio, long_bio, photo_url,
 *     slug, code, location, joined_year,
 *     expertise:[...], social_links:{...}, sdg_focus:[...], is_visible }
 *   department_id: id kelompok dari data master admin (TeamGroups) — bukan data pengguna.
 *   position: salah satu jabatan di data master (TeamPositions); disimpan dengan ejaan master.
 *   bio / long_bio: isian admin bersifat opsional; bila kosong halaman publik memakai biografi
 *   peneliti sendiri (researchers.profile_cache_json → bio, sumber yang sama dengan Profil Saya).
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
            case 'taxonomy':     echo json_encode(taxonomy());        break;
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
        case 'group_save':          echo json_encode(taxonomyWrite(fn () => \Sciecola\Team\TeamGroups::save(pdo(), (int) ($body['id'] ?? 0) ?: null, (string) ($body['name'] ?? ''), isset($body['description']) ? (string) $body['description'] : null))); break;
        case 'group_delete':        echo json_encode(taxonomyWrite(fn () => \Sciecola\Team\TeamGroups::delete(pdo(), $id))); break;
        case 'group_reorder':       echo json_encode(taxonomyWrite(fn () => \Sciecola\Team\TeamGroups::reorder(pdo(), array_map('intval', (array) ($body['ids'] ?? []))))); break;
        case 'position_save':       echo json_encode(taxonomyWrite(fn () => \Sciecola\Team\TeamPositions::save(pdo(), (int) ($body['id'] ?? 0) ?: null, (string) ($body['name'] ?? '')))); break;
        case 'position_delete':     echo json_encode(taxonomyWrite(fn () => \Sciecola\Team\TeamPositions::delete(pdo(), $id))); break;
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
        \Sciecola\Team\TeamGroups::ensureSchema(pdo());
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
        $extra = \Sciecola\Team\TeamEnrich::forOrcids(pdo(), array_column($rows, 'orcid'));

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
            'biography'      => $extra[strtoupper((string) $r['orcid'])]['biography'] ?? null,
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

/** Kelompok tim (data master admin) — alias lama untuk klien yang masih memanggil ?action=departments. */
function listDepartments(): array
{
    $t = taxonomy();
    return $t['status'] === 'success' ? ['status'=>'success','departments'=>$t['groups']] : $t;
}

/** Data master tim: kelompok (berurutan) dan jabatan, masing-masing dengan jumlah anggota. */
function taxonomy(): array
{
    if (!dbConfigured()) {
        return ['status'=>'success','groups'=>[],'positions'=>[]];
    }
    try {
        return [
            'status'    => 'success',
            'groups'    => \Sciecola\Team\TeamGroups::all(pdo()),
            'positions' => \Sciecola\Team\TeamPositions::all(pdo()),
        ];
    } catch (Throwable $e) {
        error_log('[admin_teams] taxonomy: ' . $e->getMessage());
        http_response_code(500);
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

/** Jalankan perubahan data master; galat validasi → 409/422 dengan kode ('duplicate', 'in_use', …). */
function taxonomyWrite(callable $fn): array
{
    if (!dbConfigured()) {
        return ['status'=>'success','message'=>'DB not configured (no-op)'];
    }
    try {
        $id = $fn();
        return ['status'=>'success','id'=>is_int($id) ? $id : null] + taxonomy();
    } catch (RuntimeException $e) {
        $code = $e->getMessage();
        http_response_code(in_array($code, ['duplicate', 'in_use'], true) ? 409 : ($code === 'not_found' ? 404 : 422));
        return ['status'=>'error','code'=>$code];
    } catch (Throwable $e) {
        error_log('[admin_teams] taxonomy write: ' . $e->getMessage());
        http_response_code(500);
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

/**
 * Cari peneliti (nama atau ORCID, ≥ 3 karakter) yang belum menjadi anggota tim.
 * Hanya identitas peneliti (nama, ORCID, institusi, negara) — kelompok & jabatan tim dipilih
 * admin, tidak diisi dari data pengguna.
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
            "SELECT r.orcid, r.name, r.country, i.name AS institution
             FROM researchers r
             LEFT JOIN team_members tm ON tm.orcid = r.orcid
             LEFT JOIN institutions i  ON i.id = r.institution_id
             WHERE tm.id IS NULL AND (LOWER(r.name) LIKE ?" . ($isOrcidish ? " OR UPPER(r.orcid) LIKE ?" : '') . ")
             ORDER BY CASE WHEN LOWER(r.name) LIKE ? THEN 0 ELSE 1 END, r.name ASC
             LIMIT 20"
        );
        $starts = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($q)) . '%';
        $stmt->execute($isOrcidish ? [$like, $orcidLike, $starts] : [$like, $starts]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $extra = \Sciecola\Team\TeamEnrich::forOrcids(pdo(), array_column($rows, 'orcid'));
        $out = [];
        foreach ($rows as $r) {
            $out[] = [
                'orcid' => $r['orcid'], 'name' => $r['name'], 'country' => $r['country'],
                'institution' => $r['institution'],
                'biography' => $extra[strtoupper((string) $r['orcid'])]['biography'] ?? null,
            ];
        }
        return ['status'=>'success','researchers'=>$out];
    } catch (Exception $e) {
        return ['status'=>'error','message'=>$e->getMessage()];
    }
}

/** department_id wajib salah satu kelompok di data master (TeamGroups). */
function checkGroup(array $data): ?string
{
    $id = (int) ($data['department_id'] ?? 0);
    if ($id <= 0) {
        return 'required';
    }
    return dbConfigured() && !\Sciecola\Team\TeamGroups::exists(pdo(), $id) ? 'invalid' : null;
}

/* ─── create / update / delete ───────────────────────────────────────────── */

/** Validasi; jabatan yang valid ditulis ulang dengan ejaan master ($data by-reference). */
function validateMember(array &$data, bool $isCreate = true): array
{
    $errors = [];
    if ($isCreate && empty($data['orcid']))       $errors['orcid']         = 'required';
    if ($g = checkGroup($data))                   $errors['department_id'] = $g;
    if (trim((string) ($data['position'] ?? '')) === '') {
        $errors['position'] = 'required';
    } elseif (dbConfigured()) {
        $canon = \Sciecola\Team\TeamPositions::canonical(pdo(), (string) $data['position']);
        if ($canon === null) {
            $errors['position'] = 'invalid';  // jabatan harus dari data master
        } else {
            $data['position'] = $canon;
        }
    }
    return $errors;
}

function createMember(array $data): array
{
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

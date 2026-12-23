<?php
/**
 * api/auth.php — Authentication, Profile & Session Management REST API
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/CartManager.php';
require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/_b2b_helpers.php';

use DTBrand\Auth;
use DTBrand\CartManager;
use DTBrand\Database;

try {
    Auth::initSession();
    $preAuthSessionId = session_id();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $action = $_GET['action'] ?? ($_POST['action'] ?? 'session');
    $rawInput = file_get_contents('php://input');
    $data = json_decode($rawInput, true) ?: $_POST;

    if ($action === 'login') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST method required.'], JSON_PRETTY_PRINT);
            exit;
        }
        // Accept any of the field names the storefront forms use for the
        // phone-or-email identity. Auth::login() resolves either against
        // customers.phone / customers.email.
        $phoneOrEmail = trim((string)($data['identity'] ?? ($data['phone'] ?? ($data['email'] ?? ''))));
        $password = (string)($data['password'] ?? '');
        $res = Auth::login($phoneOrEmail, $password);
        if (!$res['success']) {
            http_response_code(!empty($res['rate_limited']) ? 429 : (!empty($res['pending_approval']) ? 403 : 401));
        } else {
            if (!empty($res['user']['id'])) {
                CartManager::mergeGuestCartToCustomer($preAuthSessionId, (int)$res['user']['id']);
            }
            $res['csrf_token'] = Auth::generateCsrfToken();
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'register') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST method required.'], JSON_PRETTY_PRINT);
            exit;
        }
        require_once __DIR__ . '/../src/RateLimiter.php';
        $regIp = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $regRate = \DTBrand\RateLimiter::check('register', $regIp, 10, 60);
        if (!$regRate['allowed']) {
            http_response_code(429);
            echo json_encode(['success' => false, 'rate_limited' => true, 'message' => "Too many registration attempts. Try again in {$regRate['retry_after']} minute(s)."], JSON_PRETTY_PRINT);
            exit;
        }
        $res = Auth::register($data);
        if (!$res['success']) {
            http_response_code(!empty($res['already_registered']) ? 409 : 400);
        } elseif (!empty($res['user']['id']) && ($res['user']['status'] ?? '') === 'active') {
            CartManager::mergeGuestCartToCustomer($preAuthSessionId, (int)$res['user']['id']);
            $pdoConn = Database::getConnection();
            if ($pdoConn !== null && !Database::isMockMode()) {
                $res['personal_link'] = dt_ensure_personal_link($pdoConn, $res['user']);
                $refCode = trim((string)($data['invite'] ?? ($data['ref'] ?? ($_COOKIE['dt_ref'] ?? ''))));
                if ($refCode !== '') {
                    try {
                        dt_b2b_ensure_extra_tables($pdoConn);
                        $pdoConn->prepare("UPDATE `personal_links` SET signups_count = signups_count + 1 WHERE code = ? AND customer_id != ? AND status = 'active'")
                            ->execute([$refCode, (int)$res['user']['id']]);
                    } catch (\Throwable $e) {}
                }
            }
            $res['csrf_token'] = Auth::generateCsrfToken();
        } else {
            http_response_code(201);
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'logout') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST method required.'], JSON_PRETTY_PRINT);
            exit;
        }
        dt_api_require_csrf(null, $data);
        Auth::logout();
        echo json_encode(['success' => true, 'message' => 'Logged out successfully.'], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'update_profile') {
        dt_api_require_csrf(null, $data);
        // The customer id comes from the SERVER session only. Never from the
        // request body — otherwise any visitor could edit anyone's profile by
        // posting a different id.
        $current = Auth::getCurrentUser();
        if ($current === null || empty($current['id'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to update your profile.']);
            exit;
        }
        $res = Auth::updateProfile((int)$current['id'], [
            'name'  => trim($data['name'] ?? ''),
            'phone' => trim($data['phone'] ?? ''),
            'email' => trim($data['email'] ?? ''),
            'city'  => trim($data['city'] ?? ''),
            'state' => trim($data['state'] ?? ''),
            'gstin' => trim($data['gstin'] ?? ''),
            'pan'   => trim($data['pan'] ?? '')
        ]);
        if (!$res['success']) {
            http_response_code(400);
        } else {
            // Hand the refreshed session user back so the client can re-render
            // from server truth instead of guessing what was saved.
            $res['user'] = Auth::getCurrentUser();
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'get_addresses') {
        $current = Auth::getCurrentUser();
        if ($current === null || empty($current['id'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to view saved addresses.']);
            exit;
        }
        $addresses = Auth::getCustomerAddresses((int)$current['id']);
        echo json_encode(['success' => true, 'addresses' => $addresses], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'save_address') {
        dt_api_require_csrf(null, $data);
        $current = Auth::getCurrentUser();
        if ($current === null || empty($current['id'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to save address.']);
            exit;
        }
        $targetId = (int)($data['id'] ?? ($data['address_id'] ?? 0));
        if ($targetId <= 0 || empty($data['id'])) {
            $data['is_new'] = true;
        }
        $res = Auth::saveAddress((int)$current['id'], $data);
        if (!$res['success']) {
            http_response_code(400);
        } else {
            $res['addresses'] = Auth::getCustomerAddresses((int)$current['id']);
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'set_default_address' || $action === 'set_default_shipping' || $action === 'set_default') {
        dt_api_require_csrf(null, $data);
        $current = Auth::getCurrentUser();
        if ($current === null || empty($current['id'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to update default address.']);
            exit;
        }
        $addressId = (int)($data['id'] ?? ($data['address_id'] ?? 0));
        $type = ($data['type'] ?? 'shipping') === 'billing' ? 'billing' : 'shipping';
        if ($addressId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid address ID is required.']);
            exit;
        }
        $pdo = Database::getConnection();
        if ($pdo !== null) {
            if ($type === 'billing') {
                $pdo->prepare("UPDATE addresses SET is_billing_default = 0 WHERE customer_id = ?")->execute([(int)$current['id']]);
                $pdo->prepare("UPDATE addresses SET is_billing_default = 1 WHERE id = ? AND customer_id = ?")->execute([$addressId, (int)$current['id']]);
            } else {
                $pdo->prepare("UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'")->execute([(int)$current['id']]);
                $pdo->prepare("UPDATE addresses SET is_default = 1 WHERE id = ? AND customer_id = ?")->execute([$addressId, (int)$current['id']]);
            }
        }
        $addresses = Auth::getCustomerAddresses((int)$current['id']);
        echo json_encode(['success' => true, 'message' => 'Default ' . $type . ' address updated successfully.', 'addresses' => $addresses], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'delete_address' || $action === 'delete') {
        dt_api_require_csrf(null, $data);
        $current = Auth::getCurrentUser();
        if ($current === null || empty($current['id'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to delete address.']);
            exit;
        }
        $addressId = (int)($data['id'] ?? ($data['address_id'] ?? 0));
        if ($addressId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid address ID is required.']);
            exit;
        }
        $pdo = Database::getConnection();
        if ($pdo !== null) {
            // Guard: prevent deleting customer's sole shipping address
            $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM addresses WHERE customer_id = ? AND address_type != 'billing'");
            $cntStmt->execute([(int)$current['id']]);
            if ((int)$cntStmt->fetchColumn() <= 1) {
                http_response_code(400);
                echo json_encode([
                    'success' => false,
                    'message' => 'Cannot delete your only saved shipping address. A customer must have at least one registered address.'
                ]);
                exit;
            }

            $pdo->prepare("DELETE FROM addresses WHERE id = ? AND customer_id = ? AND address_type != 'billing'")->execute([$addressId, (int)$current['id']]);

            // Promote remaining address if default was deleted
            $defCheck = $pdo->prepare("SELECT COUNT(*) FROM addresses WHERE customer_id = ? AND is_default = 1 AND address_type != 'billing'");
            $defCheck->execute([(int)$current['id']]);
            if ((int)$defCheck->fetchColumn() === 0) {
                $pdo->prepare("UPDATE addresses SET is_default = 1 WHERE customer_id = ? AND address_type != 'billing' ORDER BY id DESC LIMIT 1")->execute([(int)$current['id']]);
            }
        }
        $addresses = Auth::getCustomerAddresses((int)$current['id']);
        echo json_encode(['success' => true, 'message' => 'Address deleted successfully.', 'addresses' => $addresses], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'change_password') {
        dt_api_require_csrf(null, $data);
        $current = Auth::getCurrentUser();
        if ($current === null || empty($current['id'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to change your password.']);
            exit;
        }
        $res = Auth::changePassword(
            (int)$current['id'],
            (string)($data['current_password'] ?? ''),
            (string)($data['new_password'] ?? '')
        );
        if (!$res['success']) {
            http_response_code(400);
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'forgot_password') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST method required.'], JSON_PRETTY_PRINT);
            exit;
        }
        // Always answers the same way whether or not the account exists, so this
        // cannot be used to enumerate registered phone numbers.
        $identity = trim((string)($data['identity'] ?? ($data['phone'] ?? ($data['email'] ?? ''))));
        $res = Auth::requestPasswordReset($identity);
        if (!empty($res['rate_limited'])) {
            http_response_code(429);
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'reset_password') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST method required.'], JSON_PRETTY_PRINT);
            exit;
        }
        $identity = trim((string)($data['identity'] ?? ($data['phone'] ?? ($data['email'] ?? ''))));
        $code = trim((string)($data['code'] ?? ($data['token'] ?? '')));
        $newPw = (string)($data['new_password'] ?? ($data['password'] ?? ''));
        $res = Auth::resetPassword($code, $newPw, $identity);
        if (!$res['success']) {
            http_response_code(!empty($res['rate_limited']) ? 429 : 400);
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'admin_login') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST method required.'], JSON_PRETTY_PRINT);
            exit;
        }
        $email = trim((string)($data['email'] ?? ($data['username'] ?? ($data['phone'] ?? ($data['identity'] ?? '')))));
        $password = (string)($data['password'] ?? '');
        $res = Auth::adminLogin($email, $password);

        if (!$res['success']) {
            http_response_code(!empty($res['rate_limited']) ? 429 : 401);
        } else {
            $res['csrf_token'] = Auth::generateCsrfToken();
        }
        echo json_encode($res, JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'verify_personal_link') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST method required.']);
            exit;
        }
        $code = trim((string)($data['code'] ?? ($_GET['code'] ?? '')));
        $pin = trim((string)($data['pin'] ?? ''));
        $pdoConn = Database::getConnection();
        if ($code === '' || $pdoConn === null || Database::isMockMode()) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Personal link code required.']);
            exit;
        }
        require_once __DIR__ . '/../src/RateLimiter.php';
        $pinIp = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $pinRateKey = $pinIp . ':' . strtolower($code);
        $pinRate = \DTBrand\RateLimiter::check('plink_pin', $pinRateKey, 10, 5);
        if (!$pinRate['allowed']) {
            http_response_code(429);
            echo json_encode([
                'success' => false,
                'rate_limited' => true,
                'retry_after' => $pinRate['retry_after'],
                'message' => "Too many passcode attempts. Please try again in {$pinRate['retry_after']} minute(s)."
            ]);
            exit;
        }
        dt_b2b_ensure_extra_tables($pdoConn);
        $stmt = $pdoConn->prepare("SELECT * FROM `personal_links` WHERE code = ? LIMIT 1");
        $stmt->execute([$code]);
        $row = $stmt->fetch(\PDO::FETCH_ASSOC);
        if (!$row || ($row['status'] ?? '') !== 'active') {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Personal link is paused or does not exist.']);
            exit;
        }
        if (!empty($row['access_pin_hash']) && ($pin === '' || !password_verify($pin, (string)$row['access_pin_hash']))) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Invalid private passcode.']);
            exit;
        }
        \DTBrand\RateLimiter::clear('plink_pin', $pinRateKey);
        $pdoConn->prepare("UPDATE `personal_links` SET clicks_count = clicks_count + 1, last_visited_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([(int)$row['id']]);
        $_SESSION['dt_unlocked_link_' . $row['code']] = time() + 86400;
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
        setcookie('dt_ref', (string)$row['code'], [
            'expires' => time() + 86400 * 30,
            'path' => '/',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        $dest = strtolower(trim((string)($data['target'] ?? ''))) === 'register'
            ? '/account.php?tab=register&invite=' . rawurlencode((string)$row['code'])
            : '/shop.php?ref=' . rawurlencode((string)$row['code']);
        echo json_encode(['success' => true, 'redirect_url' => $dest, 'message' => 'Private access unlocked!']);
        exit;
    }

    if ($action === 'get_personal_link') {
        $user = Auth::getCurrentUser();
        if (!$user || empty($user['id'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to access your private link.']);
            exit;
        }
        $pdoConn = Database::getConnection();
        $link = ($pdoConn !== null && !Database::isMockMode()) ? dt_ensure_personal_link($pdoConn, $user) : null;
        echo json_encode(['success' => true, 'personal_link' => $link], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'update_personal_link') {
        dt_api_require_csrf(null, $data);
        $user = Auth::getCurrentUser();
        $pdoConn = Database::getConnection();
        if (!$user || empty($user['id']) || $pdoConn === null || Database::isMockMode()) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Please sign in to manage your private link.']);
            exit;
        }
        dt_ensure_personal_link($pdoConn, $user);
        $curStmt = $pdoConn->prepare("SELECT * FROM `personal_links` WHERE customer_id = ? LIMIT 1");
        $curStmt->execute([(int)$user['id']]);
        $cur = $curStmt->fetch(\PDO::FETCH_ASSOC);
        $nextTitle = isset($data['title']) ? substr(trim((string)$data['title']), 0, 120) : ($cur['title'] ?? 'Private Collection Link');
        $nextPriv = isset($data['is_private']) ? (!empty($data['is_private']) ? 1 : 0) : (int)($cur['is_private'] ?? 1);
        $nextStatus = isset($data['status']) ? (strtolower((string)$data['status']) === 'paused' ? 'paused' : 'active') : ($cur['status'] ?? 'active');
        $nextCode = !empty($data['regenerate']) ? ('dt-' . base_convert((string)$user['id'], 10, 36) . '-' . bin2hex(random_bytes(4))) : ($cur['code'] ?? '');
        $nextPinHash = (string)($cur['access_pin_hash'] ?? '');
        if (!empty($data['clear_pin'])) {
            $nextPinHash = '';
        } elseif (!empty($data['access_pin'])) {
            $rawPin = trim((string)$data['access_pin']);
            if (strlen($rawPin) < 4 || strlen($rawPin) > 16) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Passcode must be 4 to 16 characters.']);
                exit;
            }
            $nextPinHash = password_hash($rawPin, PASSWORD_BCRYPT);
        }
        $pdoConn->prepare("UPDATE `personal_links` SET code = ?, title = ?, is_private = ?, access_pin_hash = ?, status = ? WHERE id = ? AND customer_id = ?")
            ->execute([$nextCode, $nextTitle ?: 'Private Collection Link', $nextPriv, $nextPinHash, $nextStatus, (int)$cur['id'], (int)$user['id']]);
        $curStmt->execute([(int)$user['id']]);
        $fresh = $curStmt->fetch(\PDO::FETCH_ASSOC);
        echo json_encode([
            'success' => true,
            'personal_link' => dt_format_personal_link($fresh),
            'message' => !empty($data['regenerate']) ? 'Private link rotated cleanly!' : 'Personal private link updated!'
        ], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'session' || $action === 'me') {
        $user = Auth::getCurrentUser();
        $isAdmin = dt_api_is_admin();
        $admin = $_SESSION['admin_user'] ?? ($_SESSION['admin'] ?? null);
        $csrfToken = Auth::generateCsrfToken();
        $pdoConn = Database::getConnection();
        $pLink = ($user && !empty($user['id']) && $pdoConn !== null && !Database::isMockMode())
            ? dt_ensure_personal_link($pdoConn, $user)
            : null;
        echo json_encode([
            'success' => true,
            'authenticated' => ($user !== null),
            'user' => $user,
            'personal_link' => $pLink,
            'admin_authenticated' => $isAdmin,
            'admin' => $admin,
            'csrf_token' => $csrfToken
        ], JSON_PRETTY_PRINT);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid auth action.']);

} catch (\Throwable $e) {
    // The raw exception text used to be returned as the JSON message, so any
    // schema or connection fault surfaced in the storefront's alert box as a
    // PDO string naming tables and columns. Log it, answer plainly.
    error_log('DT api/auth.php failed: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Something went wrong on our side. Please try again shortly, or message us on WhatsApp.']);
}

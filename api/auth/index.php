<?php
/**
 * api/auth/index.php — Complete JSON REST Authentication Endpoint
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/../cors.php';
cors_json();

require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/Auth.php';
require_once __DIR__ . '/../../src/RateLimiter.php';
require_once __DIR__ . '/../_guard.php';

use DTBrand\Auth;
use DTBrand\RateLimiter;

Auth::initSession();
$rawInput = file_get_contents('php://input');
$jsonBody = is_string($rawInput) ? json_decode($rawInput, true) : null;
$reqData = is_array($jsonBody) ? $jsonBody : (!empty($_POST) ? $_POST : $_GET);
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_POST['action'] ?? $_GET['action'] ?? ($reqData['action'] ?? '');
$clientIp = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';

// Apply rate limiting based on action
if (in_array($action, ['login', 'register', 'forgot_password', 'reset_password', 'admin_login'], true)) {
    $limits = [
        'login' => [5, 15],           // 5 attempts per 15 min
        'register' => [3, 60],        // 3 per hour
        'forgot_password' => [2, 60], // 2 per hour
        'reset_password' => [3, 60],  // 3 per hour
        'admin_login' => [5, 15],     // 5 per 15 min
    ];

    if (isset($limits[$action])) {
        RateLimiter::enforce($action, $clientIp, $limits[$action][0], $limits[$action][1]);
    }
}

switch ($action) {
    case 'register':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        $res = Auth::register($reqData);
        if (!$res['success']) {
            http_response_code(!empty($res['already_registered']) ? 409 : 400);
        } elseif (!empty($res['pending_approval']) || (($res['user']['status'] ?? '') === 'pending')) {
            http_response_code(201);
        } else {
            $res['csrf_token'] = Auth::generateCsrfToken();
        }
        echo json_encode($res, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        break;

    case 'login':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        $identity = $reqData['identity'] ?? $reqData['phone'] ?? $reqData['email'] ?? '';
        $password = $reqData['password'] ?? '';
        $res = Auth::login((string)$identity, (string)$password);
        if (!$res['success']) {
            http_response_code(!empty($res['rate_limited']) ? 429 : (!empty($res['pending_approval']) ? 403 : 401));
        } else {
            $res['csrf_token'] = Auth::generateCsrfToken();
        }
        echo json_encode($res, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        break;

    case 'admin_login':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        $email = $reqData['email'] ?? $reqData['identity'] ?? '';
        $password = $reqData['password'] ?? '';
        $res = Auth::adminLogin((string)$email, (string)$password);
        if (!$res['success']) {
            http_response_code(!empty($res['rate_limited']) ? 429 : 401);
        } else {
            $res['csrf_token'] = Auth::generateCsrfToken();
        }
        echo json_encode($res, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        break;

    case 'logout':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        dt_api_require_csrf(null, $reqData);
        Auth::logout();
        echo json_encode(['success' => true, 'message' => 'Logged out successfully']);
        break;

    case 'admin_logout':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        dt_api_require_csrf(null, $reqData);
        Auth::adminLogout();
        echo json_encode(['success' => true, 'message' => 'Admin logged out successfully']);
        break;

    case 'me':
        $user = Auth::getCurrentUser();
        if ($user) {
            echo json_encode(['success' => true, 'user' => $user, 'csrf_token' => Auth::generateCsrfToken()]);
        } else {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Not authenticated']);
        }
        break;

    case 'update_profile':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        dt_api_require_csrf(null, $reqData);
        $user = Auth::getCurrentUser();
        if (!$user) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Authentication required']);
            break;
        }
        $res = Auth::updateProfile($user['id'], $reqData);
        echo json_encode($res);
        break;

    case 'change_password':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        dt_api_require_csrf(null, $reqData);
        $user = Auth::getCurrentUser();
        if (!$user) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Authentication required']);
            break;
        }
        $current = $reqData['current_password'] ?? '';
        $new = $reqData['new_password'] ?? '';
        $res = Auth::changePassword($user['id'], (string)$current, (string)$new);
        if (!$res['success']) {
            http_response_code(!empty($res['rate_limited']) ? 429 : 400);
        }
        echo json_encode($res);
        break;

    case 'forgot_password':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        $identity = $reqData['identity'] ?? $reqData['phone'] ?? $reqData['email'] ?? '';
        $res = Auth::requestPasswordReset((string)$identity);
        if (!empty($res['rate_limited'])) {
            http_response_code(429);
        }
        echo json_encode($res);
        break;

    case 'reset_password':
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'POST required.']);
            break;
        }
        $identity = trim((string)($reqData['identity'] ?? ($reqData['phone'] ?? ($reqData['email'] ?? ''))));
        $token = trim((string)($reqData['code'] ?? ($reqData['token'] ?? '')));
        $newPassword = (string)($reqData['new_password'] ?? ($reqData['password'] ?? ''));

        if ($identity === '' || $token === '' || $newPassword === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Identity (phone or email), reset code, and new password are required.']);
            break;
        }

        if (strlen($newPassword) < 6) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'New password must be at least 6 characters.']);
            break;
        }

        $res = Auth::resetPassword($token, $newPassword, $identity);
        if (!$res['success']) {
            http_response_code(!empty($res['rate_limited']) ? 429 : 400);
        }
        echo json_encode($res);
        break;

    default:
        echo json_encode([
            'success' => true,
            'message' => 'Auth API ready',
            'logged_in' => Auth::isLoggedIn(),
            'current_user' => Auth::getCurrentUser(),
            'csrf_token' => Auth::generateCsrfToken()
        ]);
        break;
}
exit;

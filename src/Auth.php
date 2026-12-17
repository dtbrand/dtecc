<?php

namespace DTBrand;

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/../config/session.php';

/**
 * Auth — Enterprise Customer & Admin Authentication Engine
 * DT Brand's & Jai Hanuman Tex — Live Production Standard
 */
class Auth
{
    /**
     * Start secure session if not already active
     */
    public static function initSession(): void
    {
        dt_session_start();
    }

    /**
     * Register a new customer
     */
    public static function register(array $data): array
    {
        self::initSession();

        $name = trim($data['name'] ?? '');
        $phone = trim($data['phone'] ?? '');
        $email = trim($data['email'] ?? '');
        $password = $data['password'] ?? '';

        $rawType = strtolower(trim($data['type'] ?? ''));
        if ($rawType === 'wholesaler') $rawType = 'wholesale';
        if ($rawType === 'customer' || $rawType === '') $rawType = 'retail';
        $requestedType = in_array($rawType, ['retail', 'wholesale', 'reseller', 'retailer'], true) ? $rawType : 'retail';
        $city = trim($data['city'] ?? '');
        $state = trim($data['state'] ?? '');
        $gstin = strtoupper(preg_replace('/\s+/', '', (string)($data['gstin'] ?? '')));
        $pan = strtoupper(preg_replace('/\s+/', '', (string)($data['pan'] ?? '')));

        if (empty($phone) || empty($password)) {
            return ['success' => false, 'message' => 'Phone number and password are required.'];
        }

        if (empty($name)) {
            $name = 'DT Valued Client';
        }

        if (strlen($password) < 6) {
            return ['success' => false, 'message' => 'Password must be at least 6 characters.'];
        }

        $passwordHash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
        $pdo = Database::getConnection();

        // ── Tier & KYC Governance (Owner Decision A2) ──
        // Retail accounts become active immediately; self-registered B2B trade
        // roles (wholesale, retailer, reseller) start as 'pending' until KYC/admin approval.
        $grantType = $requestedType;
        $grantStatus = in_array($grantType, ['retail', 'customer'], true) ? 'active' : 'pending';

        $last10 = '';
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                // Check if phone or email is already registered
                $cleanDigits = preg_replace('/[^\d]/', '', $phone);
                $last10 = strlen($cleanDigits) >= 10 ? substr($cleanDigits, -10) : $cleanDigits;


                if ($last10 !== '') {
                    $checkStmt = $pdo->prepare("SELECT id, name, phone, email, password_hash, type, status, city, state, tier, kyc_status, gstin FROM customers WHERE (phone = ? OR phone LIKE ?) OR (email = ? AND email != '') LIMIT 1");
                    $checkStmt->execute([$phone, '%' . $last10, $email]);
                } else {
                    $checkStmt = $pdo->prepare("SELECT id, name, phone, email, password_hash, type, status, city, state, tier, kyc_status, gstin FROM customers WHERE phone = ? OR (email = ? AND email != '') LIMIT 1");
                    $checkStmt->execute([$phone, $email]);
                }
                $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);

                if ($existing) {
                    if (!empty($existing['password_hash'])) {
                        // If password matches the existing account, check status before signing in
                        if (password_verify($password, $existing['password_hash'])) {
                            $existingStatus = strtolower(trim((string)($existing['status'] ?? '')));
                            if ($existingStatus !== 'active') {
                                return [
                                    'success' => false,
                                    'pending_approval' => ($existingStatus === 'pending'),
                                    'status' => $existingStatus ?: 'pending',
                                    'message' => 'Your account is currently ' . ($existingStatus ?: 'pending') . '. Please await admin approval or contact DT Brand\'s concierge on WhatsApp.'
                                ];
                            }
                            $customerId = (int)$existing['id'];
                            $effectiveType = !empty($existing['type']) ? $existing['type'] : $grantType;
                            try {
                                $updCity = ($city !== '') ? $city : ($existing['city'] ?? null);
                                $updState = ($state !== '') ? $state : ($existing['state'] ?? null);
                                $upd = $pdo->prepare("UPDATE customers SET city = ?, state = ?, last_login = CURRENT_TIMESTAMP WHERE id = ?");
                                $upd->execute([$updCity, $updState, $customerId]);
                            } catch (\Throwable $ex) {}

                            $user = [
                                'id' => $customerId,
                                'name' => !empty($existing['name']) ? $existing['name'] : $name,
                                'phone' => !empty($existing['phone']) ? $existing['phone'] : $phone,
                                'email' => !empty($existing['email']) ? $existing['email'] : $email,
                                'type' => $effectiveType,
                                'tier' => $existing['tier'] ?? 'Standard',
                                'city' => !empty($city) ? $city : ($existing['city'] ?? ''),
                                'state' => !empty($state) ? $state : ($existing['state'] ?? ''),
                                'gstin' => $existing['gstin'] ?? '',
                                'kyc_status' => $existing['kyc_status'] ?? 'unverified',
                                'status' => 'active'
                            ];

                            try { session_regenerate_id(true); } catch (\Throwable $ex) {}
                            $_SESSION['user'] = $user;
                            $_SESSION['user_type'] = $effectiveType;

                            return [
                                'success' => true,
                                'message' => 'Welcome back! You have successfully signed in to your DT Brand\'s account.',
                                'user' => $user,
                                'already_registered' => true
                            ];
                        }

                        return [
                            'success' => false,
                            'already_registered' => true,
                            'message' => 'An account with this phone or email already exists. Please sign in with your password, or use Forgot Password.'
                        ];
                    }

                    // Do NOT allow unauthenticated passwordless guest/admin-stub takeover via /register.
                    return [
                        'success' => false,
                        'already_registered' => true,
                        'needs_verification' => true,
                        'message' => 'A guest or trade record already exists for this phone or email. Please verify ownership via Forgot Password or contact support to activate portal access.'
                    ];
                } else {
                    $nowTs = date('Y-m-d H:i:s');
                    $stmt = $pdo->prepare("
                        INSERT INTO customers (name, phone, email, password_hash, type, city, state, gstin, pan, status, created_at, last_login)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ");
                    $stmt->execute([$name, $phone, ($email !== '' ? $email : null), $passwordHash, $grantType, $city, $state, ($gstin !== '' ? $gstin : null), ($pan !== '' ? $pan : null), $grantStatus, $nowTs, $nowTs]);
                    $customerId = (int)$pdo->lastInsertId();
                }

                $user = [
                    'id' => $customerId,
                    'name' => $name,
                    'phone' => $phone,
                    'email' => $email,
                    'type' => $grantType,
                    'tier' => 'Standard',
                    'city' => $city,
                    'state' => $state,
                    'status' => $grantStatus
                ];

                if ($grantStatus !== 'active') {
                    return [
                        'success' => true,
                        'pending_approval' => true,
                        'status' => $grantStatus,
                        'user' => $user,
                        'message' => 'Your B2B partner application has been submitted for admin KYC approval. We will notify you once activated.'
                    ];
                }

                if (session_status() === PHP_SESSION_ACTIVE) {
                    try { @session_regenerate_id(true); } catch (\Throwable $ex) {}
                }
                $_SESSION['user'] = $user;
                $_SESSION['user_type'] = $grantType;

                return ['success' => true, 'message' => 'Registration successful! Welcome to DT Brand\'s.', 'user' => $user];
            } catch (\Throwable $e) {
                error_log('DT register failed: ' . $e->getMessage());
                if (strpos($e->getMessage(), 'Duplicate entry') !== false || strpos($e->getMessage(), 'UNIQUE constraint failed') !== false) {
                    return ['success' => false, 'already_registered' => true, 'message' => 'An account with this phone or email already exists. Please sign in instead.'];
                }
                return ['success' => false, 'message' => 'Your account could not be created right now. Please verify your details or message us on WhatsApp.'];
            }
        }

        // Section 49: Production must fail closed when database/auth services fail.
        // Do NOT create fake/synthetic active users as a production fallback.
        if (Database::isMockMode()) {
            $user = [
                'id' => 999,
                'name' => $name,
                'phone' => $phone,
                'email' => $email,
                'type' => $grantType,
                'tier' => 'Standard',
                'city' => $city,
                'state' => $state,
                'status' => $grantStatus
            ];
            if ($grantStatus !== 'active') {
                return ['success' => true, 'pending_approval' => true, 'status' => $grantStatus, 'user' => $user, 'message' => 'B2B partner registration queued for approval (mock mode).'];
            }
            session_regenerate_id(true);
            $_SESSION['user'] = $user;
            $_SESSION['user_type'] = $grantType;

            return ['success' => true, 'message' => 'Registration successful (mock mode)!', 'user' => $user];
        }

        return ['success' => false, 'message' => 'Registration is temporarily unavailable. Please try again shortly.'];
    }

    /**
     * Authenticate Customer or Partner Login
     */
    public static function login(string $identity, string $password): array
    {
        self::initSession();

        $identity = trim($identity);
        if (empty($identity) || empty($password)) {
            return ['success' => false, 'message' => 'Phone/email and password are required.'];
        }

        require_once __DIR__ . '/RateLimiter.php';
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $rateKey = $ip . ':' . strtolower($identity);
        $rateCheck = RateLimiter::check('login', $rateKey, 10, 5);
        if (!$rateCheck['allowed']) {
            return [
                'success' => false,
                'rate_limited' => true,
                'retry_after' => $rateCheck['retry_after'],
                'message' => "Too many failed login attempts. Please try again in {$rateCheck['retry_after']} minute(s)."
            ];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $cleanDigits = preg_replace('/[^\d]/', '', $identity);
                $last10 = strlen($cleanDigits) >= 10 ? substr($cleanDigits, -10) : '';

                if ($last10 !== '') {
                    $stmt = $pdo->prepare("
                        SELECT * FROM customers
                        WHERE (phone = ? OR phone = ? OR phone LIKE ? OR email = ?)
                        LIMIT 1
                    ");
                    $stmt->execute([$identity, $cleanDigits, '%' . $last10, $identity]);
                } else {
                    $stmt = $pdo->prepare("
                        SELECT * FROM customers
                        WHERE (phone = ? OR email = ?)
                        LIMIT 1
                    ");
                    $stmt->execute([$identity, $identity]);
                }
                $customer = $stmt->fetch(\PDO::FETCH_ASSOC);

                if ($customer) {
                    $hash = $customer['password_hash'] ?? '';
                    // Section 49: Prevent account enumeration by using uniform error message
                    if (empty($hash)) {
                        return ['success' => false, 'message' => 'Invalid phone/email or password. Please try again.'];
                    }
                    $passwordValid = password_verify($password, $hash);

                    if ($passwordValid) {
                        $custStatus = strtolower(trim((string)($customer['status'] ?? '')));
                        if ($custStatus !== 'active') {
                            return [
                                'success' => false,
                                'pending_approval' => ($custStatus === 'pending'),
                                'status' => $custStatus ?: 'pending',
                                'message' => $custStatus === 'pending'
                                    ? 'Your account is awaiting admin KYC approval. Please contact DT Brand\'s support on WhatsApp.'
                                    : 'Your account is currently ' . ($custStatus ?: 'inactive') . '. Please contact DT Brand\'s concierge on WhatsApp.'
                            ];
                        }
                        $user = [
                            'id' => (int)$customer['id'],
                            'name' => $customer['name'],
                            'phone' => $customer['phone'],
                            'email' => $customer['email'] ?? '',
                            'type' => $customer['type'] ?? 'retail',
                            'tier' => $customer['tier'] ?? 'Standard',
                            'city' => $customer['city'] ?? '',
                            'state' => $customer['state'] ?? '',
                            'gstin' => $customer['gstin'] ?? '',
                            'kyc_status' => $customer['kyc_status'] ?? 'unverified',
                            'credit_limit' => (float)($customer['credit_limit'] ?? 0),
                            'outstanding_balance' => (float)($customer['outstanding_balance'] ?? 0),
                            'status' => $customer['status'] ?? 'active'
                        ];

                        session_regenerate_id(true);
                        $_SESSION['user'] = $user;
                        $_SESSION['user_type'] = $user['type'];

                        RateLimiter::clear('login', $rateKey);

                        try {
                            $pdo->prepare("UPDATE customers SET last_login = CURRENT_TIMESTAMP WHERE id = ?")->execute([$user['id']]);
                        } catch (\Exception $ex) {
                        }

                        return ['success' => true, 'message' => 'Login successful! Welcome back, ' . htmlspecialchars($user['name']) . '.', 'user' => $user];
                    }
                }

                return ['success' => false, 'message' => 'Invalid phone/email or password. Please try again.'];
            } catch (\Exception $e) {
                error_log('DT login failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Sign-in is temporarily unavailable. Please try again shortly.'];
            }
        }

        // Database unreachable — customer accounts cannot be verified offline, so
        // do not fabricate a session. Fail closed rather than granting a privileged
        // demo account to anyone with a 6-character password.
        return ['success' => false, 'message' => 'Login is temporarily unavailable. Please try again shortly.'];
    }

    /**
     * Admin Staff Authentication
     */
    public static function adminLogin(string $email, string $password): array
    {
        self::initSession();

        $email = strtolower(trim($email));
        $password = trim($password);
        if (empty($email) || empty($password)) {
            return ['success' => false, 'message' => 'Email and password required.'];
        }

        require_once __DIR__ . '/RateLimiter.php';
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $adminRateKey = $ip . ':' . strtolower($email);
        $rateCheck = RateLimiter::check('admin_login', $adminRateKey, 10, 15);
        if (!$rateCheck['allowed']) {
            return [
                'success' => false,
                'rate_limited' => true,
                'retry_after' => $rateCheck['retry_after'],
                'message' => "Too many failed login attempts (10 max). Please try again in {$rateCheck['retry_after']} minute(s)."
            ];
        }

        // Optional first-run bootstrap ONLY from server environment when users table is empty.
        $bootstrapEmail = strtolower(trim((string)(getenv('ADMIN_EMAIL') ?: '')));
        $bootstrapPass  = (string)(getenv('ADMIN_PASSWORD') ?: '');
        $bootstrapName  = (string)(getenv('ADMIN_NAME') ?: 'DT Brand Admin');

        // 1. Authenticate against the real admin/staff `users` table (fail closed if DB unavailable)
        try {
            $pdo = Database::getConnection();
            if ($pdo === null || Database::isMockMode()) {
                return ['success' => false, 'message' => 'Authentication service temporarily unavailable. Please try again shortly.'];
            }

            self::ensureUsersTable($pdo);

            $isSqlite = ($pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite');
            $nowExpr = $isSqlite ? "datetime('now')" : 'NOW()';

            $userCount = (int)$pdo->query("SELECT COUNT(*) FROM `users`")->fetchColumn();
            if ($userCount === 0 && $bootstrapEmail !== '' && $bootstrapPass !== '' && $email === $bootstrapEmail && hash_equals($bootstrapPass, $password)) {
                $hash = password_hash($bootstrapPass, PASSWORD_BCRYPT);
                $ins = $pdo->prepare("INSERT INTO `users` (`name`, `email`, `password_hash`, `role`, `status`, `created_at`) VALUES (?, ?, ?, 'super_admin', 'active', {$nowExpr})");
                $ins->execute([$bootstrapName, $bootstrapEmail, $hash]);
                $masterId = (int)$pdo->lastInsertId();
                return self::startAdminSession($pdo, $masterId, $bootstrapName, $bootstrapEmail, 'super_admin');
            }

            $cleanPhone = preg_replace('/[^\d]/', '', $email);
            $last10Phone = strlen($cleanPhone) >= 10 ? substr($cleanPhone, -10) : $cleanPhone;

            if ($last10Phone !== '') {
                $stmt = $pdo->prepare("SELECT * FROM `users` WHERE `email` = ? OR `phone` = ? OR `phone` LIKE ? LIMIT 1");
                $stmt->execute([$email, $email, '%' . $last10Phone]);
            } else {
                $stmt = $pdo->prepare("SELECT * FROM `users` WHERE `email` = ? LIMIT 1");
                $stmt->execute([$email]);
            }
            $row = $stmt->fetch(\PDO::FETCH_ASSOC);

            if ($row) {
                if (($row['status'] ?? 'active') !== 'active') {
                    return ['success' => false, 'message' => 'This administrator account has been deactivated. Ask a super admin to reactivate it.'];
                }
                if (!empty($row['password_hash']) && password_verify($password, $row['password_hash'])) {
                    return self::startAdminSession($pdo, (int)$row['id'], $row['name'] ?? 'Administrator', $row['email'], $row['role'] ?? 'admin');
                }
            }

            return ['success' => false, 'message' => 'Invalid administrative credentials.'];
        } catch (\Throwable $e) {
            error_log('DT admin login failed: ' . $e->getMessage());
            return ['success' => false, 'message' => 'Authentication service error. Please try again.'];
        }
    }

    /**
     * Open an admin session for a verified `users` row and report it.
     */
    private static function startAdminSession(\PDO $pdo, int $id, string $name, string $email, string $role): array
    {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        RateLimiter::clear('admin_login', $ip . ':' . strtolower($email));

        $admin = [
            'id' => $id,
            'name' => $name !== '' ? $name : 'Administrator',
            'email' => $email,
            'role' => $role !== '' ? $role : 'admin'
        ];
        session_regenerate_id(true);
        // A staff session is usable only after its ledger entry is persisted.
        try {
            $roleCheck = $pdo->prepare('SELECT 1 FROM admin_roles WHERE slug = ? LIMIT 1');
            $roleCheck->execute([$role]);
            if (!$roleCheck->fetchColumn()) {
                throw new \RuntimeException('Unrecognized staff role.');
            }
            $session = $pdo->prepare(
                "INSERT INTO admin_sessions
                 (session_id, user_id, user_name, role, ip_address, user_agent, device_type, status, last_activity, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'unknown', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            );
            $session->execute([session_id(), $id, $admin['name'], $role, $ip, substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 1000)]);
        } catch (\Throwable $e) {
            error_log('Admin session creation failed: ' . $e->getMessage());
            return ['success' => false, 'message' => 'Administrator session service is unavailable.'];
        }
        $_SESSION['admin_logged_in'] = true;
        $_SESSION['admin_user'] = $admin;
        $_SESSION['admin_role'] = $admin['role'];
        $_SESSION['admin_auth_at'] = time();
        try {
            $nowExpr = ($pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite') ? "datetime('now')" : 'NOW()';
            $up = $pdo->prepare("UPDATE `users` SET `last_login` = {$nowExpr} WHERE `id` = ?");
            $up->execute([$id]);
        } catch (\Throwable $e) {
            // Stamping the login time is not worth failing a valid sign-in over.
            error_log('DT admin last_login stamp failed: ' . $e->getMessage());
        }
        return ['success' => true, 'message' => 'Admin authentication successful', 'admin' => $admin];
    }

    /**
     * Make sure the admin/staff `users` table exists before the master credential
     * is checked against it.
     *
     * A database created from the older database/schema.sql has no `users` table at
     * all - that file defines only categories, products, customers, orders,
     * order_items and reviews. Every admin sign-in then threw "Table 'users' doesn't
     * exist", the exception was swallowed, and the login screen said "Invalid
     * administrative credentials", which sent the owner looking for a wrong password
     * that was never wrong. The definition below matches the master schema exactly,
     * and IF NOT EXISTS makes this a no-op on a database that already has it.
     */
    private static function ensureUsersTable(\PDO $pdo): void
    {
        try {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS `users` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `name` VARCHAR(150) NOT NULL,
                    `email` VARCHAR(150) NOT NULL UNIQUE,
                    `phone` VARCHAR(20) DEFAULT NULL,
                    `password_hash` VARCHAR(255) NOT NULL,
                    `role` ENUM('super_admin', 'admin', 'manager', 'staff') DEFAULT 'admin',
                    `status` ENUM('active', 'inactive') DEFAULT 'active',
                    `last_login` TIMESTAMP NULL DEFAULT NULL,
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");
        } catch (\Throwable $e) {
            // If this fails the sign-in attempt below fails too and is logged there.
            error_log('DT ensureUsersTable failed: ' . $e->getMessage());
        }
    }

    /**
     * Logout active customer/partner session
     */
    public static function logout(): void
    {
        self::initSession();
        unset($_SESSION['user']);
        unset($_SESSION['user_type']);
    }

    /**
     * Logout active admin session
     */
    public static function adminLogout(): void
    {
        self::initSession();
        $pdo = Database::getConnection();
        if ($pdo !== null && session_id() !== '') {
            try {
                $stmt = $pdo->prepare("UPDATE admin_sessions SET status = 'revoked' WHERE session_id = ?");
                $stmt->execute([session_id()]);
            } catch (\Throwable $e) {
                error_log('Admin session revocation failed: ' . $e->getMessage());
            }
        }
        unset($_SESSION['admin_logged_in']);
        unset($_SESSION['admin_user']);
        unset($_SESSION['admin_role'], $_SESSION['admin_auth_at']);
    }

    /**
     * Get Current Logged In Customer / Partner
     */
    public static function getCurrentUser(): ?array
    {
        self::initSession();
        return $_SESSION['user'] ?? null;
    }

    /**
     * Resolve authoritative logged-in user and canonical storefront role from DB when online.
     * Purges stale/suspended/pending customer sessions so suspended or downgraded users cannot
     * retain stale role prices or B2B access across server-rendered storefront pages or APIs.
     *
     * @return array{user: ?array, role: string, raw_role: string, is_admin: bool}
     */
    public static function resolveVerifiedUserRole(): array
    {
        self::initSession();
        $isAdmin = self::isAdminLoggedIn();
        if ($isAdmin) {
            return [
                'user' => $_SESSION['user'] ?? null,
                'role' => 'admin',
                'raw_role' => 'admin',
                'is_admin' => true,
            ];
        }

        $currentUser = $_SESSION['user'] ?? null;
        if (!is_array($currentUser) || empty($currentUser['id'])) {
            return [
                'user' => null,
                'role' => 'guest',
                'raw_role' => 'guest',
                'is_admin' => false,
            ];
        }

        $uid = (int)$currentUser['id'];
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            return ['user' => null, 'role' => 'guest', 'raw_role' => 'guest', 'is_admin' => false];
        }
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $stmt = $pdo->prepare("SELECT id, name, phone, email, type, status, city, state, gstin FROM customers WHERE id = ? LIMIT 1");
                $stmt->execute([$uid]);
                $row = $stmt->fetch(\PDO::FETCH_ASSOC);
                if (!$row || strtolower(trim((string)($row['status'] ?? ''))) !== 'active') {
                    unset($_SESSION['user'], $_SESSION['user_type']);
                    return [
                        'user' => null,
                        'role' => 'guest',
                        'raw_role' => 'guest',
                        'is_admin' => false,
                    ];
                }
                $rawType = strtolower(trim((string)($row['type'] ?? 'customer')));
                $_SESSION['user'] = array_merge($currentUser, [
                    'id' => (int)$row['id'],
                    'name' => (string)($row['name'] ?? ($currentUser['name'] ?? '')),
                    'phone' => (string)($row['phone'] ?? ($currentUser['phone'] ?? '')),
                    'email' => (string)($row['email'] ?? ($currentUser['email'] ?? '')),
                    'type' => $rawType,
                    'status' => 'active',
                ]);
                $_SESSION['user_type'] = $rawType;
                $currentUser = $_SESSION['user'];
            } catch (\Throwable $e) {
                unset($_SESSION['user'], $_SESSION['user_type']);
                return [
                    'user' => null,
                    'role' => 'guest',
                    'raw_role' => 'guest',
                    'is_admin' => false,
                ];
            }
        }

        $rawRole = strtolower(trim((string)($currentUser['type'] ?? ($currentUser['role'] ?? 'customer'))));
        $canonicalRole = $rawRole;
        if ($canonicalRole === 'wholesaler') {
            $canonicalRole = 'wholesale';
        }
        if ($canonicalRole === '' || $canonicalRole === 'retail') {
            $canonicalRole = 'customer';
        }
        if (!in_array($canonicalRole, ['wholesale', 'retailer', 'reseller', 'customer'], true)) {
            $canonicalRole = 'customer';
        }

        return [
            'user' => $currentUser,
            'role' => $canonicalRole,
            'raw_role' => $rawRole !== '' ? $rawRole : $canonicalRole,
            'is_admin' => false,
        ];
    }

    /**
     * Check if customer is authenticated
     */
    public static function isLoggedIn(): bool
    {
        self::initSession();
        return isset($_SESSION['user']) && !empty($_SESSION['user']['id']);
    }

    /**
     * Check if admin is authenticated
     */
    public static function isAdminLoggedIn(): bool
    {
        self::initSession();
        require_once __DIR__ . '/AdminIdentity.php';
        return AdminIdentity::current() !== null;
    }

    /**
     * Update customer profile
     */
    public static function updateProfile(int $customerId, array $data): array
    {
        if ($customerId <= 0) {
            return ['success' => false, 'message' => 'Invalid customer account ID.'];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $name  = trim((string)($data['name'] ?? ($data['company_name'] ?? ($data['business_name'] ?? ''))));
                $email = trim((string)($data['email'] ?? ''));
                $city  = trim((string)($data['city'] ?? ''));
                $state = trim((string)($data['state'] ?? ''));
                $gstin = strtoupper(trim((string)($data['gstin'] ?? ($data['gst_number'] ?? ''))));
                $pan   = strtoupper(trim((string)($data['pan'] ?? '')));

                $phoneClean = '';
                if (!empty($data['phone'])) {
                    $digits = preg_replace('/\D+/', '', (string)$data['phone']);
                    if (strlen($digits) >= 10) {
                        $phoneClean = '+91 ' . substr($digits, -10);
                    }
                }

                $fields = [];
                $params = [];

                if ((isset($data['name']) || isset($data['company_name']) || isset($data['business_name'])) && $name !== '') {
                    $fields[] = "`name` = ?";
                    $params[] = $name;
                }
                if (isset($data['phone']) && $phoneClean !== '') {
                    $fields[] = "`phone` = ?";
                    $params[] = $phoneClean;
                }
                if (isset($data['email']) && $email !== '') {
                    $fields[] = "`email` = ?";
                    $params[] = $email;
                }
                if (isset($data['city']) && $city !== '') {
                    $fields[] = "`city` = ?";
                    $params[] = $city;
                }
                if (isset($data['state']) && $state !== '') {
                    $fields[] = "`state` = ?";
                    $params[] = $state;
                }
                if (isset($data['gstin']) || isset($data['gst_number'])) {
                    $fields[] = "`gstin` = ?";
                    $params[] = ($gstin !== '' ? $gstin : null);
                }
                if (isset($data['pan'])) {
                    $fields[] = "`pan` = ?";
                    $params[] = ($pan !== '' ? $pan : null);
                }

                if (!empty($fields)) {
                    $sql = "UPDATE `customers` SET " . implode(', ', $fields) . " WHERE `id` = ?";
                    $params[] = $customerId;
                    $stmt = $pdo->prepare($sql);
                    $stmt->execute($params);
                }

                if (isset($_SESSION['user']) && (int)($_SESSION['user']['id'] ?? 0) === $customerId) {
                    if ((isset($data['name']) || isset($data['company_name']) || isset($data['business_name'])) && $name !== '') {
                        $_SESSION['user']['name'] = $name;
                    }
                    if (isset($data['phone']) && $phoneClean !== '') {
                        $_SESSION['user']['phone'] = $phoneClean;
                    }
                    if (isset($data['email']) && $email !== '') {
                        $_SESSION['user']['email'] = $email;
                    }
                    if (isset($data['city']) && $city !== '') {
                        $_SESSION['user']['city'] = $city;
                    }
                    if (isset($data['state']) && $state !== '') {
                        $_SESSION['user']['state'] = $state;
                    }
                    if (isset($data['gstin']) || isset($data['gst_number'])) {
                        $_SESSION['user']['gstin'] = $gstin;
                    }
                    if (isset($data['pan'])) {
                        $_SESSION['user']['pan'] = $pan;
                    }
                }

                return ['success' => true, 'message' => 'Profile updated successfully in live database.'];
            } catch (\Exception $e) {
                error_log('DT profile update failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Your profile could not be saved: ' . $e->getMessage()];
            }
        }

        return ['success' => false, 'message' => 'Your profile could not be saved right now because the account database is unavailable. Please try again shortly.'];
    }

    /**
     * Ensure addresses table exists on any MySQL/MariaDB or SQLite database
     */
    public static function ensureAddressTable(\PDO $pdo): void
    {
        static $ensured = false;
        if ($ensured) return;
        try {
            $isSqlite = $pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite';
            if ($isSqlite) {
                $pdo->exec("CREATE TABLE IF NOT EXISTS `addresses` (
                    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
                    `customer_id` INT NOT NULL,
                    `recipient_name` VARCHAR(191) NULL,
                    `phone` VARCHAR(32) NULL,
                    `address_line1` VARCHAR(255) NOT NULL,
                    `address_line2` VARCHAR(255) NULL,
                    `city` VARCHAR(100) NOT NULL,
                    `state` VARCHAR(100) NOT NULL,
                    `pincode` VARCHAR(20) NOT NULL,
                    `address_type` VARCHAR(32) NOT NULL DEFAULT 'work',
                    `is_default` TINYINT(1) NOT NULL DEFAULT 0,
                    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP
                )");
            } else {
                $pdo->exec("CREATE TABLE IF NOT EXISTS `addresses` (
                    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                    `customer_id` INT NOT NULL,
                    `recipient_name` VARCHAR(191) NULL,
                    `phone` VARCHAR(32) NULL,
                    `address_line1` VARCHAR(255) NOT NULL,
                    `address_line2` VARCHAR(255) NULL,
                    `city` VARCHAR(100) NOT NULL,
                    `state` VARCHAR(100) NOT NULL,
                    `pincode` VARCHAR(20) NOT NULL,
                    `address_type` VARCHAR(32) NOT NULL DEFAULT 'work',
                    `is_default` TINYINT(1) NOT NULL DEFAULT 0,
                    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_addresses_cust` (`customer_id`),
                    INDEX `idx_addresses_default` (`customer_id`, `is_default`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

                // Ensure legacy ENUM('home','work','warehouse') is upgraded to VARCHAR(32) so 'billing'/'shipping' are never dropped
                try {
                    $pdo->exec("ALTER TABLE `addresses` MODIFY `address_type` VARCHAR(32) NOT NULL DEFAULT 'work'");
                } catch (\Throwable $ignored) {}
            }
            $ensured = true;
        } catch (\Throwable $e) {
            error_log('Failed to ensure addresses table: ' . $e->getMessage());
        }
    }

    /**
     * Save Customer Address (Billing & Dispatch) in addresses table
     */
    public static function saveAddress(int $customerId, array $data): array
    {
        if ($customerId <= 0) {
            return ['success' => false, 'message' => 'Invalid customer ID.'];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                self::ensureAddressTable($pdo);

                $recipientName = trim((string)($data['recipient_name'] ?? ($data['company_name'] ?? ($data['name'] ?? ''))));
                $phone = trim((string)($data['phone'] ?? ''));
                $addr1 = trim((string)($data['address_line1'] ?? ($data['address'] ?? '')));
                $addr2 = trim((string)($data['address_line2'] ?? ''));
                $city  = trim((string)($data['city'] ?? 'Surat'));
                $state = trim((string)($data['state'] ?? 'Gujarat'));
                $pincode = trim((string)($data['pincode'] ?? '395002'));
                $gstin = strtoupper(trim((string)($data['gstin'] ?? ($data['gst_number'] ?? ''))));

                $rawType = strtolower(trim((string)($data['address_type'] ?? '')));
                $isBilling = !empty($data['is_billing']) || $rawType === 'billing';

                if ($isBilling) {
                    $type = 'billing';
                } elseif (in_array($rawType, ['warehouse', 'shipping', 'work', 'home'], true)) {
                    $type = $rawType;
                } else {
                    $type = 'shipping';
                }

                $explicitDefault = isset($data['is_default']) ? ((int)!empty($data['is_default'])) : null;

                // 1. Resolve targeted address row if specific ID provided
                $targetId = (int)($data['id'] ?? ($data['address_id'] ?? 0));
                $existing = null;

                if ($targetId > 0) {
                    $checkStmt = $pdo->prepare("SELECT * FROM addresses WHERE id = ? AND customer_id = ? LIMIT 1");
                    $checkStmt->execute([$targetId, $customerId]);
                    $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                }

                // 2. If no specific ID, find existing row by type (unless explicitly adding new)
                $isAddNew = !empty($data['is_new']) || !empty($data['add_new']) || (array_key_exists('id', $data) && (int)$data['id'] === 0);
                if (!$existing && !$isAddNew) {
                    if ($type === 'billing') {
                        $checkStmt = $pdo->prepare("
                            SELECT * FROM addresses
                            WHERE customer_id = ? AND (address_type = 'billing' OR address_type = 'work' OR address_type = '' OR address_type IS NULL)
                            ORDER BY (address_type = 'billing') DESC, is_default DESC, id ASC
                            LIMIT 1
                        ");
                        $checkStmt->execute([$customerId]);
                        $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                    } elseif ($type === 'warehouse') {
                        $checkStmt = $pdo->prepare("SELECT * FROM addresses WHERE customer_id = ? AND address_type = 'warehouse' LIMIT 1");
                        $checkStmt->execute([$customerId]);
                        $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                    } else {
                        $checkStmt = $pdo->prepare("SELECT * FROM addresses WHERE customer_id = ? AND address_type = ? ORDER BY is_default DESC, id ASC LIMIT 1");
                        $checkStmt->execute([$customerId, $type]);
                        $existing = $checkStmt->fetch(\PDO::FETCH_ASSOC);
                    }
                }

                if (empty($addr1)) {
                    if ($existing && !empty($existing['address_line1'])) {
                        $addr1 = $existing['address_line1'];
                        if (empty($city))    $city = $existing['city'] ?: 'Surat';
                        if (empty($state))   $state = $existing['state'] ?: 'Gujarat';
                        if (empty($pincode)) $pincode = $existing['pincode'] ?: '395002';
                    } else {
                        $addr1 = 'Commercial Market Address';
                    }
                }

                $isDefault = $explicitDefault !== null ? $explicitDefault : ($type === 'billing' ? 1 : ($existing ? (int)$existing['is_default'] : 0));

                // If setting this address as default shipping, reset other non-billing addresses
                if ($isDefault === 1 && $type !== 'billing') {
                    $resetStmt = $pdo->prepare("UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'");
                    $resetStmt->execute([$customerId]);
                }

                if ($existing && !empty($existing['id'])) {
                    $upStmt = $pdo->prepare("
                        UPDATE addresses
                        SET recipient_name = ?,
                            phone = ?,
                            address_line1 = ?,
                            address_line2 = ?,
                            city = ?,
                            state = ?,
                            pincode = ?,
                            address_type = ?,
                            is_default = ?
                        WHERE id = ?
                    ");
                    $upStmt->execute([
                        $recipientName,
                        $phone,
                        $addr1,
                        $addr2,
                        $city,
                        $state,
                        $pincode,
                        $type,
                        $isDefault,
                        $existing['id']
                    ]);
                    $addressId = (int)$existing['id'];
                } else {
                    $insStmt = $pdo->prepare("
                        INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ");
                    $insStmt->execute([
                        $customerId,
                        $recipientName,
                        $phone,
                        $addr1,
                        $addr2,
                        $city,
                        $state,
                        $pincode,
                        $type,
                        $isDefault
                    ]);
                    $addressId = (int)$pdo->lastInsertId();
                }

                // Ensure only 1 address is marked as billing for this customer
                if ($type === 'billing' && $addressId > 0) {
                    $cleanupBillingStmt = $pdo->prepare("UPDATE addresses SET address_type = 'shipping' WHERE customer_id = ? AND id != ? AND address_type = 'billing'");
                    $cleanupBillingStmt->execute([$customerId, $addressId]);
                }

                // 3. Synchronize with `customers` table when updating billing address
                $custUpdates = [];
                $custParams = [];
                if ($type === 'billing') {
                    if ($recipientName !== '') {
                        $custUpdates[] = "`name` = ?";
                        $custParams[] = $recipientName;
                    }
                    if ($gstin !== '') {
                        $custUpdates[] = "`gstin` = ?";
                        $custParams[] = $gstin;
                    }
                    if ($phone !== '') {
                        // Check if phone already in use by another customer
                        $phCheck = $pdo->prepare("SELECT id FROM customers WHERE phone = ? AND id != ? LIMIT 1");
                        $phCheck->execute([$phone, $customerId]);
                        if (!$phCheck->fetch()) {
                            $custUpdates[] = "`phone` = ?";
                            $custParams[] = $phone;
                        }
                    }
                    if ($city !== '') {
                        $custUpdates[] = "`city` = ?";
                        $custParams[] = $city;
                    }
                    if ($state !== '') {
                        $custUpdates[] = "`state` = ?";
                        $custParams[] = $state;
                    }
                }

                if (!empty($custUpdates)) {
                    $custParams[] = $customerId;
                    $custStmt = $pdo->prepare("UPDATE `customers` SET " . implode(', ', $custUpdates) . " WHERE `id` = ?");
                    $custStmt->execute($custParams);
                }

                // 4. Save custom shipping/warehouse address if separate payload provided
                if (!empty($data['custom_shipping']) && is_array($data['custom_shipping'])) {
                    $cShip = $data['custom_shipping'];
                    $wName = trim((string)($cShip['warehouse_name'] ?? 'Primary Godown Hub'));
                    $rPhone = trim((string)($cShip['receiver_phone'] ?? $phone));
                    $sAddr = trim((string)($cShip['address'] ?? ''));
                    $sCity = trim((string)($cShip['city'] ?? $city));
                    $sState = trim((string)($cShip['state'] ?? $state));
                    $sPin = trim((string)($cShip['pincode'] ?? $pincode));
                    $sTrans = trim((string)($cShip['transporter'] ?? ''));

                    if (!empty($sAddr)) {
                        $wCheck = $pdo->prepare("SELECT id FROM addresses WHERE customer_id = ? AND address_type = 'warehouse' LIMIT 1");
                        $wCheck->execute([$customerId]);
                        $wExist = $wCheck->fetch(\PDO::FETCH_ASSOC);

                        if ($wExist && !empty($wExist['id'])) {
                            $wUp = $pdo->prepare("UPDATE addresses SET recipient_name = ?, phone = ?, address_line1 = ?, address_line2 = ?, city = ?, state = ?, pincode = ? WHERE id = ?");
                            $wUp->execute([$wName, $rPhone, $sAddr, $sTrans, $sCity, $sState, $sPin, $wExist['id']]);
                        } else {
                            $wIns = $pdo->prepare("INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'warehouse', 0)");
                            $wIns->execute([$customerId, $wName, $rPhone, $sAddr, $sTrans, $sCity, $sState, $sPin]);
                        }
                    }
                }

                // 5. Update active session if belongs to this customer
                if (isset($_SESSION['user']) && (int)($_SESSION['user']['id'] ?? 0) === $customerId) {
                    if ($recipientName !== '') {
                        $_SESSION['user']['name'] = $recipientName;
                        $_SESSION['user']['company_name'] = $recipientName;
                    }
                    if ($gstin !== '') {
                        $_SESSION['user']['gstin'] = $gstin;
                    }
                    $_SESSION['user']['address'] = $addr1;
                    $_SESSION['user']['city'] = $city;
                    $_SESSION['user']['state'] = $state;
                    $_SESSION['user']['pincode'] = $pincode;
                }

                return [
                    'success' => true,
                    'message' => 'Registered address updated successfully in live database.',
                    'address_id' => $addressId,
                    'address' => [
                        'id' => $addressId,
                        'recipient_name' => $recipientName,
                        'phone' => $phone,
                        'address_line1' => $addr1,
                        'address_line2' => $addr2,
                        'city' => $city,
                        'state' => $state,
                        'pincode' => $pincode,
                        'address_type' => $type,
                        'is_default' => $isDefault,
                        'gstin' => $gstin
                    ]
                ];
            } catch (\Exception $e) {
                error_log('DT save address failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Failed to save address: ' . $e->getMessage()];
            }
        }
        return ['success' => false, 'message' => 'Database connection unavailable.'];
    }

    /**
     * Get Customer Addresses from addresses table
     */
    public static function getCustomerAddresses(int $customerId): array
    {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode() || $customerId <= 0) {
            return [];
        }

        try {
            self::ensureAddressTable($pdo);
            $stmt = $pdo->prepare("
                SELECT * FROM addresses
                WHERE customer_id = ?
                ORDER BY (address_type = 'billing') DESC, is_default DESC, id ASC
            ");
            $stmt->execute([$customerId]);
            $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];

            // If customer has no addresses in `addresses` table, seed default billing address from `customers` table
            if (empty($rows)) {
                $cStmt = $pdo->prepare("SELECT * FROM customers WHERE id = ? LIMIT 1");
                $cStmt->execute([$customerId]);
                $cRow = $cStmt->fetch(\PDO::FETCH_ASSOC);

                if ($cRow) {
                    $ins = $pdo->prepare("
                        INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default)
                        VALUES (?, ?, ?, ?, '', ?, ?, ?, 'billing', 1)
                    ");
                    $comp = !empty($cRow['name']) ? $cRow['name'] : 'Registered Business';
                    $ph = !empty($cRow['phone']) ? $cRow['phone'] : '';
                    $cty = !empty($cRow['city']) ? $cRow['city'] : 'Surat';
                    $st = !empty($cRow['state']) ? $cRow['state'] : 'Gujarat';
                    $ins->execute([
                        $customerId,
                        $comp,
                        $ph,
                        'Commercial Market Address',
                        $cty,
                        $st,
                        '395002'
                    ]);
                    $newId = (int)$pdo->lastInsertId();
                    $rows = [[
                        'id' => $newId,
                        'customer_id' => $customerId,
                        'recipient_name' => $comp,
                        'phone' => $ph,
                        'address_line1' => 'Commercial Market Address',
                        'address_line2' => '',
                        'city' => $cty,
                        'state' => $st,
                        'pincode' => '395002',
                        'address_type' => 'billing',
                        'is_default' => 1
                    ]];
                }
            }

            return $rows;
        } catch (\Exception $e) {
            error_log('DT get addresses failed: ' . $e->getMessage());
            return [];
        }
    }

    /**
     * Change Password
     */
    public static function changePassword(int $customerId, string $currentPassword, string $newPassword): array
    {
        if (strlen($newPassword) < 6) {
            return ['success' => false, 'message' => 'New password must be at least 6 characters.'];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $stmt = $pdo->prepare("SELECT password_hash FROM customers WHERE id = ?");
                $stmt->execute([$customerId]);
                $row = $stmt->fetch(\PDO::FETCH_ASSOC);

                if ($row && !empty($row['password_hash'])) {
                    if (!password_verify($currentPassword, $row['password_hash'])) {
                        return ['success' => false, 'message' => 'Current password does not match.'];
                    }
                }

                $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
                $upStmt = $pdo->prepare("UPDATE customers SET password_hash = ? WHERE id = ?");
                $upStmt->execute([$newHash, $customerId]);

                return ['success' => true, 'message' => 'Password updated successfully!'];
            } catch (\Exception $e) {
                error_log('DT change password failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Your password could not be changed right now. Please try again shortly.'];
            }
        }

        return ['success' => false, 'message' => 'Your password could not be changed right now because the account database is unavailable. Please try again shortly.'];
    }

    /**
     * Request Password Reset Token
     */
    public static function requestPasswordReset(string $identity): array
    {
        $identity = trim($identity);
        if (empty($identity)) {
            return ['success' => false, 'message' => 'Phone or email is required.'];
        }

        require_once __DIR__ . '/RateLimiter.php';
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $rateCheck = RateLimiter::check('forgot_password', $ip . ':' . strtolower($identity), 5, 15);
        if (!$rateCheck['allowed']) {
            return [
                'success' => false,
                'rate_limited' => true,
                'retry_after' => $rateCheck['retry_after'],
                'message' => "Too many password reset requests. Please try again in {$rateCheck['retry_after']} minute(s)."
            ];
        }

        $digits = preg_replace('/[^\d]/', '', $identity);
        $last10 = strlen($digits) >= 10 ? substr($digits, -10) : $digits;
        // High-entropy token hashed with SHA-256 before persistence
        $rawCode = bin2hex(random_bytes(16));
        $tokenHash = hash('sha256', $rawCode);
        $expiresAt = date('Y-m-d H:i:s', time() + 900);
        $pdo = Database::getConnection();

        if ($pdo !== null && !Database::isMockMode()) {
            try {
                if ($last10 !== '' && strpos($identity, '@') === false) {
                    $stmt = $pdo->prepare("
                        UPDATE customers
                        SET reset_token = ?, reset_expires = ?
                        WHERE phone = ? OR phone LIKE ?
                    ");
                    $stmt->execute([$tokenHash, $expiresAt, $identity, '%' . $last10]);
                } else {
                    $stmt = $pdo->prepare("
                        UPDATE customers
                        SET reset_token = ?, reset_expires = ?
                        WHERE phone = ? OR LOWER(email) = LOWER(?)
                    ");
                    $stmt->execute([$tokenHash, $expiresAt, $identity, $identity]);
                }

                // Never return raw token in JSON response.
                return [
                    'success' => true,
                    'message' => 'If an account matches those details, password reset instructions have been sent.'
                ];
            } catch (\Throwable $e) {
                error_log('DT password reset failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Password reset is temporarily unavailable. Please try again shortly, or message us on WhatsApp and we will help you sign in.'];
            }
        }

        if (Database::isMockMode()) {
            return [
                'success' => true,
                'message' => 'If an account matches those details, password reset instructions have been sent.'
            ];
        }

        return [
            'success' => false,
            'message' => 'Password reset is temporarily unavailable. Please try again shortly.'
        ];
    }

    /**
     * Reset Password using Token or Verification Code (Identity-Bound & Single-Use)
     */
    public static function resetPassword(string $token, string $newPassword, string $identity = ''): array
    {
        self::initSession();
        $token = trim($token);
        $identity = trim($identity);
        if (empty($identity)) {
            return ['success' => false, 'message' => 'Registered phone number or email is required.'];
        }
        if (empty($token)) {
            return ['success' => false, 'message' => 'Invalid reset code or token.'];
        }

        if (strlen($newPassword) < 6) {
            return ['success' => false, 'message' => 'New password must be at least 6 characters.'];
        }

        require_once __DIR__ . '/RateLimiter.php';
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $rateKey = $ip . ':' . strtolower($identity);
        $rateCheck = RateLimiter::check('reset_password', $rateKey, 5, 15);
        if (!$rateCheck['allowed']) {
            return [
                'success' => false,
                'rate_limited' => true,
                'retry_after' => $rateCheck['retry_after'],
                'message' => "Too many reset verification attempts. Please try again in {$rateCheck['retry_after']} minute(s)."
            ];
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $tokenHash = hash('sha256', $token);
                $nowTs = date('Y-m-d H:i:s');
                $digits = preg_replace('/[^\d]/', '', $identity);
                $last10 = strlen($digits) >= 10 ? substr($digits, -10) : $digits;
                if ($last10 !== '' && strpos($identity, '@') === false) {
                    $stmt = $pdo->prepare("
                        SELECT id, reset_token FROM customers
                        WHERE (phone = ? OR phone LIKE ?) AND reset_token = ? AND reset_expires > ?
                        LIMIT 1
                    ");
                    $stmt->execute([$identity, '%' . $last10, $tokenHash, $nowTs]);
                } else {
                    $stmt = $pdo->prepare("
                        SELECT id, reset_token FROM customers
                        WHERE (phone = ? OR LOWER(email) = LOWER(?)) AND reset_token = ? AND reset_expires > ?
                        LIMIT 1
                    ");
                    $stmt->execute([$identity, $identity, $tokenHash, $nowTs]);
                }
                $user = $stmt->fetch(\PDO::FETCH_ASSOC);

                if (!$user || !hash_equals((string)$user['reset_token'], $tokenHash)) {
                    return ['success' => false, 'message' => 'Invalid or expired reset token. Please request a new one.'];
                }

                $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
                $upd = $pdo->prepare("
                    UPDATE customers
                    SET password_hash = ?, reset_token = NULL, reset_expires = NULL
                    WHERE id = ? AND reset_token = ?
                ");
                $upd->execute([$newHash, (int)$user['id'], $tokenHash]);

                if ($upd->rowCount() < 1) {
                    return ['success' => false, 'message' => 'Reset token was already used or expired. Please request a new one.'];
                }

                RateLimiter::clear('reset_password', $rateKey);
                unset($_SESSION['user'], $_SESSION['user_type']);
                if (session_status() === PHP_SESSION_ACTIVE) {
                    try { @session_regenerate_id(true); } catch (\Throwable $ex) {}
                }

                return ['success' => true, 'message' => 'Password has been reset successfully. You can now sign in with your new password.'];
            } catch (\Throwable $e) {
                error_log('DT password reset completion failed: ' . $e->getMessage());
                return ['success' => false, 'message' => 'Password reset failed. Please try again shortly.'];
            }
        }

        return ['success' => false, 'message' => 'Password reset is temporarily unavailable. Please try again shortly.'];
    }

    /**
     * Generate CSRF Token
     */
    public static function generateCsrfToken(): string
    {
        self::initSession();
        if (empty($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['csrf_token'];
    }

    /**
     * Validate CSRF Token
     */
    public static function validateCsrfToken(?string $token): bool
    {
        self::initSession();
        if (empty($token) || empty($_SESSION['csrf_token'])) {
            return false;
        }
        return hash_equals($_SESSION['csrf_token'], $token);
    }

    /**
     * IDOR Access Control: Check if user has permission to view an order
     */
    public static function canAccessOrder(int $orderId, ?int $userId, string $userRole = 'customer'): bool
    {
        if (in_array($userRole, ['super_admin', 'admin', 'order_manager'])) {
            return true;
        }
        if (empty($userId)) {
            return false;
        }

        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $stmt = $pdo->prepare("SELECT customer_id FROM orders WHERE id = ? LIMIT 1");
                $stmt->execute([$orderId]);
                $row = $stmt->fetch(\PDO::FETCH_ASSOC);
                return $row && (int)$row['customer_id'] === $userId;
            } catch (\Exception $e) {
                return false;
            }
        }
        if (Database::isMockMode()) {
            return true;
        }
        return false;
    }
}


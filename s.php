<?php
/**
 * s.php — Private User Personal Link Resolver & PIN Gate (PHP/MySQL Parity)
 */
require_once __DIR__ . '/src/Database.php';
require_once __DIR__ . '/src/Auth.php';
require_once __DIR__ . '/api/_b2b_helpers.php';

use DTBrand\Auth;
use DTBrand\Database;

Auth::initSession();
$code = trim((string)($_GET['code'] ?? ''));
if ($code === '') {
    header('Location: /shop.php');
    exit;
}

header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

$pdo = Database::getConnection();
$row = null;
if ($pdo !== null && !Database::isMockMode()) {
    dt_b2b_ensure_extra_tables($pdo);
    $stmt = $pdo->prepare("SELECT * FROM `personal_links` WHERE code = ? LIMIT 1");
    $stmt->execute([$code]);
    $row = $stmt->fetch(\PDO::FETCH_ASSOC) ?: null;
}

if (!$row || ($row['status'] ?? '') !== 'active') {
    http_response_code(404);
    ?><!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="robots" content="noindex,nofollow"><title>Private Link — DT Brand's</title><link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'"></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#FAF5E8;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;"><div style="max-width:420px;width:100%;background:#FFF;border:1.5px solid #E5DEC9;border-radius:16px;padding:28px;text-align:center;"><h1 style="font-size:1.2rem;margin:0 0 8px;">Private Link Unavailable</h1><p style="font-size:0.86rem;color:#64748B;margin:0 0 18px;">This personal invite or boutique link has been paused or rotated by its owner.</p><a href="/shop.php" style="display:inline-flex;align-items:center;justify-content:center;height:42px;padding:0 20px;background:linear-gradient(135deg,#B8860B 0%,#D4AF37 50%,#E6CA65 100%);border:1px solid #8A681F;color:#111827;font-weight:800;border-radius:10px;text-decoration:none;">Explore Storefront</a></div></body></html><?php
    exit;
}

$unlockedUntil = (int)($_SESSION['dt_unlocked_link_' . $row['code']] ?? 0);
$requiresPin = !empty($row['access_pin_hash']) && $unlockedUntil < time();
if ($requiresPin) {
    $targetMode = strtolower((string)($_GET['mode'] ?? 'shop')) === 'invite' ? 'register' : 'shop';
    ?><!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="robots" content="noindex,nofollow"><title>Private Access — DT Brand's</title><link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'"></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#FAF5E8;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;"><div style="max-width:440px;width:100%;background:#FFF;border:1.5px solid #E5DEC9;border-radius:18px;padding:28px 24px;box-shadow:0 16px 40px rgba(24,21,18,0.12);"><div style="font-size:0.72rem;font-weight:800;color:#705114;text-transform:uppercase;margin-bottom:8px;">Private Access Pass</div><h1 style="font-size:1.2rem;margin:0 0 6px;"><?= htmlspecialchars((string)($row['title'] ?? 'Private Collection')) ?></h1><p style="font-size:0.84rem;color:#64748B;margin:0 0 16px;">Enter the private passcode shared with you to unlock access.</p><div id="plErr" style="display:none;background:#FEF2F2;color:#991B1B;border:1.5px solid #FECACA;border-radius:8px;padding:9px 12px;font-size:0.8rem;font-weight:700;margin-bottom:12px;"></div><form id="plForm" style="display:flex;flex-direction:column;gap:12px;"><input type="password" id="plPin" placeholder="Enter private passcode" required style="width:100%;height:44px;padding:0 14px;border:1.5px solid #E2DFD7;border-radius:10px;box-sizing:border-box;"><button type="submit" id="plBtn" style="height:44px;background:linear-gradient(135deg,#B8860B 0%,#D4AF37 50%,#E6CA65 100%);border:1px solid #8A681F;color:#111827;font-weight:800;border-radius:10px;cursor:pointer;">Unlock Private Storefront</button></form></div><script>document.getElementById('plForm').addEventListener('submit',function(e){e.preventDefault();var err=document.getElementById('plErr');err.style.display='none';fetch('/api/auth.php?action=verify_personal_link',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:<?= json_encode($row['code'], JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>,pin:document.getElementById('plPin').value.trim(),target:<?= json_encode($targetMode, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>})}).then(function(r){return r.json();}).then(function(d){if(d&&d.success&&d.redirect_url){window.location.href=d.redirect_url;}else{err.textContent=(d&&d.message)||'Invalid passcode.';err.style.display='block';}});});</script></body></html><?php
    exit;
}

try {
    $pdo->prepare("UPDATE `personal_links` SET clicks_count = clicks_count + 1, last_visited_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([(int)$row['id']]);
} catch (\Throwable $e) {}
$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
setcookie('dt_ref', (string)$row['code'], [
    'expires' => time() + 86400 * 30,
    'path' => '/',
    'secure' => $isHttps,
    'httponly' => true,
    'samesite' => 'Lax',
]);
$dest = strtolower((string)($_GET['mode'] ?? '')) === 'invite'
    ? '/account.php?tab=register&invite=' . rawurlencode((string)$row['code'])
    : '/shop.php?ref=' . rawurlencode((string)$row['code']);
header('Location: ' . $dest);
exit;

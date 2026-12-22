<?php
require_once __DIR__ . '/../cors.php';
cors_json();

require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/PaymentManager.php';

use DTBrand\PaymentManager;

try {
    $publicConfigs = PaymentManager::getPublicConfig();
    echo json_encode([
        'success'  => true,
        'gateways' => $publicConfigs,
        'timestamp'=> time()
    ]);
} catch (\Throwable $e) {
    error_log('api/payment/config.php error: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error'   => 'Unable to load payment configuration.'
    ]);
}

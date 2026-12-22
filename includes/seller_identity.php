<?php
/**
 * Shared dynamic seller identity resolver for tax-invoice blocks.
 * Reads configured values from `settings` (no hardcoded third-party/placeholder emails or GSTINs).
 */
if (!function_exists('dt_seller_identity')) {
    /**
     * @return array{name:string,address:string,phone:string,state:string,email:string,gstin:string}
     */
    function dt_seller_identity(): array
    {
        $map = [];
        try {
            if (class_exists('\\DTBrand\\Database')) {
                $pdo = \DTBrand\Database::getConnection();
                if ($pdo !== null && !\DTBrand\Database::isMockMode()) {
                    $keys = [
                        'company_legal_name',
                        'site_name',
                        'warehouse_address',
                        'company_address',
                        'contact_showroom_address',
                        'whatsapp_number',
                        'support_phone',
                        'company_state',
                        'support_email',
                        'contact_support_email',
                        'company_gstin',
                        'contact_gstin',
                    ];
                    $ph = implode(',', array_fill(0, count($keys), '?'));
                    $st = $pdo->prepare("SELECT key_name, `value` FROM settings WHERE key_name IN ({$ph})");
                    $st->execute($keys);
                    $rows = $st->fetchAll(\PDO::FETCH_KEY_PAIR);
                    if (is_array($rows)) {
                        foreach ($rows as $k => $v) {
                            $map[(string)$k] = trim((string)$v);
                        }
                    }
                }
            }
        } catch (\Throwable $e) {
            // Fall through to safe DT Brand's defaults below (no invented email/GSTIN).
        }

        $pick = static function (array $candidates, string $fallback = '') use ($map): string {
            foreach ($candidates as $k) {
                if (!empty($map[$k])) {
                    return $map[$k];
                }
            }
            return $fallback;
        };

        $email = $pick(['support_email', 'contact_support_email'], trim((string)(getenv('SMTP_FROM') ?: '')));
        if ($email !== '' && (stripos($email, 'yourdomain.com') !== false || stripos($email, 'arniya.in') !== false)) {
            $email = '';
        }

        $stateRaw = $pick(['company_state'], '24-Gujarat');
        $state = $stateRaw === 'Gujarat' ? '24-Gujarat' : $stateRaw;

        return [
            'name'    => $pick(['company_legal_name', 'site_name'], "DT Brand's & Jai Hanuman Tex"),
            'address' => $pick(['warehouse_address', 'company_address', 'contact_showroom_address'], 'Ring Road Textile Market, Surat, Gujarat - 395002'),
            'phone'   => $pick(['whatsapp_number', 'support_phone'], '+91 70463 63528'),
            'state'   => $state,
            'email'   => $email,
            'gstin'   => $pick(['company_gstin', 'contact_gstin'], ''),
        ];
    }
}

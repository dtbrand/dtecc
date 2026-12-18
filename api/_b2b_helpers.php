<?php
/**
 * api/_b2b_helpers.php — Shared Wallet, Role & Order-Auth Helpers for B2B Portal APIs
 * Used by api/retailer.php, api/reseller.php, and api/wholesale.php.
 */

if (!function_exists('dt_b2b_get_wallet')) {
    /**
     * Fetch live wallet summary and recent ledger entries for a customer from DB.
     */
    function dt_b2b_get_wallet(?\PDO $pdo, int $customerId): array
    {
        $summary = [
            'balance'         => 0.0,
            'pending_payout'  => 0.0,
            'lifetime_earned' => 0.0,
            'transactions'    => []
        ];

        if ($pdo === null || $customerId <= 0) {
            return $summary;
        }

        try {
            $wStmt = $pdo->prepare("SELECT id, balance, pending_payout, lifetime_earned FROM `wallets` WHERE customer_id = ? LIMIT 1");
            $wStmt->execute([$customerId]);
            $w = $wStmt->fetch(\PDO::FETCH_ASSOC);
            if ($w) {
                $summary['balance']         = (float)($w['balance'] ?? 0);
                $summary['pending_payout']  = (float)($w['pending_payout'] ?? 0);
                $summary['lifetime_earned'] = (float)($w['lifetime_earned'] ?? 0);
            }

            $tStmt = $pdo->prepare("
                SELECT id, order_id, transaction_type, amount, balance_after, reference_note, status, created_at
                FROM `wallet_transactions`
                WHERE customer_id = ?
                ORDER BY id DESC
                LIMIT 25
            ");
            $tStmt->execute([$customerId]);
            $rows = $tStmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
            foreach ($rows as &$r) {
                $r['id'] = (int)$r['id'];
                $r['amount'] = (float)$r['amount'];
                $r['balance_after'] = (float)$r['balance_after'];
            }
            unset($r);
            $summary['transactions'] = $rows;
        } catch (\Throwable $e) {
            error_log('dt_b2b_get_wallet error: ' . $e->getMessage());
        }

        return $summary;
    }
}

if (!function_exists('dt_b2b_submit_wallet_request')) {
    /**
     * Record a pending wallet top-up verification or payout withdrawal request in DB.
     * Actual balance credits occur only after payment gateway/admin settlement.
     */
    function dt_b2b_submit_wallet_request(\PDO $pdo, int $customerId, string $kind, float $amount, string $note = ''): array
    {
        $amt = round($amount, 2);
        if ($customerId <= 0 || $amt <= 0) {
            return ['success' => false, 'error' => 'Valid customer and positive amount are required.'];
        }

        try {
            $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
            $forUpdate = $driver === 'sqlite' ? '' : ' FOR UPDATE';
            $pdo->beginTransaction();

            $wStmt = $pdo->prepare("SELECT id, balance, pending_payout FROM `wallets` WHERE customer_id = ?{$forUpdate}");
            $wStmt->execute([$customerId]);
            $wallet = $wStmt->fetch(\PDO::FETCH_ASSOC);

            if (!$wallet) {
                $insW = $pdo->prepare("INSERT INTO `wallets` (customer_id, balance, pending_payout, lifetime_earned) VALUES (?, 0.00, 0.00, 0.00)");
                $insW->execute([$customerId]);
                $walletId = (int)$pdo->lastInsertId();
                $balance = 0.0;
                $pending = 0.0;
            } else {
                $walletId = (int)$wallet['id'];
                $balance = (float)$wallet['balance'];
                $pending = (float)($wallet['pending_payout'] ?? 0);
            }

            if ($kind === 'withdraw') {
                $withdrawable = max(0.0, round($balance - $pending, 2));
                if ($amt > $withdrawable) {
                    $pdo->rollBack();
                    return ['success' => false, 'error' => 'Requested payout exceeds available withdrawable wallet balance (₹' . number_format($withdrawable, 2) . ').'];
                }
                $lockUpd = $pdo->prepare("UPDATE `wallets` SET pending_payout = ROUND(pending_payout + ?, 2) WHERE id = ? AND ROUND(balance - pending_payout, 2) >= ROUND(? + 0, 2)");
                $lockUpd->bindValue(1, $amt);
                $lockUpd->bindValue(2, $walletId, \PDO::PARAM_INT);
                $lockUpd->bindValue(3, $amt);
                $lockUpd->execute();
                if ($lockUpd->rowCount() <= 0) {
                    $pdo->rollBack();
                    return ['success' => false, 'error' => 'Withdrawal failed balance lock check. Please retry.'];
                }
                $txType = 'payout';
                $refNote = $note !== '' ? $note : 'Bank payout withdrawal request';
            } else {
                $txType = 'credit';
                $refNote = $note !== '' ? $note : 'Prepaid wallet recharge request (awaiting payment verification)';
            }

            $txStmt = $pdo->prepare("
                INSERT INTO `wallet_transactions` (wallet_id, customer_id, transaction_type, amount, balance_after, reference_note, status)
                VALUES (?, ?, ?, ?, ?, ?, 'pending')
            ");
            $txStmt->execute([$walletId, $customerId, $txType, $amt, $balance, $refNote]);

            $pdo->commit();
            return [
                'success' => true,
                'wallet'  => dt_b2b_get_wallet($pdo, $customerId),
            ];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return ['success' => false, 'error' => 'Wallet ledger update failed: ' . $e->getMessage()];
        }
    }
}

if (!function_exists('dt_b2b_authorize_order_view')) {
    /**
     * Authorize viewing a single order across get_order_details and track_order.
     * - get_order_details: requires admin OR logged-in order owner (never unauthenticated phone)
     * - track_order: allows admin OR logged-in owner OR matching 10-digit phone ONLY with non-numeric order_number
     */
    function dt_b2b_authorize_order_view(string $action, string $rawOrderKey, array $order, ?array $currentUser, bool $isAdmin, string $inputPhone): bool
    {
        if ($isAdmin) {
            return true;
        }

        $authUserId = (int)($currentUser['id'] ?? 0);
        $orderCustId = (int)($order['customer_id'] ?? 0);
        if ($authUserId > 0 && $orderCustId === $authUserId) {
            return true;
        }

        $digits = static function ($v): string {
            $d = preg_replace('/\D+/', '', (string)$v);
            return strlen($d) > 10 ? substr($d, -10) : $d;
        };

        $orderPhone = $digits((string)($order['customer_phone'] ?? ''));

        // Logged-in customer with verified session phone matching order phone
        $authPhone = $digits((string)($currentUser['phone'] ?? ''));
        if ($authUserId > 0 && $authPhone !== '' && $orderPhone !== '' && hash_equals($orderPhone, $authPhone)) {
            return true;
        }

        // Public tracking requires non-sequential order_number + exact 10-digit phone match
        if ($action === 'track_order' && $rawOrderKey !== '' && !ctype_digit($rawOrderKey)) {
            $inDigits = $digits($inputPhone);
            if (strlen($inDigits) === 10 && $orderPhone !== '' && hash_equals($orderPhone, $inDigits)) {
                return true;
            }
        }

        return false;
    }
}

if (!function_exists('dt_b2b_ensure_extra_tables')) {
    /**
     * Retained for signature compatibility; schema creation belongs strictly to migrations (DT-022).
     */
    function dt_b2b_ensure_extra_tables(?\PDO $pdo): void
    {
        // Schema ownership moved to database/migrations and cloudflare/schema.sql.
    }
}

if (!function_exists('dt_site_origin')) {
    function dt_site_origin(): string
    {
        $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['SERVER_PORT'] ?? '') === '443');
        $scheme = $https ? 'https' : 'http';
        $host = trim((string)($_SERVER['HTTP_HOST'] ?? ''));
        if ($host !== '') {
            return $scheme . '://' . $host;
        }
        return rtrim((string)(getenv('APP_URL') ?: ''), '/');
    }
}

if (!function_exists('dt_format_personal_link')) {
    function dt_format_personal_link(?array $row, string $origin = ''): ?array
    {
        if (!$row) {
            return null;
        }
        $base = $origin !== '' ? rtrim($origin, '/') : dt_site_origin();
        $code = (string)($row['code'] ?? '');
        $pSlug = rawurlencode($code);
        return [
            'id' => (int)($row['id'] ?? 0),
            'customer_id' => (int)($row['customer_id'] ?? 0),
            'code' => $code,
            'url' => ($base !== '' ? $base : '') . '/s.php?code=' . $pSlug,
            'invite_url' => ($base !== '' ? $base : '') . '/account.php?tab=register&invite=' . $pSlug,
            'title' => (string)($row['title'] ?? 'Private Collection & Invite Link'),
            'channel' => (string)($row['channel'] ?? 'customer'),
            'is_private' => ((int)($row['is_private'] ?? 1)) === 1,
            'has_pin' => trim((string)($row['access_pin_hash'] ?? '')) !== '',
            'status' => (string)($row['status'] ?? 'active'),
            'clicks_count' => (int)($row['clicks_count'] ?? 0),
            'signups_count' => (int)($row['signups_count'] ?? 0),
            'orders_count' => (int)($row['orders_count'] ?? 0),
            'revenue_generated' => round((float)($row['revenue_generated'] ?? 0), 2),
            'last_visited_at' => $row['last_visited_at'] ?? null,
            'created_at' => (string)($row['created_at'] ?? ''),
            'updated_at' => (string)($row['updated_at'] ?? ''),
        ];
    }
}

if (!function_exists('dt_ensure_personal_link')) {
    function dt_ensure_personal_link(?\PDO $pdo, array $user, string $origin = ''): ?array
    {
        $cid = (int)($user['id'] ?? 0);
        if ($pdo === null || $cid <= 0) {
            return null;
        }
        dt_b2b_ensure_extra_tables($pdo);
        $stmt = $pdo->prepare("SELECT * FROM `personal_links` WHERE customer_id = ? LIMIT 1");
        $stmt->execute([$cid]);
        $row = $stmt->fetch(\PDO::FETCH_ASSOC) ?: null;
        if (!$row) {
            $code = 'dt-' . base_convert((string)$cid, 10, 36) . '-' . bin2hex(random_bytes(4));
            $channel = strtolower(trim((string)($user['type'] ?? 'customer')));
            $name = trim((string)($user['name'] ?? 'Partner'));
            $title = $name . "'s Private Collection Link";
            $driver = '';
            try {
                $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
            } catch (\Throwable $ignore) {}
            $ignoreKw = $driver === 'sqlite' ? 'INSERT OR IGNORE INTO' : 'INSERT IGNORE INTO';
            $ins = $pdo->prepare("{$ignoreKw} `personal_links` (customer_id, code, title, channel, is_private, status) VALUES (?, ?, ?, ?, 1, 'active')");
            $ins->execute([$cid, $code, $title, $channel]);
            $stmt->execute([$cid]);
            $row = $stmt->fetch(\PDO::FETCH_ASSOC) ?: null;
        }
        return dt_format_personal_link($row, $origin);
    }
}

if (!function_exists('dt_b2b_get_tickets')) {
    function dt_b2b_get_tickets(?\PDO $pdo, int $customerId, string $channel = ''): array
    {
        if ($pdo === null || $customerId <= 0) {
            return [];
        }
        dt_b2b_ensure_extra_tables($pdo);
        $hasDeleted = false;
        try {
            $drv = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
            $cols = $drv === 'sqlite'
                ? $pdo->query('PRAGMA table_info("support_tickets")')->fetchAll(\PDO::FETCH_ASSOC)
                : $pdo->query('SHOW COLUMNS FROM `support_tickets`')->fetchAll(\PDO::FETCH_ASSOC);
            foreach ($cols ?: [] as $c) {
                if (strtolower((string)($c['name'] ?? ($c['Field'] ?? ''))) === 'deleted_at') {
                    $hasDeleted = true;
                    break;
                }
            }
        } catch (\Throwable $e) {
            $hasDeleted = false;
        }
        $notDel = $hasDeleted ? ' AND deleted_at IS NULL' : '';
        $sql = $channel !== ''
            ? "SELECT * FROM `support_tickets` WHERE customer_id = ? AND channel = ?{$notDel} ORDER BY id DESC LIMIT 50"
            : "SELECT * FROM `support_tickets` WHERE customer_id = ?{$notDel} ORDER BY id DESC LIMIT 50";
        $stmt = $pdo->prepare($sql);
        $channel !== '' ? $stmt->execute([$customerId, $channel]) : $stmt->execute([$customerId]);
        $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        return array_map(static fn($r) => [
            'id' => (string)($r['ticket_code'] ?? ('TCK-' . $r['id'])),
            'db_id' => (int)$r['id'],
            'orderId' => (string)($r['order_number'] ?: 'General'),
            'category' => (string)($r['category'] ?: 'General Query'),
            'message' => (string)($r['message'] ?? ''),
            'status' => (string)($r['status'] ?: 'In Progress'),
            'admin_reply' => (string)($r['admin_reply'] ?? ''),
            'date' => (string)($r['created_at'] ?? ''),
        ], $rows);
    }
}

if (!function_exists('dt_b2b_create_ticket')) {
    function dt_b2b_create_ticket(?\PDO $pdo, int $customerId, string $channel, string $orderNumber, string $category, string $message): array
    {
        if ($pdo === null || $customerId <= 0 || trim($message) === '') {
            return ['success' => false, 'message' => 'Ticket message and active session are required.'];
        }
        dt_b2b_ensure_extra_tables($pdo);
        $tmpCode = 'TCK-TMP-' . strtoupper(bin2hex(random_bytes(4)));
        $stmt = $pdo->prepare("INSERT INTO `support_tickets` (ticket_code, customer_id, channel, order_number, category, message, status) VALUES (?, ?, ?, ?, ?, ?, 'In Progress')");
        $stmt->execute([$tmpCode, $customerId, $channel, trim($orderNumber) ?: 'General', trim($category) ?: 'General Query', trim($message)]);
        $tid = (int)$pdo->lastInsertId();
        $code = 'TCK-' . (1000 + $tid);
        $pdo->prepare("UPDATE `support_tickets` SET ticket_code = ? WHERE id = ?")->execute([$code, $tid]);
        try {
            $pdo->prepare('INSERT INTO `support_messages` (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, 0, ?)')
                ->execute([$tid, 'customer', $customerId, 'Customer #' . $customerId, trim($message), 'received']);
        } catch (\Throwable $e) {
            // Optional table on minimal legacy schema
        }
        $tickets = dt_b2b_get_tickets($pdo, $customerId, $channel);
        return ['success' => true, 'id' => $code, 'db_id' => $tid, 'tickets' => $tickets, 'message' => "Support ticket #{$code} created cleanly."];
    }
}

if (!function_exists('dt_b2b_enrich_orders')) {
    /**
     * Ensure every PHP order array exposes consistent normalized B2B/PDF billing fields.
     */
    function dt_b2b_enrich_orders(array $orders): array
    {
        foreach ($orders as &$ord) {
            $items = is_array($ord['items'] ?? null) ? $ord['items'] : [];
            $qtySum = 0;
            $itemsSub = 0.0;
            foreach ($items as &$it) {
                $q = max(1, (int)($it['quantity'] ?? ($it['qty'] ?? 1)));
                $uPrice = (float)($it['unit_price'] ?? ($it['price'] ?? 0));
                $tPrice = (float)($it['total_price'] ?? ($it['amount'] ?? ($uPrice * $q)));
                $it['qty'] = $q;
                $it['quantity'] = $q;
                $it['unit_price'] = $uPrice;
                $it['price'] = $uPrice;
                $it['unitPrice'] = $uPrice;
                $it['total_price'] = round($tPrice, 2);
                $it['amount'] = round($tPrice, 2);
                if (empty($it['hsn'])) {
                    $it['hsn'] = '5407';
                }
                if (empty($it['product_name']) && !empty($it['product_title'])) {
                    $it['product_name'] = $it['product_title'];
                }
                $qtySum += $q;
                $itemsSub += $tPrice;
            }
            unset($it);

            $first = $items[0] ?? [];
            $qty = !empty($items) ? $qtySum : max(1, (int)($ord['qty'] ?? ($ord['items_count'] ?? 1)));
            $total = (float)($ord['total_amount'] ?? ($ord['total'] ?? 0));
            $tax = (float)($ord['gst_amount'] ?? ($ord['tax_amount'] ?? ($ord['tax'] ?? 0)));
            $discount = (float)($ord['discount_amount'] ?? ($ord['discount'] ?? 0));
            $shipping = (float)($ord['shipping_fee'] ?? 0);
            $subtotal = (float)($ord['subtotal'] ?? ($ord['sub_total'] ?? 0));
            if ($subtotal <= 0 && $itemsSub > 0) {
                $subtotal = round($itemsSub, 2);
            }
            if ($subtotal <= 0 && $total > 0) {
                $subtotal = max(0.0, round($total - $tax - $shipping + $discount, 2));
            }
            $unitPrice = !empty($first['unit_price'])
                ? (float)$first['unit_price']
                : (($qty > 0 && $subtotal > 0) ? round($subtotal / $qty, 2) : 0.0);

            $rawStatus = strtolower(trim((string)($ord['fulfillment_status'] ?? ($ord['order_status'] ?? ($ord['status'] ?? 'processing')))));
            $statusDisplay = 'Processing';
            if (in_array($rawStatus, ['delivered', 'completed', 'fulfilled'], true)) {
                $statusDisplay = 'Delivered';
            } elseif (in_array($rawStatus, ['shipped', 'in_transit', 'in transit', 'dispatched', 'out_for_delivery'], true)) {
                $statusDisplay = 'In Transit';
            } elseif (in_array($rawStatus, ['cancelled', 'canceled', 'refunded', 'failed'], true)) {
                $statusDisplay = 'Cancelled';
            } elseif ($rawStatus === 'pending') {
                $statusDisplay = 'Pending';
            }

            $ordNum = (string)($ord['order_number'] ?? ($ord['id'] ?? ''));
            $ord['db_id'] = (int)($ord['id'] ?? 0);
            $ord['id'] = $ordNum !== '' ? $ordNum : (string)($ord['db_id'] ?? '');
            $ord['order_number'] = $ordNum;
            $ord['items'] = $items;
            $ord['qty'] = $qty;
            $ord['items_count'] = $qty;
            $ord['unitPrice'] = $unitPrice;
            $ord['unit_price'] = $unitPrice;
            $ord['subtotal'] = $subtotal;
            $ord['tax'] = $tax;
            $ord['gst_amount'] = $tax;
            $ord['discount'] = $discount;
            $ord['discount_amount'] = $discount;
            $ord['shipping_fee'] = $shipping;
            $ord['total'] = $total;
            $ord['total_amount'] = $total;
            $ord['hsn'] = (string)($first['hsn'] ?? ($ord['hsn'] ?? '5407'));
            $ord['category'] = (string)($first['category_name'] ?? ($ord['category'] ?? 'Ethnic Wear'));
            $ord['payment'] = (string)($ord['payment_method'] ?? ($ord['payment'] ?? 'Online Payment'));
            $ord['payment_status'] = (string)($ord['payment_status'] ?? 'pending');
            $ord['status'] = $statusDisplay;
        }
        unset($ord);
        return $orders;
    }
}

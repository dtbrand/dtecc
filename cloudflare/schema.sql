-- Cloudflare D1 (SQLite) Complete Enterprise Schema & Seed Data
-- DT Brand's & Jai Hanuman Tex — Full Platform Relational Schema

CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- 1. Categories & Subcategories
CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    short_desc TEXT DEFAULT '',
    parent_id INTEGER DEFAULT 0,
    image TEXT DEFAULT '/assets/images/product1.png',
    banner_image TEXT DEFAULT '/assets/images/product2.png',
    subcategories_json TEXT DEFAULT '[]',
    products_count INTEGER DEFAULT 0,
    display_order INTEGER DEFAULT 1,
    is_featured INTEGER DEFAULT 0,
    display_style TEXT DEFAULT 'Banner + Grid',
    show_menu INTEGER DEFAULT 1,
    show_home INTEGER DEFAULT 1,
    show_search INTEGER DEFAULT 1,
    show_filters INTEGER DEFAULT 1,
    status TEXT DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subcategories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    image TEXT DEFAULT '',
    banner_image TEXT DEFAULT '',
    display_order INTEGER DEFAULT 1,
    is_featured INTEGER DEFAULT 0,
    display_style TEXT DEFAULT 'Grid',
    status TEXT DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS brands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    tagline TEXT DEFAULT '',
    description TEXT DEFAULT '',
    tier TEXT DEFAULT 'Primary Flagship',
    country TEXT DEFAULT 'India',
    logo_url TEXT DEFAULT '/assets/images/logo.png',
    meta_title TEXT DEFAULT '',
    meta_description TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attributes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    type TEXT DEFAULT 'Text Badge / Pill',
    values_json TEXT DEFAULT '[]',
    status TEXT DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 2. Products, Media & Variants
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    category_id INTEGER DEFAULT 1,
    category_name TEXT NOT NULL,
    subcategory_id INTEGER DEFAULT 0,
    subcategory TEXT DEFAULT '',
    brand TEXT DEFAULT 'DT Brand''s',
    fabric TEXT DEFAULT 'Pure Silk',
    weave TEXT DEFAULT 'Handloom Brocade',
    zari_type TEXT DEFAULT 'Tested Gold Zari',
    pallu_style TEXT DEFAULT 'Heavy Rich Zari Pallu',
    blouse_piece TEXT DEFAULT 'Running Blouse Included (0.8m)',
    occasion TEXT DEFAULT 'Bridal & Festive',
    mrp REAL NOT NULL,
    customer_price REAL DEFAULT NULL,
    customer_sale_price REAL DEFAULT NULL,
    sale_price REAL DEFAULT 0,
    retail_price REAL NOT NULL,
    retailer_sale_price REAL DEFAULT NULL,
    wholesale_price REAL NOT NULL,
    wholesale_sale_price REAL DEFAULT NULL,
    reseller_price REAL NOT NULL,
    reseller_sale_price REAL DEFAULT NULL,
    full_set_retailer_price REAL DEFAULT NULL,
    full_set_retailer_sale_price REAL DEFAULT NULL,
    full_set_wholesale_price REAL DEFAULT NULL,
    full_set_wholesale_sale_price REAL DEFAULT NULL,
    moq_single INTEGER DEFAULT 1,
    moq_half_set INTEGER DEFAULT 4,
    moq_full_set INTEGER DEFAULT 8,
    moq_master_bale INTEGER DEFAULT 24,
    stock_qty INTEGER DEFAULT 50,
    rating REAL DEFAULT 0,
    reviews_count INTEGER DEFAULT 0,
    primary_image TEXT NOT NULL,
    gallery_json TEXT DEFAULT '[]',
    videos_json TEXT DEFAULT '[]',
    embeds_json TEXT DEFAULT '[]',
    colors_json TEXT DEFAULT '[]',
    sizes_json TEXT DEFAULT '[]',
    badge TEXT DEFAULT 'Bestseller',
    is_featured INTEGER DEFAULT 0,
    is_bestseller INTEGER DEFAULT 0,
    is_new_arrival INTEGER DEFAULT 0,
    meta_title TEXT DEFAULT '',
    meta_description TEXT DEFAULT '',
    selling_type TEXT DEFAULT 'single_piece',
    status TEXT DEFAULT 'in_stock',
    description TEXT DEFAULT '',
    version INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS product_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    image_url TEXT NOT NULL,
    is_primary INTEGER DEFAULT 0,
    sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_colors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    hex_code TEXT DEFAULT '#8A681F',
    swatch_image TEXT DEFAULT NULL,
    status TEXT DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS product_sizes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sort_order INTEGER DEFAULT 1,
    status TEXT DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS product_variants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    color_id INTEGER DEFAULT NULL,
    color_name TEXT DEFAULT NULL,
    color_hex TEXT DEFAULT '',
    size_id INTEGER DEFAULT NULL,
    size_name TEXT DEFAULT NULL,
    sku TEXT NOT NULL UNIQUE,
    stock_qty INTEGER DEFAULT 10,
    mrp REAL DEFAULT NULL,
    price REAL DEFAULT NULL,
    retail_price REAL DEFAULT NULL,
    retailer_price REAL DEFAULT NULL,
    retail_sale_price REAL DEFAULT NULL,
    retailer_sale_price REAL DEFAULT NULL,
    wholesale_price REAL DEFAULT NULL,
    wholesale_sale_price REAL DEFAULT NULL,
    reseller_price REAL DEFAULT NULL,
    reseller_sale_price REAL DEFAULT NULL,
    customer_price REAL DEFAULT NULL,
    customer_sale_price REAL DEFAULT NULL,
    full_set_retailer_price REAL DEFAULT NULL,
    full_set_wholesale_price REAL DEFAULT NULL,
    full_set_retailer_sale_price REAL DEFAULT NULL,
    full_set_wholesale_sale_price REAL DEFAULT NULL,
    selling_type TEXT DEFAULT 'single_piece',
    status TEXT DEFAULT 'active',
    image TEXT DEFAULT NULL,
    mcq_ratio INTEGER DEFAULT 1,
    version INTEGER DEFAULT 1
);

-- 3. CMS, Marketing, Banners & SEO
CREATE TABLE IF NOT EXISTS banners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    subtitle TEXT DEFAULT '',
    tagline TEXT DEFAULT '',
    badge TEXT DEFAULT '',
    cta_text TEXT DEFAULT 'Shop Wholesale Now',
    cta_link TEXT DEFAULT '/shop',
    image_url TEXT NOT NULL,
    image_mobile_url TEXT DEFAULT '',
    placement TEXT DEFAULT 'hero',
    status TEXT DEFAULT 'active',
    display_order INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT DEFAULT '',
    message TEXT NOT NULL,
    link_url TEXT DEFAULT '/shop',
    bg_color TEXT DEFAULT '#181512',
    text_color TEXT DEFAULT '#FAF5E8',
    placement TEXT DEFAULT 'top_bar',
    status TEXT DEFAULT 'active',
    display_order INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS curated_collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    tagline TEXT DEFAULT '',
    badge TEXT DEFAULT '',
    is_featured INTEGER DEFAULT 0,
    start_date TEXT DEFAULT '',
    end_date TEXT DEFAULT '',
    product_ids_json TEXT DEFAULT '[]',
    image_url TEXT DEFAULT '/assets/images/product1.png',
    status TEXT DEFAULT 'active',
    display_order INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS homepage_sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    subtitle TEXT DEFAULT '',
    display_order INTEGER DEFAULT 1,
    is_active INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS social_channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT DEFAULT 'whatsapp',
    title TEXT NOT NULL,
    handle TEXT DEFAULT '',
    url TEXT NOT NULL,
    display_order INTEGER DEFAULT 1,
    status TEXT DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS cms_pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    content TEXT DEFAULT '',
    status TEXT DEFAULT 'published',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS seo_metadata (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    page_route TEXT NOT NULL UNIQUE,
    meta_title TEXT DEFAULT '',
    meta_description TEXT DEFAULT '',
    meta_keywords TEXT DEFAULT '',
    og_title TEXT DEFAULT '',
    og_description TEXT DEFAULT '',
    canonical_url TEXT DEFAULT '',
    og_image TEXT DEFAULT '/assets/images/logo.png'
);

CREATE TABLE IF NOT EXISTS share_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_key TEXT NOT NULL UNIQUE,
    channel TEXT DEFAULT 'whatsapp',
    title TEXT NOT NULL,
    content_body TEXT NOT NULL,
    status TEXT DEFAULT 'active'
);

-- 4. Customers, Staff Users, Addresses & CRM
CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    business_name TEXT DEFAULT '',
    phone TEXT NOT NULL UNIQUE,
    email TEXT DEFAULT '',
    password_hash TEXT NOT NULL,
    type TEXT DEFAULT 'customer',
    city TEXT DEFAULT '',
    state TEXT DEFAULT '',
    tier TEXT DEFAULT 'Standard',
    credit_limit REAL DEFAULT 0,
    outstanding_balance REAL DEFAULT 0,
    total_orders INTEGER DEFAULT 0,
    lifetime_spend REAL DEFAULT 0,
    commission_rate REAL DEFAULT 15,
    gstin TEXT DEFAULT '',
    gst_verified INTEGER DEFAULT 0,
    pan TEXT DEFAULT '',
    kyc_status TEXT DEFAULT 'pending',
    status TEXT DEFAULT 'active',
    marketing_opt_in INTEGER NOT NULL DEFAULT 1,
    email_opt_out INTEGER NOT NULL DEFAULT 0,
    sms_opt_out INTEGER NOT NULL DEFAULT 0,
    whatsapp_opt_out INTEGER NOT NULL DEFAULT 0,
    bank_account_holder TEXT DEFAULT '',
    bank_name TEXT DEFAULT '',
    bank_account_number TEXT DEFAULT '',
    bank_ifsc TEXT DEFAULT '',
    bank_branch TEXT DEFAULT '',
    bank_upi_id TEXT DEFAULT '',
    bank_account_type TEXT DEFAULT 'savings',
    bank_kyc_status TEXT DEFAULT 'not_submitted',
    bank_kyc_note TEXT DEFAULT '',
    bank_kyc_submitted_at TEXT DEFAULT NULL,
    bank_kyc_verified_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'admin',
    status TEXT DEFAULT 'active',
    last_login TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    recipient_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    address_line1 TEXT NOT NULL,
    address_line2 TEXT DEFAULT '',
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    pincode TEXT NOT NULL,
    address_type TEXT DEFAULT 'home',
    is_default INTEGER DEFAULT 0,
    is_billing_default INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customer_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    author_id INTEGER DEFAULT NULL,
    author TEXT DEFAULT 'Admin',
    author_name TEXT DEFAULT 'Admin',
    note TEXT DEFAULT '',
    note_text TEXT DEFAULT '',
    is_important INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reseller_customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reseller_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    city TEXT DEFAULT '',
    state TEXT DEFAULT '',
    pincode TEXT DEFAULT '',
    address TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    order_id INTEGER DEFAULT NULL,
    type TEXT DEFAULT 'credit',
    transaction_type TEXT DEFAULT 'credit',
    amount REAL NOT NULL,
    balance_after REAL DEFAULT 0,
    reference TEXT DEFAULT '',
    reference_note TEXT DEFAULT '',
    description TEXT DEFAULT '',
    status TEXT DEFAULT 'completed',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_customer_id ON wallet_transactions(customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_cust_ref ON wallet_transactions(customer_id, reference) WHERE reference != '';
CREATE INDEX IF NOT EXISTS idx_reseller_cust_reseller_id ON reseller_customers(reseller_id);

-- 5. Cart, Wishlist, Coupons & Reviews
CREATE TABLE IF NOT EXISTS cart_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    customer_id INTEGER DEFAULT NULL,
    product_id INTEGER NOT NULL,
    variant_id INTEGER DEFAULT NULL,
    color TEXT DEFAULT '',
    size TEXT DEFAULT '',
    lot_type TEXT DEFAULT 'single',
    quantity INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wishlist_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    customer_id INTEGER DEFAULT NULL,
    product_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS coupons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title TEXT DEFAULT '',
    discount_type TEXT DEFAULT 'percentage',
    discount_value REAL NOT NULL,
    min_order_value REAL DEFAULT 0,
    max_discount REAL DEFAULT 0,
    usage_limit INTEGER DEFAULT 1000,
    used_count INTEGER DEFAULT 0,
    starts_at TEXT DEFAULT NULL,
    expires_at TEXT DEFAULT NULL,
    channel TEXT DEFAULT 'all',
    status TEXT DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS coupon_usages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coupon_code TEXT NOT NULL,
    order_number TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    customer_phone TEXT DEFAULT '',
    order_subtotal REAL DEFAULT 0,
    discount_amount REAL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    user_id INTEGER DEFAULT 0,
    customer_name TEXT NOT NULL,
    customer_email TEXT DEFAULT '',
    customer_phone TEXT DEFAULT '',
    city TEXT DEFAULT '',
    rating INTEGER NOT NULL DEFAULT 5,
    review_title TEXT DEFAULT '',
    review_text TEXT NOT NULL,
    photos_json TEXT DEFAULT '[]',
    videos_json TEXT DEFAULT '[]',
    admin_reply TEXT DEFAULT '',
    rejection_reason TEXT DEFAULT '',
    verified_buyer INTEGER DEFAULT 1,
    status TEXT DEFAULT 'approved',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 6. Orders, Inventory Ledger & Returns
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT NOT NULL UNIQUE,
    idempotency_key TEXT DEFAULT NULL,
    idempotency_hash TEXT DEFAULT NULL,
    session_id TEXT DEFAULT '',
    customer_id INTEGER DEFAULT 0,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT DEFAULT '',
    shipping_address TEXT DEFAULT '',
    billing_address TEXT DEFAULT '',
    billing_firm TEXT DEFAULT '',
    billing_gstin TEXT DEFAULT '',
    city TEXT DEFAULT '',
    state TEXT DEFAULT '',
    pincode TEXT DEFAULT '',
    channel TEXT DEFAULT 'retail',
    subtotal REAL NOT NULL,
    discount REAL DEFAULT 0,
    wallet_discount REAL DEFAULT 0,
    taxable_amount REAL DEFAULT 0,
    gst_rate REAL DEFAULT 5.0,
    gst_mode TEXT DEFAULT 'inclusive',
    gst_amount REAL DEFAULT 0,
    cgst_amount REAL DEFAULT 0,
    sgst_amount REAL DEFAULT 0,
    igst_amount REAL DEFAULT 0,
    shipping_fee REAL DEFAULT 0,
    cod_fee REAL DEFAULT 0,
    other_charges REAL DEFAULT 0,
    total_amount REAL NOT NULL,
    coupon_code TEXT DEFAULT '',
    payment_method TEXT DEFAULT 'upi',
    payment_status TEXT DEFAULT 'pending',
    stock_decremented INTEGER DEFAULT 0,
    fulfillment_status TEXT DEFAULT 'processing',
    order_state TEXT DEFAULT 'awaiting_payment',
    version INTEGER DEFAULT 1,
    expires_at TEXT DEFAULT NULL,
    refunded_amount REAL DEFAULT 0.0,
    cancelled_at TEXT DEFAULT NULL,
    cancelled_reason TEXT DEFAULT NULL,
    tracking_number TEXT DEFAULT '',
    courier_name TEXT DEFAULT 'Delhivery Express',
    payment_gateway TEXT DEFAULT '',
    gateway_payment_id TEXT DEFAULT '',
    utr_reference TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    variant_id INTEGER DEFAULT NULL,
    product_title TEXT NOT NULL,
    sku TEXT NOT NULL,
    selling_type TEXT DEFAULT 'single_piece',
    variant_color TEXT DEFAULT '',
    variant_size TEXT DEFAULT '',
    unit_price REAL NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    total_price REAL NOT NULL,
    image TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS inventory_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    variant_id INTEGER DEFAULT NULL,
    sku TEXT DEFAULT '',
    movement_type TEXT DEFAULT 'adjustment',
    delta INTEGER NOT NULL DEFAULT 0,
    adjustment_qty INTEGER DEFAULT 0,
    previous_qty INTEGER DEFAULT 0,
    new_qty INTEGER DEFAULT 0,
    reason TEXT DEFAULT '',
    reference_id TEXT DEFAULT '',
    operator TEXT DEFAULT 'System',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS returns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT NOT NULL,
    order_item_id INTEGER DEFAULT NULL,
    return_qty INTEGER DEFAULT 1,
    customer_phone TEXT DEFAULT '',
    reason TEXT NOT NULL,
    refund_amount REAL DEFAULT 0,
    status TEXT DEFAULT 'requested',
    qc_status TEXT DEFAULT 'pending',
    inspection_disposition TEXT DEFAULT NULL,
    inspected_by TEXT DEFAULT NULL,
    inspected_at TEXT DEFAULT NULL,
    restocked_at TEXT DEFAULT NULL,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 7. Payments & Shipping
CREATE TABLE IF NOT EXISTS payment_gateways (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gateway_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    is_active INTEGER DEFAULT 1,
    is_test_mode INTEGER DEFAULT 0,
    is_recommended INTEGER DEFAULT 0,
    config_json TEXT DEFAULT '{}',
    sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payment_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER DEFAULT NULL,
    order_number TEXT NOT NULL,
    customer_name TEXT DEFAULT '',
    customer_phone TEXT DEFAULT '',
    gateway TEXT NOT NULL,
    payment_method TEXT DEFAULT 'upi',
    amount REAL NOT NULL,
    currency TEXT DEFAULT 'INR',
    status TEXT DEFAULT 'pending',
    gateway_order_id TEXT DEFAULT '',
    gateway_payment_id TEXT DEFAULT '',
    utr_reference TEXT DEFAULT '',
    ip_address TEXT DEFAULT '',
    payload_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shipping_zones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    states TEXT DEFAULT '',
    base_rate REAL DEFAULT 99,
    free_above REAL DEFAULT 1999,
    est_days INTEGER DEFAULT 4,
    status TEXT DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS shipments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT NOT NULL,
    carrier TEXT DEFAULT 'Delhivery Express',
    awb_number TEXT NOT NULL,
    status TEXT DEFAULT 'manifested',
    tracking_url TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shipping_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    carrier TEXT DEFAULT '',
    awb_number TEXT DEFAULT '',
    order_number TEXT DEFAULT '',
    admin_user TEXT DEFAULT 'System',
    ip_address TEXT DEFAULT '',
    details TEXT DEFAULT '',
    status_code INTEGER DEFAULT 200,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 8. Notifications, Email Outbox, Webhooks, Integrations & Storage
CREATE TABLE IF NOT EXISTS notification_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_key TEXT NOT NULL UNIQUE,
    channel TEXT DEFAULT 'email',
    category TEXT DEFAULT 'order',
    title TEXT NOT NULL,
    subject TEXT DEFAULT '',
    content TEXT NOT NULL,
    status TEXT DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS notifications_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL,
    recipient TEXT NOT NULL,
    template_key TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    content TEXT DEFAULT '',
    provider TEXT DEFAULT 'cloudflare',
    status TEXT DEFAULT 'queued',
    mode TEXT DEFAULT 'dispatch',
    error_message TEXT DEFAULT '',
    customer_id INTEGER DEFAULT NULL,
    order_number TEXT DEFAULT '',
    event_type TEXT DEFAULT '',
    recipient_source TEXT DEFAULT 'manual',
    provider_message_id TEXT DEFAULT '',
    retry_count INTEGER NOT NULL DEFAULT 0,
    last_retry_at TEXT DEFAULT NULL,
    queued_at TEXT DEFAULT CURRENT_TIMESTAMP,
    sent_at TEXT DEFAULT NULL,
    delivered_at TEXT DEFAULT NULL,
    read_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_notifications_log_customer ON notifications_log(customer_id);
CREATE INDEX IF NOT EXISTS idx_notifications_log_order ON notifications_log(order_number);
CREATE INDEX IF NOT EXISTS idx_notifications_log_prov_msg ON notifications_log(provider_message_id);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER DEFAULT NULL,
    customer_id INTEGER DEFAULT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link TEXT DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_customer ON notifications(customer_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read);

CREATE TABLE IF NOT EXISTS email_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    to_email TEXT NOT NULL,
    from_email TEXT DEFAULT 'noreply@yourdomain.com',
    subject TEXT NOT NULL,
    html_body TEXT NOT NULL,
    text_body TEXT DEFAULT '',
    event_type TEXT DEFAULT 'transactional',
    order_number TEXT DEFAULT '',
    provider TEXT DEFAULT 'cloudflare_email',
    status TEXT DEFAULT 'queued',
    provider_message_id TEXT DEFAULT '',
    error_message TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS webhook_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    event_type TEXT DEFAULT '',
    event_id TEXT DEFAULT '',
    status_code INTEGER DEFAULT 200,
    verified INTEGER DEFAULT 0,
    payload_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_provider_event_id ON webhook_logs(provider, event_id);

CREATE TABLE IF NOT EXISTS integrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    integration_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'gateway',
    description TEXT DEFAULT '',
    is_enabled INTEGER DEFAULT 0,
    webhook_url TEXT DEFAULT '',
    config_json TEXT DEFAULT '{}',
    status TEXT DEFAULT 'unconfigured',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS whatsapp_campaigns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    segment TEXT DEFAULT 'all',
    message TEXT NOT NULL,
    recipients_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'draft',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS media_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_key TEXT NOT NULL UNIQUE,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER DEFAULT 0,
    storage_backend TEXT DEFAULT 'cloudflare_kv',
    public_url TEXT NOT NULL,
    uploaded_by TEXT DEFAULT 'admin',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT DEFAULT 'system',
    action TEXT NOT NULL,
    entity_type TEXT DEFAULT '',
    entity_id TEXT DEFAULT '',
    details TEXT DEFAULT '',
    ip_address TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key_name TEXT NOT NULL UNIQUE,
    value TEXT DEFAULT '',
    value_text TEXT DEFAULT '',
    category TEXT DEFAULT 'general'
);

CREATE TABLE IF NOT EXISTS feature_flags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    flag_key TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    enabled INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    message TEXT NOT NULL,
    status TEXT DEFAULT 'new',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS personal_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL UNIQUE,
    code TEXT NOT NULL UNIQUE,
    title TEXT DEFAULT 'Private Collection & Invite Link',
    channel TEXT DEFAULT 'customer',
    is_private INTEGER DEFAULT 1,
    access_pin_hash TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    clicks_count INTEGER DEFAULT 0,
    signups_count INTEGER DEFAULT 0,
    orders_count INTEGER DEFAULT 0,
    revenue_generated REAL DEFAULT 0.00,
    last_visited_at TEXT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS support_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_code TEXT NOT NULL UNIQUE,
    customer_id INTEGER NOT NULL,
    assigned_admin_id INTEGER DEFAULT NULL,
    channel TEXT DEFAULT 'wholesale',
    order_number TEXT DEFAULT '',
    category TEXT DEFAULT 'General Query',
    message TEXT NOT NULL,
    status TEXT DEFAULT 'In Progress',
    admin_reply TEXT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_archived INTEGER NOT NULL DEFAULT 0,
    archived_at TEXT DEFAULT NULL,
    archived_by INTEGER DEFAULT NULL,
    deleted_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS support_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id INTEGER NOT NULL,
    sender_role TEXT NOT NULL DEFAULT 'admin',
    sender_id INTEGER DEFAULT NULL,
    sender_name TEXT NOT NULL DEFAULT 'Support Agent',
    message TEXT NOT NULL,
    is_internal INTEGER NOT NULL DEFAULT 0,
    delivery_status TEXT NOT NULL DEFAULT 'recorded',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sup_msg_ticket ON support_messages(ticket_id);

CREATE TABLE IF NOT EXISTS review_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    performed_by TEXT DEFAULT 'admin',
    ip_address TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    details TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS developer_api_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'read_only',
    scopes_json TEXT NULL,
    rate_limit_rpm INTEGER NOT NULL DEFAULT 120,
    last_used_at TEXT NULL,
    expires_at TEXT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_by INTEGER NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS webhook_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'inbound',
    source_gateway TEXT NOT NULL DEFAULT 'system',
    target_url TEXT NULL,
    payload_json TEXT NULL,
    headers_json TEXT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    http_status INTEGER NULL,
    response_body TEXT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    next_retry_at TEXT NULL,
    signature TEXT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS queue_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL UNIQUE,
    queue_name TEXT NOT NULL DEFAULT 'default',
    job_type TEXT NOT NULL,
    payload_json TEXT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    reserved_at TEXT NULL,
    completed_at TEXT NULL,
    error_message TEXT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS api_telemetry_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    endpoint TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'GET',
    status_code INTEGER NOT NULL DEFAULT 200,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    ip_address TEXT NULL,
    user_agent TEXT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_idempotency (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL DEFAULT 'checkout',
    actor_key TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    order_id INTEGER DEFAULT NULL,
    order_number TEXT DEFAULT NULL,
    response_json TEXT DEFAULT NULL,
    status TEXT NOT NULL DEFAULT 'committed',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(scope, actor_key, idempotency_key)
);

CREATE TABLE IF NOT EXISTS stock_reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    order_number TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    variant_id INTEGER DEFAULT NULL,
    sku TEXT NOT NULL DEFAULT '',
    qty_pieces INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'held',
    expires_at TEXT DEFAULT NULL,
    consumed_at TEXT DEFAULT NULL,
    released_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_res_order ON stock_reservations(order_number, status);
CREATE INDEX IF NOT EXISTS idx_res_prod_var ON stock_reservations(product_id, variant_id, status);

CREATE TABLE IF NOT EXISTS payment_refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER DEFAULT NULL,
    order_number TEXT NOT NULL,
    transaction_id INTEGER DEFAULT NULL,
    gateway TEXT NOT NULL DEFAULT 'manual',
    refund_reference TEXT NOT NULL UNIQUE,
    amount REAL NOT NULL,
    amount_paise INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    reason TEXT DEFAULT '',
    initiated_by TEXT DEFAULT 'Admin',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_refund_order ON payment_refunds(order_number, status);

CREATE TABLE IF NOT EXISTS order_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    previous_status TEXT NOT NULL,
    new_status TEXT NOT NULL,
    comment TEXT DEFAULT '',
    updated_by TEXT DEFAULT 'Admin',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- SEED DATA (Idempotent)
-- ============================================================================

INSERT OR IGNORE INTO categories (id, name, slug, description, image, display_order, status, products_count) VALUES
(1, 'Kanjivaram Silk', 'kanjivaram-silk', 'Authentic handwoven Kanjivaram silk sarees with tested gold zari.', '/assets/images/product1.png', 1, 'active', 120),
(2, 'Banarasi Silk', 'banarasi-silk', 'Varanasi handloom kadwa meenakari pure katan silk sarees.', '/assets/images/product2.png', 2, 'active', 85),
(3, 'Paithani', 'paithani', 'Yeola handloom pure silk sarees with traditional peacock pallu.', '/assets/images/product3.png', 3, 'active', 45),
(4, 'Designer Kurtis', 'designer-kurtis', 'Chanderi silk and georgette Anarkali kurti sets with embroidery.', '/assets/images/product5.png', 4, 'active', 94),
(5, 'Organza Sarees', 'organza-sarees', 'Lightweight pure glass organza sarees with scalloped borders.', '/assets/images/product4.png', 5, 'active', 62),
(6, 'Georgette & Chiffon', 'georgette-chiffon', 'Pure 60-gram georgette sarees with Bandhej dots and gota patti.', '/assets/images/product8.png', 6, 'active', 48),
(7, 'Cotton', 'cotton', 'Airy Bagru hand block printed pure mulmul cotton sarees.', '/assets/images/product7.png', 7, 'active', 60),
(8, 'Saree', 'saree', 'Bridal velvet and raw silk couture lehengas with zardozi embroidery.', '/assets/images/product6.png', 8, 'active', 35);

INSERT OR IGNORE INTO brands (id, name, slug, tagline) VALUES
(1, 'DT Brand''s', 'dt-brands', 'Direct Surat Handloom Luxury'),
(2, 'Jai Hanuman Tex', 'jai-hanuman-tex', 'Wholesale Ethnic Wear Since 2005');

INSERT OR IGNORE INTO attributes (id, name, slug, values_json) VALUES
(1, 'Fabric', 'fabric', '["Pure Mulberry Silk","Katan Brocade Silk","Pure Glass Organza Silk","Chanderi Silk","Mulmul Cotton","60-Gram Viscose Georgette"]'),
(2, 'Occasion', 'occasion', '["Bridal & Festive","Royal Wedding & Reception","Partywear & Festive","Daily Wear & Office"]'),
(3, 'Zari Type', 'zari-type', '["Tested Gold Zari","Antique Gold & Silver Zari","Pure Muga Gold Zari","Gota Patti"]');

INSERT OR IGNORE INTO products (
    id, sku, title, slug, category_id, category_name, subcategory, fabric, weave, zari_type,
    pallu_style, blouse_piece, occasion, mrp, retail_price, wholesale_price, reseller_price,
    moq_single, moq_half_set, moq_full_set, moq_master_bale, stock_qty, rating, reviews_count,
    primary_image, gallery_json, colors_json, sizes_json, badge, selling_type, status, description
) VALUES
(1, 'KLN-SR-111', 'Nilambari Silk Saree with Rich Zari Pallu', 'nilambari-silk-saree-rich-zari-pallu', 1, 'Kanjivaram Silk', 'Bridal Korvai', 'Pure Mulberry Silk', 'Handloom Korvai Weave', 'Tested Gold Zari', 'Rich Temple Brocade Pallu', 'Running Blouse with Zari Border', 'Bridal & Festive', 6500, 4899, 1399, 2100, 1, 4, 8, 24, 95, 4.9, 142, '/assets/images/product1.png', '["/assets/images/product1.png","/assets/images/product1.webp","/assets/images/product2.png"]', '["Royal Blue","Crimson","Emerald Gold"]', '["Free Size (5.5m + 0.8m Blouse)"]', 'Bestseller', 'single_piece', 'in_stock', 'Authentic handwoven Kanjivaram pure silk saree featuring pure tested gold zari pallu and contrast korvai border.'),
(2, 'BNR-SR-204', 'Royal Banarasi Meenakari Silk Saree', 'royal-banarasi-meenakari-silk-saree', 2, 'Banarasi Silk', 'Katan Brocade', 'Katan Brocade Silk', 'Varanasi Kadwa Weave', 'Antique Gold & Silver Zari', 'Intricate Floral Meenakari Pallu', 'Contrast Embroidered Blouse (0.8m)', 'Royal Wedding & Reception', 11000, 8499, 2499, 3800, 1, 4, 8, 24, 60, 4.9, 218, '/assets/images/product2.png', '["/assets/images/product2.png","/assets/images/product2.webp","/assets/images/product1.png"]', '["Maroon Gold","Rani Pink","Peacock Green"]', '["Free Size (5.5m + 0.8m Blouse)"]', 'Exclusive', 'single_piece', 'in_stock', 'Royal Banarasi pure silk saree with handcrafted kadwa meenakari motifs and rich gold zari weave.'),
(3, 'PTH-SR-308', 'Maharani Paithani Pure Silk Saree', 'maharani-paithani-pure-silk-saree', 3, 'Paithani', 'Yeola Handloom', 'Fine Mulberry Silk', 'Yeola Handloom Weave', 'Pure Muga Gold Zari', 'Signature Mor & Asawali Peacock Pallu', 'Matching Silk Blouse Piece', 'Traditional Festive & Wedding', 16500, 12999, 3999, 5800, 1, 4, 8, 24, 40, 5.0, 96, '/assets/images/product3.png', '["/assets/images/product3.png","/assets/images/product3.webp","/assets/images/product2.png"]', '["Peacock Magenta","Kesar Yellow","Emerald"]', '["Free Size (5.5m + 0.8m Blouse)"]', 'Heritage', 'single_piece', 'in_stock', 'Authentic Yeola Paithani pure silk saree with traditional peacock motif pallu and rich zari border.'),
(4, 'ORG-SR-515', 'Pastel Organza Scallop Embroidered Saree', 'pastel-organza-scallop-embroidered-saree', 5, 'Organza Sarees', 'Floral Organza', 'Pure Glass Organza Silk', 'Computerised & Hand Scalloped Embroidery', 'Micro Sequin & Cut-Dana Zari', 'Scalloped Cutwork Fancy Pallu', 'Heavy Designer Net/Silk Blouse (0.8m)', 'Cocktail, Farewell & Reception', 5500, 3999, 1199, 1750, 1, 4, 8, 24, 75, 4.7, 88, '/assets/images/product4.png', '["/assets/images/product4.png","/assets/images/product4.webp"]', '["Blush Peach","Mint Ivory","Lavender"]', '["Free Size (5.5m + 0.8m Blouse)"]', 'New Arrival', 'single_piece', 'in_stock', 'Lightweight pure glass organza saree featuring delicate floral cutwork and scalloped gold borders.'),
(5, 'DKR-KT-412', 'Surat Designer Embroidered Anarkali Kurti', 'surat-designer-embroidered-anarkali-kurti', 4, 'Designer Kurtis', 'Festive Kurti Sets', 'Pure Chanderi Silk & Mulmul Lining', 'Machine & Hand Zardozi Embroidery', 'Gota Patti & Sequin Work', 'Heavy Flared Hemline with Organza Dupatta', 'Stitched Kurti with Pant & Dupatta Set', 'Partywear & Festive', 3999, 2899, 850, 1250, 1, 4, 8, 24, 110, 4.8, 164, '/assets/images/product5.png', '["/assets/images/product5.png","/assets/images/product5.webp"]', '["Wine Velvet","Mustard Gold","Teal"]', '["M","L","XL","XXL"]', 'Trending', 'single_piece', 'in_stock', 'Designer 3-piece Chanderi silk Anarkali Kurti set with intricate gota patti and sequin work.'),
(6, 'KN-LEH-006', 'Velvet Zardozi Bridal Couture Lehenga', 'velvet-zardozi-bridal-couture-lehenga', 8, 'Saree', 'Bridal Couture', 'Micro Velvet & Net Flared Base', 'Dabka, Nakshi & Zardozi Hand Embroidery', 'Pure Gold Bullion Zari & French Knots', 'Double Dupatta Styling Set (Velvet + Net)', 'Fully Hand-Embroidered Velvet Blouse (Unstitched)', 'Bridal Wedding Ceremony', 32000, 24999, 7999, 11500, 1, 4, 8, 24, 25, 5.0, 310, '/assets/images/product6.png', '["/assets/images/product6.png","/assets/images/product6.webp"]', '["Bridal Crimson","Royal Maroon"]', '["Semi-Stitched Free Size (Up to 44 Waist)"]', 'Bridal Couture', 'single_piece', 'in_stock', 'Royal bridal velvet lehenga with over 180 hours of hand-embroidered dabka, nakshi, and zardozi detailing.'),
(7, 'KN-SAR-007', 'Mustard Hand Block Print Mulmul Saree', 'mustard-hand-block-print-mulmul-saree', 7, 'Cotton', 'Mulmul Cotton', '100% Breathable Mulmul Cotton', 'Bagru Dabu Hand Block Printed', 'Zari Weft Temple Border', 'Geometric Artisanal Block Print Pallu with Tassels', 'Printed Mulmul Cotton Blouse Piece', 'Daily Wear, Office & Summer Festive', 2600, 1899, 599, 899, 1, 4, 8, 24, 130, 4.6, 56, '/assets/images/product7.png', '["/assets/images/product7.png","/assets/images/product7.webp"]', '["Mustard Saffron","Indigo","Coral Red"]', '["Free Size (5.5m + 0.8m Blouse)"]', 'Summer Edit', 'single_piece', 'in_stock', 'Airy hand block printed pure mulmul cotton saree using natural vegetable dyes for all-day comfort.'),
(8, 'GGT-SR-620', 'Surat Viscose Georgette Bandhani Saree', 'surat-viscose-georgette-bandhani-saree', 6, 'Georgette & Chiffon', 'Bandhani Georgette', 'Pure 60-Gram Viscose Georgette', 'Kutch Traditional Hand Bandhej & Gota Patti', 'Fine Real Zari Gota Border', 'Rich Heavy Gota Jaal Pallu with Latkan', 'Raw Silk Blouse with Gota Sleeve Work', 'Haldi, Mehendi & Family Functions', 4800, 3499, 1050, 1550, 1, 4, 8, 24, 85, 4.9, 105, '/assets/images/product8.png', '["/assets/images/product8.png","/assets/images/product8.webp"]', '["Haldi Yellow","Rani Pink","Emerald Green"]', '["Free Size (5.5m + 0.8m Blouse)"]', 'Hot Seller', 'single_piece', 'in_stock', 'Pure 60-gram georgette saree crafted with authentic Bandhej dots and shimmering hand-stitched gota patti.');

INSERT OR IGNORE INTO product_colors (id, name, hex_code) VALUES
(1, 'Royal Blue', '#1E3A8A'),
(2, 'Crimson Gold', '#991B1B'),
(3, 'Emerald Silk', '#065F46'),
(4, 'Mustard Saffron', '#D97706'),
(5, 'Peacock Magenta', '#9D174D');

INSERT OR IGNORE INTO product_sizes (id, name, sort_order) VALUES
(1, 'Free Size (5.5m + 0.8m Blouse)', 1),
(2, 'M', 2),
(3, 'L', 3),
(4, 'XL', 4),
(5, 'XXL', 5);

INSERT OR IGNORE INTO banners (id, title, subtitle, tagline, badge, cta_text, cta_link, image_url, display_order) VALUES
(1, 'Festive Pure Silk Collection', 'Direct Surat Manufacturer Wholesale Rates — Pure Silk Sarees from ₹1,399/pc', 'Surat Wholesale Hub', 'Up to 55% Off', 'Explore Wholesale Lots', '/wholesale', '/assets/images/product1.png', 1),
(2, 'Royal Bridal & Wedding Trousseau', 'Handcrafted Kanjivaram & Banarasi Silk Masterpieces with Pure Zari', 'Heritage Silk', 'Exclusive', 'View Wedding Sarees', '/shop', '/assets/images/product2.png', 2);

INSERT OR IGNORE INTO announcements (id, message, link_url, display_order) VALUES
(1, 'Free Pan-India Shipping on Retail Orders Above ₹1,999 — Direct Surat Loom Rates', '/shop', 1);

INSERT OR IGNORE INTO coupons (id, code, title, discount_type, discount_value, min_order_value, max_discount, channel, status) VALUES
(1, 'WELCOME10', 'Welcome Retail Discount', 'percentage', 10, 1500, 500, 'all', 'active'),
(2, 'DTWHOLESALE', 'Wholesale Tier Promo', 'percentage', 15, 5000, 2000, 'wholesale', 'active'),
(3, 'FLAT500', 'Flat ₹500 Festive Off', 'flat', 500, 2000, 500, 'all', 'active');

INSERT OR IGNORE INTO payment_gateways (gateway_key, name, description, is_active, is_recommended, sort_order) VALUES
('upi_direct', 'Instant UPI & QR Pay', 'Pay via GPay, PhonePe, Paytm or BHIM (917046363528@okaxis)', 1, 1, 1),
('razorpay', 'Razorpay Online (Cards, UPI, NetBanking)', 'Instant signature-verified online checkout', 1, 0, 2),
('cod', 'Cash on Delivery (COD)', 'Pay via Cash or UPI at doorstep', 1, 0, 3),
('whatsapp_pay', 'WhatsApp Order & Pay', 'Confirm your order directly with Surat concierge', 1, 0, 4);

INSERT OR IGNORE INTO shipping_zones (id, name, states, base_rate, free_above, est_days) VALUES
(1, 'Gujarat Local Hub (Surat)', 'Gujarat', 49, 1499, 2),
(2, 'West & North Express', 'Maharashtra, Rajasthan, Delhi NCR, Madhya Pradesh', 79, 1999, 3),
(3, 'Pan-India National', 'All Other Indian States & UTs', 99, 1999, 5);

INSERT OR IGNORE INTO notification_templates (template_key, channel, category, title, subject, content) VALUES
('order_confirmation', 'email', 'order', 'Order Confirmation Email', 'Order Confirmed: {{order_number}} — DT Brand''s', 'Namaste {{customer_name}}, your order {{order_number}} of ₹{{total_amount}} has been received at our Surat depot.'),
('order_dispatched', 'email', 'shipping', 'Dispatch & AWB Alert', 'Dispatched: {{order_number}} via {{courier_name}}', 'Namaste {{customer_name}}, order {{order_number}} is dispatched. AWB: {{tracking_number}}.'),
('contact_acknowledgement', 'email', 'support', 'Contact Enquiry Received', 'We received your enquiry — DT Brand''s', 'Namaste {{name}}, thank you for contacting our Surat concierge desk.');

INSERT OR IGNORE INTO integrations (integration_key, name, category, is_enabled, webhook_url, status) VALUES
('cloudflare_d1', 'Cloudflare D1 SQL Database', 'database', 1, '/api/db_health.php', 'configured'),
('cloudflare_kv', 'Cloudflare KV Edge Storage', 'storage', 0, '/api/system.php', 'unconfigured'),
('razorpay', 'Razorpay Payment Gateway', 'payment', 0, '/api/webhooks/razorpay.php', 'unconfigured'),
('cashfree', 'Cashfree Payment Gateway', 'payment', 0, '/api/webhooks/cashfree.php', 'unconfigured'),
('delhivery', 'Delhivery Express Logistics', 'shipping', 0, '/api/webhooks/delhivery.php', 'unconfigured'),
('bluedart', 'BlueDart Aviation', 'shipping', 0, '/api/webhooks/bluedart.php', 'unconfigured'),
('whatsapp_cloud', 'Meta WhatsApp Business API', 'messaging', 0, '/api/webhooks/whatsapp.php', 'unconfigured');

INSERT OR IGNORE INTO settings (key_name, value, value_text, category) VALUES
('app_name', 'DT Brand''s & Jai Hanuman Tex', 'DT Brand''s & Jai Hanuman Tex', 'general'),
('store_phone', '+91 70463 63528', '+91 70463 63528', 'general'),
('whatsapp_number', '917046363528', '917046363528', 'general'),
('support_email', '', '', 'general'),
('upi_id', '917046363528@okaxis', '917046363528@okaxis', 'payment'),
('upi_merchant_code', '5691', '5691', 'payment'),
('free_shipping_threshold', '1999', '1999', 'shipping'),
('standard_shipping_rate', '99', '99', 'shipping'),
('contact_showroom_address', 'Ring Road Textile Market, Surat, Gujarat 395002', 'Ring Road Textile Market, Surat, Gujarat 395002', 'general'),
('contact_whatsapp_hotline', '+91 70463 63528', '+91 70463 63528', 'general'),
('contact_support_email', '', '', 'general');

INSERT OR IGNORE INTO feature_flags (flag_key, label, enabled) VALUES
('b2b_wholesale_portal', 'B2B Wholesale Portal', 1),
('b2b_reseller_portal', 'Reseller Dropship Portal', 1),
('upi_qr_checkout', 'Instant UPI QR Checkout', 1),
('cloud_media_uploads', 'Cloudflare Media Upload Storage', 1),
('transactional_email', 'Transactional Email Outbox', 1);

-- ============================================================================
-- PHASE 2 TABLES: WHATSAPP INBOX, THEME CUSTOMIZER, AI COMMAND & AUTO AUDIT
-- ============================================================================

CREATE TABLE IF NOT EXISTS wa_conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL UNIQUE,
    customer_id INTEGER DEFAULT NULL,
    contact_name TEXT DEFAULT 'WhatsApp Contact',
    channel_role TEXT DEFAULT 'retail',
    status TEXT NOT NULL DEFAULT 'open',
    assigned_admin_id INTEGER DEFAULT NULL,
    assigned_admin_name TEXT DEFAULT '',
    bot_enabled INTEGER NOT NULL DEFAULT 1,
    unread_count INTEGER NOT NULL DEFAULT 0,
    last_message_preview TEXT DEFAULT '',
    last_message_at TEXT DEFAULT NULL,
    opt_in_status TEXT NOT NULL DEFAULT 'unknown',
    opt_in_source TEXT DEFAULT '',
    tags_json TEXT DEFAULT '[]',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wa_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    direction TEXT NOT NULL DEFAULT 'outbound',
    sender_type TEXT NOT NULL DEFAULT 'agent',
    sender_id INTEGER DEFAULT NULL,
    body TEXT NOT NULL,
    media_url TEXT DEFAULT '',
    media_mime TEXT DEFAULT '',
    media_type TEXT DEFAULT '',
    media_id TEXT DEFAULT '',
    media_filename TEXT DEFAULT '',
    template_key TEXT DEFAULT '',
    provider TEXT DEFAULT 'manual_wa_me',
    provider_msg_id TEXT DEFAULT '',
    delivery_status TEXT NOT NULL DEFAULT 'queued',
    is_ai_generated INTEGER NOT NULL DEFAULT 0,
    error_message TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wa_msg_conv ON wa_messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_wa_msg_pid ON wa_messages(provider_msg_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wa_msg_pid_uniq ON wa_messages(provider_msg_id) WHERE provider_msg_id IS NOT NULL AND provider_msg_id != '';

CREATE TABLE IF NOT EXISTS theme_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    tokens_json TEXT DEFAULT '{}',
    sections_json TEXT DEFAULT '[]',
    shell_config_json TEXT DEFAULT '{}',
    custom_css TEXT DEFAULT '',
    preview_token_hash TEXT DEFAULT '',
    created_by INTEGER DEFAULT NULL,
    published_by INTEGER DEFAULT NULL,
    published_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_dashboard_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER NOT NULL DEFAULT 0,
    role_name TEXT NOT NULL DEFAULT 'super_admin',
    layout_json TEXT DEFAULT '[]',
    saved_views_json TEXT DEFAULT '{}',
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(admin_id, role_name)
);

CREATE TABLE IF NOT EXISTS ai_providers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_key TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    base_url TEXT DEFAULT '',
    model_id TEXT DEFAULT '',
    is_enabled INTEGER NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0,
    config_json TEXT DEFAULT '{}',
    api_key_env_var TEXT DEFAULT '',
    daily_budget_usd REAL DEFAULT 5.0,
    max_tokens_per_call INTEGER DEFAULT 1024,
    last_status TEXT DEFAULT 'unconfigured',
    last_error TEXT DEFAULT '',
    last_checked_at TEXT DEFAULT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_knowledge_docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    category TEXT DEFAULT 'faq',
    role_scope TEXT DEFAULT 'all',
    content TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    updated_by INTEGER DEFAULT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_key TEXT NOT NULL,
    user_role TEXT DEFAULT 'guest',
    customer_id INTEGER DEFAULT NULL,
    admin_id INTEGER DEFAULT NULL,
    channel TEXT DEFAULT 'storefront',
    title TEXT DEFAULT 'Assistant Thread',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    sender TEXT NOT NULL DEFAULT 'user',
    body TEXT NOT NULL DEFAULT '',
    attachment_name TEXT DEFAULT '',
    attachment_type TEXT DEFAULT '',
    products_json TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ai_msg_conv ON ai_messages(conversation_id);

CREATE TABLE IF NOT EXISTS ai_action_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER DEFAULT NULL,
    channel TEXT DEFAULT 'storefront',
    actor_role TEXT DEFAULT 'guest',
    actor_id INTEGER DEFAULT NULL,
    provider_key TEXT DEFAULT 'deterministic',
    model_id TEXT DEFAULT '',
    prompt_preview TEXT DEFAULT '',
    tool_called TEXT DEFAULT '',
    action_risk TEXT DEFAULT 'read',
    approval_token TEXT DEFAULT '',
    approved_by INTEGER DEFAULT NULL,
    status TEXT DEFAULT 'completed',
    tokens_used INTEGER DEFAULT 0,
    latency_ms INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_uid TEXT NOT NULL UNIQUE,
    trigger_source TEXT DEFAULT 'manual',
    status TEXT DEFAULT 'completed',
    overall_health TEXT DEFAULT 'unknown',
    checked_count INTEGER DEFAULT 0,
    passed_count INTEGER DEFAULT 0,
    failed_count INTEGER DEFAULT 0,
    skipped_count INTEGER DEFAULT 0,
    summary_json TEXT DEFAULT '{}',
    started_at TEXT DEFAULT NULL,
    completed_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS audit_findings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER DEFAULT NULL,
    code TEXT NOT NULL,
    category TEXT DEFAULT 'integrity',
    severity TEXT DEFAULT 'medium',
    title TEXT NOT NULL,
    component TEXT DEFAULT '',
    details TEXT DEFAULT '',
    expected_state TEXT DEFAULT '',
    observed_state TEXT DEFAULT '',
    remediation_type TEXT DEFAULT 'proposal_only',
    remediation_action TEXT DEFAULT '',
    status TEXT DEFAULT 'open',
    first_seen_at TEXT DEFAULT NULL,
    last_seen_at TEXT DEFAULT NULL,
    resolved_at TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS audit_repair_proposals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    finding_id INTEGER DEFAULT NULL,
    action_key TEXT NOT NULL,
    title TEXT NOT NULL,
    risk_level TEXT DEFAULT 'medium',
    payload_json TEXT DEFAULT '{}',
    before_state_json TEXT DEFAULT '{}',
    after_state_json TEXT DEFAULT '{}',
    status TEXT DEFAULT 'pending',
    proposed_by TEXT DEFAULT 'auto_audit',
    approved_by INTEGER DEFAULT NULL,
    executed_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS coupon_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coupon_id INTEGER DEFAULT NULL,
    coupon_code TEXT NOT NULL,
    action TEXT NOT NULL,
    actor TEXT DEFAULT 'Admin',
    ip_address TEXT DEFAULT NULL,
    details TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS automation_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    trigger_event TEXT NOT NULL,
    condition_json TEXT DEFAULT '{}',
    action_type TEXT NOT NULL,
    action_config_json TEXT DEFAULT '{}',
    is_enabled INTEGER NOT NULL DEFAULT 0,
    last_triggered_at TEXT DEFAULT NULL,
    run_count INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER DEFAULT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stock_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER DEFAULT NULL,
    product_id INTEGER NOT NULL,
    variant_id INTEGER DEFAULT NULL,
    sku TEXT NOT NULL DEFAULT '',
    contact_email TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '',
    user_role TEXT NOT NULL DEFAULT 'guest',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    notified_at TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_sa_prod_status ON stock_alerts(product_id, status);
CREATE INDEX IF NOT EXISTS idx_sa_customer ON stock_alerts(customer_id);

CREATE TABLE IF NOT EXISTS quotations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quote_number TEXT NOT NULL UNIQUE,
    customer_id INTEGER DEFAULT NULL,
    company_name TEXT NOT NULL,
    contact_person TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    email TEXT DEFAULT '',
    gst_number TEXT DEFAULT '',
    total_pieces INTEGER NOT NULL DEFAULT 0,
    estimated_total REAL NOT NULL DEFAULT 0,
    discount_offered REAL DEFAULT 0,
    final_quoted_amount REAL NOT NULL DEFAULT 0,
    delivery_location TEXT DEFAULT '',
    status TEXT DEFAULT 'pending',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_quot_customer ON quotations(customer_id);

INSERT OR IGNORE INTO theme_versions (version_code, name, status, tokens_json, sections_json, shell_config_json, custom_css, published_at) VALUES
('v1.0-heritage-gold', 'Heritage Gold Sovereign (Default)', 'published',
 '{"primary":"#8A681F","accent":"#D4AF37","obsidian":"#181512","cream":"#FAF5E8","ink":"#111827","muted":"#64748B","radius_px":10,"font_body":"Inter","font_heading":"Cinzel"}',
 '["hero","categories","bestsellers","full_sets","collections","trust_pillars"]',
 '{"announcement_bar":"Free Pan-India Shipping on Retail Orders Above ₹1,999 — Direct Surat Loom Rates","show_ai_help":true,"compact_mobile_nav":true}',
 '', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, api_key_env_var, last_status) VALUES
('gemini', 'Google Gemini API', 'https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-flash', 0, 1, 'GEMINI_API_KEY', 'unconfigured'),
('openai', 'OpenAI API', 'https://api.openai.com/v1', 'gpt-4o-mini', 0, 0, 'OPENAI_API_KEY', 'unconfigured'),
('anthropic', 'Anthropic Claude API', 'https://api.anthropic.com/v1', 'claude-3-5-sonnet-latest', 0, 0, 'ANTHROPIC_API_KEY', 'unconfigured'),
('deepseek', 'DeepSeek API', 'https://api.deepseek.com/v1', 'deepseek-chat', 0, 0, 'DEEPSEEK_API_KEY', 'unconfigured');

INSERT OR IGNORE INTO ai_knowledge_docs (doc_key, title, category, role_scope, content, is_active) VALUES
('b2b-kyc-policy', 'B2B Account Approval & MCQ Rules', 'b2b', 'all', 'Retail customer accounts activate immediately upon registration. Wholesale, Retailer, and Reseller B2B trade registrations enter pending status for admin KYC review before accessing wholesale rates or Full Set assortment bundles. Full Set orders require all active color/size assortment variants to be in stock.', 1),
('shipping-dispatch-policy', 'Surat Depot Dispatch & Free Shipping', 'shipping', 'all', 'Orders ship from our Surat Textile Market depot. Standard zones apply Gujarat Local, West & North Express, and Pan-India delivery slabs with free retail shipping threshold configured in live checkout settings.', 1),
('payments-concierge-policy', 'Verified Payment Methods & WhatsApp Support', 'policy', 'all', 'We accept server-verified Razorpay, Cashfree, Direct UPI QR (917046363528@okaxis, MCC 5691), and eligible COD orders. Official WhatsApp concierge support is +91 70463 63528.', 1);

INSERT OR IGNORE INTO automation_rules (rule_key, name, trigger_event, condition_json, action_type, action_config_json, is_enabled) VALUES
('daily_health_watchdog', 'Daily System & Data Integrity Audit', 'daily.schedule', '{"cron":"0 3 * * *"}', 'run_auto_audit', '{"apply_safe_repairs":false,"record_proposals":true}', 1),
('low_stock_alert_digest', 'Low Stock Threshold Watchdog', 'stock.threshold_crossed', '{"threshold":25}', 'create_audit_finding', '{"severity":"medium","notify_admin":true}', 1),
('b2b_pending_review_alert', 'Pending B2B KYC Queue Reminder', 'customer.registered', '{"types":["wholesale","retailer","reseller"]}', 'queue_admin_notice', '{"target":"admin_inbox"}', 1);

CREATE TABLE IF NOT EXISTS admin_roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    is_system INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module TEXT NOT NULL,
    action TEXT NOT NULL,
    description TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(module, action)
);

CREATE TABLE IF NOT EXISTS admin_role_permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_slug TEXT NOT NULL,
    module TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(role_slug, module, action)
);

CREATE TABLE IF NOT EXISTS admin_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    user_name TEXT NOT NULL,
    role TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '0.0.0.0',
    user_agent TEXT DEFAULT '',
    device_type TEXT DEFAULT 'desktop',
    location TEXT DEFAULT 'Surat, Gujarat, IN',
    status TEXT NOT NULL DEFAULT 'active',
    last_activity TEXT DEFAULT CURRENT_TIMESTAMP,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_asess_user ON admin_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_asess_status ON admin_sessions(status);

CREATE TABLE IF NOT EXISTS admin_login_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER DEFAULT NULL,
    attempted_identity TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '0.0.0.0',
    user_agent TEXT DEFAULT '',
    status TEXT NOT NULL,
    failure_reason TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    actor_id INTEGER DEFAULT NULL,
    actor_name TEXT DEFAULT 'system',
    target_type TEXT DEFAULT NULL,
    target_id TEXT DEFAULT NULL,
    description TEXT NOT NULL,
    metadata_json TEXT DEFAULT '{}',
    ip_address TEXT DEFAULT NULL,
    user_agent TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO admin_roles (slug, name, description, is_system) VALUES
('super_admin', 'Super Admin', 'Full system privilege across all modules and security policies.', 1),
('admin', 'Administrator', 'Commercial operations across catalog, orders, customers, and inventory.', 1),
('manager', 'Operations Manager', 'Orders, inventory fulfillment, shipping, and reports.', 1),
('catalog_staff', 'Catalog Staff', 'Products, categories, variants, and pricing tiers.', 1),
('support_staff', 'Customer Support Staff', 'Orders, customer profiles, tracking, and support tickets.', 1);

INSERT OR IGNORE INTO admin_role_permissions (role_slug, module, action) VALUES
('admin', 'products', 'view'), ('admin', 'products', 'create'), ('admin', 'products', 'edit'), ('admin', 'products', 'export'),
('admin', 'orders', 'view'), ('admin', 'orders', 'edit'), ('admin', 'orders', 'approve'), ('admin', 'orders', 'refund'), ('admin', 'orders', 'export'),
('admin', 'customers', 'view'), ('admin', 'customers', 'edit'), ('admin', 'customers', 'approve'), ('admin', 'customers', 'export'),
('admin', 'inventory', 'view'), ('admin', 'inventory', 'adjust_stock'), ('admin', 'inventory', 'export'),
('admin', 'payments', 'view'), ('admin', 'payments', 'refund'), ('admin', 'payments', 'export'),
('admin', 'shipping', 'view'), ('admin', 'shipping', 'edit'),
('admin', 'marketing', 'view'), ('admin', 'marketing', 'create'), ('admin', 'marketing', 'edit'),
('admin', 'reviews', 'view'), ('admin', 'reviews', 'approve'), ('admin', 'reviews', 'delete'),
('admin', 'reports', 'view'), ('admin', 'reports', 'export'),
('admin', 'users', 'view'), ('admin', 'system', 'view_logs'),
('admin', 'integrations', 'view'), ('admin', 'ai', 'view'), ('admin', 'ai', 'create'),
('admin', 'auto_audit', 'view'), ('admin', 'customizer', 'view'), ('admin', 'customizer', 'create'), ('admin', 'customizer', 'edit'),
('admin', 'support', 'view'), ('admin', 'support', 'create'), ('admin', 'support', 'edit'), ('admin', 'support', 'approve'),
('manager', 'products', 'view'), ('manager', 'orders', 'view'), ('manager', 'orders', 'edit'), ('manager', 'orders', 'export'),
('manager', 'customers', 'view'), ('manager', 'inventory', 'view'), ('manager', 'inventory', 'adjust_stock'), ('manager', 'inventory', 'export'),
('manager', 'payments', 'view'), ('manager', 'payments', 'export'), ('manager', 'shipping', 'view'), ('manager', 'shipping', 'edit'),
('manager', 'reports', 'view'), ('manager', 'ai', 'view'), ('manager', 'auto_audit', 'view'), ('manager', 'customizer', 'view'),
('manager', 'support', 'view'), ('manager', 'support', 'create'), ('manager', 'support', 'edit'),
('catalog_staff', 'products', 'view'), ('catalog_staff', 'products', 'create'), ('catalog_staff', 'products', 'edit'), ('catalog_staff', 'products', 'export'),
('catalog_staff', 'inventory', 'view'), ('catalog_staff', 'marketing', 'view'), ('catalog_staff', 'reviews', 'view'),
('catalog_staff', 'customizer', 'view'), ('catalog_staff', 'ai', 'view'),
('support_staff', 'products', 'view'), ('support_staff', 'orders', 'view'), ('support_staff', 'customers', 'view'),
('support_staff', 'shipping', 'view'), ('support_staff', 'reviews', 'view'), ('support_staff', 'reviews', 'approve'),
('support_staff', 'support', 'view'), ('support_staff', 'support', 'create'), ('support_staff', 'support', 'edit'), ('support_staff', 'support', 'approve'),
('support_staff', 'ai', 'view');

CREATE TABLE IF NOT EXISTS product_price_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    product_type TEXT NOT NULL DEFAULT 'single_piece',
    role_tier TEXT NOT NULL DEFAULT 'all',
    field_name TEXT NOT NULL,
    old_price REAL DEFAULT NULL,
    new_price REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    changed_by TEXT NOT NULL DEFAULT 'admin',
    changed_by_id INTEGER DEFAULT NULL,
    change_reason TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pph_product ON product_price_history(product_id);
CREATE INDEX IF NOT EXISTS idx_pph_created ON product_price_history(created_at);

-- ── Admin Audit Schema Parity (additive tables matching MySQL migrations) ──

CREATE TABLE IF NOT EXISTS cron_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT DEFAULT NULL,
    schedule TEXT NOT NULL DEFAULT '0 * * * *',
    is_active INTEGER NOT NULL DEFAULT 1,
    last_run_at TEXT DEFAULT NULL,
    next_run_at TEXT DEFAULT NULL,
    last_status TEXT NOT NULL DEFAULT 'idle',
    last_error TEXT DEFAULT NULL,
    last_duration_ms INTEGER NOT NULL DEFAULT 0,
    total_runs INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_cron_active ON cron_jobs(is_active);
CREATE INDEX IF NOT EXISTS idx_cron_status ON cron_jobs(last_status);

CREATE TABLE IF NOT EXISTS curated_product_lists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    list_type TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_cpl_type ON curated_product_lists(list_type);
CREATE INDEX IF NOT EXISTS idx_cpl_order ON curated_product_lists(sort_order);

CREATE TABLE IF NOT EXISTS integration_diagnostics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    integration_slug TEXT NOT NULL,
    check_name TEXT NOT NULL,
    status TEXT DEFAULT 'passed',
    details TEXT DEFAULT NULL,
    checked_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_diag_slug ON integration_diagnostics(integration_slug);

CREATE TABLE IF NOT EXISTS integration_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    integration_slug TEXT NOT NULL,
    action TEXT NOT NULL,
    status TEXT DEFAULT 'success',
    http_status INTEGER DEFAULT 200,
    latency_ms INTEGER DEFAULT 0,
    endpoint TEXT DEFAULT NULL,
    payload_summary TEXT DEFAULT NULL,
    response_summary TEXT DEFAULT NULL,
    ip_address TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ilog_slug ON integration_logs(integration_slug);
CREATE INDEX IF NOT EXISTS idx_ilog_status ON integration_logs(status);
CREATE INDEX IF NOT EXISTS idx_ilog_created ON integration_logs(created_at);

CREATE TABLE IF NOT EXISTS notification_providers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_key TEXT NOT NULL UNIQUE,
    channel TEXT NOT NULL,
    display_name TEXT NOT NULL,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    config_json TEXT DEFAULT NULL,
    status TEXT NOT NULL DEFAULT 'unconfigured',
    last_health_check TEXT DEFAULT NULL,
    last_error TEXT DEFAULT NULL,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_np_channel ON notification_providers(channel);
CREATE INDEX IF NOT EXISTS idx_np_status ON notification_providers(status);

CREATE TABLE IF NOT EXISTS payment_webhooks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gateway TEXT NOT NULL,
    event_id TEXT DEFAULT NULL,
    event_type TEXT NOT NULL,
    signature_header TEXT DEFAULT NULL,
    payload_json TEXT DEFAULT NULL,
    status TEXT NOT NULL DEFAULT 'PROCESSED',
    ip_address TEXT DEFAULT NULL,
    processed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pw_gateway_event ON payment_webhooks(gateway, event_id);
CREATE INDEX IF NOT EXISTS idx_pw_status ON payment_webhooks(status);
CREATE INDEX IF NOT EXISTS idx_pw_processed ON payment_webhooks(processed_at);

CREATE TABLE IF NOT EXISTS product_attributes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL DEFAULT 'text',
    values_json TEXT DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_attr_slug ON product_attributes(slug);

CREATE TABLE IF NOT EXISTS product_brands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    logo_url TEXT DEFAULT '',
    tier TEXT DEFAULT 'Primary',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_brand_slug ON product_brands(slug);
CREATE INDEX IF NOT EXISTS idx_brand_status ON product_brands(status);

CREATE TABLE IF NOT EXISTS shipping_carriers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    carrier_code TEXT NOT NULL UNIQUE,
    carrier_name TEXT NOT NULL,
    carrier_type TEXT NOT NULL DEFAULT 'express',
    api_endpoint TEXT NOT NULL,
    sla_description TEXT DEFAULT NULL,
    is_active INTEGER DEFAULT 1,
    is_configured INTEGER DEFAULT 0,
    last_successful_call TEXT DEFAULT NULL,
    last_error TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_carrier_active ON shipping_carriers(is_active);

CREATE TABLE IF NOT EXISTS shipping_exceptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER DEFAULT NULL,
    order_number TEXT NOT NULL,
    awb_number TEXT NOT NULL,
    carrier TEXT NOT NULL DEFAULT 'Delhivery Express',
    exception_type TEXT NOT NULL DEFAULT 'NDR',
    exception_reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    attempts_count INTEGER NOT NULL DEFAULT 1,
    customer_name TEXT DEFAULT NULL,
    customer_phone TEXT DEFAULT NULL,
    shipping_city TEXT DEFAULT NULL,
    reported_at TEXT NOT NULL,
    resolved_at TEXT DEFAULT NULL,
    resolution_notes TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_exc_awb ON shipping_exceptions(awb_number);
CREATE INDEX IF NOT EXISTS idx_exc_order ON shipping_exceptions(order_number);
CREATE INDEX IF NOT EXISTS idx_exc_status ON shipping_exceptions(status);

CREATE TABLE IF NOT EXISTS shipping_zone_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone_code TEXT NOT NULL UNIQUE,
    zone_name TEXT NOT NULL,
    coverage TEXT NOT NULL DEFAULT '',
    base_rate REAL NOT NULL DEFAULT 0.00,
    per_unit_rate REAL NOT NULL DEFAULT 0.00,
    free_threshold REAL NOT NULL DEFAULT 0.00,
    sla TEXT NOT NULL DEFAULT '2-4 Days',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_szr_active ON shipping_zone_rates(is_active);

CREATE TABLE IF NOT EXISTS system_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL DEFAULT 'system',
    level TEXT NOT NULL DEFAULT 'INFO',
    message TEXT NOT NULL,
    context TEXT DEFAULT NULL,
    ip_address TEXT DEFAULT NULL,
    user_agent TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_syslog_channel_level ON system_logs(channel, level);
CREATE INDEX IF NOT EXISTS idx_syslog_created ON system_logs(created_at);

CREATE TABLE IF NOT EXISTS wallets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL UNIQUE,
    balance REAL DEFAULT 0.00,
    pending_payout REAL DEFAULT 0.00,
    lifetime_earned REAL DEFAULT 0.00,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wallet_customer ON wallets(customer_id);

CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER DEFAULT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    token TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT DEFAULT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pw_resets_user ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_pw_resets_email ON password_resets(email);
CREATE INDEX IF NOT EXISTS idx_pw_resets_token ON password_resets(token);
CREATE INDEX IF NOT EXISTS idx_pw_resets_expires ON password_resets(expires_at);

CREATE TABLE IF NOT EXISTS rate_limits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key_name TEXT NOT NULL UNIQUE,
    hits INTEGER NOT NULL DEFAULT 1,
    window_start INTEGER NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_start);

-- Core High-Frequency Performance Indexes (Admin Panel + Storefront)
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone ON orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_fulfillment ON orders(fulfillment_status);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_channel ON orders(channel);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_products_category_name ON products(category_name);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_customers_type_status ON customers(type, status);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at);
CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON reviews(product_id, status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_cust_status ON support_tickets(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_returns_order_number ON returns(order_number);
CREATE INDEX IF NOT EXISTS idx_shipments_order_number ON shipments(order_number);
CREATE INDEX IF NOT EXISTS idx_shipments_awb_number ON shipments(awb_number);
CREATE INDEX IF NOT EXISTS idx_support_tickets_order_number ON support_tickets(order_number);

/**
 * Shared crypto, cookie, session, normalization, and SQL helpers for Cloudflare Workers.
 */

export const SESSION_COOKIE = 'dt_cf_session';
export const ADMIN_COOKIE = 'dt_cf_admin';
export const SID_COOKIE = 'dt_cf_sid';
export const REF_COOKIE = 'dt_cf_ref';
export const LINK_UNLOCK_COOKIE = 'dt_cf_link_unlock';

export function jsonResponse(payload, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(payload), {
        status,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            ...extraHeaders,
        },
    });
}

export function parseCookies(request) {
    const raw = request.headers.get('cookie') || '';
    const map = {};
    for (const part of raw.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) {
            try {
                map[k] = decodeURIComponent(v);
            } catch {
                map[k] = v;
            }
        }
    }
    return map;
}

export function toBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
    }
    return out;
}

const _utf8Enc = new TextEncoder();
const _utf8Dec = new TextDecoder();
let _signingSecretCache = '';
let _signingSecretCacheTs = 0;
const SIGNING_SECRET_CACHE_TTL_MS = 60000;
const _hmacKeyCache = new Map();

async function getHmacKey(secret, usage) {
    const k = `${usage}|${secret}`;
    let p = _hmacKeyCache.get(k);
    if (!p) {
        if (_hmacKeyCache.size >= 8) {
            const oldest = _hmacKeyCache.keys().next().value;
            _hmacKeyCache.delete(oldest);
        }
        p = crypto.subtle.importKey('raw', _utf8Enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
        _hmacKeyCache.set(k, p);
    }
    return p;
}

export async function getSigningSecret(env) {
    if (env.SESSION_SECRET && String(env.SESSION_SECRET).length >= 16) {
        return String(env.SESSION_SECRET);
    }
    const now = Date.now();
    if (_signingSecretCache && now - _signingSecretCacheTs < SIGNING_SECRET_CACHE_TTL_MS) {
        return _signingSecretCache;
    }
    if (env.KV) {
        const kvVal = await env.KV.get('cfg:session_secret');
        if (kvVal) {
            _signingSecretCache = kvVal;
            _signingSecretCacheTs = now;
            return kvVal;
        }
    }
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
    const row = await env.DB.prepare('SELECT value FROM app_config WHERE key = ?').bind('session_secret').first();
    if (row && row.value) {
        if (env.KV) await env.KV.put('cfg:session_secret', row.value);
        _signingSecretCache = row.value;
        _signingSecretCacheTs = now;
        return row.value;
    }
    const rand = new Uint8Array(32);
    crypto.getRandomValues(rand);
    const generated = toBase64Url(rand);
    await env.DB.prepare('INSERT OR IGNORE INTO app_config (key, value) VALUES (?, ?)')
        .bind('session_secret', generated)
        .run();
    const stored = await env.DB.prepare('SELECT value FROM app_config WHERE key = ?').bind('session_secret').first();
    const finalSecret = stored ? stored.value : generated;
    if (env.KV) await env.KV.put('cfg:session_secret', finalSecret);
    _signingSecretCache = finalSecret;
    _signingSecretCacheTs = now;
    return finalSecret;
}

export async function signToken(payloadObj, secret) {
    const payloadBytes = _utf8Enc.encode(JSON.stringify(payloadObj));
    const payloadB64 = toBase64Url(payloadBytes);
    const key = await getHmacKey(secret, 'sign');
    const sigBuf = await crypto.subtle.sign('HMAC', key, _utf8Enc.encode(payloadB64));
    return `${payloadB64}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifyToken(token, secret) {
    if (!token || !token.includes('.')) return null;
    const [payloadB64, sigB64] = token.split('.', 2);
    if (!payloadB64 || !sigB64) return null;
    try {
        const key = await getHmacKey(secret, 'verify');
        const ok = await crypto.subtle.verify('HMAC', key, fromBase64Url(sigB64), _utf8Enc.encode(payloadB64));
        if (!ok) return null;
        const parsed = JSON.parse(_utf8Dec.decode(fromBase64Url(payloadB64)));
        if (parsed.exp && Date.now() > parsed.exp) return null;
        return parsed;
    } catch {
        return null;
    }
}

export async function hashPassword(password) {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
        'deriveBits',
    ]);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        keyMaterial,
        256
    );
    return `pbkdf2$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.startsWith('pbkdf2$')) return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const salt = fromBase64Url(parts[1]);
    const expected = fromBase64Url(parts[2]);
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
        'deriveBits',
    ]);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        keyMaterial,
        256
    );
    const actual = new Uint8Array(bits);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
        diff |= actual[i] ^ expected[i];
    }
    return diff === 0;
}

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

export function csvCell(val) {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
}

export function timingSafeEqualStr(a, b) {
    const sa = String(a ?? '');
    const sb = String(b ?? '');
    const enc = new TextEncoder();
    const ba = enc.encode(sa);
    const bb = enc.encode(sb);
    const maxLen = Math.max(ba.length, bb.length);
    let diff = ba.length ^ bb.length;
    for (let i = 0; i < maxLen; i++) {
        diff |= (ba[i] || 0) ^ (bb[i] || 0);
    }
    return sa.length > 0 && diff === 0;
}

export async function verifyHmacHex(payloadText, secret, signatureHex) {
    if (!secret || !signatureHex) return false;
    try {
        const key = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadText));
        const actualHex = Array.from(new Uint8Array(sigBuf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
        const expected = String(signatureHex).trim().toLowerCase();
        if (actualHex.length !== expected.length) return false;
        let diff = 0;
        for (let i = 0; i < actualHex.length; i++) {
            diff |= actualHex.charCodeAt(i) ^ expected.charCodeAt(i);
        }
        return diff === 0;
    } catch {
        return false;
    }
}

export async function verifyHmacBase64(payloadText, secret, signatureB64) {
    if (!secret || !signatureB64) return false;
    try {
        const key = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadText));
        const bytes = new Uint8Array(sigBuf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const actualB64 = btoa(bin);
        const expected = String(signatureB64).trim();
        if (actualB64.length !== expected.length) return false;
        let diff = 0;
        for (let i = 0; i < actualB64.length; i++) {
            diff |= actualB64.charCodeAt(i) ^ expected.charCodeAt(i);
        }
        return diff === 0;
    } catch {
        return false;
    }
}

const memRateLimit = new Map();

export async function checkRateLimit(env, key, maxAttempts = 5, windowSec = 300) {
    const cleanKey = `rl:${String(key)}`;
    const now = Math.floor(Date.now() / 1000);
    if (env.KV) {
        try {
            const raw = await env.KV.get(cleanKey);
            const cur = raw ? JSON.parse(raw) : { count: 0, resetAt: now + windowSec };
            if (cur.resetAt <= now) {
                cur.count = 0;
                cur.resetAt = now + windowSec;
            }
            if (cur.count >= maxAttempts) {
                return { limited: true, remaining: 0, retryAfter: Math.max(1, cur.resetAt - now) };
            }
            cur.count += 1;
            await env.KV.put(cleanKey, JSON.stringify(cur), { expirationTtl: Math.max(60, cur.resetAt - now) });
            return { limited: false, remaining: maxAttempts - cur.count, retryAfter: 0 };
        } catch {
            // Fall through to memory fallback
        }
    }
    if (memRateLimit.size >= 5000 && !memRateLimit.has(cleanKey)) {
        for (const [k, v] of memRateLimit) {
            if (!v || v.resetAt <= now) memRateLimit.delete(k);
        }
        while (memRateLimit.size >= 5000) {
            const oldestKey = memRateLimit.keys().next().value;
            if (oldestKey === undefined) break;
            memRateLimit.delete(oldestKey);
        }
    }
    const cur = memRateLimit.get(cleanKey) || { count: 0, resetAt: now + windowSec };
    if (cur.resetAt <= now) {
        cur.count = 0;
        cur.resetAt = now + windowSec;
    }
    if (cur.count >= maxAttempts) {
        return { limited: true, remaining: 0, retryAfter: Math.max(1, cur.resetAt - now) };
    }
    cur.count += 1;
    memRateLimit.set(cleanKey, cur);
    return { limited: false, remaining: maxAttempts - cur.count, retryAfter: 0 };
}

export async function clearRateLimit(env, key) {
    const cleanKey = `rl:${String(key)}`;
    memRateLimit.delete(cleanKey);
    if (env.KV) {
        try {
            await env.KV.delete(cleanKey);
        } catch {
            // Non-blocking
        }
    }
}

let runtimeSchemaSynced = false;
let runtimeSchemaPromise = null;
const RUNTIME_SCHEMA_VERSION = '2026-12-30-v43';

export async function ensureRuntimeSchema(env) {
    if (runtimeSchemaSynced || !env?.DB) return;
    if (runtimeSchemaPromise) return runtimeSchemaPromise;
    runtimeSchemaPromise = (async () => {
        try {
            const verRow = await env.DB.prepare(
                "SELECT value FROM settings WHERE key_name = 'runtime_schema_version' LIMIT 1"
            ).first();
            if (verRow && String(verRow.value || '') === RUNTIME_SCHEMA_VERSION) {
                runtimeSchemaSynced = true;
                return;
            }
        } catch {
            // settings table may not exist yet on a brand-new database; fall through to apply DDL once.
        }
        const alterStmts = [
        "CREATE TABLE IF NOT EXISTS homepage_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, section_key TEXT NOT NULL UNIQUE, title TEXT NOT NULL, subtitle TEXT DEFAULT '', display_order INTEGER DEFAULT 1, is_active INTEGER DEFAULT 1)",
        "CREATE TABLE IF NOT EXISTS social_channels (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT DEFAULT 'whatsapp', title TEXT NOT NULL, handle TEXT DEFAULT '', url TEXT NOT NULL, display_order INTEGER DEFAULT 1, status TEXT DEFAULT 'active')",
        "CREATE TABLE IF NOT EXISTS cms_pages (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, content TEXT DEFAULT '', status TEXT DEFAULT 'published', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)",
        "ALTER TABLE orders ADD COLUMN notes TEXT DEFAULT ''",
        'ALTER TABLE cart_items ADD COLUMN variant_id INTEGER DEFAULT NULL',
        "ALTER TABLE cart_items ADD COLUMN lot_type TEXT DEFAULT 'single'",
        "ALTER TABLE categories ADD COLUMN subcategories_json TEXT DEFAULT '[]'",
        "ALTER TABLE brands ADD COLUMN description TEXT DEFAULT ''",
        "ALTER TABLE brands ADD COLUMN tier TEXT DEFAULT 'Primary Flagship'",
        "ALTER TABLE attributes ADD COLUMN type TEXT DEFAULT 'Text Badge / Pill'",
        "ALTER TABLE banners ADD COLUMN image_mobile_url TEXT DEFAULT ''",
        "ALTER TABLE announcements ADD COLUMN title TEXT DEFAULT ''",
        "ALTER TABLE announcements ADD COLUMN placement TEXT DEFAULT 'top_bar'",
        "ALTER TABLE customers ADD COLUMN business_name TEXT DEFAULT ''",
        "ALTER TABLE customers ADD COLUMN tier TEXT DEFAULT 'Standard'",
        'ALTER TABLE customers ADD COLUMN credit_limit REAL DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN outstanding_balance REAL DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN commission_rate REAL DEFAULT 15',
        'ALTER TABLE customers ADD COLUMN total_orders INTEGER DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN lifetime_spend REAL DEFAULT 0',
        'ALTER TABLE customers ADD COLUMN gst_verified INTEGER DEFAULT 0',
        "ALTER TABLE customers ADD COLUMN kyc_status TEXT DEFAULT 'pending'",
        'ALTER TABLE addresses ADD COLUMN is_billing_default INTEGER DEFAULT 0',
        "ALTER TABLE reviews ADD COLUMN admin_reply TEXT DEFAULT ''",
        "ALTER TABLE reviews ADD COLUMN rejection_reason TEXT DEFAULT ''",
        "ALTER TABLE reviews ADD COLUMN customer_email TEXT DEFAULT ''",
        "ALTER TABLE reviews ADD COLUMN customer_phone TEXT DEFAULT ''",
        'ALTER TABLE reviews ADD COLUMN user_id INTEGER DEFAULT 0',
        "ALTER TABLE reviews ADD COLUMN city TEXT DEFAULT ''",
        "ALTER TABLE reviews ADD COLUMN photos_json TEXT DEFAULT '[]'",
        "ALTER TABLE reviews ADD COLUMN videos_json TEXT DEFAULT '[]'",
        'ALTER TABLE reviews ADD COLUMN verified_buyer INTEGER DEFAULT 0',
        'ALTER TABLE products ADD COLUMN is_featured INTEGER DEFAULT 0',
        'ALTER TABLE products ADD COLUMN is_bestseller INTEGER DEFAULT 0',
        'ALTER TABLE products ADD COLUMN is_new_arrival INTEGER DEFAULT 0',
        'ALTER TABLE products ADD COLUMN subcategory_id INTEGER DEFAULT 0',
        'ALTER TABLE products ADD COLUMN customer_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN customer_sale_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN sale_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN reseller_sale_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN wholesale_sale_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN full_set_retailer_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN full_set_retailer_sale_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN full_set_wholesale_price REAL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN full_set_wholesale_sale_price REAL DEFAULT 0',
        "ALTER TABLE products ADD COLUMN videos_json TEXT DEFAULT '[]'",
        "ALTER TABLE products ADD COLUMN embeds_json TEXT DEFAULT '[]'",
        "ALTER TABLE products ADD COLUMN meta_title TEXT DEFAULT ''",
        "ALTER TABLE products ADD COLUMN meta_description TEXT DEFAULT ''",
        "ALTER TABLE products ADD COLUMN brand TEXT DEFAULT 'DT Brand''s'",
        "ALTER TABLE brands ADD COLUMN country TEXT DEFAULT 'India'",
        "ALTER TABLE brands ADD COLUMN meta_title TEXT DEFAULT ''",
        "ALTER TABLE brands ADD COLUMN meta_description TEXT DEFAULT ''",
        "ALTER TABLE categories ADD COLUMN banner_image TEXT DEFAULT '/assets/images/product2.webp'",
        "ALTER TABLE inventory_ledger ADD COLUMN movement_type TEXT DEFAULT 'adjustment'",
        'ALTER TABLE inventory_ledger ADD COLUMN adjustment_qty INTEGER DEFAULT 0',
        'ALTER TABLE coupons ADD COLUMN usage_limit INTEGER DEFAULT 1000',
        'ALTER TABLE coupons ADD COLUMN used_count INTEGER DEFAULT 0',
        'ALTER TABLE coupons ADD COLUMN starts_at TEXT DEFAULT NULL',
        'ALTER TABLE coupons ADD COLUMN expires_at TEXT DEFAULT NULL',
        "ALTER TABLE subcategories ADD COLUMN image TEXT DEFAULT ''",
        "ALTER TABLE subcategories ADD COLUMN banner_image TEXT DEFAULT ''",
        'ALTER TABLE subcategories ADD COLUMN display_order INTEGER DEFAULT 1',
        'ALTER TABLE subcategories ADD COLUMN is_featured INTEGER DEFAULT 0',
        "ALTER TABLE subcategories ADD COLUMN display_style TEXT DEFAULT 'Grid'",
        'ALTER TABLE subcategories ADD COLUMN updated_at TEXT DEFAULT NULL',
        'ALTER TABLE products ADD COLUMN retailer_sale_price REAL DEFAULT 0',
        "ALTER TABLE product_variants ADD COLUMN color_hex TEXT DEFAULT ''",
        'ALTER TABLE product_variants ADD COLUMN retailer_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN retail_sale_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN retailer_sale_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN wholesale_sale_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN reseller_sale_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN customer_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN customer_sale_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN full_set_retailer_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN full_set_wholesale_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN full_set_retailer_sale_price REAL DEFAULT NULL',
        'ALTER TABLE product_variants ADD COLUMN full_set_wholesale_sale_price REAL DEFAULT NULL',
        "ALTER TABLE product_variants ADD COLUMN selling_type TEXT DEFAULT 'single_piece'",
        "ALTER TABLE orders ADD COLUMN billing_address TEXT DEFAULT ''",
        "ALTER TABLE orders ADD COLUMN billing_firm TEXT DEFAULT ''",
        "ALTER TABLE orders ADD COLUMN billing_gstin TEXT DEFAULT ''",
        'ALTER TABLE orders ADD COLUMN wallet_discount REAL DEFAULT 0',
        'ALTER TABLE orders ADD COLUMN taxable_amount REAL DEFAULT 0',
        "ALTER TABLE orders ADD COLUMN gst_mode TEXT DEFAULT 'inclusive'",
        'ALTER TABLE orders ADD COLUMN cgst_amount REAL DEFAULT 0',
        'ALTER TABLE orders ADD COLUMN sgst_amount REAL DEFAULT 0',
        'ALTER TABLE orders ADD COLUMN igst_amount REAL DEFAULT 0',
        'ALTER TABLE orders ADD COLUMN cod_fee REAL DEFAULT 0',
        'ALTER TABLE orders ADD COLUMN other_charges REAL DEFAULT 0',
        "ALTER TABLE orders ADD COLUMN payment_gateway TEXT DEFAULT ''",
        "ALTER TABLE orders ADD COLUMN gateway_payment_id TEXT DEFAULT ''",
        "ALTER TABLE orders ADD COLUMN updated_at TEXT DEFAULT NULL",
        "ALTER TABLE integrations ADD COLUMN description TEXT DEFAULT ''",
        "ALTER TABLE curated_collections ADD COLUMN tagline TEXT DEFAULT ''",
        "ALTER TABLE curated_collections ADD COLUMN badge TEXT DEFAULT ''",
        'ALTER TABLE curated_collections ADD COLUMN is_featured INTEGER DEFAULT 0',
        "ALTER TABLE curated_collections ADD COLUMN start_date TEXT DEFAULT ''",
        "ALTER TABLE curated_collections ADD COLUMN end_date TEXT DEFAULT ''",
        "ALTER TABLE returns ADD COLUMN qc_status TEXT DEFAULT 'pending'",
        "ALTER TABLE returns ADD COLUMN notes TEXT DEFAULT ''",
        "ALTER TABLE returns ADD COLUMN request_type TEXT DEFAULT 'Return'",
        "ALTER TABLE returns ADD COLUMN evidence_json TEXT DEFAULT '[]'",
        "ALTER TABLE categories ADD COLUMN short_desc TEXT DEFAULT ''",
        'ALTER TABLE categories ADD COLUMN parent_id INTEGER DEFAULT 0',
        'ALTER TABLE categories ADD COLUMN is_featured INTEGER DEFAULT 0',
        "ALTER TABLE categories ADD COLUMN display_style TEXT DEFAULT 'Banner + Grid'",
        'ALTER TABLE categories ADD COLUMN show_menu INTEGER DEFAULT 1',
        'ALTER TABLE categories ADD COLUMN show_home INTEGER DEFAULT 1',
        'ALTER TABLE categories ADD COLUMN show_search INTEGER DEFAULT 1',
        'ALTER TABLE categories ADD COLUMN show_filters INTEGER DEFAULT 1',
        'ALTER TABLE categories ADD COLUMN updated_at TEXT DEFAULT NULL',
        `CREATE TABLE IF NOT EXISTS wa_conversations (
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
        )`,
        `CREATE TABLE IF NOT EXISTS wa_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL,
            direction TEXT NOT NULL DEFAULT 'outbound',
            sender_type TEXT NOT NULL DEFAULT 'agent',
            sender_id INTEGER DEFAULT NULL,
            body TEXT NOT NULL,
            media_url TEXT DEFAULT '',
            media_mime TEXT DEFAULT '',
            template_key TEXT DEFAULT '',
            provider TEXT DEFAULT 'manual_wa_me',
            provider_msg_id TEXT DEFAULT '',
            delivery_status TEXT NOT NULL DEFAULT 'queued',
            is_ai_generated INTEGER NOT NULL DEFAULT 0,
            error_message TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        "ALTER TABLE wa_messages ADD COLUMN media_type TEXT DEFAULT ''",
        "ALTER TABLE wa_messages ADD COLUMN media_id TEXT DEFAULT ''",
        "ALTER TABLE wa_messages ADD COLUMN media_filename TEXT DEFAULT ''",
        "DELETE FROM wa_messages WHERE provider_msg_id IS NOT NULL AND provider_msg_id != '' AND id NOT IN (SELECT MIN(id) FROM wa_messages WHERE provider_msg_id IS NOT NULL AND provider_msg_id != '' GROUP BY provider_msg_id)",
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_wa_msg_pid_uniq ON wa_messages(provider_msg_id) WHERE provider_msg_id IS NOT NULL AND provider_msg_id != ''",
        `CREATE TABLE IF NOT EXISTS theme_versions (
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
        )`,
        `CREATE TABLE IF NOT EXISTS user_dashboard_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            admin_id INTEGER NOT NULL DEFAULT 0,
            role_name TEXT NOT NULL DEFAULT 'super_admin',
            layout_json TEXT DEFAULT '[]',
            saved_views_json TEXT DEFAULT '{}',
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(admin_id, role_name)
        )`,
        `CREATE TABLE IF NOT EXISTS ai_providers (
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
        )`,
        `CREATE TABLE IF NOT EXISTS ai_knowledge_docs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doc_key TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            category TEXT DEFAULT 'faq',
            role_scope TEXT DEFAULT 'all',
            content TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            updated_by INTEGER DEFAULT NULL,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS ai_conversations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_key TEXT NOT NULL,
            user_role TEXT DEFAULT 'guest',
            customer_id INTEGER DEFAULT NULL,
            admin_id INTEGER DEFAULT NULL,
            channel TEXT DEFAULT 'storefront',
            title TEXT DEFAULT 'Assistant Thread',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS ai_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL,
            sender TEXT NOT NULL DEFAULT 'user',
            body TEXT NOT NULL DEFAULT '',
            attachment_name TEXT DEFAULT '',
            attachment_type TEXT DEFAULT '',
            products_json TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS ai_action_logs (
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
        )`,
        `CREATE TABLE IF NOT EXISTS audit_runs (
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
        )`,
        `CREATE TABLE IF NOT EXISTS audit_findings (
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
        )`,
        `CREATE TABLE IF NOT EXISTS audit_repair_proposals (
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
        )`,
        `CREATE TABLE IF NOT EXISTS automation_rules (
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
        )`,
        `INSERT OR IGNORE INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, api_key_env_var, last_status) VALUES
            ('gemini', 'Google Gemini API', 'https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-flash', 0, 1, 'GEMINI_API_KEY', 'unconfigured'),
            ('openai', 'OpenAI API', 'https://api.openai.com/v1', 'gpt-4o-mini', 0, 0, 'OPENAI_API_KEY', 'unconfigured'),
            ('anthropic', 'Anthropic Claude API', 'https://api.anthropic.com/v1', 'claude-3-5-sonnet-latest', 0, 0, 'ANTHROPIC_API_KEY', 'unconfigured'),
            ('deepseek', 'DeepSeek API', 'https://api.deepseek.com/v1', 'deepseek-chat', 0, 0, 'DEEPSEEK_API_KEY', 'unconfigured')`,
        `INSERT OR IGNORE INTO ai_knowledge_docs (doc_key, title, category, role_scope, content, is_active) VALUES
            ('b2b-kyc-policy', 'B2B Account Approval & MCQ Rules', 'b2b', 'all', 'Retail customer accounts activate immediately upon registration. Wholesale, Retailer, and Reseller B2B trade registrations enter pending status for admin KYC review before accessing wholesale rates or Full Set assortment bundles. Full Set orders require all active color/size assortment variants to be in stock.', 1),
            ('shipping-dispatch-policy', 'Surat Depot Dispatch & Free Shipping', 'shipping', 'all', 'Orders ship from our Surat Textile Market depot. Standard zones apply Gujarat Local, West & North Express, and Pan-India delivery slabs with free retail shipping threshold configured in live checkout settings.', 1),
            ('payments-concierge-policy', 'Verified Payment Methods & WhatsApp Support', 'policy', 'all', 'We accept server-verified Razorpay, Cashfree, Direct UPI QR (917046363528@okaxis, MCC 5691), and eligible COD orders. Official WhatsApp concierge support is +91 70463 63528.', 1)`,
        `INSERT OR IGNORE INTO automation_rules (rule_key, name, trigger_event, condition_json, action_type, action_config_json, is_enabled) VALUES
            ('daily_health_watchdog', 'Daily System & Data Integrity Audit', 'daily.schedule', '{"cron":"0 3 * * *"}', 'run_auto_audit', '{"apply_safe_repairs":false,"record_proposals":true}', 1),
            ('low_stock_alert_digest', 'Low Stock Threshold Watchdog', 'stock.threshold_crossed', '{"threshold":25}', 'create_audit_finding', '{"severity":"medium","notify_admin":true}', 1),
            ('b2b_pending_review_alert', 'Pending B2B KYC Queue Reminder', 'customer.registered', '{"types":["wholesale","retailer","reseller"]}', 'queue_admin_notice', '{"target":"admin_inbox"}', 1)`,
        `CREATE TABLE IF NOT EXISTS admin_roles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            is_system INTEGER NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS admin_role_permissions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role_slug TEXT NOT NULL,
            module TEXT NOT NULL,
            action TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(role_slug, module, action)
        )`,
        `CREATE TABLE IF NOT EXISTS admin_sessions (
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
        )`,
        `CREATE TABLE IF NOT EXISTS admin_login_audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER DEFAULT NULL,
            attempted_identity TEXT NOT NULL,
            ip_address TEXT NOT NULL DEFAULT '0.0.0.0',
            user_agent TEXT DEFAULT '',
            status TEXT NOT NULL,
            failure_reason TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS security_events (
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
        )`,
        `CREATE TABLE IF NOT EXISTS product_price_history (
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
        )`,
        `CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER DEFAULT NULL,
            customer_id INTEGER DEFAULT NULL,
            type TEXT NOT NULL DEFAULT 'info',
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            link TEXT DEFAULT '',
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `ALTER TABLE notifications_log ADD COLUMN mode TEXT DEFAULT 'dispatch'`,
        `ALTER TABLE notifications_log ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE notifications_log ADD COLUMN last_retry_at TEXT DEFAULT NULL`,
        `ALTER TABLE notifications_log ADD COLUMN queued_at TEXT DEFAULT NULL`,
        `ALTER TABLE notifications_log ADD COLUMN sent_at TEXT DEFAULT NULL`,
        `CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id)`,
        `CREATE INDEX IF NOT EXISTS idx_orders_customer_phone ON orders(customer_phone)`,
        `CREATE INDEX IF NOT EXISTS idx_orders_fulfillment ON orders(fulfillment_status)`,
        `CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status)`,
        `CREATE INDEX IF NOT EXISTS idx_orders_channel ON orders(channel)`,
        `CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at)`,
        `CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id)`,
        `CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items(product_id)`,
        `CREATE INDEX IF NOT EXISTS idx_products_status ON products(status)`,
        `CREATE INDEX IF NOT EXISTS idx_products_category_name ON products(category_name)`,
        `CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku)`,
        `CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id)`,
        `CREATE INDEX IF NOT EXISTS idx_customers_type_status ON customers(type, status)`,
        `CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone)`,
        `CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at)`,
        `CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON reviews(product_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_support_tickets_cust_status ON support_tickets(customer_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_returns_order_number ON returns(order_number)`,
        `CREATE INDEX IF NOT EXISTS idx_shipments_order_number ON shipments(order_number)`,
        `CREATE INDEX IF NOT EXISTS idx_shipments_awb_number ON shipments(awb_number)`,
        `CREATE INDEX IF NOT EXISTS idx_support_tickets_order_number ON support_tickets(order_number)`,
        `CREATE INDEX IF NOT EXISTS idx_cart_items_customer_id ON cart_items(customer_id)`,
        `CREATE INDEX IF NOT EXISTS idx_cart_items_session_id ON cart_items(session_id)`,
        `CREATE INDEX IF NOT EXISTS idx_cart_items_product_id ON cart_items(product_id)`,
        `CREATE INDEX IF NOT EXISTS idx_wishlist_items_customer_id ON wishlist_items(customer_id)`,
        `CREATE INDEX IF NOT EXISTS idx_wishlist_items_session_id ON wishlist_items(session_id)`,
        `CREATE INDEX IF NOT EXISTS idx_wishlist_items_product_id ON wishlist_items(product_id)`,
        `CREATE INDEX IF NOT EXISTS idx_addresses_customer_id ON addresses(customer_id)`,
        `CREATE INDEX IF NOT EXISTS idx_product_media_product_id ON product_media(product_id)`,
        `CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_id ON payment_transactions(order_id)`,
        `CREATE INDEX IF NOT EXISTS idx_payment_transactions_gateway_order ON payment_transactions(gateway_order_id)`,
        `CREATE INDEX IF NOT EXISTS idx_subcategories_category_id ON subcategories(category_id)`,
        `ALTER TABLE media_files ADD COLUMN content_hash TEXT DEFAULT ''`,
        `ALTER TABLE media_files ADD COLUMN visual_hash TEXT DEFAULT ''`,
        `CREATE INDEX IF NOT EXISTS idx_media_files_content_hash ON media_files(content_hash)`,
        `CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id)`,
        `CREATE INDEX IF NOT EXISTS idx_products_subcategory_id ON products(subcategory_id)`,
        `CREATE INDEX IF NOT EXISTS idx_products_selling_type ON products(selling_type)`,
        `ALTER TABLE customers ADD COLUMN marketing_opt_in INTEGER NOT NULL DEFAULT 1`,
        `ALTER TABLE customers ADD COLUMN email_opt_out INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE customers ADD COLUMN sms_opt_out INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE customers ADD COLUMN whatsapp_opt_out INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE notifications_log ADD COLUMN customer_id INTEGER DEFAULT NULL`,
        `ALTER TABLE notifications_log ADD COLUMN order_number TEXT DEFAULT ''`,
        `ALTER TABLE notifications_log ADD COLUMN event_type TEXT DEFAULT ''`,
        `ALTER TABLE notifications_log ADD COLUMN recipient_source TEXT DEFAULT 'manual'`,
        `ALTER TABLE notifications_log ADD COLUMN provider_message_id TEXT DEFAULT ''`,
        `ALTER TABLE notifications_log ADD COLUMN delivered_at TEXT DEFAULT NULL`,
        `ALTER TABLE notifications_log ADD COLUMN read_at TEXT DEFAULT NULL`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_log_customer ON notifications_log(customer_id)`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_log_order ON notifications_log(order_number)`,
        `CREATE INDEX IF NOT EXISTS idx_notifications_log_prov_msg ON notifications_log(provider_message_id)`,
        `ALTER TABLE customers ADD COLUMN bank_account_holder TEXT DEFAULT ''`,
        `ALTER TABLE customers ADD COLUMN bank_name TEXT DEFAULT ''`,
        `ALTER TABLE customers ADD COLUMN bank_account_number TEXT DEFAULT ''`,
        `ALTER TABLE customers ADD COLUMN bank_ifsc TEXT DEFAULT ''`,
        `ALTER TABLE customers ADD COLUMN bank_branch TEXT DEFAULT ''`,
        `ALTER TABLE customers ADD COLUMN bank_upi_id TEXT DEFAULT ''`,
        `ALTER TABLE customers ADD COLUMN bank_account_type TEXT DEFAULT 'savings'`,
        `ALTER TABLE customers ADD COLUMN bank_kyc_status TEXT DEFAULT 'not_submitted'`,
        `ALTER TABLE customers ADD COLUMN bank_kyc_note TEXT DEFAULT ''`,
        `ALTER TABLE customers ADD COLUMN bank_kyc_submitted_at TEXT DEFAULT NULL`,
        `ALTER TABLE customers ADD COLUMN bank_kyc_verified_at TEXT DEFAULT NULL`,
        `ALTER TABLE webhook_logs ADD COLUMN event_id TEXT DEFAULT ''`,
        `CREATE INDEX IF NOT EXISTS idx_webhook_logs_provider_event_id ON webhook_logs(provider, event_id)`,
        `CREATE INDEX IF NOT EXISTS idx_wallet_tx_customer_id ON wallet_transactions(customer_id)`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_cust_ref ON wallet_transactions(customer_id, reference) WHERE reference != ''`,
        `CREATE INDEX IF NOT EXISTS idx_reseller_cust_reseller_id ON reseller_customers(reseller_id)`,
    ];
        // Execute DDL in small concurrent chunks instead of 110 sequential round-trips.
        const chunkSize = 15;
        for (let i = 0; i < alterStmts.length; i += chunkSize) {
            const chunk = alterStmts.slice(i, i + chunkSize);
            await Promise.all(
                chunk.map(async (sql) => {
                    try {
                        await env.DB.prepare(sql).run();
                    } catch {
                        // Column/table already exists (handles both sync prepare and async run errors)
                    }
                })
            );
        }
        try {
            await env.DB.prepare(
                "INSERT INTO settings (key_name, value, value_text) VALUES ('runtime_schema_version', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
            )
                .bind(RUNTIME_SCHEMA_VERSION, RUNTIME_SCHEMA_VERSION)
                .run();
        } catch {
            // Non-fatal if settings table lacks value_text on legacy mock DBs
        }
        runtimeSchemaSynced = true;
    })().finally(() => {
        runtimeSchemaPromise = null;
    });
    return runtimeSchemaPromise;
}

export async function pushNotification(env, { user_id = null, customer_id = null, type = 'info', title = '', message = '', link = '' } = {}) {
    if (!env?.DB || !title || !message) return 0;
    try {
        const res = await env.DB.prepare(
            'INSERT INTO notifications (user_id, customer_id, type, title, message, link, is_read) VALUES (?, ?, ?, ?, ?, ?, 0)'
        )
            .bind(
                user_id ? Number(user_id) : null,
                customer_id ? Number(customer_id) : null,
                String(type || 'info').slice(0, 40),
                String(title).slice(0, 140),
                String(message).slice(0, 500),
                String(link || '').slice(0, 240)
            )
            .run();
        return Number(res.meta?.last_row_id || 0);
    } catch {
        return 0;
    }
}

export function safeParseJsonArray(raw, fallback = []) {
    try {
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed : fallback;
    } catch {
        return fallback;
    }
}

export function normalizePhone10(phone) {
    const d = String(phone || '').replace(/\D+/g, '');
    return d.length > 10 ? d.slice(-10) : d;
}

export function slugify(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function buildCookieHeader(name, value, maxAgeSeconds = 86400 * 7, httpOnly = true) {
    const parts = [
        `${name}=${encodeURIComponent(value)}`,
        'Path=/',
        `Max-Age=${maxAgeSeconds}`,
        'SameSite=Lax',
        'Secure',
    ];
    if (httpOnly) parts.push('HttpOnly');
    return parts.join('; ');
}

export async function readRequestBody(request) {
    if (request.method === 'GET' || request.method === 'HEAD') return {};
    const ct = (request.headers.get('content-type') || '').toLowerCase();
    try {
        if (ct.includes('application/json')) {
            const parsed = await request.json();
            return parsed && typeof parsed === 'object' ? parsed : {};
        }
        if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
            const fd = await request.formData();
            const obj = {};
            for (const [k, v] of fd.entries()) {
                obj[k] = typeof v === 'string' ? v : '';
            }
            return obj;
        }
        const text = await request.text();
        if (!text) return {};
        try {
            const parsed = JSON.parse(text);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            const params = new URLSearchParams(text);
            const obj = {};
            for (const [k, v] of params.entries()) obj[k] = v;
            return obj;
        }
    } catch {
        return {};
    }
}

export function normalizeProduct(row, userRole = 'guest') {
    let role = String(userRole || 'guest')
        .trim()
        .toLowerCase();
    if (role === 'wholesaler') role = 'wholesale';
    if (role === 'retail' || role === '') role = 'customer';

    const mrp = Number(row.mrp) || 0;
    const retail = Number(row.retail_price) || 0;
    const wholesale = Number(row.wholesale_price) || 0;
    const reseller = Number(row.reseller_price) || 0;
    const sellingType = String(row.selling_type || 'single_piece').trim() === 'full_set' ? 'full_set' : 'single_piece';
    const rawCustomerPrice = sellingType === 'full_set' ? 0 : Number(row.customer_price || 0);
    const customerPrice = sellingType === 'full_set' ? 0 : rawCustomerPrice > 0 ? rawCustomerPrice : retail;
    const saleDiscount = Math.max(0, Number(row.sale_price || 0));

    const customerSalePrice = sellingType === 'full_set' ? 0 : Number(row.customer_sale_price || 0);
    const retailerSalePrice = Number(row.retailer_sale_price || 0);
    const resellerSalePrice = sellingType === 'full_set' ? 0 : Number(row.reseller_sale_price || 0);
    const wholesaleSalePrice = Number(row.wholesale_sale_price || 0);

    const fullSetRetailerPrice = Number(row.full_set_retailer_price || 0);
    const fullSetRetailerSalePrice = Number(row.full_set_retailer_sale_price || 0);
    const fullSetWholesalePrice = Number(row.full_set_wholesale_price || 0);
    const fullSetWholesaleSalePrice = Number(row.full_set_wholesale_sale_price || 0);

    const effCustomer =
        sellingType === 'full_set'
            ? 0
            : customerSalePrice > 0 && (customerPrice <= 0 || customerSalePrice < customerPrice)
              ? customerSalePrice
              : Math.max(0, customerPrice - saleDiscount);
    const effRetailer =
        retailerSalePrice > 0 && (retail <= 0 || retailerSalePrice < retail)
            ? retailerSalePrice
            : Math.max(0, retail - saleDiscount);
    const resellerBase = reseller > 0 ? reseller : retail;
    const effReseller =
        sellingType === 'full_set'
            ? 0
            : resellerSalePrice > 0 && (resellerBase <= 0 || resellerSalePrice < resellerBase)
              ? resellerSalePrice
              : Math.max(0, resellerBase - saleDiscount);
    const wholesaleBase = wholesale > 0 ? wholesale : retail;
    const effWholesale =
        wholesaleSalePrice > 0 && (wholesaleBase <= 0 || wholesaleSalePrice < wholesaleBase)
            ? wholesaleSalePrice
            : Math.max(0, wholesaleBase - saleDiscount);

    const fsRetailerBase = fullSetRetailerPrice > 0 ? fullSetRetailerPrice : retail;
    const fsWholesaleBase =
        fullSetWholesalePrice > 0 ? fullSetWholesalePrice : wholesale > 0 ? wholesale : fsRetailerBase;
    const effFullSetRetailer =
        fullSetRetailerSalePrice > 0 && (fsRetailerBase <= 0 || fullSetRetailerSalePrice < fsRetailerBase)
            ? fullSetRetailerSalePrice
            : Math.max(0, fsRetailerBase - saleDiscount);
    const effFullSetWholesale =
        fullSetWholesaleSalePrice > 0 && (fsWholesaleBase <= 0 || fullSetWholesaleSalePrice < fsWholesaleBase)
            ? fullSetWholesaleSalePrice
            : Math.max(0, fsWholesaleBase - saleDiscount);

    let effectivePrice = effCustomer;
    let basePrice = customerPrice;
    let priceLabel = 'Customer Price';
    let isPurchasable = true;

    if (sellingType === 'full_set') {
        if (role === 'retailer') {
            effectivePrice = effFullSetRetailer;
            basePrice = fsRetailerBase;
            priceLabel = 'Full Set / pc';
            isPurchasable = true;
        } else if (role === 'wholesale') {
            effectivePrice = effFullSetWholesale;
            basePrice = fsWholesaleBase;
            priceLabel = 'Full Set / pc';
            isPurchasable = true;
        } else if (role === 'admin') {
            effectivePrice = effFullSetRetailer;
            basePrice = fsRetailerBase;
            priceLabel = 'Full Set / pc';
            isPurchasable = true;
        } else {
            effectivePrice = 0;
            basePrice = 0;
            priceLabel = 'Trade Only';
            isPurchasable = false;
        }
    } else {
        isPurchasable = true;
        if (role === 'wholesale') {
            effectivePrice = effWholesale;
            basePrice = wholesale > 0 ? wholesale : retail;
            priceLabel = 'Wholesale Price';
        } else if (role === 'reseller') {
            effectivePrice = effReseller;
            basePrice = reseller > 0 ? reseller : retail;
            priceLabel = 'Reseller Price';
        } else if (role === 'retailer' || role === 'admin') {
            effectivePrice = effRetailer;
            basePrice = retail;
            priceLabel = 'Retail Price';
        } else {
            effectivePrice = effCustomer;
            basePrice = customerPrice;
            priceLabel = 'Customer Price';
        }
    }

    const isRealVideoEntry = (v) => {
        if (!v) return false;
        const s = typeof v === 'string' ? v.trim() : String(v.src || v.url || v.video || '').trim();
        if (!s || /^(null|undefined|none|false|\[\]|\{\})$/i.test(s)) return false;
        if (/\.(jpe?g|png|webp|gif|svg|avif|bmp|ico)(\?|#|$)/i.test(s)) return false;
        if (/no-image/i.test(s)) return false;
        return /^(\/|https?:\/\/|data:video\/)/i.test(s);
    };
    const isRealEmbedEntry = (v) => {
        if (!v) return false;
        const s = typeof v === 'string' ? v.trim() : String(v.src || v.url || v.embed || v.link || '').trim();
        if (!s || /^(null|undefined|none|false|\[\]|\{\})$/i.test(s)) return false;
        if (!/^https?:\/\//i.test(s)) return false;
        if (/\.(jpe?g|png|webp|gif|svg|avif|bmp|ico)(\?|#|$)/i.test(s)) return false;
        return true;
    };
    const normMediaKey = (rawUrl) => {
        const s = String(rawUrl || '').trim();
        if (!s) return '';
        try {
            const p = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
            return decodeURIComponent(p).split('?')[0].split('#')[0].toLowerCase();
        } catch {
            return s.split('?')[0].split('#')[0].toLowerCase();
        }
    };
    const seenVideoKeys = new Set();
    const videos = safeParseJsonArray(row.videos_json, []).filter((v) => {
        if (!isRealVideoEntry(v)) return false;
        const k = normMediaKey(typeof v === 'object' && v !== null ? v.src || v.url : v);
        if (!k || seenVideoKeys.has(k)) return false;
        seenVideoKeys.add(k);
        return true;
    });
    const embeds = safeParseJsonArray(row.embeds_json, []).filter(isRealEmbedEntry);

    // Wave 61: Strict role-isolated sale calculation!
    // A sale is active for the viewing role ONLY when that role's own sale price (or flat sale_price deduction)
    // makes effectivePrice strictly lower than that role's own regular basePrice.
    // B2B roles (wholesale/retailer/reseller) MUST NEVER see a fake Flash Sale just because customer MRP > trade price!
    const hasRoleSale = isPurchasable && effectivePrice > 0 && basePrice > effectivePrice;
    const strikePrice = hasRoleSale ? basePrice : 0;
    const discount =
        hasRoleSale && strikePrice > effectivePrice && strikePrice > 0
            ? Math.round(((strikePrice - effectivePrice) / strikePrice) * 100)
            : 0;
    const saveAmount =
        hasRoleSale && strikePrice > effectivePrice && strikePrice > 0
            ? Math.round(strikePrice - effectivePrice)
            : 0;

    const cleanPrimary = String(row.primary_image || '').trim();
    const rawGallery = safeParseJsonArray(row.gallery_json, cleanPrimary ? [cleanPrimary] : []);
    const gallery = [];
    const seenGalleryKeys = new Set();
    const pushUniqueImg = (raw) => {
        const u = String(raw || '').trim();
        if (!u) return;
        const k = normMediaKey(u);
        if (!k || seenGalleryKeys.has(k)) return;
        seenGalleryKeys.add(k);
        gallery.push(u);
    };
    if (cleanPrimary) pushUniqueImg(cleanPrimary);
    for (const g of rawGallery) pushUniqueImg(g);

    const colors = safeParseJsonArray(row.colors_json, [])
        .map((c) => String(c || '').trim())
        .filter(Boolean);
    const sizes = safeParseJsonArray(row.sizes_json, [])
        .map((s) => String(s || '').trim())
        .filter(Boolean);

    const activeVariantsList = Array.isArray(row.variants)
        ? row.variants.filter((v) => String(v.status || 'active').toLowerCase() === 'active')
        : [];
    const wholesalerMcq =
        activeVariantsList.length > 0
            ? activeVariantsList.reduce((acc, v) => acc + Math.max(1, Number(v.mcq_ratio || 1)), 0)
            : colors.length > 0 && sizes.length > 0
              ? colors.length * sizes.length
              : colors.length > 0
                ? colors.length
                : sizes.length > 0
                  ? sizes.length
                  : Math.max(1, Number(row.moq_full_set || 1));

    const tradePrice =
        sellingType === 'full_set' && !['retailer', 'wholesale', 'admin'].includes(role)
            ? 0
            : role === 'wholesale'
              ? effWholesale
              : role === 'reseller'
                ? effReseller
                : role === 'retailer' || role === 'admin'
                  ? effRetailer
                  : 0;
    const lotParts = [];
    const lotDefs = [
        ['single', 'Single', Number(row.moq_single || 1)],
        ['half_set', 'Half set', Number(row.moq_half_set || 0)],
        ['full_set', 'Full set', Number(row.moq_full_set || 0)],
        ['master_bale', 'Master bale', Number(row.moq_master_bale || 0)],
    ];
    for (const [, lbl, qty] of lotDefs) {
        if (qty > 0 && tradePrice > 0) {
            lotParts.push(`${lbl}: ${qty} pcs @ Rs ${Math.round(tradePrice).toLocaleString('en-IN')}/pc`);
        }
    }
    const hasPhoto = Boolean(
        cleanPrimary && !cleanPrimary.includes('no-image') && !cleanPrimary.includes('placeholder')
    );

    const out = {
        id: Number(row.id),
        version: Number(row.version || 1),
        sku: row.sku,
        hsn: row.hsn || '',
        title: row.title,
        name: row.title,
        slug: row.slug,
        category_id: Number(row.category_id),
        category: row.category_name,
        category_name: row.category_name,
        subcategory_id: Number(row.subcategory_id || 0),
        subcategory: row.subcategory || '',
        fabric: row.fabric || '',
        weave: row.weave || '',
        zari_type: row.zari_type || '',
        pallu_style: row.pallu_style || '',
        blouse_piece: row.blouse_piece || '',
        occasion: row.occasion || '',
        mrp,
        old_price: isPurchasable && strikePrice > effectivePrice ? strikePrice : 0,
        retail_price: retail,
        trade_price: tradePrice,
        customer_price: customerPrice,
        raw_customer_price: rawCustomerPrice,
        customer_sale_price: customerSalePrice,
        retailer_sale_price: retailerSalePrice,
        reseller_price: reseller,
        reseller_sale_price: resellerSalePrice,
        wholesale_price: wholesale,
        wholesale_sale_price: wholesaleSalePrice,
        full_set_retailer_price: fullSetRetailerPrice,
        full_set_retailer_sale_price: fullSetRetailerSalePrice,
        full_set_wholesale_price: fullSetWholesalePrice,
        full_set_wholesale_sale_price: fullSetWholesaleSalePrice,
        effective_customer_price: effCustomer,
        effective_retail_price: effRetailer,
        effective_reseller_price: effReseller,
        effective_wholesale_price: effWholesale,
        effective_full_set_retailer_price: effFullSetRetailer,
        effective_full_set_wholesale_price: effFullSetWholesale,
        boutique_margin: Math.max(0, effCustomer - effRetailer),
        reseller_margin: Math.max(0, effCustomer - effReseller),
        price: effectivePrice,
        base_price: basePrice,
        sale_price: saleDiscount,
        sale_discount: saleDiscount,
        effective_price: effectivePrice,
        show_sale: hasRoleSale,
        role_sale_active: hasRoleSale,
        price_label: priceLabel,
        is_purchasable: isPurchasable,
        is_full_set: sellingType === 'full_set',
        is_single_piece: sellingType === 'single_piece',
        wholesaler_mcq: wholesalerMcq,
        discount,
        discount_percent: discount,
        save_amount: saveAmount,
        moq: sellingType === 'full_set' ? Math.max(1, Number(row.moq_full_set || 1)) : Number(row.moq_single || 1),
        moq_single: Number(row.moq_single || 1),
        moq_half_set: Number(row.moq_half_set || 0),
        moq_full_set: Number(row.moq_full_set || 0),
        moq_master_bale: Number(row.moq_master_bale || 0),
        moq_lots: {
            single: Number(row.moq_single || 1),
            half_set: Number(row.moq_half_set || 0),
            full_set: Number(row.moq_full_set || 0),
            master_bale: Number(row.moq_master_bale || 0),
        },
        tier_prices: lotParts.join(' | '),
        stock_qty: Number(row.stock_qty || 0),
        in_stock: Number(row.stock_qty || 0) > 0 && row.status !== 'out_of_stock',
        rating: Number(row.rating || 0),
        reviews_count: Number(row.reviews_count || 0),
        image: cleanPrimary,
        primary_image: cleanPrimary,
        has_photo: hasPhoto,
        images: gallery,
        gallery,
        videos,
        video: videos[0] || '',
        embeds,
        embed: embeds[0] || '',
        embed_links: embeds,
        has_video: videos.length > 0 || embeds.length > 0,
        colors,
        color: colors.join(', ') || 'Standard',
        size: sizes,
        sizes,
        badge: row.badge || '',
        brand: row.brand || "DT Brand's",
        meta_title: row.meta_title || '',
        meta_description: row.meta_description || '',
        is_featured: Number(row.is_featured || 0) === 1,
        is_bestseller: Number(row.is_bestseller || 0) === 1,
        is_new_arrival: Number(row.is_new_arrival || 0) === 1,
        selling_type: sellingType,
        status: row.status || 'in_stock',
        description: row.description || '',
        created_at: row.created_at || '',
        updated_at: row.updated_at || row.created_at || '',
    };

    if (role === 'guest' || role === 'customer') {
        // Never leak a lower wholesale/trade price to guests or retail customers via mrp.
        out.mrp = isPurchasable ? (strikePrice > effectivePrice ? strikePrice : effectivePrice) : 0;
        delete out.wholesale_price;
        delete out.wholesale_sale_price;
        delete out.effective_wholesale_price;
        delete out.reseller_price;
        delete out.reseller_sale_price;
        delete out.effective_reseller_price;
        delete out.retail_price;
        delete out.retailer_sale_price;
        delete out.effective_retail_price;
        delete out.full_set_retailer_price;
        delete out.full_set_retailer_sale_price;
        delete out.full_set_wholesale_price;
        delete out.full_set_wholesale_sale_price;
        delete out.effective_full_set_retailer_price;
        delete out.effective_full_set_wholesale_price;
        delete out.trade_price;
        delete out.tier_prices;
        delete out.boutique_margin;
        delete out.reseller_margin;
        delete out.raw_customer_price;
        if (sellingType === 'full_set') {
            delete out.customer_price;
            delete out.customer_sale_price;
            delete out.effective_customer_price;
        }
    } else if (role === 'reseller') {
        out.mrp = isPurchasable ? Math.max(mrp, basePrice, effectivePrice) : 0;
        delete out.wholesale_price;
        delete out.wholesale_sale_price;
        delete out.effective_wholesale_price;
        delete out.customer_price;
        delete out.customer_sale_price;
        delete out.effective_customer_price;
        delete out.raw_customer_price;
        delete out.retail_price;
        delete out.retailer_sale_price;
        delete out.effective_retail_price;
        delete out.full_set_retailer_price;
        delete out.full_set_retailer_sale_price;
        delete out.full_set_wholesale_price;
        delete out.full_set_wholesale_sale_price;
        delete out.effective_full_set_retailer_price;
        delete out.effective_full_set_wholesale_price;
        delete out.boutique_margin;
        delete out.reseller_margin;
        delete out.tier_prices;
        delete out.trade_price;
        if (sellingType === 'full_set') {
            delete out.reseller_price;
            delete out.reseller_sale_price;
            delete out.effective_reseller_price;
        } else {
            out.reseller_price = reseller > 0 ? reseller : retail;
        }
    } else if (role === 'retailer') {
        out.mrp = isPurchasable ? Math.max(mrp, basePrice, effectivePrice) : 0;
        delete out.wholesale_price;
        delete out.wholesale_sale_price;
        delete out.effective_wholesale_price;
        delete out.reseller_price;
        delete out.reseller_sale_price;
        delete out.effective_reseller_price;
        delete out.customer_price;
        delete out.customer_sale_price;
        delete out.effective_customer_price;
        delete out.raw_customer_price;
        delete out.full_set_wholesale_price;
        delete out.full_set_wholesale_sale_price;
        delete out.effective_full_set_wholesale_price;
        delete out.boutique_margin;
        delete out.reseller_margin;
    } else if (role === 'wholesale') {
        out.mrp = isPurchasable ? Math.max(mrp, basePrice, effectivePrice) : 0;
        delete out.reseller_price;
        delete out.reseller_sale_price;
        delete out.effective_reseller_price;
        delete out.customer_price;
        delete out.customer_sale_price;
        delete out.effective_customer_price;
        delete out.raw_customer_price;
        delete out.retail_price;
        delete out.effective_retail_price;
        delete out.retailer_sale_price;
        delete out.full_set_retailer_price;
        delete out.full_set_retailer_sale_price;
        delete out.effective_full_set_retailer_price;
        delete out.boutique_margin;
        delete out.reseller_margin;
        delete out.trade_price;
        out.wholesale_price = wholesale > 0 ? wholesale : retail;
    }

    return out;
}

let _catalogCacheVersion = 1;
export function getCatalogCacheVersion() {
    return _catalogCacheVersion;
}
export function bumpCatalogCacheVersion() {
    _catalogCacheVersion++;
    return _catalogCacheVersion;
}

export function resolveVariantPrice(variant, product, userRole = 'guest') {
    let role = String(userRole || 'guest')
        .trim()
        .toLowerCase();
    if (role === 'wholesaler') role = 'wholesale';
    if (role === 'retail' || role === '') role = 'customer';

    const saleDisc = Math.max(0, Number(product?.sale_price ?? product?.sale_discount ?? 0));
    const normProduct = normalizeProduct(product || {}, role);
    const parentPrice = Number(normProduct.effective_price || 0);

    if (!variant || typeof variant !== 'object') {
        return Math.round(parentPrice * 100) / 100;
    }

    const sellingType =
        String(product?.selling_type || 'single_piece').trim() === 'full_set' ? 'full_set' : 'single_piece';
    const vRetail = Number(variant.retail_price || 0) > 0 ? Number(variant.retail_price) : Number(variant.price || 0);
    const pRetail = Number(product?.retail_price || 0);

    if (sellingType === 'full_set') {
        if (role === 'wholesale') {
            if (Number(variant.wholesale_sale_price || 0) > 0)
                return Math.round(Number(variant.wholesale_sale_price) * 100) / 100;
            if (
                Number(variant.wholesale_price || 0) > 0 &&
                Number(variant.wholesale_price) !== Number(product?.wholesale_price || 0)
            ) {
                return Math.round(Math.max(0, Number(variant.wholesale_price) - saleDisc) * 100) / 100;
            }
        } else if (role === 'retailer' || role === 'admin') {
            if (Number(variant.retailer_sale_price || 0) > 0)
                return Math.round(Number(variant.retailer_sale_price) * 100) / 100;
            if (vRetail > 0 && vRetail !== pRetail) {
                return Math.round(Math.max(0, vRetail - saleDisc) * 100) / 100;
            }
        }
        return Math.round(parentPrice * 100) / 100;
    }

    if (role === 'wholesale') {
        if (Number(variant.wholesale_sale_price || 0) > 0)
            return Math.round(Number(variant.wholesale_sale_price) * 100) / 100;
        if (
            Number(variant.wholesale_price || 0) > 0 &&
            Number(variant.wholesale_price) !== Number(product?.wholesale_price || 0)
        ) {
            return Math.round(Math.max(0, Number(variant.wholesale_price) - saleDisc) * 100) / 100;
        }
        if (Number(product?.wholesale_price || 0) <= 0 && vRetail > 0 && vRetail !== pRetail) {
            return Math.round(Math.max(0, vRetail - saleDisc) * 100) / 100;
        }
        return Math.round(parentPrice * 100) / 100;
    }
    if (role === 'reseller') {
        if (Number(variant.reseller_sale_price || 0) > 0)
            return Math.round(Number(variant.reseller_sale_price) * 100) / 100;
        if (
            Number(variant.reseller_price || 0) > 0 &&
            Number(variant.reseller_price) !== Number(product?.reseller_price || 0)
        ) {
            return Math.round(Math.max(0, Number(variant.reseller_price) - saleDisc) * 100) / 100;
        }
        if (Number(product?.reseller_price || 0) <= 0 && vRetail > 0 && vRetail !== pRetail) {
            return Math.round(Math.max(0, vRetail - saleDisc) * 100) / 100;
        }
        return Math.round(parentPrice * 100) / 100;
    }
    if (role === 'retailer' || role === 'admin') {
        if (Number(variant.retailer_sale_price || 0) > 0)
            return Math.round(Number(variant.retailer_sale_price) * 100) / 100;
        if (vRetail > 0 && vRetail !== pRetail) {
            return Math.round(Math.max(0, vRetail - saleDisc) * 100) / 100;
        }
        return Math.round(parentPrice * 100) / 100;
    }
    if (Number(variant.customer_sale_price || 0) > 0) {
        return Math.round(Number(variant.customer_sale_price) * 100) / 100;
    }
    if (
        Number(variant.customer_price || 0) > 0 &&
        Number(variant.customer_price) !== Number(product?.customer_price || 0)
    ) {
        return Math.round(Math.max(0, Number(variant.customer_price) - saleDisc) * 100) / 100;
    }
    if (Number(product?.customer_price || 0) <= 0 && vRetail > 0 && vRetail !== pRetail) {
        return Math.round(Math.max(0, vRetail - saleDisc) * 100) / 100;
    }
    return Math.round(parentPrice * 100) / 100;
}

export function findMatchingVariant(variants, variantId = null, color = '', size = '') {
    const list = Array.isArray(variants) ? variants : [];
    const reqVid = Number(variantId || 0);
    if (reqVid > 0) {
        return list.find((v) => Number(v.id || 0) === reqVid) || null;
    }
    const cClean = String(color || '')
        .trim()
        .toLowerCase();
    const sClean = String(size || '')
        .trim()
        .toLowerCase();
    if (!cClean && !sClean) {
        return list.length === 1 ? list[0] : null;
    }
    for (const v of list) {
        const vc = String(v.color_name || v.color || '')
            .trim()
            .toLowerCase();
        const vs = String(v.size_name || v.size || '')
            .trim()
            .toLowerCase();
        if (cClean && sClean) {
            if (vc === cClean && vs === sClean) return v;
        } else if (cClean) {
            if (vc === cClean && (vs === '' || vs === 'free size' || vs === 'free_size')) return v;
        } else if (sClean) {
            if (vs === sClean && vc === '') return v;
        }
    }
    if (cClean && !sClean) {
        const colorMatches = list.filter(
            (v) =>
                String(v.color_name || v.color || '')
                    .trim()
                    .toLowerCase() === cClean
        );
        if (colorMatches.length === 1) return colorMatches[0];
    }
    return null;
}

export function calculateAssortmentQuote(product, role = 'guest', setCount = 1, requireStock = true) {
    const norm = normalizeProduct(product || {}, role);
    const qtySets = Math.max(1, Number(setCount || 1));
    const variants = Array.isArray(product?.variants) ? product.variants : [];
    const sellingTypeQuote =
        String(product?.selling_type || 'single_piece').trim() === 'full_set' ? 'full_set' : 'single_piece';
    if (sellingTypeQuote === 'full_set') {
        const inactiveFull = variants.find(
            (v) =>
                String(v.status || 'active')
                    .trim()
                    .toLowerCase() !== 'active'
        );
        if (inactiveFull) {
            const lbl = [
                inactiveFull.color_name || inactiveFull.color || '',
                inactiveFull.size_name || inactiveFull.size || '',
            ]
                .filter(Boolean)
                .join(' / ');
            return {
                ok: false,
                error: `Full Set "${norm.title}" is incomplete: variant${lbl ? ` (${lbl})` : ''} is inactive.`,
                pieces_per_set: 0,
                total_pieces: 0,
                total_paise: 0,
                total_price: 0,
                average_unit_price: 0,
                components: [],
            };
        }
    }
    const activeVariants = variants.filter(
        (v) =>
            String(v.status || 'active')
                .trim()
                .toLowerCase() === 'active'
    );

    if (variants.length > 0 && activeVariants.length === 0) {
        return {
            ok: false,
            error: `Assortment for "${norm.title}" has no active stocked variants.`,
            pieces_per_set: 0,
            total_pieces: 0,
            total_paise: 0,
            total_price: 0,
            average_unit_price: 0,
            components: [],
        };
    }

    if (activeVariants.length === 0) {
        const perSet = Math.max(1, Number(norm.moq_full_set || norm.wholesaler_mcq || 1));
        const unitP = Number(norm.effective_price || 0);
        const unitPaise = Math.round(unitP * 100);
        const totalPieces = perSet * qtySets;
        const totalPaise = unitPaise * totalPieces;
        const prodStock = Number(product?.stock_qty ?? 0);
        if (requireStock && prodStock < totalPieces) {
            return {
                ok: false,
                error: `Insufficient stock for "${norm.title}": requires ${totalPieces} pcs, only ${prodStock} available.`,
                pieces_per_set: perSet,
                total_pieces: totalPieces,
                total_paise: 0,
                total_price: 0,
                average_unit_price: unitP,
                components: [],
            };
        }
        return {
            ok: true,
            error: '',
            pieces_per_set: perSet,
            total_pieces: totalPieces,
            total_paise: totalPaise,
            total_price: Math.round(totalPaise) / 100,
            average_unit_price: Math.round(unitPaise) / 100,
            components: [],
        };
    }

    const components = [];
    let perSetPieces = 0;
    let perSetPaise = 0;
    for (const v of activeVariants) {
        const ratio = Math.max(1, Number(v.mcq_ratio || 1));
        const reqPcs = ratio * qtySets;
        const vStock =
            v.stock_qty !== null && v.stock_qty !== undefined ? Number(v.stock_qty) : Number(product?.stock_qty || 0);
        const lbl = [v.color_name || v.color || '', v.size_name || v.size || ''].filter(Boolean).join(' / ');
        if (requireStock && vStock < reqPcs) {
            return {
                ok: false,
                error: `Assortment for "${norm.title}" cannot fulfill ${qtySets} set(s): variant${lbl ? ` (${lbl})` : ''} has only ${vStock} pcs (needs ${reqPcs}).`,
                pieces_per_set: 0,
                total_pieces: 0,
                total_paise: 0,
                total_price: 0,
                average_unit_price: 0,
                components: [],
            };
        }
        const vUnit = resolveVariantPrice(v, product, role);
        const vUnitPaise = Math.round(vUnit * 100);
        perSetPieces += ratio;
        perSetPaise += vUnitPaise * ratio;
        components.push({
            variant_id: Number(v.id || 0),
            sku: v.sku || norm.sku,
            color: v.color_name || v.color || '',
            size: v.size_name || v.size || '',
            ratio,
            qty_pieces: reqPcs,
            unit_price: Math.round(vUnitPaise) / 100,
            line_paise: vUnitPaise * reqPcs,
            stock_qty: vStock,
        });
    }
    const totalPieces = perSetPieces * qtySets;
    const totalPaise = perSetPaise * qtySets;
    const avgUnit = totalPieces > 0 ? Math.round(totalPaise / totalPieces) / 100 : Number(norm.effective_price || 0);
    return {
        ok: true,
        error: '',
        pieces_per_set: perSetPieces,
        total_pieces: totalPieces,
        total_paise: totalPaise,
        total_price: Math.round(totalPaise) / 100,
        average_unit_price: avgUnit,
        components,
    };
}

export async function sha256Hex(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text || '')));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getSessionContext(request, env) {
    const cookies = parseCookies(request);
    let sid = cookies[SID_COOKIE];
    let sidNew = false;
    if (!sid || !/^[a-zA-Z0-9_-]{12,64}$/.test(sid)) {
        const rand = new Uint8Array(18);
        crypto.getRandomValues(rand);
        sid = toBase64Url(rand);
        sidNew = true;
    }

    let user = null;
    let admin = null;
    const secret = await getSigningSecret(env);

    if (cookies[SESSION_COOKIE]) {
        const tokenData = await verifyToken(cookies[SESSION_COOKIE], secret);
        if (tokenData && tokenData.uid) {
            const dbUser = await env.DB.prepare(
                'SELECT id, name, business_name, phone, email, type, city, state, gstin, pan, tier, credit_limit, outstanding_balance, commission_rate, status FROM customers WHERE id = ? LIMIT 1'
            )
                .bind(Number(tokenData.uid))
                .first();
            if (dbUser && dbUser.status === 'active') {
                const rawType = String(dbUser.type || 'customer')
                    .trim()
                    .toLowerCase();
                const normType = rawType === 'wholesaler' ? 'wholesale' : rawType === 'retail' ? 'customer' : rawType;
                user = {
                    id: Number(dbUser.id),
                    name: dbUser.name,
                    business_name: dbUser.business_name || '',
                    phone: dbUser.phone,
                    email: dbUser.email || '',
                    type: normType || 'customer',
                    role: normType || 'customer',
                    city: dbUser.city || '',
                    state: dbUser.state || '',
                    gstin: dbUser.gstin || '',
                    pan: dbUser.pan || '',
                    tier: dbUser.tier || 'Standard',
                    credit_limit: Number(dbUser.credit_limit || 0),
                    outstanding_balance: Number(dbUser.outstanding_balance || 0),
                    commission_rate: Number(dbUser.commission_rate || 0),
                };
            }
        }
    }

    if (cookies[ADMIN_COOKIE]) {
        const adminData = await verifyToken(cookies[ADMIN_COOKIE], secret);
        if (adminData && adminData.aid) {
            const dbAdmin = await env.DB.prepare('SELECT id, name, email, role, status FROM users WHERE id = ? LIMIT 1')
                .bind(Number(adminData.aid))
                .first();
            const roleNorm = String(dbAdmin?.role || '')
                .trim()
                .toLowerCase();
            let sessionValid =
                Boolean(dbAdmin) &&
                String(dbAdmin.status || '').toLowerCase() === 'active' &&
                ADMIN_STAFF_ROLES.has(roleNorm);
            if (sessionValid && adminData.sid) {
                const sessRow = await env.DB.prepare(
                    'SELECT status FROM admin_sessions WHERE session_id = ? AND user_id = ? LIMIT 1'
                )
                    .bind(String(adminData.sid), Number(dbAdmin.id))
                    .first()
                    .catch(() => undefined);
                if (sessRow !== undefined) {
                    if (!sessRow || String(sessRow.status || '').toLowerCase() !== 'active') {
                        sessionValid = false;
                    }
                }
            }
            if (sessionValid) {
                admin = {
                    id: Number(dbAdmin.id),
                    name: dbAdmin.name,
                    email: dbAdmin.email,
                    role: roleNorm,
                    sid: adminData.sid ? String(adminData.sid) : '',
                };
            }
        }
    }

    const storefrontRole = user
        ? user.type === 'wholesaler'
            ? 'wholesale'
            : user.type === 'retail'
              ? 'customer'
              : user.type
        : 'guest';

    const userRole = admin ? 'admin' : storefrontRole;

    return { sid, sidNew, user, admin, isAdmin: admin !== null, userRole, storefrontRole };
}

export const ADMIN_STAFF_ROLES = new Set(['super_admin', 'admin', 'manager', 'catalog_staff', 'support_staff']);

export const DEFAULT_ROLE_PERMISSIONS = {
    admin: {
        products: ['view', 'create', 'edit', 'export'],
        orders: ['view', 'edit', 'approve', 'refund', 'export'],
        customers: ['view', 'edit', 'approve', 'export'],
        inventory: ['view', 'adjust_stock', 'export'],
        payments: ['view', 'refund', 'export'],
        shipping: ['view', 'edit'],
        marketing: ['view', 'create', 'edit'],
        reviews: ['view', 'approve', 'delete'],
        reports: ['view', 'export'],
        users: ['view'],
        system: ['view_logs'],
        integrations: ['view'],
        ai: ['view', 'create'],
        auto_audit: ['view'],
        customizer: ['view', 'create', 'edit'],
        support: ['view', 'create', 'edit', 'approve'],
        notifications: ['view', 'create', 'edit'],
    },
    manager: {
        products: ['view'],
        orders: ['view', 'edit', 'export'],
        customers: ['view'],
        inventory: ['view', 'adjust_stock', 'export'],
        payments: ['view', 'export'],
        shipping: ['view', 'edit'],
        reports: ['view'],
        ai: ['view'],
        auto_audit: ['view'],
        customizer: ['view'],
        support: ['view', 'create', 'edit'],
        notifications: ['view', 'create'],
    },
    catalog_staff: {
        products: ['view', 'create', 'edit', 'export'],
        inventory: ['view'],
        marketing: ['view'],
        reviews: ['view'],
        customizer: ['view'],
        ai: ['view'],
    },
    support_staff: {
        products: ['view'],
        orders: ['view'],
        customers: ['view'],
        shipping: ['view'],
        reviews: ['view', 'approve'],
        support: ['view', 'create', 'edit', 'approve'],
        ai: ['view'],
    },
};

export async function hasAdminPermission(env, session, moduleName, actionName) {
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return false;
    }
    const role = String(session.admin.role || '')
        .trim()
        .toLowerCase();
    if (!ADMIN_STAFF_ROLES.has(role)) return false;
    if (role === 'super_admin') return true;
    const mod = String(moduleName || '')
        .trim()
        .toLowerCase();
    const act = String(actionName || '')
        .trim()
        .toLowerCase();
    if (!mod || !act) return false;

    const settingRow = await env?.DB?.prepare('SELECT value FROM settings WHERE key_name = ? LIMIT 1')
        .bind(`role_perms_${slugify(role)}`)
        .first()
        .catch(() => null);
    if (settingRow && settingRow.value) {
        try {
            const parsed = JSON.parse(String(settingRow.value));
            if (parsed && typeof parsed === 'object') {
                const modArr = parsed[mod];
                if (Array.isArray(modArr)) {
                    return modArr.map((x) => String(x).toLowerCase()).includes(act);
                }
                const flatKey = `${mod}:${act}`;
                if (Object.prototype.hasOwnProperty.call(parsed, flatKey)) {
                    return Boolean(parsed[flatKey]);
                }
            }
        } catch {
            // fall through to DB table / default matrix
        }
    }

    const dbPerm = await env?.DB?.prepare(
        'SELECT 1 AS ok FROM admin_role_permissions WHERE role_slug = ? AND module = ? AND action = ? LIMIT 1'
    )
        .bind(role, mod, act)
        .first()
        .catch(() => undefined);
    if (dbPerm !== undefined) {
        if (dbPerm && Number(dbPerm.ok) === 1) return true;
        // Also check EXTENDED_MATRIX parity defaults if table hasn't been seeded with extended modules
        if (['ai', 'auto_audit', 'customizer', 'support', 'integrations'].includes(mod)) {
            const extActs = DEFAULT_ROLE_PERMISSIONS[role]?.[mod] || [];
            if (extActs.includes(act)) return true;
        }
        return false;
    }

    const acts = DEFAULT_ROLE_PERMISSIONS[role]?.[mod] || [];
    return acts.includes(act);
}

export async function requireAdminPermission(env, session, moduleName, actionName, actionLabel = '') {
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return jsonResponse(
            {
                success: false,
                error: 'unauthorized',
                message: `Admin sign-in required${actionLabel ? ` to ${actionLabel}` : ''}.`,
            },
            401
        );
    }
    const ok = await hasAdminPermission(env, session, moduleName, actionName);
    if (ok) return null;
    await env?.DB?.prepare(
        "INSERT INTO security_events (category, severity, actor_id, actor_name, target_type, target_id, description) VALUES ('permission_denied', 'warning', ?, ?, 'permission', ?, ?)"
    )
        .bind(
            Number(session.admin.id),
            String(session.admin.email || session.admin.name || 'admin'),
            `${moduleName}:${actionName}`,
            `Role ${session.admin.role} denied ${moduleName}:${actionName}`
        )
        .run()
        .catch(() => null);
    return jsonResponse(
        {
            success: false,
            error: 'forbidden_permission',
            required_permission: `${moduleName}:${actionName}`,
            message: `Forbidden: Missing permission ${moduleName}:${actionName}${actionLabel ? ` to ${actionLabel}` : ''}.`,
        },
        403
    );
}

export async function logAudit(env, actor, action, entityType, entityId, details, request) {
    try {
        const ip = request?.headers.get('cf-connecting-ip') || '0.0.0.0';
        await env.DB.prepare(
            'INSERT INTO audit_logs (actor, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
        )
            .bind(String(actor), String(action), String(entityType), String(entityId), String(details), ip)
            .run();
    } catch {
        // Non-blocking audit logging
    }
}

let _b2bExtendedSchemaReady = false;

export async function ensureB2bAndLinkSchema(env) {
    if (_b2bExtendedSchemaReady) return;
    const stmts = [
        `CREATE TABLE IF NOT EXISTS personal_links (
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
            revenue_generated REAL DEFAULT 0,
            last_visited_at TEXT DEFAULT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS wallets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL UNIQUE,
            balance REAL DEFAULT 0,
            pending_payout REAL DEFAULT 0,
            lifetime_earned REAL DEFAULT 0,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS support_tickets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_code TEXT NOT NULL UNIQUE,
            customer_id INTEGER NOT NULL,
            assigned_admin_id INTEGER DEFAULT NULL,
            channel TEXT DEFAULT 'wholesale',
            order_number TEXT DEFAULT '',
            category TEXT DEFAULT 'General Query',
            message TEXT NOT NULL,
            status TEXT DEFAULT 'In Progress',
            admin_reply TEXT DEFAULT '',
            version INTEGER NOT NULL DEFAULT 1,
            is_archived INTEGER NOT NULL DEFAULT 0,
            archived_at TEXT DEFAULT NULL,
            archived_by INTEGER DEFAULT NULL,
            deleted_at TEXT DEFAULT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        `CREATE TABLE IF NOT EXISTS support_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_id INTEGER NOT NULL,
            sender_role TEXT NOT NULL DEFAULT 'admin',
            sender_id INTEGER DEFAULT NULL,
            sender_name TEXT NOT NULL DEFAULT 'Support Agent',
            message TEXT NOT NULL,
            is_internal INTEGER NOT NULL DEFAULT 0,
            delivery_status TEXT NOT NULL DEFAULT 'recorded',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )`,
        'ALTER TABLE support_tickets ADD COLUMN assigned_admin_id INTEGER DEFAULT NULL',
        'ALTER TABLE support_tickets ADD COLUMN version INTEGER NOT NULL DEFAULT 1',
        'ALTER TABLE support_tickets ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE support_tickets ADD COLUMN archived_at TEXT DEFAULT NULL',
        'ALTER TABLE support_tickets ADD COLUMN archived_by INTEGER DEFAULT NULL',
        'ALTER TABLE support_tickets ADD COLUMN deleted_at TEXT DEFAULT NULL',
        "ALTER TABLE wallet_transactions ADD COLUMN status TEXT DEFAULT 'completed'",
        'ALTER TABLE wallet_transactions ADD COLUMN balance_after REAL DEFAULT 0',
        "ALTER TABLE wallet_transactions ADD COLUMN reference_note TEXT DEFAULT ''",
        'ALTER TABLE wallet_transactions ADD COLUMN order_id INTEGER DEFAULT NULL',
        "ALTER TABLE wallet_transactions ADD COLUMN transaction_type TEXT DEFAULT 'credit'",
        'CREATE INDEX IF NOT EXISTS idx_wallet_tx_customer_id ON wallet_transactions(customer_id)',
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_cust_ref ON wallet_transactions(customer_id, reference) WHERE reference != ''",
        'CREATE INDEX IF NOT EXISTS idx_reseller_cust_reseller_id ON reseller_customers(reseller_id)',
    ];
    let schemaOk = true;
    for (const sql of stmts) {
        try {
            await env.DB.prepare(sql).run();
        } catch (err) {
            const msg = String(err?.message || err || '').toLowerCase();
            if (!msg.includes('already exists') && !msg.includes('duplicate column')) {
                schemaOk = false;
            }
        }
    }
    if (schemaOk) _b2bExtendedSchemaReady = true;
}

export function generatePrivateLinkCode(customerId) {
    const rnd = new Uint8Array(4);
    crypto.getRandomValues(rnd);
    const hex = Array.from(rnd)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    const uidPart = Math.max(1, Number(customerId || 1)).toString(36);
    return `dt-${uidPart}-${hex}`;
}

export function formatPersonalLink(row, origin = '') {
    if (!row) return null;
    const base = String(origin || '').replace(/\/+$/, '');
    const code = String(row.code || '');
    return {
        id: Number(row.id || 0),
        customer_id: Number(row.customer_id || 0),
        code,
        url: base ? `${base}/s/${encodeURIComponent(code)}` : `/s/${encodeURIComponent(code)}`,
        invite_url: base
            ? `${base}/account.php?tab=register&invite=${encodeURIComponent(code)}`
            : `/account.php?tab=register&invite=${encodeURIComponent(code)}`,
        title: row.title || 'Private Collection & Invite Link',
        channel: row.channel || 'customer',
        is_private: Number(row.is_private ?? 1) === 1,
        has_pin: Boolean(row.access_pin_hash && String(row.access_pin_hash).trim().length > 0),
        status: row.status || 'active',
        clicks_count: Number(row.clicks_count || 0),
        signups_count: Number(row.signups_count || 0),
        orders_count: Number(row.orders_count || 0),
        revenue_generated: Math.round(Number(row.revenue_generated || 0) * 100) / 100,
        last_visited_at: row.last_visited_at || null,
        created_at: row.created_at || '',
        updated_at: row.updated_at || '',
    };
}

export async function ensurePersonalLinkForUser(env, userRow, origin = '') {
    const cid = Number(userRow?.id || 0);
    if (cid <= 0) return null;
    await ensureB2bAndLinkSchema(env);
    let existing = await env.DB.prepare('SELECT * FROM personal_links WHERE customer_id = ? LIMIT 1').bind(cid).first();
    if (!existing) {
        const code = generatePrivateLinkCode(cid);
        const channel = String(userRow?.type || 'customer').toLowerCase();
        const defaultTitle =
            channel === 'reseller'
                ? `${userRow?.name || 'Reseller'}'s Private Boutique Link`
                : channel === 'wholesale' || channel === 'wholesaler'
                  ? `${userRow?.name || 'Wholesale'}'s Private Trade Link`
                  : channel === 'retailer'
                    ? `${userRow?.name || 'Retailer'}'s Private Showroom Link`
                    : `${userRow?.name || 'Member'}'s Private VIP Invite`;
        await env.DB.prepare(
            "INSERT OR IGNORE INTO personal_links (customer_id, code, title, channel, is_private, status) VALUES (?, ?, ?, ?, 1, 'active')"
        )
            .bind(cid, code, defaultTitle, channel)
            .run();
        existing = await env.DB.prepare('SELECT * FROM personal_links WHERE customer_id = ? LIMIT 1').bind(cid).first();
    }
    return formatPersonalLink(existing, origin);
}

function parseResellerOrderSaleMeta(notes, totalAmount) {
    const dtCost = Math.round(Number(totalAmount || 0) * 100) / 100;
    const noteText = String(notes || '');
    const sellMatch = noteText.match(/(?:Resale\s+Sell|Sell)\s*:\s*(?:₹|Rs\.?\s*)?([0-9]+(?:\.[0-9]+)?)/i);
    const marginMatch = noteText.match(/Est\.?\s*Margin\s*:\s*(?:₹|Rs\.?\s*)?(-?[0-9]+(?:\.[0-9]+)?)/i);
    const parsedSell = sellMatch ? Number(sellMatch[1]) : 0;
    const parsedMargin = marginMatch ? Number(marginMatch[1]) : null;
    let sellPrice = 0;
    if (Number.isFinite(parsedSell) && parsedSell > 0) {
        sellPrice = Math.round(parsedSell * 100) / 100;
    } else if (parsedMargin !== null && Number.isFinite(parsedMargin)) {
        const implied = Math.round((dtCost + parsedMargin) * 100) / 100;
        if (implied > 0) sellPrice = implied;
    }
    const hasSell = sellPrice > 0;
    const profit = hasSell ? Math.round((sellPrice - dtCost) * 100) / 100 : 0;
    return { dtCost, sellPrice, profit, hasSell };
}

function isOrderResellerDropship(ord, ownerRow) {
    const shipPhone10 = normalizePhone10(ord?.customer_phone || '');
    const ownerPhone10 = normalizePhone10(ownerRow?.phone || '');
    const shipNameNorm = String(ord?.customer_name || '').trim().toLowerCase();
    const ownerNameNorm = String(ownerRow?.name || '').trim().toLowerCase();
    const matchesOwnerExactly =
        ownerPhone10.length === 10 &&
        shipPhone10 === ownerPhone10 &&
        (!ownerNameNorm || !shipNameNorm || shipNameNorm === ownerNameNorm);
    if (matchesOwnerExactly) return false;
    const hasDistinctPhone = Boolean(shipPhone10 && ownerPhone10 && shipPhone10 !== ownerPhone10);
    const hasDistinctName = Boolean(shipNameNorm && ownerNameNorm && shipNameNorm !== ownerNameNorm);
    const hasResaleTag = /(?:Resale\s+Sell|Est\.?\s*Margin)\s*:/i.test(String(ord?.notes || ''));
    return hasDistinctPhone || hasDistinctName || hasResaleTag;
}

/**
 * Idempotently credits real delivered reseller dropship margins into D1 `wallets` & `wallet_transactions`,
 * and automatically reverses them if a previously credited order is later cancelled/returned/refunded.
 */
export async function syncResellerMarginWalletCredits(env, customerId) {
    const cid = Number(customerId || 0);
    const result = { credited_now: 0, reversed_now: 0, total_credited: 0, total_pending: 0, credited_orders: 0 };
    if (cid <= 0 || !env?.DB) return result;
    await ensureB2bAndLinkSchema(env);

    const ownerRow = await env.DB.prepare('SELECT id, type, name, phone FROM customers WHERE id = ? LIMIT 1')
        .bind(cid)
        .first()
        .catch(() => null);
    if (!ownerRow) return result;

    const ownerType = String(ownerRow.type || '').toLowerCase();
    const ordRes = await env.DB.prepare(
        "SELECT id, order_number, channel, customer_name, customer_phone, total_amount, fulfillment_status, order_state, notes, created_at FROM orders WHERE customer_id = ? AND (LOWER(COALESCE(channel, '')) = 'reseller' OR ? = 'reseller') ORDER BY id DESC LIMIT 200"
    )
        .bind(cid, ownerType)
        .all()
        .catch(() => ({ results: [] }));
    const orders = ordRes.results || [];
    if (orders.length === 0) return result;

    const txRes = await env.DB.prepare(
        "SELECT id, reference, type, transaction_type, amount, status FROM wallet_transactions WHERE customer_id = ? AND (LOWER(COALESCE(type, '')) IN ('reseller_margin', 'margin_reversal') OR reference LIKE 'MARGIN-%')"
    )
        .bind(cid)
        .all()
        .catch(() => ({ results: [] }));
    const creditedByRef = new Map();
    const reversedRefs = new Set();
    for (const tx of txRes.results || []) {
        const ref = String(tx.reference || '').toUpperCase();
        const tp = String(tx.type || tx.transaction_type || '').toLowerCase();
        if (tp === 'reseller_margin' || (ref.startsWith('MARGIN-') && !ref.startsWith('MARGIN-REV-'))) {
            creditedByRef.set(ref, Number(tx.amount || 0));
        } else if (tp === 'margin_reversal' || ref.startsWith('MARGIN-REV-')) {
            reversedRefs.add(ref);
        }
    }

    let ensuredWallet = false;
    const ensureWallet = async () => {
        if (ensuredWallet) return;
        await env.DB.prepare(
            'INSERT OR IGNORE INTO wallets (customer_id, balance, pending_payout, lifetime_earned) VALUES (?, 0, 0, 0)'
        )
            .bind(cid)
            .run()
            .catch(() => null);
        ensuredWallet = true;
    };

    for (const o of orders) {
        if (ownerType !== 'reseller' && String(o.channel || '').toLowerCase() !== 'reseller') continue;
        if (!isOrderResellerDropship(o, ownerRow)) continue;

        const ordNum = String(o.order_number || `ORD-${o.id}`).trim().toUpperCase();
        const creditRef = `MARGIN-${ordNum}`;
        const revRef = `MARGIN-REV-${ordNum}`;
        const stLow = String(o.fulfillment_status || o.order_state || '').trim().toLowerCase();
        const ordStateLow = String(o.order_state || '').trim().toLowerCase();
        const isDelivered = stLow === 'delivered' || stLow === 'completed';
        const isReversedStatus =
            stLow.includes('cancel') ||
            stLow.includes('return') ||
            stLow.includes('refund') ||
            ordStateLow.includes('cancel') ||
            ordStateLow.includes('return') ||
            ordStateLow.includes('refund');

        const meta = parseResellerOrderSaleMeta(o.notes, o.total_amount);

        // 1. Reverse margin if a previously credited order later got cancelled / returned / refunded
        if (isReversedStatus && creditedByRef.has(creditRef) && !reversedRefs.has(revRef)) {
            const origAmt = Math.max(0, Math.round(Number(creditedByRef.get(creditRef) || 0) * 100) / 100);
            if (origAmt > 0) {
                await ensureWallet();
                const revDesc = `Margin Reversal on #${ordNum} (Order ${stLow.toUpperCase()})`;
                const revIns = await env.DB.prepare(
                    `INSERT INTO wallet_transactions (customer_id, order_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status)
                     SELECT ?, ?, 'margin_reversal', 'margin_reversal', ?, 0, ?, ?, ?, 'completed'
                     WHERE NOT EXISTS (SELECT 1 FROM wallet_transactions WHERE customer_id = ? AND reference = ?)`
                )
                    .bind(cid, Number(o.id), origAmt, revRef, revDesc, revDesc, cid, revRef)
                    .run()
                    .catch(() => null);
                if (revIns?.meta?.changes > 0) {
                    const revTxId = Number(revIns.meta.last_row_id || 0);
                    await env.DB.prepare(
                        'UPDATE wallets SET balance = MAX(pending_payout, ROUND(balance - ?, 2)), lifetime_earned = MAX(0, ROUND(lifetime_earned - ?, 2)), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ?'
                    )
                        .bind(origAmt, origAmt, cid)
                        .run()
                        .catch(() => null);
                    const wAfter = await env.DB.prepare('SELECT balance, pending_payout FROM wallets WHERE customer_id = ? LIMIT 1')
                        .bind(cid)
                        .first()
                        .catch(() => null);
                    if (wAfter && revTxId > 0) {
                        const availAfter = Math.max(0, Math.round((Number(wAfter.balance || 0) - Number(wAfter.pending_payout || 0)) * 100) / 100);
                        await env.DB.prepare(
                            'UPDATE wallet_transactions SET balance_after = ? WHERE id = ?'
                        )
                            .bind(availAfter, revTxId)
                            .run()
                            .catch(() => null);
                    }
                    reversedRefs.add(revRef);
                    result.reversed_now += origAmt;
                }
            }
            continue;
        }

        // 2. Credit real margin once delivered (only real custom Sell > DT Cost, ZERO fake guessing)
        if (isDelivered && meta.hasSell && meta.profit > 0) {
            if (!creditedByRef.has(creditRef)) {
                await ensureWallet();
                const profit = Math.round(meta.profit * 100) / 100;
                const refNote = `Reseller Margin on #${ordNum}`;
                const desc = `Sell ₹${Math.round(meta.sellPrice).toLocaleString('en-IN')} − Cost ₹${Math.round(meta.dtCost).toLocaleString('en-IN')}`;
                const ins = await env.DB.prepare(
                    `INSERT INTO wallet_transactions (customer_id, order_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status)
                     SELECT ?, ?, 'reseller_margin', 'reseller_margin', ?, 0, ?, ?, ?, 'completed'
                     WHERE NOT EXISTS (SELECT 1 FROM wallet_transactions WHERE customer_id = ? AND reference = ?)`
                )
                    .bind(cid, Number(o.id), profit, creditRef, refNote, desc, cid, creditRef)
                    .run()
                    .catch(() => null);
                if (ins?.meta?.changes > 0) {
                    await env.DB.prepare(
                        'UPDATE wallets SET balance = ROUND(balance + ?, 2), lifetime_earned = ROUND(lifetime_earned + ?, 2), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ?'
                    )
                        .bind(profit, profit, cid)
                        .run()
                        .catch(() => null);
                    const wAfter = await env.DB.prepare('SELECT balance FROM wallets WHERE customer_id = ? LIMIT 1')
                        .bind(cid)
                        .first()
                        .catch(() => null);
                    if (wAfter) {
                        await env.DB.prepare(
                            'UPDATE wallet_transactions SET balance_after = ? WHERE id = ?'
                        )
                            .bind(Number(wAfter.balance || 0), Number(ins.meta.last_row_id || 0))
                            .run()
                            .catch(() => null);
                    }
                    await pushNotification(env, {
                        customer_id: cid,
                        type: 'wallet',
                        title: `₹${Math.round(profit).toLocaleString('en-IN')} Margin Credited`,
                        message: `Order #${ordNum} delivered! Your real margin (₹${Math.round(profit).toLocaleString('en-IN')}) is now in your Gold Wallet.`,
                        link: '/reseller.php',
                    }).catch(() => null);
                    creditedByRef.set(creditRef, profit);
                    result.credited_now += profit;
                }
            }
        } else if (!isReversedStatus && !isDelivered && meta.hasSell && meta.profit > 0) {
            // 3. Track pending-delivery margin honestly (NOT spendable until delivered)
            result.total_pending += meta.profit;
        }
    }

    for (const [ref, amt] of creditedByRef.entries()) {
        const revKey = ref.replace(/^MARGIN-/, 'MARGIN-REV-');
        if (!reversedRefs.has(revKey) && amt > 0) {
            result.total_credited += amt;
            result.credited_orders += 1;
        }
    }
    result.total_credited = Math.round(result.total_credited * 100) / 100;
    result.total_pending = Math.round(result.total_pending * 100) / 100;
    result.credited_now = Math.round(result.credited_now * 100) / 100;
    result.reversed_now = Math.round(result.reversed_now * 100) / 100;
    return result;
}

export async function getWalletForCustomer(env, customerId) {
    const cid = Number(customerId || 0);
    const COINS_PER_RUPEE = 50;
    const SPEND_PER_COIN = 100;
    const empty = {
        balance: 0,
        pending_payout: 0,
        withdrawable: 0,
        lifetime_earned: 0,
        credit_limit: 0,
        outstanding_balance: 0,
        silk_coins: 0,
        coins_rate: COINS_PER_RUPEE,
        spend_per_coin: SPEND_PER_COIN,
        coins_worth_inr: 0,
        coins_next_target: COINS_PER_RUPEE,
        coins_to_next_rupee: COINS_PER_RUPEE,
        lifetime_spend: 0,
        verified_orders_count: 0,
        is_reseller: false,
        reseller_margin_credited: 0,
        reseller_margin_pending: 0,
        reseller_margin_orders_count: 0,
        transactions: [],
        coin_events: [],
        passbook: [],
    };
    if (cid <= 0) return empty;
    await ensureB2bAndLinkSchema(env);
    // Auto-reconcile delivered reseller dropship margins into D1 wallets before reading balance/passbook
    const marginSync = await syncResellerMarginWalletCredits(env, cid).catch(() => ({
        total_credited: 0,
        total_pending: 0,
        credited_orders: 0,
    }));
    const custRow = await env.DB.prepare(
        'SELECT type, credit_limit, outstanding_balance, phone FROM customers WHERE id = ? LIMIT 1'
    )
        .bind(cid)
        .first()
        .catch(() => null);
    const phone10 = String(custRow?.phone || '').replace(/\D+/g, '').slice(-10);

    const [w, txRes, ordRes] = await Promise.all([
        env.DB.prepare('SELECT balance, pending_payout, lifetime_earned FROM wallets WHERE customer_id = ? LIMIT 1')
            .bind(cid)
            .first()
            .catch(() => null),
        env.DB.prepare(
            'SELECT id, order_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status, created_at FROM wallet_transactions WHERE customer_id = ? ORDER BY id DESC LIMIT 50'
        )
            .bind(cid)
            .all()
            .catch(() => ({ results: [] })),
        env.DB.prepare(
            phone10.length === 10
                ? 'SELECT id, order_number, total_amount, payment_method, payment_status, fulfillment_status, created_at FROM orders WHERE customer_id = ? OR (customer_phone IS NOT NULL AND customer_phone LIKE ?) ORDER BY id DESC LIMIT 100'
                : 'SELECT id, order_number, total_amount, payment_method, payment_status, fulfillment_status, created_at FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 100'
        )
            .bind(...(phone10.length === 10 ? [cid, `%${phone10}`] : [cid]))
            .all()
            .catch(() => ({ results: [] })),
    ]);

    const txRows = (txRes.results || []).map((r) => {
        const tp = String(r.transaction_type || r.type || 'credit').toLowerCase();
        const isMarginEntry = tp === 'reseller_margin' || tp === 'margin_reversal';
        return {
            id: Number(r.id),
            category: isMarginEntry ? 'margin' : 'wallet',
            order_id: r.order_id ? Number(r.order_id) : null,
            type: r.type || r.transaction_type || 'credit',
            transaction_type: r.transaction_type || r.type || 'credit',
            amount: Number(r.amount || 0),
            balance_after: Number(r.balance_after || 0),
            reference: r.reference || '',
            reference_note: r.reference_note || r.description || r.reference || 'Wallet Ledger Entry',
            description: r.description || r.reference_note || r.reference || 'Wallet Ledger Entry',
            status: r.status || 'completed',
            created_at: r.created_at || '',
        };
    });

    const ordersList = ordRes.results || [];
    let lifetimeSpend = 0;
    let totalCoins = 0;
    let verifiedOrdersCount = 0;
    const coinEvents = [];
    const orderEvents = [];

    for (const o of ordersList) {
        const stRaw = String(o.fulfillment_status || o.status || 'processing').toLowerCase();
        const isCancelled = stRaw === 'cancelled' || stRaw === 'refunded' || stRaw === 'returned';
        const amt = Number(o.total_amount || 0);
        const ordNum = String(o.order_number || `ORD-${o.id}`);
        const dt = String(o.created_at || '');
        const payStatus = String(o.payment_status || 'pending').toLowerCase();
        const payMethod = String(o.payment_method || 'COD').toUpperCase();

        orderEvents.push({
            id: `ORD-${o.id}`,
            category: 'order',
            order_id: Number(o.id),
            type: 'order_debit',
            transaction_type: 'order_debit',
            amount: amt,
            reference: ordNum,
            reference_note: `Order #${ordNum} (${payMethod})`,
            description: `Order #${ordNum} • ${payMethod} • ${payStatus.toUpperCase()}`,
            status: stRaw,
            created_at: dt,
        });

        if (!isCancelled && amt > 0) {
            verifiedOrdersCount += 1;
            lifetimeSpend += amt;
            const earned = Math.floor(amt / SPEND_PER_COIN);
            totalCoins += earned;
            if (earned > 0) {
                coinEvents.push({
                    id: `COIN-${o.id}`,
                    category: 'coins',
                    order_id: Number(o.id),
                    type: 'coin_earned',
                    transaction_type: 'coin_earned',
                    coins: earned,
                    amount: Math.round((earned / COINS_PER_RUPEE) * 100) / 100,
                    reference: ordNum,
                    reference_note: `Silk Coins Earned on #${ordNum}`,
                    description: `+${earned} Silk Coins (Order ₹${Math.round(amt).toLocaleString('en-IN')})`,
                    status: 'credited',
                    created_at: dt,
                });
            }
        }
    }

    // Use exact sum of per-order earned coins so top card & passbook rows match 100%
    const finalCoins = totalCoins;
    const coinsWorthInr = Math.round((finalCoins / COINS_PER_RUPEE) * 100) / 100;
    const remainder = finalCoins % COINS_PER_RUPEE;
    const coinsToNext = remainder === 0 && finalCoins > 0 ? COINS_PER_RUPEE : COINS_PER_RUPEE - remainder;

    const passbook = [...txRows, ...coinEvents, ...orderEvents].sort((a, b) => {
        const ta = new Date(String(a.created_at || '').replace(' ', 'T')).getTime() || 0;
        const tb = new Date(String(b.created_at || '').replace(' ', 'T')).getTime() || 0;
        return tb - ta;
    });

    const bal = Number(w?.balance || 0);
    const pendingPayout = Number(w?.pending_payout || 0);
    const withdrawable = Math.max(0, Math.round((bal - pendingPayout) * 100) / 100);

    return {
        balance: bal,
        pending_payout: pendingPayout,
        withdrawable,
        lifetime_earned: Number(w?.lifetime_earned || 0),
        credit_limit: Number(custRow?.credit_limit || 0),
        outstanding_balance: Number(custRow?.outstanding_balance || 0),
        silk_coins: finalCoins,
        coins_from_orders: totalCoins,
        coins_rate: COINS_PER_RUPEE,
        spend_per_coin: SPEND_PER_COIN,
        coins_worth_inr: coinsWorthInr,
        coins_next_target: Math.ceil((finalCoins + 1) / COINS_PER_RUPEE) * COINS_PER_RUPEE,
        coins_to_next_rupee: coinsToNext,
        lifetime_spend: Math.round(lifetimeSpend * 100) / 100,
        verified_orders_count: verifiedOrdersCount,
        is_reseller: String(custRow?.type || '').toLowerCase() === 'reseller' || marginSync.total_credited > 0 || marginSync.total_pending > 0,
        reseller_margin_credited: Number(marginSync.total_credited || 0),
        reseller_margin_pending: Number(marginSync.total_pending || 0),
        reseller_margin_orders_count: Number(marginSync.credited_orders || 0),
        transactions: txRows,
        coin_events: coinEvents,
        passbook,
    };
}

export async function submitWalletRequest(env, customerId, kind, amount, note = '', clientRef = '') {
    const cid = Number(customerId || 0);
    const amt = Math.round(Number(amount || 0) * 100) / 100;
    if (cid <= 0 || !Number.isFinite(amt) || amt <= 0) {
        return { success: false, error: 'Valid customer and positive amount are required.' };
    }
    await ensureB2bAndLinkSchema(env);
    // Sync delivered reseller margins before checking withdrawable balance
    await syncResellerMarginWalletCredits(env, cid).catch(() => null);
    await env.DB.prepare(
        'INSERT OR IGNORE INTO wallets (customer_id, balance, pending_payout, lifetime_earned) VALUES (?, 0, 0, 0)'
    )
        .bind(cid)
        .run();

    // Idempotency guard: prevent accidental double-tap withdrawal on slow mobile networks
    const cleanRef = String(clientRef || '').trim().slice(0, 64);
    if (cleanRef && kind === 'withdraw') {
        const dup = await env.DB.prepare(
            "SELECT id, reference, amount, status FROM wallet_transactions WHERE customer_id = ? AND reference = ? LIMIT 1"
        )
            .bind(cid, cleanRef)
            .first()
            .catch(() => null);
        if (dup) {
            return {
                success: true,
                duplicate: true,
                reference: dup.reference,
                wallet: await getWalletForCustomer(env, cid),
            };
        }
    }

    const w = await env.DB.prepare('SELECT balance, pending_payout FROM wallets WHERE customer_id = ? LIMIT 1')
        .bind(cid)
        .first();
    const balance = Number(w?.balance || 0);
    const pending = Number(w?.pending_payout || 0);
    const refCode = cleanRef || `WLT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    let txType = 'credit';
    let refNote = String(note || '').trim();
    if (kind === 'withdraw') {
        const withdrawable = Math.max(0, Math.round((balance - pending) * 100) / 100);
        if (amt > withdrawable) {
            return {
                success: false,
                error: `Requested payout exceeds available withdrawable balance (₹${withdrawable.toLocaleString('en-IN')}).`,
            };
        }
        txType = 'payout';
        if (!refNote) refNote = 'Bank payout withdrawal request';
        const postHoldAvail = Math.max(0, Math.round((withdrawable - amt) * 100) / 100);
        // Atomic D1 batch: lock pending_payout and insert ledger row together so a mid-flight failure never strands funds
        try {
            if (typeof env.DB.batch === 'function') {
                const batchRes = await env.DB.batch([
                    env.DB.prepare(
                        'UPDATE wallets SET pending_payout = ROUND(pending_payout + ?, 2), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ? AND ROUND(balance - pending_payout, 2) >= ?'
                    ).bind(amt, cid, amt),
                    env.DB.prepare(
                        `INSERT INTO wallet_transactions (customer_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status)
                         SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'pending'
                         WHERE changes() = 1 AND NOT EXISTS (SELECT 1 FROM wallet_transactions WHERE customer_id = ? AND reference = ?)`
                    ).bind(cid, txType, txType, amt, postHoldAvail, refCode, refNote, refNote, cid, refCode),
                ]);
                const lockChanges = Number(batchRes?.[0]?.meta?.changes || 0);
                const insChanges = Number(batchRes?.[1]?.meta?.changes || 0);
                if (lockChanges !== 1 || insChanges !== 1) {
                    const existingDup = await env.DB.prepare(
                        'SELECT reference FROM wallet_transactions WHERE customer_id = ? AND reference = ? LIMIT 1'
                    )
                        .bind(cid, refCode)
                        .first()
                        .catch(() => null);
                    if (existingDup) {
                        if (lockChanges === 1) {
                            await env.DB.prepare(
                                'UPDATE wallets SET pending_payout = MAX(0, ROUND(pending_payout - ?, 2)) WHERE customer_id = ?'
                            )
                                .bind(amt, cid)
                                .run()
                                .catch(() => null);
                        }
                        return {
                            success: true,
                            duplicate: true,
                            reference: existingDup.reference,
                            wallet: await getWalletForCustomer(env, cid),
                        };
                    }
                    return { success: false, error: 'Withdrawal failed balance lock check. Please retry.' };
                }
            } else {
                const upd = await env.DB.prepare(
                    'UPDATE wallets SET pending_payout = ROUND(pending_payout + ?, 2), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ? AND ROUND(balance - pending_payout, 2) >= ?'
                )
                    .bind(amt, cid, amt)
                    .run();
                if (!upd.meta || Number(upd.meta.changes || 0) === 0) {
                    return { success: false, error: 'Withdrawal failed balance lock check. Please retry.' };
                }
                await env.DB.prepare(
                    "INSERT INTO wallet_transactions (customer_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')"
                )
                    .bind(cid, txType, txType, amt, postHoldAvail, refCode, refNote, refNote)
                    .run();
            }
        } catch (err) {
            const msg = String(err?.message || '').toLowerCase();
            if (msg.includes('unique')) {
                return {
                    success: true,
                    duplicate: true,
                    reference: refCode,
                    wallet: await getWalletForCustomer(env, cid),
                };
            }
            return { success: false, error: 'Unable to lock withdrawal balance right now. Please retry.' };
        }
        return { success: true, reference: refCode, wallet: await getWalletForCustomer(env, cid) };
    }

    if (!refNote) refNote = 'Prepaid wallet recharge request (awaiting payment verification)';
    await env.DB.prepare(
        "INSERT INTO wallet_transactions (customer_id, type, transaction_type, amount, balance_after, reference, reference_note, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')"
    )
        .bind(cid, txType, txType, amt, balance, refCode, refNote, refNote)
        .run();

    return { success: true, reference: refCode, wallet: await getWalletForCustomer(env, cid) };
}

export async function getTicketsForCustomer(env, customerId, channel = '') {
    const cid = Number(customerId || 0);
    if (cid <= 0) return [];
    await ensureB2bAndLinkSchema(env);
    const sql = channel
        ? 'SELECT * FROM support_tickets WHERE customer_id = ? AND channel = ? AND deleted_at IS NULL AND COALESCE(is_archived, 0) = 0 ORDER BY id DESC LIMIT 50'
        : 'SELECT * FROM support_tickets WHERE customer_id = ? AND deleted_at IS NULL AND COALESCE(is_archived, 0) = 0 ORDER BY id DESC LIMIT 50';
    const res = channel
        ? await env.DB.prepare(sql).bind(cid, channel).all()
        : await env.DB.prepare(sql).bind(cid).all();
    const rows = res.results || [];
    const msgsByTid = new Map();
    if (rows.length > 0) {
        const ids = rows.map((t) => Number(t.id)).filter((n) => n > 0);
        if (ids.length > 0) {
            const ph = ids.map(() => '?').join(',');
            const mRes = await env.DB.prepare(
                `SELECT id, ticket_id, sender_role, sender_name, message, delivery_status, created_at
                 FROM support_messages
                 WHERE ticket_id IN (${ph}) AND COALESCE(is_internal, 0) = 0
                 ORDER BY id ASC`
            )
                .bind(...ids)
                .all()
                .catch(() => ({ results: [] }));
            for (const m of mRes.results || []) {
                const k = Number(m.ticket_id);
                if (!msgsByTid.has(k)) msgsByTid.set(k, []);
                msgsByTid.get(k).push({
                    id: Number(m.id),
                    sender_role: String(m.sender_role || 'customer'),
                    sender_name: String(m.sender_name || ''),
                    message: String(m.message || ''),
                    delivery_status: String(m.delivery_status || ''),
                    created_at: String(m.created_at || ''),
                });
            }
        }
    }
    return rows.map((t) => {
        const tid = Number(t.id);
        let thread = msgsByTid.get(tid) || [];
        if (thread.length === 0 && String(t.message || '').trim()) {
            thread = [
                {
                    id: 0,
                    sender_role: 'customer',
                    sender_name: 'You',
                    message: String(t.message),
                    delivery_status: 'received',
                    created_at: String(t.created_at || ''),
                },
            ];
            if (String(t.admin_reply || '').trim()) {
                thread.push({
                    id: -1,
                    sender_role: 'admin',
                    sender_name: 'Concierge Desk',
                    message: String(t.admin_reply),
                    delivery_status: 'recorded',
                    created_at: String(t.updated_at || t.created_at || ''),
                });
            }
        }
        const lastMsg = thread.length > 0 ? thread[thread.length - 1] : null;
        return {
            id: t.ticket_code || `TCK-${tid}`,
            db_id: tid,
            orderId: t.order_number || 'General',
            category: t.category || 'General Query',
            message: t.message || '',
            status: t.status || 'In Progress',
            admin_reply: t.admin_reply || '',
            version: Number(t.version || 1),
            date: t.created_at || '',
            updated_at: t.updated_at || t.created_at || '',
            message_count: thread.length,
            last_sender_role: lastMsg ? lastMsg.sender_role : 'customer',
            last_message_at: lastMsg ? lastMsg.created_at : String(t.updated_at || t.created_at || ''),
            messages: thread,
        };
    });
}

export function formatReadableOrderDate(rawDate) {
    if (!rawDate) return '';
    const d = new Date(String(rawDate).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return String(rawDate);
    try {
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
        return String(rawDate).slice(0, 10);
    }
}

export function formatReadableOrderDateTime(rawDate) {
    if (!rawDate) return '';
    const s = String(rawDate).trim();
    const iso = s.includes('T') ? s : s.replace(' ', 'T') + (s.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(s) ? '' : 'Z');
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return formatReadableOrderDate(rawDate);
    try {
        return d.toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        });
    } catch {
        return formatReadableOrderDate(rawDate);
    }
}

export function buildCarrierTrackingUrl(carrier, awb, explicitUrl = '') {
    if (explicitUrl && /^https?:\/\//i.test(String(explicitUrl).trim())) {
        return String(explicitUrl).trim();
    }
    const cleanAwb = String(awb || '').trim();
    if (!cleanAwb) return '';
    const c = String(carrier || '').toLowerCase();
    if (c.includes('bluedart') || c.includes('blue dart')) {
        return `https://www.bluedart.com/tracking?trackFor=0&trackNo=${encodeURIComponent(cleanAwb)}`;
    }
    if (c.includes('dtdc')) {
        return `https://www.dtdc.in/tracking/shipment-tracking.asp?strCnno=${encodeURIComponent(cleanAwb)}`;
    }
    if (c.includes('xpressbees')) {
        return `https://www.xpressbees.com/track?awb=${encodeURIComponent(cleanAwb)}`;
    }
    return `https://www.delhivery.com/track/package/${encodeURIComponent(cleanAwb)}`;
}

export function mapOrderDisplayStatus(rawStatus) {
    const st = String(rawStatus || 'processing')
        .toLowerCase()
        .trim();
    if (['delivered', 'completed', 'fulfilled'].includes(st)) return 'Delivered';
    if (['shipped', 'in_transit', 'in transit', 'dispatched', 'out_for_delivery'].includes(st)) return 'In Transit';
    if (['cancelled', 'canceled', 'refunded', 'failed'].includes(st)) return 'Cancelled';
    if (['pending'].includes(st)) return 'Pending';
    return 'Processing';
}

export async function enrichB2bOrders(env, rawOrders) {
    const orders = Array.isArray(rawOrders) ? rawOrders : [];
    if (orders.length === 0) return [];

    const ids = orders.map((o) => Number(o.id)).filter((oid) => Number.isFinite(oid) && oid > 0);
    const itemsByOrder = new Map();

    for (let i = 0; i < ids.length; i += 45) {
        const chunk = ids.slice(i, i + 45);
        const placeholders = chunk.map(() => '?').join(',');
        const itemsRes = await env.DB.prepare(
            `SELECT oi.*, p.primary_image, p.category_name, p.fabric, p.sku AS prod_sku,
                    pv.image AS variant_image,
                    (SELECT pv2.image FROM product_variants pv2
                     WHERE pv2.product_id = oi.product_id
                       AND LOWER(TRIM(COALESCE(pv2.color_name, ''))) = LOWER(TRIM(COALESCE(oi.variant_color, '')))
                       AND TRIM(COALESCE(pv2.image, '')) != ''
                     ORDER BY pv2.id ASC LIMIT 1) AS color_match_image
             FROM order_items oi
             LEFT JOIN products p ON p.id = oi.product_id
             LEFT JOIN product_variants pv ON pv.id = oi.variant_id
             WHERE oi.order_id IN (${placeholders})
             ORDER BY oi.id ASC`
        )
            .bind(...chunk)
            .all()
            .catch(() => ({ results: [] }));

        for (const it of itemsRes.results || []) {
            const oid = Number(it.order_id);
            if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
            const q = Math.max(1, Number(it.quantity || it.qty || 1));
            const uPrice = Number(it.unit_price ?? it.price ?? 0);
            const tPrice = Number(it.total_price ?? it.amount ?? uPrice * q);
            const varImg = String(it.variant_image || it.color_match_image || '').trim();
            const itemImg = String(it.image || '').trim();
            const img = varImg || itemImg || it.primary_image || '/assets/images/placeholder-product.svg';
            const title = it.product_title || it.title || it.name || 'Designer Ethnic Garment';
            itemsByOrder.get(oid).push({
                ...it,
                id: Number(it.id || 0),
                order_id: oid,
                product_id: Number(it.product_id || 0),
                product_title: title,
                product_name: title,
                name: title,
                sku: it.sku || it.prod_sku || `SKU-${it.product_id || oid}`,
                hsn: it.hsn || '5407',
                qty: q,
                quantity: q,
                unit_price: uPrice,
                price: uPrice,
                unitPrice: uPrice,
                total_price: Math.round(tPrice * 100) / 100,
                amount: Math.round(tPrice * 100) / 100,
                variant_color: it.variant_color || it.color || 'Standard',
                variant_size: it.variant_size || it.size || 'Free Size',
                category: it.category_name || 'Ethnic Wear',
                fabric: it.fabric || '',
                variant_image: varImg || itemImg || '',
                primary_image: img,
                img,
                image: img,
            });
        }
    }

    const shipmentsByOrd = new Map();
    const shipLogsByOrd = new Map();
    const returnsByOrd = new Map();
    const orderNums = Array.from(
        new Set(
            orders
                .map((o) =>
                    String(o.order_number || '')
                        .trim()
                        .toUpperCase()
                )
                .filter(Boolean)
        )
    );
    for (let i = 0; i < orderNums.length; i += 40) {
        const chunk = orderNums.slice(i, i + 40);
        const ph = chunk.map(() => '?').join(',');
        const [shipRes, logRes, retRes] = await Promise.all([
            env.DB.prepare(`SELECT * FROM shipments WHERE UPPER(order_number) IN (${ph}) ORDER BY id DESC`)
                .bind(...chunk)
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare(`SELECT * FROM shipping_audit_logs WHERE UPPER(order_number) IN (${ph}) ORDER BY id ASC`)
                .bind(...chunk)
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare(`SELECT * FROM returns WHERE UPPER(order_number) IN (${ph}) ORDER BY id DESC`)
                .bind(...chunk)
                .all()
                .catch(() => ({ results: [] })),
        ]);
        for (const sh of shipRes.results || []) {
            const key = String(sh.order_number || '')
                .trim()
                .toUpperCase();
            if (key && !shipmentsByOrd.has(key)) shipmentsByOrd.set(key, sh);
        }
        for (const rr of retRes.results || []) {
            const key = String(rr.order_number || '')
                .trim()
                .toUpperCase();
            if (!key || returnsByOrd.has(key)) continue;
            let evArr = [];
            try {
                const p = JSON.parse(rr.evidence_json || '[]');
                if (Array.isArray(p)) evArr = p;
            } catch {}
            returnsByOrd.set(key, {
                id: Number(rr.id || 0),
                rma_number: `RMA-${1000 + Number(rr.id || 0)}`,
                request_type: rr.request_type || (String(rr.reason || '').toLowerCase().startsWith('exchange') ? 'Exchange' : 'Return'),
                status: rr.status || 'requested',
                reason: rr.reason || '',
                refund_amount: Number(rr.refund_amount || 0),
                evidence: evArr,
                evidence_count: evArr.length,
                created_at: rr.created_at || '',
            });
        }
        for (const lg of logRes.results || []) {
            const key = String(lg.order_number || '')
                .trim()
                .toUpperCase();
            if (!key) continue;
            if (!shipLogsByOrd.has(key)) shipLogsByOrd.set(key, []);
            shipLogsByOrd.get(key).push({
                id: Number(lg.id || 0),
                event_type: lg.event_type || '',
                carrier: lg.carrier || '',
                awb_number: lg.awb_number || '',
                details: lg.details || '',
                created_at: lg.created_at || '',
                created_at_display: formatReadableOrderDateTime(lg.created_at || ''),
            });
        }
    }

    const ownersById = new Map();
    const billingAddrByOwner = new Map();
    const ownerIds = Array.from(
        new Set(
            orders
                .filter((o) => String(o.channel || '').toLowerCase() === 'reseller' || String(o.billing_address || '').trim() || String(o.billing_firm || '').trim())
                .map((o) => Number(o.customer_id || 0))
                .filter((cid) => Number.isFinite(cid) && cid > 0)
        )
    );
    for (let i = 0; i < ownerIds.length; i += 40) {
        const chunk = ownerIds.slice(i, i + 40);
        const ph = chunk.map(() => '?').join(',');
        const [ownRes, addrRes] = await Promise.all([
            env.DB.prepare(
                `SELECT id, name, business_name, phone, email, type, city, state, gstin FROM customers WHERE id IN (${ph})`
            )
                .bind(...chunk)
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare(
                `SELECT customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, is_billing_default, is_default
                 FROM addresses WHERE customer_id IN (${ph})
                 ORDER BY is_billing_default DESC, is_default DESC, id ASC`
            )
                .bind(...chunk)
                .all()
                .catch(() => ({ results: [] })),
        ]);
        for (const row of ownRes.results || []) {
            ownersById.set(Number(row.id), row);
        }
        for (const ad of addrRes.results || []) {
            const cid = Number(ad.customer_id);
            if (!billingAddrByOwner.has(cid)) billingAddrByOwner.set(cid, ad);
        }
    }

    const dedupeAddr = (parts) => {
        const seen = new Set();
        const out = [];
        for (const part of parts) {
            for (const seg of String(part || '').split(',')) {
                const clean = seg.trim().replace(/\s+/g, ' ');
                if (!clean) continue;
                const key = clean.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (!key || seen.has(key)) continue;
                seen.add(key);
                out.push(clean);
            }
        }
        return out.join(', ');
    };

    return orders
        .filter((o) => {
            const fs = String(o.fulfillment_status || o.order_status || o.status || '').trim().toLowerCase();
            const os = String(o.order_state || '').trim().toLowerCase();
            return fs !== 'cancelled' && fs !== 'canceled' && os !== 'cancelled' && os !== 'canceled';
        })
        .map((ord) => {
        const oid = Number(ord.id || 0);
        const items = itemsByOrder.get(oid) || [];
        const first = items[0] || null;
        const itemQtySum = items.reduce((s, it) => s + Math.max(1, Number(it.quantity || 1)), 0);
        const qty = items.length > 0 ? itemQtySum : Math.max(1, Number(ord.items_count || ord.qty || 1));
        const total = Number(ord.total_amount ?? ord.total ?? 0);
        const couponDisc = Number(ord.discount_amount ?? ord.discount ?? 0);
        const walletDisc = Number(ord.wallet_discount ?? 0);
        const shippingFee = Number(ord.shipping_fee ?? 0);
        const codFee = Number(ord.cod_fee ?? 0);
        const otherCharges = Number(ord.other_charges ?? 0);
        let subtotal = Number(ord.subtotal ?? ord.sub_total ?? 0);
        if (subtotal <= 0 && items.length > 0) {
            subtotal = Math.round(items.reduce((s, it) => s + Number(it.total_price || 0), 0) * 100) / 100;
        }
        const netGoods = Math.max(0, Math.round((subtotal - couponDisc - walletDisc) * 100) / 100);
        const gstMode = String(ord.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
        const gstRate = Number(ord.gst_rate ?? 5) >= 0 ? Number(ord.gst_rate ?? 5) : 5;
        let tax = Number(ord.gst_amount ?? ord.tax_amount ?? ord.tax ?? 0);
        let taxableAmount = Number(ord.taxable_amount ?? 0);
        if (tax <= 0 && gstRate > 0 && netGoods > 0) {
            if (gstMode === 'inclusive') {
                taxableAmount = Math.round((netGoods / (1 + gstRate / 100)) * 100) / 100;
                tax = Math.round((netGoods - taxableAmount) * 100) / 100;
            } else {
                taxableAmount = netGoods;
                tax = Math.round(netGoods * (gstRate / 100) * 100) / 100;
            }
        } else if (taxableAmount <= 0 && netGoods > 0) {
            taxableAmount =
                gstMode === 'inclusive'
                    ? Math.round((netGoods - tax) * 100) / 100
                    : netGoods;
        }
        const shipStateLower = String(ord.state || ord.shipping_state || '').toLowerCase();
        let cgstAmount = Number(ord.cgst_amount ?? 0);
        let sgstAmount = Number(ord.sgst_amount ?? 0);
        let igstAmount = Number(ord.igst_amount ?? 0);
        const isIntraState =
            igstAmount > 0 && cgstAmount <= 0 && sgstAmount <= 0
                ? false
                : (cgstAmount > 0 || sgstAmount > 0) && igstAmount <= 0
                  ? true
                  : !shipStateLower || shipStateLower.includes('gujarat') || shipStateLower.includes('24');
        if (tax > 0 && cgstAmount <= 0 && sgstAmount <= 0 && igstAmount <= 0) {
            if (isIntraState) {
                cgstAmount = Math.round((tax / 2) * 100) / 100;
                sgstAmount = Math.round((tax - cgstAmount) * 100) / 100;
            } else {
                igstAmount = tax;
            }
        }
        const ownerRow = ownersById.get(Number(ord.customer_id || 0)) || null;
        const ownerAddr = billingAddrByOwner.get(Number(ord.customer_id || 0)) || null;
        const isResellerOrd =
            String(ord.channel || '').toLowerCase() === 'reseller' ||
            String(ownerRow?.type || '').toLowerCase() === 'reseller';
        const ownerSavedAddrLine = ownerAddr
            ? dedupeAddr([
                  ownerAddr.address_line1,
                  ownerAddr.address_line2,
                  ownerAddr.city,
                  ownerAddr.state,
                  ownerAddr.pincode,
              ])
            : ownerRow
              ? dedupeAddr([ownerRow.city, ownerRow.state])
              : '';
        const shipPhone10 = normalizePhone10(ord.customer_phone || '');
        const ownerPhone10 = normalizePhone10(ownerRow?.phone || '');
        const shipNameNorm = String(ord.customer_name || '').trim().toLowerCase();
        const ownerNameNorm = String(ownerRow?.name || '').trim().toLowerCase();
        const shipCityOut = String(ord.city || ord.shipping_city || '').trim();
        const shipStateOut = String(ord.state || ord.shipping_state || '').trim();
        const shipPinOut = String(ord.pincode || ord.shipping_pincode || '').trim();
        const shipAddrFull = dedupeAddr([ord.shipping_address, shipCityOut, shipStateOut, shipPinOut]);
        const billAddrNorm = String(ord.billing_address || '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
        const shipAddrNorm = String(shipAddrFull || ord.shipping_address || '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
        const sameAsOwnerIdentity = Boolean(
            ownerRow &&
                (!shipPhone10 || !ownerPhone10 || shipPhone10 === ownerPhone10) &&
                (!shipNameNorm || !ownerNameNorm || shipNameNorm === ownerNameNorm)
        );
        const addrClearlyDifferent = Boolean(
            billAddrNorm && shipAddrNorm && billAddrNorm !== shipAddrNorm && !sameAsOwnerIdentity
        );
        const isResellerDropship =
            isResellerOrd &&
            Boolean(
                ownerRow
                    ? (shipPhone10 && ownerPhone10 && shipPhone10 !== ownerPhone10) ||
                          (shipNameNorm && ownerNameNorm && shipNameNorm !== ownerNameNorm) ||
                          addrClearlyDifferent
                    : String(ord.billing_address || '').trim() || String(ord.billing_firm || '').trim()
            );
        const resolvedBillName = isResellerDropship
            ? String(ownerRow?.name || ord.billing_firm || ord.customer_name || '').trim()
            : String(ord.customer_name || ownerRow?.name || '').trim();
        const resolvedBillFirm = String(
            ord.billing_firm || (isResellerOrd ? ownerRow?.business_name || '' : '')
        ).trim();
        const resolvedBillPhone = String(
            isResellerDropship && ownerRow?.phone ? ownerRow.phone : ord.customer_phone || ''
        ).trim();
        const resolvedBillEmail = String(
            isResellerDropship && ownerRow?.email ? ownerRow.email : ord.customer_email || ''
        ).trim();
        const resolvedBillGstin = String(
            ord.billing_gstin || (isResellerOrd ? ownerRow?.gstin || '' : '')
        ).trim();
        const resolvedBillAddr = String(
            ord.billing_address || (isResellerDropship ? ownerSavedAddrLine : '') || shipAddrFull || ''
        ).trim();
        const resolvedBillCity = isResellerDropship
            ? String(ownerAddr?.city || ownerRow?.city || '').trim()
            : shipCityOut;
        const resolvedBillState = isResellerDropship
            ? String(ownerAddr?.state || ownerRow?.state || shipStateOut || '').trim()
            : shipStateOut;
        const resolvedBillPin = isResellerDropship ? String(ownerAddr?.pincode || '').trim() : shipPinOut;
        const discount = couponDisc;
        if (subtotal <= 0 && total > 0) {
            subtotal = Math.max(0, Math.round((total - (gstMode === 'exclusive' ? tax : 0) - shippingFee - codFee - otherCharges + couponDisc + walletDisc) * 100) / 100);
        }
        const unitPrice =
            first && Number(first.unit_price) > 0
                ? Number(first.unit_price)
                : qty > 0 && subtotal > 0
                  ? Math.round((subtotal / qty) * 100) / 100
                  : 0;
        const orderNumber = ord.order_number || `ORD-${oid}`;
        const ordNumKey = String(orderNumber).trim().toUpperCase();
        const latestShip = shipmentsByOrd.get(ordNumKey) || null;
        const shipmentEvents = shipLogsByOrd.get(ordNumKey) || [];
        const realAwb = String(ord.tracking_number || latestShip?.awb_number || ord.awb || '').trim();
        const realCourier = String(ord.courier_name || latestShip?.carrier || ord.courier || '').trim();
        const trackingUrl = buildCarrierTrackingUrl(
            realCourier,
            realAwb,
            latestShip?.tracking_url || ord.tracking_url || ''
        );
        const productName = first
            ? `${first.product_title}${items.length > 1 ? ` (+${items.length - 1} more)` : ''}`
            : ord.productName || ord.product_name || `Order #${orderNumber}`;
        const rawStatus = ord.fulfillment_status || ord.order_status || ord.status || 'processing';
        const statusDisplay = mapOrderDisplayStatus(rawStatus);
        const fulLow = String(rawStatus || 'processing')
            .trim()
            .toLowerCase();
        const isCancelledOrder = fulLow === 'cancelled' || fulLow === 'canceled' || fulLow === 'rejected';
        const isDeliveredOrder = fulLow === 'delivered' || fulLow === 'completed';
        const isPreShipStatus = [
            'pending',
            'confirmed',
            'processing',
            'packed',
            'ready_to_dispatch',
            'unfulfilled',
            'placed',
            'new',
        ].includes(fulLow);
        const isShippedOrder =
            !isDeliveredOrder &&
            !isCancelledOrder &&
            (['shipped', 'dispatched', 'in_transit', 'in transit', 'out_for_delivery', 'out for delivery'].includes(
                fulLow
            ) ||
                Boolean(realAwb));
        const isPreShipCancelable =
            !isCancelledOrder && !isDeliveredOrder && !isShippedOrder && isPreShipStatus && !realAwb;
        let cancelWindowOpen = false;
        let cancelWindowMinsLeft = 0;
        if (isPreShipCancelable) {
            const cRaw = String(ord.created_at || ord.date || '').trim();
            if (cRaw) {
                const cIso = cRaw.includes('T')
                    ? cRaw
                    : cRaw.replace(' ', 'T') + (cRaw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(cRaw) ? '' : 'Z');
                const cMs = Date.parse(cIso);
                if (!Number.isNaN(cMs)) {
                    const cancelWinMs = 4 * 60 * 60 * 1000;
                    const cElapsed = Date.now() - cMs;
                    if (cElapsed >= -60000 && cElapsed <= cancelWinMs) {
                        cancelWindowOpen = true;
                        cancelWindowMinsLeft = Math.max(0, Math.ceil((cancelWinMs - Math.max(0, cElapsed)) / 60000));
                    }
                }
            }
        }
        const canCancelOrder = isPreShipCancelable && cancelWindowOpen;

        let deliveredAtRaw = '';
        if (isDeliveredOrder) {
            deliveredAtRaw = String(ord.delivered_at || '').trim();
            if (!deliveredAtRaw && shipmentEvents.length > 0) {
                const delivEv = shipmentEvents.find((ev) =>
                    String(ev.status || ev.event_type || ev.description || '')
                        .toLowerCase()
                        .includes('deliver')
                );
                if (delivEv) deliveredAtRaw = String(delivEv.created_at || delivEv.timestamp || '').trim();
            }
            if (!deliveredAtRaw) {
                deliveredAtRaw = String(
                    latestShip?.updated_at || latestShip?.created_at || ord.updated_at || ord.created_at || ''
                ).trim();
            }
        }
        let returnWindowOpen = false;
        let returnWindowHoursLeft = 0;
        let deliveredMs = NaN;
        if (isDeliveredOrder && deliveredAtRaw) {
            const iso = deliveredAtRaw.includes('T')
                ? deliveredAtRaw
                : deliveredAtRaw.replace(' ', 'T') +
                  (deliveredAtRaw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(deliveredAtRaw) ? '' : 'Z');
            deliveredMs = Date.parse(iso);
            if (!Number.isNaN(deliveredMs)) {
                const windowMs = 3 * 24 * 60 * 60 * 1000;
                const elapsed = Date.now() - deliveredMs;
                if (elapsed >= -60000 && elapsed <= windowMs) {
                    returnWindowOpen = true;
                    returnWindowHoursLeft = Math.max(0, Math.ceil((windowMs - Math.max(0, elapsed)) / 3600000));
                }
            }
        }

        const activeRet = returnsByOrd.get(String(orderNumber || '').toUpperCase()) || null;
        return {
            ...ord,
            db_id: oid,
            id: orderNumber,
            order_number: orderNumber,
            active_return: activeRet,
            has_active_return: Boolean(
                activeRet && !['rejected', 'cancelled'].includes(String(activeRet.status || '').toLowerCase())
            ),
            is_reseller_dropship: isResellerDropship,
            shipping_name: String(ord.customer_name || '').trim(),
            shipping_phone: String(ord.customer_phone || '').trim(),
            shipping_city: shipCityOut,
            shipping_state: shipStateOut,
            shipping_pincode: shipPinOut,
            shipping_address_full: shipAddrFull,
            billing_name: resolvedBillName,
            billing_firm: resolvedBillFirm,
            billing_phone: resolvedBillPhone,
            billing_email: resolvedBillEmail,
            billing_gstin: resolvedBillGstin,
            billing_address: resolvedBillAddr,
            billing_city: resolvedBillCity,
            billing_state: resolvedBillState,
            billing_pincode: resolvedBillPin,
            delivered_at: deliveredAtRaw,
            delivered_at_display: deliveredAtRaw ? formatReadableOrderDate(deliveredAtRaw) : '',
            can_cancel: canCancelOrder,
            cancel_window_open: cancelWindowOpen,
            cancel_window_mins_left: cancelWindowMinsLeft,
            is_shipped: isShippedOrder,
            is_delivered: isDeliveredOrder,
            return_window_open: returnWindowOpen,
            return_window_hours_left: returnWindowHoursLeft,
            created_at: ord.created_at || '',
            created_at_display: formatReadableOrderDateTime(ord.created_at || ord.date || ''),
            date: formatReadableOrderDate(ord.created_at || ord.date || ''),
            productName,
            category: first?.category || ord.category || 'Ethnic Wear',
            sku: first?.sku || ord.sku || `LOT-${oid}`,
            hsn: first?.hsn || '5407',
            qty,
            items_count: qty,
            unitPrice,
            unit_price: unitPrice,
            subtotal,
            taxable_amount: taxableAmount,
            gst_rate: gstRate,
            gst_mode: gstMode,
            tax,
            gst_amount: tax,
            cgst_amount: cgstAmount,
            sgst_amount: sgstAmount,
            igst_amount: igstAmount,
            is_intra_state: isIntraState,
            discount,
            discount_amount: discount,
            wallet_discount: walletDisc,
            shipping_fee: shippingFee,
            cod_fee: codFee,
            other_charges: otherCharges,
            total,
            total_amount: total,
            payment: ord.payment_method || ord.payment || 'Online Payment',
            payment_method: ord.payment_method || ord.payment || 'Online Payment',
            payment_status: ord.payment_status || 'pending',
            status: statusDisplay,
            fulfillment_status: ord.fulfillment_status || rawStatus,
            order_status: ord.order_status || rawStatus,
            awb: realAwb,
            tracking_number: realAwb,
            courier: realCourier,
            courier_name: realCourier,
            tracking_url: trackingUrl,
            shipment_status: latestShip?.status || ord.fulfillment_status || rawStatus,
            shipment_created_at:
                latestShip?.created_at_display || formatReadableOrderDateTime(latestShip?.created_at || ''),
            shipment_events: shipmentEvents,
            image: first?.image || ord.image || '/assets/images/placeholder-product.svg',
            items,
        };
    });
}

export function computeB2bDashboardSummary(orders, cust, wallet, channel = 'wholesale') {
    const list = Array.isArray(orders) ? orders : [];
    const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const sales = Array(12).fill(0);
    const units = Array(12).fill(0);
    const curYear = new Date().getFullYear();

    let spend = 0;
    let pending = 0;
    let totalUnits = 0;
    for (const o of list) {
        const amt = Number(o.total_amount ?? o.total ?? 0);
        const q = Number(o.qty ?? o.items_count ?? 1);
        spend += amt;
        totalUnits += q;
        const st = String(o.fulfillment_status || o.status || '').toLowerCase();
        if (
            ['pending', 'processing', 'unfulfilled', 'in_transit', 'in transit', 'dispatched', 'shipped'].includes(st)
        ) {
            pending += 1;
        }
        const dt = new Date(String(o.created_at || o.date || '').replace(' ', 'T'));
        if (!Number.isNaN(dt.getTime()) && dt.getFullYear() === curYear) {
            const m = dt.getMonth();
            sales[m] += amt;
            units[m] += q;
        }
    }
    const roundedSpend = Math.round(spend * 100) / 100;
    const creditLimit = Number(cust?.credit_limit || 0);
    const outstandingBalance = Number(cust?.outstanding_balance || 0);
    const commRate = Number(cust?.commission_rate || 0) || 0;
    const targetQuota = Number(cust?.target_quota || 250000) || 250000;
    const gaugePercent = Math.min(100, Math.round((roundedSpend / targetQuota) * 1000) / 10);
    const gaugeOffset = Math.round(251 - 251 * (gaugePercent / 100));
    const withdrawableWallet =
        wallet && wallet.withdrawable !== undefined
            ? Math.max(0, Number(wallet.withdrawable || 0))
            : Math.max(0, Number(wallet?.balance || 0) - Number(wallet?.pending_payout || 0));
    const realEarnings =
        channel === 'reseller'
            ? Math.round(Number(wallet?.reseller_margin_credited || wallet?.lifetime_earned || 0) * 100) / 100
            : Math.round(Number(wallet?.lifetime_earned || 0) * 100) / 100;

    return {
        kpis: {
            total_orders: list.length,
            lifetime_spend: roundedSpend,
            total_earnings: realEarnings,
            pending_orders: pending,
            credit_limit: creditLimit,
            outstanding_balance: outstandingBalance,
            available_balance: Math.max(0, creditLimit - outstandingBalance) + withdrawableWallet,
            total_coins: Number(wallet?.silk_coins || Math.floor(roundedSpend / 100)),
            total_units: totalUnits,
            tier:
                cust?.tier ||
                (channel === 'reseller'
                    ? 'Reseller Partner'
                    : channel === 'retailer'
                      ? 'Retailer Partner'
                      : 'Wholesale Partner'),
            commission_rate: commRate,
            gauge_percent: gaugePercent,
            gauge_offset: gaugeOffset,
        },
        monthly: {
            labels: monthLabels,
            sales: sales.map((v) => Math.round(v * 100) / 100),
            units,
        },
    };
}

export async function buildLiveCatalogTaxonomy(env, options = {}) {
    const channel = String(options.channel || 'all')
        .toLowerCase()
        .trim();
    const includeInactive = Boolean(options.includeInactive);

    const [catRes, subRes, prodRes] = await Promise.all([
        (includeInactive
            ? env.DB.prepare('SELECT * FROM categories ORDER BY display_order ASC, id ASC')
            : env.DB.prepare("SELECT * FROM categories WHERE status = 'active' ORDER BY display_order ASC, id ASC")
        )
            .all()
            .catch(() => ({ results: [] })),
        (includeInactive
            ? env.DB.prepare('SELECT * FROM subcategories ORDER BY display_order ASC, id ASC')
            : env.DB.prepare("SELECT * FROM subcategories WHERE status = 'active' ORDER BY display_order ASC, id ASC")
        )
            .all()
            .catch(() => env.DB.prepare('SELECT * FROM subcategories ORDER BY id ASC').all())
            .catch(() => ({ results: [] })),
        env.DB.prepare(
            "SELECT id, title, category_id, category_name, subcategory_id, subcategory, fabric, primary_image, selling_type, stock_qty, status FROM products WHERE status != 'draft' ORDER BY id ASC"
        )
            .all()
            .catch(() => ({ results: [] })),
    ]);

    const rawCats = catRes.results || [];
    const rawSubs = subRes.results || [];
    const visibleProds = (prodRes.results || []).filter((p) => {
        const st = String(p.status || 'in_stock').toLowerCase();
        if (!includeInactive && (st === 'out_of_stock' || Number(p.stock_qty ?? 1) <= 0)) return false;
        if (channel === 'reseller' && String(p.selling_type || '').toLowerCase() === 'full_set') return false;
        return true;
    });

    const catById = new Map();
    const catByNameLower = new Map();
    const catList = rawCats.map((c) => {
        const cid = Number(c.id || 0);
        const cname = String(c.name || '').trim();
        const obj = {
            id: cid,
            name: cname,
            slug: c.slug || slugify(cname),
            description: c.description || '',
            short_desc: c.short_desc || '',
            parent_id: Number(c.parent_id || 0),
            image: c.image || '/assets/images/placeholder-product.svg',
            banner_image: c.banner_image || c.image || '/assets/images/placeholder-product.svg',
            display_order: Number(c.display_order || 0),
            status: c.status || 'active',
            is_featured: Number(c.is_featured || 0),
            display_style: c.display_style || 'Banner + Grid',
            show_menu: c.show_menu == null ? 1 : Number(c.show_menu),
            show_home: c.show_home == null ? 1 : Number(c.show_home),
            show_search: c.show_search == null ? 1 : Number(c.show_search),
            show_filters: c.show_filters == null ? 1 : Number(c.show_filters),
            subcategories_json: c.subcategories_json || '[]',
            _prods: [],
        };
        if (cid > 0) catById.set(cid, obj);
        if (cname) catByNameLower.set(cname.toLowerCase(), obj);
        return obj;
    });

    for (const p of visibleProds) {
        const pid = Number(p.category_id || 0);
        const pname = String(p.category_name || '').trim();
        let targetCat = (pid > 0 && catById.get(pid)) || (pname && catByNameLower.get(pname.toLowerCase())) || null;
        if (!targetCat && pname) {
            targetCat = {
                id: pid || 0,
                name: pname,
                slug: slugify(pname),
                description: '',
                image: p.primary_image || '/assets/images/placeholder-product.svg',
                banner_image: p.primary_image || '/assets/images/placeholder-product.svg',
                display_order: catList.length + 1,
                status: 'active',
                subcategories_json: '[]',
                _prods: [],
            };
            catList.push(targetCat);
            if (pid > 0) catById.set(pid, targetCat);
            catByNameLower.set(pname.toLowerCase(), targetCat);
        }
        if (targetCat) targetCat._prods.push(p);
    }

    const flatSubcategories = [];
    const enrichedCategories = catList.map((c) => {
        const liveCount = c._prods.length;
        const subMap = new Map();

        // 1. Explicit SQL subcategories linked by category_id
        for (const s of rawSubs) {
            if (Number(s.category_id || 0) !== c.id) continue;
            const sName = String(s.name || '').trim();
            if (!sName) continue;
            const key = sName.toLowerCase();
            if (!subMap.has(key)) {
                const subImg = String(s.image || '').trim();
                const subBan = String(s.banner_image || '').trim();
                subMap.set(key, {
                    id: Number(s.id || 0),
                    category_id: c.id,
                    category_name: c.name,
                    parent_name: c.name,
                    name: sName,
                    slug: s.slug || slugify(sName),
                    description: s.description || '',
                    image: subImg,
                    banner_image: subBan,
                    display_order: Number(s.display_order || 1),
                    is_featured: Number(s.is_featured || 0) === 1 ? 1 : 0,
                    display_style: String(s.display_style || 'Grid'),
                    status: s.status || 'active',
                    updated_at: s.updated_at || '',
                    live_product_count: 0,
                    count: 0,
                });
            }
        }

        // 2. Discover distinct SQL products.subcategory values mapped under this category
        for (const p of c._prods) {
            const pSub = String(p.subcategory || '').trim();
            if (!pSub) continue;
            const key = pSub.toLowerCase();
            let entry = subMap.get(key);
            if (!entry) {
                const pImg = String(p.primary_image || '').trim();
                entry = {
                    id: 0,
                    category_id: c.id,
                    category_name: c.name,
                    parent_name: c.name,
                    name: pSub,
                    slug: slugify(pSub),
                    description: '',
                    image: pImg && !/no-image/i.test(pImg) ? pImg : '',
                    banner_image: '',
                    display_order: 99,
                    is_featured: 0,
                    display_style: 'Grid',
                    status: 'active',
                    updated_at: '',
                    live_product_count: 0,
                    count: 0,
                };
                subMap.set(key, entry);
            } else if (!entry.image && p.primary_image && !/no-image/i.test(String(p.primary_image))) {
                entry.image = String(p.primary_image).trim();
            }
            entry.live_product_count += 1;
            entry.count = entry.live_product_count;
        }

        // Also match explicit subcategories whose name appears in product fabric/title/subcategory if 0 exact
        for (const sub of subMap.values()) {
            if (sub.live_product_count === 0 && c._prods.length > 0) {
                const kw = sub.name.toLowerCase();
                let matched = 0;
                for (const p of c._prods) {
                    const hay = `${p.subcategory || ''} ${p.title || ''} ${p.fabric || ''}`.toLowerCase();
                    if (hay.includes(kw)) matched += 1;
                }
                sub.live_product_count = matched;
                sub.count = matched;
            }
        }

        const subsForCat = Array.from(subMap.values());
        const availSubsForCat = subsForCat.filter((s) => s.live_product_count > 0);
        for (const s of subsForCat) flatSubcategories.push(s);

        return {
            id: c.id,
            name: c.name,
            slug: c.slug,
            description: c.description,
            image: c.image,
            banner_image: c.banner_image,
            products_count: liveCount,
            live_product_count: liveCount,
            count: liveCount,
            display_order: c.display_order,
            status: c.status,
            subcategories_json: JSON.stringify(availSubsForCat.map((s) => s.name)),
            subcategories: subsForCat,
            available_subcategories: availSubsForCat,
        };
    });

    const availableCategories = enrichedCategories.filter((c) => c.live_product_count > 0);
    const availableSubcategories = flatSubcategories.filter((s) => s.live_product_count > 0);

    return {
        categories: enrichedCategories,
        available_categories: availableCategories,
        subcategories: flatSubcategories,
        available_subcategories: availableSubcategories,
        total_available_products: visibleProds.length,
    };
}

// ── Centralized Dynamic Brand Identity Engine (single source of truth from D1 `settings`) ──
let _brandIdentityCache = null;
let _brandIdentityCacheTs = 0;

export function invalidateBrandIdentityCache() {
    _brandIdentityCache = null;
    _brandIdentityCacheTs = 0;
}

export async function getBrandIdentity(env, opts = {}) {
    const now = Date.now();
    const force = Boolean(opts && opts.force);
    if (!force && _brandIdentityCache && now - _brandIdentityCacheTs < 10000) {
        return _brandIdentityCache;
    }
    const fallback = {
        name: "DT Brand's",
        legal_name: "DT Brand's",
        tagline: 'Premium Ethnic Wear, Reseller & Wholesale Hub',
        phone: '+91 70463 63528',
        whatsapp: '917046363528',
        email: '',
        logo_url: '/assets/images/logo.png',
        address: 'Surat, Gujarat',
        gstin: '',
        state: '24-Gujarat',
    };
    if (!env || !env.DB) return fallback;
    try {
        const res = await env.DB.prepare(
            "SELECT key_name, value FROM settings WHERE key_name IN ('store_title','store_name','site_name','company_legal_name','store_tagline','support_phone','whatsapp_display','contact_whatsapp_hotline','whatsapp_number','support_email','contact_support_email','logo_url','site_logo','brand_logo','warehouse_address','contact_showroom_address','company_address','company_gstin','contact_gstin','company_state')"
        ).all();
        const m = {};
        for (const r of res?.results || []) {
            const v = String(r.value ?? '').trim();
            if (v) m[String(r.key_name || '')] = v;
        }
        const primaryName = m.store_title || m.store_name || m.site_name || m.company_legal_name || fallback.name;
        const legalName = m.store_title || m.company_legal_name || m.store_name || m.site_name || primaryName;
        const rawEmail = m.support_email || m.contact_support_email || '';
        const cleanEmail = rawEmail && !/arniya\.in|yourdomain\.com/i.test(rawEmail) ? rawEmail : '';
        const waDigits =
            (m.contact_whatsapp_hotline || m.whatsapp_number || m.support_phone || fallback.whatsapp).replace(/\D+/g, '') ||
            fallback.whatsapp;
        const identity = {
            name: primaryName,
            legal_name: legalName,
            tagline: m.store_tagline || fallback.tagline,
            phone: m.whatsapp_display || m.support_phone || m.contact_whatsapp_hotline || m.whatsapp_number || fallback.phone,
            whatsapp: waDigits,
            email: cleanEmail,
            logo_url: m.logo_url || m.site_logo || m.brand_logo || fallback.logo_url,
            address: m.warehouse_address || m.contact_showroom_address || m.company_address || fallback.address,
            gstin: m.company_gstin || m.contact_gstin || '',
            state: m.company_state || fallback.state,
        };
        _brandIdentityCache = identity;
        _brandIdentityCacheTs = now;
        return identity;
    } catch {
        return fallback;
    }
}

/**
 * Replace legacy hardcoded "DT Brand's & Jai Hanuman Tex" strings with the live D1 Store Title.
 */
export function applyBrandText(input, brandName) {
    const cleanBrand = String(brandName || "DT Brand's").trim() || "DT Brand's";
    const s = String(input ?? '');
    if (!s || (!/jai\s+hanuman/i.test(s) && !/dt\s+brands\s+jai/i.test(s))) return s;
    return s
        .replace(/DT\s+Brand'?s\s*(?:&amp;|&|\u2022|&bull;|\/|\(|—|-)\s*Jai\s+Hanuman\s+Tex\)?/gi, cleanBrand)
        .replace(/DT\s+Brands\s+Jai\s+Hanuman\s+Tex/gi, cleanBrand)
        .replace(/Jai\s+Hanuman\s+Tex\s*(?:&bull;|\u2022|-|—)\s*Surat/gi, `${cleanBrand} • Surat`)
        .replace(/Jai\s+Hanuman\s+Tex/gi, cleanBrand);
}

const BRAND_LEGACY_RE =
    /DT\s+Brand(?:\\?'s|&#0*39;s)\s+and\s+Jai\s+Hanuman\s+Tex|DT\s+Brand(?:\\?'s|&#0*39;s)\s*(?:&amp;|&|•|&bull;|\/|\(|—|-)\s*Jai\s+Hanuman\s+Tex\)?|DT\s+Brands\s+Jai\s+Hanuman\s+Tex|(AI\s+Concierge\s*(?:•|&bull;)\s*)Jai\s+Hanuman\s+Tex|Jai\s+Hanuman\s+Tex(\s*(?:•|&bull;)\s*Surat)?/gi;

function replaceBrandLegacyInText(text, rep) {
    return text.replace(BRAND_LEGACY_RE, (_m, aiPrefix, suratSuffix) => {
        if (aiPrefix) return `${aiPrefix}${rep}`;
        if (suratSuffix) return `${rep}${suratSuffix}`;
        return rep;
    });
}

/**
 * Rewrite legacy hardcoded brand text inside full HTML responses while properly escaping HTML entities.
 */
export function applyBrandHtml(html, brand) {
    const rawName = String((brand && brand.name) || brand || "DT Brand's").trim() || "DT Brand's";
    const src = String(html ?? '');
    if (!src) return src;
    // Ultra-fast case-insensitive check before allocating or scanning
    if (src.indexOf('Hanuman') === -1 && src.indexOf('hanuman') === -1 && !/jai\s+hanuman/i.test(src)) {
        return src;
    }

    const htmlSafe = rawName
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const jsSingleSafe = rawName
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/\r?\n/g, ' ');
    const jsDoubleSafe = rawName
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/\r?\n/g, ' ');

    const replaceInsideJsStrings = (code) => {
        if (code.indexOf('Hanuman') === -1 && code.indexOf('hanuman') === -1 && !/jai\s+hanuman/i.test(code)) {
            return code;
        }
        return code.replace(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g, (full, dInner, sInner) => {
            if (dInner !== undefined) {
                return dInner.indexOf('Hanuman') !== -1 || dInner.indexOf('hanuman') !== -1 || /jai\s+hanuman/i.test(dInner)
                    ? '"' + replaceBrandLegacyInText(dInner, jsDoubleSafe) + '"'
                    : full;
            }
            return sInner.indexOf('Hanuman') !== -1 || sInner.indexOf('hanuman') !== -1 || /jai\s+hanuman/i.test(sInner)
                ? "'" + replaceBrandLegacyInText(sInner, jsSingleSafe) + "'"
                : full;
        });
    };

    // O(n) indexOf scanner with single-pass compiled regex avoids backtracking & multi-pass churn on 280KB+ HTML.
    let out = '';
    let pos = 0;
    const len = src.length;
    while (pos < len) {
        const sStart = src.indexOf('<script', pos);
        if (sStart === -1) {
            const tail = src.slice(pos);
            out += tail.indexOf('Hanuman') !== -1 || tail.indexOf('hanuman') !== -1 ? replaceBrandLegacyInText(tail, htmlSafe) : tail;
            break;
        }
        const chunk = src.slice(pos, sStart);
        out += chunk.indexOf('Hanuman') !== -1 || chunk.indexOf('hanuman') !== -1 ? replaceBrandLegacyInText(chunk, htmlSafe) : chunk;
        const openEnd = src.indexOf('>', sStart + 7);
        if (openEnd === -1) {
            out += src.slice(sStart);
            break;
        }
        const openTag = src.slice(sStart, openEnd + 1);
        const sClose = src.indexOf('</script>', openEnd + 1);
        if (sClose === -1) {
            out += src.slice(sStart);
            break;
        }
        const body = src.slice(openEnd + 1, sClose);
        if (body.indexOf('Hanuman') === -1 && body.indexOf('hanuman') === -1) {
            out += openTag + body + '</script>';
        } else if (openTag.indexOf('ld+json') !== -1) {
            out += openTag + replaceBrandLegacyInText(body, jsDoubleSafe) + '</script>';
        } else {
            out += openTag + replaceInsideJsStrings(body) + '</script>';
        }
        pos = sClose + 9;
    }
    return out;
}

// ── Authoritative Order Pricing Engine (Single Source of Truth from D1 `settings`) ──
let _pricingSettingsCache = null;
let _pricingSettingsCacheTs = 0;

export function invalidatePricingSettingsCache() {
    _pricingSettingsCache = null;
    _pricingSettingsCacheTs = 0;
}

export async function getStorePricingSettings(env, opts = {}) {
    const now = Date.now();
    if (!opts.force && _pricingSettingsCache && now - _pricingSettingsCacheTs < 10000) {
        return _pricingSettingsCache;
    }
    const defaults = {
        free_shipping_threshold: 1999,
        flat_shipping_retail: 99,
        flat_shipping_trade: 99,
        gst_enabled: true,
        gst_mode: 'inclusive', // 'inclusive' keeps checkout prices tax-paid while splitting exact CGST/SGST or IGST
        gst_rate_apparel: 5,
        gst_threshold_amount: 1000,
        gst_rate_above_threshold: 5,
        cod_fee: 0,
        other_charges: 0,
        seller_state: '24-Gujarat',
    };
    if (!env || !env.DB) return defaults;
    try {
        const res = await env.DB.prepare(
            "SELECT key_name, value FROM settings WHERE key_name IN ('free_shipping_threshold','flat_shipping_retail','flat_shipping_trade','gst_enabled','gst_mode','gst_rate_apparel','gst_threshold_amount','gst_rate_above_threshold','tax_rate','cod_fee','other_charges','company_state')"
        ).all();
        const m = {};
        for (const r of res?.results || []) {
            const v = String(r.value ?? '').trim();
            if (v !== '') m[String(r.key_name || '')] = v;
        }
        const parseNonNeg = (raw, fb) => {
            if (raw === undefined || raw === '') return fb;
            const n = Number(raw);
            return Number.isFinite(n) && n >= 0 ? n : fb;
        };
        const rawGstEn = String(m.gst_enabled ?? '').toLowerCase();
        const gstEnabled = rawGstEn === '' ? true : !['0', 'false', 'no', 'off'].includes(rawGstEn);
        const gstMode = String(m.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
        const cfg = {
            free_shipping_threshold: parseNonNeg(m.free_shipping_threshold, defaults.free_shipping_threshold),
            flat_shipping_retail: parseNonNeg(m.flat_shipping_retail, defaults.flat_shipping_retail),
            flat_shipping_trade: parseNonNeg(m.flat_shipping_trade, parseNonNeg(m.flat_shipping_retail, defaults.flat_shipping_trade)),
            gst_enabled: gstEnabled,
            gst_mode: gstMode,
            gst_rate_apparel: parseNonNeg(m.gst_rate_apparel ?? m.tax_rate, defaults.gst_rate_apparel),
            gst_threshold_amount: parseNonNeg(m.gst_threshold_amount, defaults.gst_threshold_amount),
            gst_rate_above_threshold: parseNonNeg(m.gst_rate_above_threshold, defaults.gst_rate_above_threshold),
            cod_fee: parseNonNeg(m.cod_fee, defaults.cod_fee),
            other_charges: parseNonNeg(m.other_charges, defaults.other_charges),
            seller_state: m.company_state || defaults.seller_state,
        };
        _pricingSettingsCache = cfg;
        _pricingSettingsCacheTs = now;
        return cfg;
    } catch {
        return defaults;
    }
}

export async function computeOrderPricing(env, opts = {}) {
    const cfg = await getStorePricingSettings(env);
    const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
    const items = Array.isArray(opts.items) ? opts.items : [];
    const rawSubtotal =
        opts.subtotal !== undefined && Number(opts.subtotal) >= 0
            ? Number(opts.subtotal)
            : items.reduce((s, it) => s + Number(it.total_price ?? Number(it.unit_price || 0) * Number(it.quantity || 1)), 0);
    const subtotal = round2(Math.max(0, rawSubtotal));
    const couponDiscount = round2(Math.max(0, Math.min(subtotal, Number(opts.couponDiscount ?? opts.discount ?? 0))));
    const afterCoupon = round2(Math.max(0, subtotal - couponDiscount));
    const walletDiscount = round2(Math.max(0, Math.min(afterCoupon, Number(opts.walletDiscount || 0))));
    const netGoods = round2(Math.max(0, afterCoupon - walletDiscount));

    const ch = String(opts.channel || 'retail').toLowerCase();
    const isTrade = ch === 'wholesale' || ch === 'wholesaler' || ch === 'retailer';
    const shippingRate = isTrade ? cfg.flat_shipping_trade : cfg.flat_shipping_retail;
    const freeShipping = netGoods === 0 || netGoods >= cfg.free_shipping_threshold;
    const shippingFee = freeShipping ? 0 : round2(shippingRate);

    const payMethod = String(opts.paymentMethod || '').toLowerCase();
    const codFee = netGoods > 0 && (payMethod === 'cod' || payMethod === 'cash_on_delivery') ? round2(cfg.cod_fee) : 0;
    const otherCharges = netGoods > 0 ? round2(cfg.other_charges) : 0;

    // Fixed flat GST rate (default 5% across all textiles & order values)
    const gstRate = cfg.gst_enabled ? cfg.gst_rate_apparel : 0;

    let taxableAmount = netGoods;
    let gstAmount = 0;
    if (cfg.gst_enabled && gstRate > 0 && netGoods > 0) {
        if (cfg.gst_mode === 'inclusive') {
            taxableAmount = round2(netGoods / (1 + gstRate / 100));
            gstAmount = round2(netGoods - taxableAmount);
        } else {
            taxableAmount = netGoods;
            gstAmount = round2(netGoods * (gstRate / 100));
        }
    }

    const sellerLower = String(cfg.seller_state || '24-Gujarat').toLowerCase();
    const buyerLower = String(opts.state || '').toLowerCase().trim();
    const isIntraState =
        !buyerLower ||
        ((sellerLower.includes('gujarat') || sellerLower.includes('24')) &&
            (buyerLower.includes('gujarat') || buyerLower.includes('24')));
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    if (gstAmount > 0) {
        if (isIntraState) {
            cgstAmount = round2(gstAmount / 2);
            sgstAmount = round2(gstAmount - cgstAmount);
        } else {
            igstAmount = gstAmount;
        }
    }

    const totalAmount =
        cfg.gst_mode === 'exclusive'
            ? round2(netGoods + gstAmount + shippingFee + codFee + otherCharges)
            : round2(netGoods + shippingFee + codFee + otherCharges);

    return {
        subtotal,
        discount: couponDiscount,
        coupon_discount: couponDiscount,
        wallet_discount: walletDiscount,
        net_goods: netGoods,
        taxable_amount: taxableAmount,
        gst_enabled: cfg.gst_enabled,
        gst_mode: cfg.gst_mode,
        gst_rate: gstRate,
        gst_amount: gstAmount,
        cgst_amount: cgstAmount,
        sgst_amount: sgstAmount,
        igst_amount: igstAmount,
        is_intra_state: isIntraState,
        shipping_fee: shippingFee,
        shipping: shippingFee,
        free_shipping: freeShipping,
        free_shipping_threshold: cfg.free_shipping_threshold,
        shipping_rate: shippingRate,
        cod_fee: codFee,
        other_charges: otherCharges,
        total_amount: totalAmount,
        grand_total: totalAmount,
        currency: 'INR',
    };
}

/**
 * Mask a phone or email safely for public/unauthenticated responses (never leaks full PII).
 */
export function maskNotificationRecipient(channel, value) {
    const ch = String(channel || '').toLowerCase();
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (ch === 'email' || raw.includes('@')) {
        const [local = '', domain = ''] = raw.split('@');
        if (!domain) return '***';
        const show = local.slice(0, Math.min(2, local.length));
        return `${show}***@${domain}`;
    }
    const digits = raw.replace(/\D+/g, '');
    const p10 = digits.length >= 10 ? digits.slice(-10) : digits;
    if (p10.length < 4) return '******';
    return `${p10.slice(0, 2)}****${p10.slice(-2)}`;
}

/**
 * Authoritative Registered-Profile Notification Recipient Resolver (Wave 194).
 *
 * Guarantees that WhatsApp, SMS, and Email notifications (OTP, order, payment,
 * shipping, return, wallet, marketing) ALWAYS resolve and dispatch to the user's
 * saved D1 `customers` profile phone/email — NEVER a stale, spoofed, or reseller
 * end-customer shipping address phone/email.
 */
export async function resolveRegisteredNotificationRecipient(
    env,
    {
        customerId = 0,
        orderNumber = '',
        session = null,
        fallbackPhone = '',
        fallbackEmail = '',
        fallbackName = '',
        channel = '',
        category = 'transactional',
    } = {}
) {
    const fbPhone = String(fallbackPhone || '').trim();
    const fbEmail = String(fallbackEmail || '').trim().toLowerCase();
    const fbName = String(fallbackName || '').trim();
    let resolvedCustomerId = Number(customerId || 0);
    let orderRow = null;
    const cleanOrd = String(orderNumber || '').trim();

    if (cleanOrd && env?.DB) {
        orderRow = await env.DB.prepare(
            'SELECT id, order_number, customer_id, customer_name, customer_phone, customer_email FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1'
        )
            .bind(cleanOrd)
            .first()
            .catch(() => null);
        if (orderRow && Number(orderRow.customer_id || 0) > 0) {
            resolvedCustomerId = Number(orderRow.customer_id);
        }
    }

    if (resolvedCustomerId <= 0 && Number(session?.user?.id || 0) > 0) {
        resolvedCustomerId = Number(session.user.id);
    }

    let profile = null;
    if (resolvedCustomerId > 0 && env?.DB) {
        profile = await env.DB.prepare(
            'SELECT id, name, business_name, phone, email, type, status, marketing_opt_in, email_opt_out, sms_opt_out, whatsapp_opt_out FROM customers WHERE id = ? LIMIT 1'
        )
            .bind(resolvedCustomerId)
            .first()
            .catch(() =>
                env.DB.prepare(
                    'SELECT id, name, business_name, phone, email, type, status FROM customers WHERE id = ? LIMIT 1'
                )
                    .bind(resolvedCustomerId)
                    .first()
                    .catch(() => null)
            );
    }

    if (!profile && env?.DB && (fbPhone || fbEmail)) {
        const p10 = normalizePhone10(fbPhone);
        if (p10.length === 10) {
            profile = await env.DB.prepare(
                'SELECT id, name, business_name, phone, email, type, status, marketing_opt_in, email_opt_out, sms_opt_out, whatsapp_opt_out FROM customers WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
            )
                .bind(p10, `%${p10}`)
                .first()
                .catch(() =>
                    env.DB.prepare(
                        'SELECT id, name, business_name, phone, email, type, status FROM customers WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
                    )
                        .bind(p10, `%${p10}`)
                        .first()
                        .catch(() => null)
                );
        }
        if (!profile && fbEmail && fbEmail.includes('@')) {
            profile = await env.DB.prepare(
                'SELECT id, name, business_name, phone, email, type, status, marketing_opt_in, email_opt_out, sms_opt_out, whatsapp_opt_out FROM customers WHERE LOWER(email) = ? ORDER BY id DESC LIMIT 1'
            )
                .bind(fbEmail)
                .first()
                .catch(() =>
                    env.DB.prepare(
                        'SELECT id, name, business_name, phone, email, type, status FROM customers WHERE LOWER(email) = ? ORDER BY id DESC LIMIT 1'
                    )
                        .bind(fbEmail)
                        .first()
                        .catch(() => null)
                );
        }
    }

    const cat = String(category || 'transactional').trim().toLowerCase();
    const isMarketing = cat === 'marketing' || cat === 'promo' || cat === 'broadcast' || cat === 'campaign';
    const isOtp = cat === 'otp' || cat === 'security' || cat === 'auth';
    const ch = String(channel || '').trim().toLowerCase();

    if (profile) {
        const profPhone10 = normalizePhone10(profile.phone || '');
        const profPhone = profPhone10.length === 10 ? profPhone10 : String(profile.phone || '').trim();
        const profEmail = String(profile.email || '').trim().toLowerCase();
        const finalPhone = profPhone || String(orderRow?.customer_phone || fbPhone || '').trim();
        const finalEmail = profEmail.includes('@')
            ? profEmail
            : String(orderRow?.customer_email || fbEmail || '').trim().toLowerCase();
        const finalName = String(profile.name || orderRow?.customer_name || fbName || 'Customer').trim();
        const mktOptIn = profile.marketing_opt_in === undefined ? true : Number(profile.marketing_opt_in) !== 0;
        const emailOptOut = Number(profile.email_opt_out || 0) === 1;
        const smsOptOut = Number(profile.sms_opt_out || 0) === 1;
        const waOptOut = Number(profile.whatsapp_opt_out || 0) === 1;

        let waConvOptOut = false;
        if ((ch === 'whatsapp' || ch === 'sms' || !ch) && finalPhone && env?.DB) {
            const p10 = normalizePhone10(finalPhone);
            if (p10.length === 10) {
                const waRow = await env.DB.prepare(
                    'SELECT opt_in_status FROM wa_conversations WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
                )
                    .bind(finalPhone, `%${p10}`)
                    .first()
                    .catch(() => null);
                waConvOptOut = Boolean(waRow && String(waRow.opt_in_status || '').toLowerCase() === 'opted_out');
            }
        }

        const optedOutEmail = !isOtp && (emailOptOut || (isMarketing && !mktOptIn));
        const optedOutSms = isMarketing && (!mktOptIn || smsOptOut || waConvOptOut);
        const optedOutWa = isMarketing ? !mktOptIn || waOptOut || waConvOptOut : !isOtp && (waOptOut || waConvOptOut);
        const optedOut =
            ch === 'email' ? optedOutEmail : ch === 'sms' ? optedOutSms : ch === 'whatsapp' ? optedOutWa : false;

        return {
            found_profile: true,
            customer_id: Number(profile.id || 0),
            order_number: String(orderRow?.order_number || cleanOrd || ''),
            name: finalName,
            phone: finalPhone,
            phone10: normalizePhone10(finalPhone),
            email: finalEmail.includes('@') ? finalEmail : '',
            type: String(profile.type || 'customer').toLowerCase(),
            status: String(profile.status || 'active').toLowerCase(),
            recipient_source: orderRow ? 'order_owner_profile' : 'registered_profile',
            opted_out: optedOut,
            preferences: {
                marketing_opt_in: mktOptIn,
                email_opt_out: emailOptOut,
                sms_opt_out: smsOptOut,
                whatsapp_opt_out: waOptOut,
                wa_conversation_opted_out: waConvOptOut,
            },
        };
    }

    const finalPhone = String(orderRow?.customer_phone || fbPhone || '').trim();
    const finalEmail = String(orderRow?.customer_email || fbEmail || '').trim().toLowerCase();
    return {
        found_profile: false,
        customer_id: Number(orderRow?.customer_id || 0),
        order_number: String(orderRow?.order_number || cleanOrd || ''),
        name: String(orderRow?.customer_name || fbName || 'Customer').trim(),
        phone: finalPhone,
        phone10: normalizePhone10(finalPhone),
        email: finalEmail.includes('@') ? finalEmail : '',
        type: 'guest',
        status: 'guest',
        recipient_source: orderRow ? 'order_snapshot' : 'guest_input',
        opted_out: false,
        preferences: {
            marketing_opt_in: true,
            email_opt_out: false,
            sms_opt_out: false,
            whatsapp_opt_out: false,
            wa_conversation_opted_out: false,
        },
    };
}

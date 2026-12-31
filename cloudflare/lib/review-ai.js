/**
 * DT Brand's — Real AI Review Automation & Trust Helpers (Wave 234)
 * Strictly grounded in REAL approved reviews and REAL delivered buyers.
 * Never fabricates or posts synthetic customer reviews.
 */

import { buildAiPrompt, callAiText } from './ai-service.js';

const SPAM_PATTERNS = [
    /(https?:\/\/|www\.|bit\.ly|t\.me|wa\.me|tinyurl\.com)/i,
    /(\bwhatsapp\b.*\d{8,}|\bcall\s+now\b|\btelegram\b|\bcrypto\b|\bloan\b|\bcasino\b|\bseo\s+service\b)/i,
    /(.)\1{6,}/,
];

const PROFANITY_RE = /\b(fuck|shit|bitch|scam(?:mer)?\s*alert|bastard|chutiya|madarchod|behenchod|bhosdike|harami)\b/i;

const HIGHLIGHT_KEYWORDS = [
    { label: 'Soft Fabric', re: /\b(soft|smooth|comfortable|lightweight|fabric|silk|quality)\b/i },
    { label: 'Rich Zari Finish', re: /\b(zari|border|pallu|weave|embroider|work|finish|shine|gloss)\b/i },
    { label: 'True Colour', re: /\b(colou?r|shade|same as photo|exact|picture|vibrant|bright|gorgeous)\b/i },
    { label: 'Fast Delivery', re: /\b(fast|quick|on time|early|delivery|dispatch|packing|packaging)\b/i },
    { label: 'Value for Money', re: /\b(worth|value|price|affordable|budget|reasonable|best deal)\b/i },
    { label: 'Wedding Ready', re: /\b(wedding|bridal|festive|party|function|reception|occasion|compliment)\b/i },
];

function normText(s) {
    return String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Score a real customer review for spam/abuse/duplicates and return moderation advice.
 */
export function analyzeReviewModeration(review, seenNormalizedSet = null) {
    const raw = `${review?.review_title || ''} ${review?.review_text || review?.comment || ''}`.trim();
    const norm = normText(raw);
    const verified = Number(review?.verified_buyer || 0) === 1 || Number(review?.user_id || 0) > 0;
    const signals = [];
    let risk = 0;

    if (!norm || norm.length < 4) {
        risk += 35;
        signals.push('ultra_short');
    }
    for (const re of SPAM_PATTERNS) {
        if (re.test(raw)) {
            risk += 45;
            signals.push('spam_link_or_pattern');
            break;
        }
    }
    if (PROFANITY_RE.test(raw)) {
        risk += 55;
        signals.push('abusive_language');
    }
    const letters = raw.replace(/[^a-zA-Z]/g, '');
    if (letters.length >= 16 && letters === letters.toUpperCase()) {
        risk += 20;
        signals.push('all_caps');
    }
    const phoneMatch = raw.match(/(?:\+?91[\s-]?)?[6-9]\d{9}/);
    if (phoneMatch) {
        risk += 30;
        signals.push('contains_phone');
    }
    if (seenNormalizedSet && norm.length >= 18) {
        if (seenNormalizedSet.has(norm)) {
            risk += 50;
            signals.push('duplicate_text');
        } else {
            seenNormalizedSet.add(norm);
        }
    }
    if (verified) {
        risk = Math.max(0, risk - 15);
        signals.push('verified_buyer');
    }
    risk = Math.min(100, Math.max(0, risk));
    const recommended = risk >= 60 ? 'flagged' : risk >= 30 ? 'pending' : verified ? 'approved' : 'pending';
    return {
        id: Number(review?.id || 0),
        risk_score: risk,
        recommended_status: recommended,
        verified_buyer: verified,
        signals,
    };
}

/**
 * Summarize ONLY real approved reviews for a product. Returns null when there are 0 reviews.
 */
export function summarizeApprovedReviews(reviews = []) {
    const list = Array.isArray(reviews) ? reviews.filter(Boolean) : [];
    const total = list.length;
    if (total === 0) return null;

    const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sumRating = 0;
    let verifiedCount = 0;
    let mediaCount = 0;
    const hitCounts = new Map();

    for (const r of list) {
        const rt = Math.min(5, Math.max(1, Math.round(Number(r.rating || 5))));
        breakdown[rt] += 1;
        sumRating += rt;
        if (Number(r.verified_buyer || 0) === 1 || Number(r.user_id || 0) > 0) verifiedCount += 1;
        const hasMedia =
            Boolean(r.has_media) ||
            (Array.isArray(r.photos) && r.photos.length > 0) ||
            (Array.isArray(r.videos) && r.videos.length > 0);
        if (hasMedia) mediaCount += 1;

        const txt = `${r.review_title || ''} ${r.review_text || ''}`;
        for (const kw of HIGHLIGHT_KEYWORDS) {
            if (kw.re.test(txt)) {
                hitCounts.set(kw.label, (hitCounts.get(kw.label) || 0) + 1);
            }
        }
    }

    const avgRating = Math.round((sumRating / total) * 10) / 10;
    const highlights = [...hitCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([label, count]) => ({ label, count }));

    const positivePct = Math.round(((breakdown[5] + breakdown[4]) / total) * 100);
    const hlText = highlights.length ? ` Buyers mention ${highlights.slice(0, 3).map((h) => h.label.toLowerCase()).join(', ')}.` : '';
    const summaryLine =
        total === 1
            ? `Rated ${avgRating.toFixed(1)}/5 from 1 real customer review.${hlText}`
            : `${positivePct}% positive ratings across ${total} real customer reviews.${hlText}`;

    return {
        total,
        avg_rating: avgRating,
        positive_pct: positivePct,
        verified_count: verifiedCount,
        media_count: mediaCount,
        breakdown,
        highlights,
        summary_line: summaryLine,
    };
}

/**
 * Safe local fallback reply draft when external LLM API keys are not configured.
 */
export function buildAiReviewReplyDraft(review, productTitle = '', { brandName = "DT Brand's", language = 'hinglish' } = {}) {
    const firstName = String(review?.customer_name || 'Ji').trim().split(/\s+/)[0] || 'Ji';
    const rating = Math.min(5, Math.max(1, Math.round(Number(review?.rating || 5))));
    const item = String(productTitle || 'your order').trim();
    const isEn = String(language || '').toLowerCase().startsWith('en');

    if (rating >= 4) {
        return isEn
            ? `Thank you so much, ${firstName}! We are delighted you loved ${item}. Looking forward to serving you again at ${brandName}!`
            : `Shukriya ${firstName} ji! Khushi hui ki aapko ${item} pasand aaya. ${brandName} se dobara shopping ka intezaar rahega!`;
    }
    if (rating === 3) {
        return isEn
            ? `Thank you for your honest feedback, ${firstName}. We appreciate your review on ${item} and would love to make your next ${brandName} experience 5-star — message us anytime on WhatsApp!`
            : `Honest feedback ke liye shukriya ${firstName} ji! ${item} par aapki baat note kar li hai. Next time 5-star experience dene ki puri koshish rahegi — koi suggestion ho to WhatsApp par zaroor batayein.`;
    }
    return isEn
        ? `We are truly sorry for the experience with ${item}, ${firstName}. Please message our ${brandName} WhatsApp support with your order number so we can resolve this for you on priority.`
        : `Maafi chahte hain ${firstName} ji ki ${item} me aapko dikkat hui. Kripya apna order number ${brandName} WhatsApp support par bhej dein, hamari team turant madad karegi.`;
}

/**
 * Upgrade reply draft using configured admin AI provider (Gemini/OpenAI/Anthropic) when available,
 * falling back cleanly to buildAiReviewReplyDraft().
 */
export async function generateAiReviewReply(env, review, productTitle = '', opts = {}) {
    const language = String(opts.language || 'Hinglish (warm, courteous Indian brand tone)');
    const brandName = String(opts.brandName || "DT Brand's");
    try {
        const providerRow = await env.DB.prepare(
            "SELECT provider_key, model_id, api_key_env_var, is_enabled FROM ai_providers WHERE is_enabled = 1 ORDER BY is_default DESC, id ASC LIMIT 1"
        )
            .first()
            .catch(() => null);
        const providerKey = String(providerRow?.provider_key || 'gemini').toLowerCase();
        const envVar = String(providerRow?.api_key_env_var || 'GEMINI_API_KEY').trim();
        const apiKey = String(env[envVar] || env.GEMINI_API_KEY || '').trim();
        if (apiKey) {
            const sys = buildAiPrompt('review_reply', { brand: brandName, language });
            const usr = `Product: ${productTitle || 'Ethnic Wear'}\nRating: ${review?.rating || 5}/5\nCustomer: ${review?.customer_name || 'Buyer'}\nReview: ${review?.review_text || review?.comment || ''}`;
            const ai = await callAiText({
                provider: providerKey,
                apiKey,
                model: String(providerRow?.model_id || ''),
                systemPrompt: sys,
                userPrompt: usr,
                temperature: 0.45,
                maxTokens: 160,
                timeoutMs: 10000,
            });
            if (ai.ok && ai.text) {
                return { draft: ai.text.replace(/^["']|["']$/g, '').trim(), source: ai.provider || providerKey };
            }
        }
    } catch {
        /* fallback cleanly to grounded local draft */
    }
    return {
        draft: buildAiReviewReplyDraft(review, productTitle, { brandName, language: opts.language }),
        source: 'template',
    };
}

/**
 * Queue polite post-delivery review invitations for REAL delivered orders only.
 * Deduplicated by (order_number, event_type='review_invite') inside notifications_log.
 */
export async function queuePostDeliveryReviewInvites(
    env,
    { daysAfterDelivery = 2, maxAgeDays = 30, limit = 15, originUrl = 'https://dt.dt-brands.workers.dev' } = {}
) {
    if (!env?.DB) return { ok: false, queued: 0, skipped: 0, reason: 'db_missing' };
    const safeOrigin = String(originUrl || 'https://dt.dt-brands.workers.dev').replace(/\/+$/, '');
    const safeDays = Math.max(0, Math.min(14, Number(daysAfterDelivery ?? 2)));
    const safeMaxDays = Math.max(safeDays + 1, Math.min(90, Number(maxAgeDays ?? 30)));
    const safeLimit = Math.max(1, Math.min(40, Number(limit || 15)));

    let orders = [];
    try {
        const res = await env.DB.prepare(
            `SELECT o.id, o.order_number, o.customer_id, o.customer_name, o.customer_phone, o.customer_email,
                    COALESCE(o.delivered_at, o.updated_at, o.created_at) AS ref_ts,
                    c.phone AS reg_phone, c.email AS reg_email, c.name AS reg_name
             FROM orders o
             LEFT JOIN customers c ON c.id = o.customer_id
             WHERE LOWER(COALESCE(o.fulfillment_status, '')) IN ('delivered', 'completed')
               AND COALESCE(o.customer_id, 0) > 0
               AND datetime(COALESCE(o.delivered_at, o.updated_at, o.created_at)) <= datetime('now', ?)
               AND datetime(COALESCE(o.delivered_at, o.updated_at, o.created_at)) >= datetime('now', ?)
               AND NOT EXISTS (
                   SELECT 1 FROM notifications_log nl
                   WHERE nl.order_number = o.order_number AND nl.event_type = 'review_invite'
               )
             ORDER BY o.id DESC
             LIMIT ?`
        )
            .bind(`-${safeDays} days`, `-${safeMaxDays} days`, safeLimit)
            .all();
        orders = res.results || [];
    } catch {
        // Fallback when orders.delivered_at column does not exist yet on older DBs
        const res2 = await env.DB.prepare(
            `SELECT o.id, o.order_number, o.customer_id, o.customer_name, o.customer_phone, o.customer_email,
                    COALESCE(o.updated_at, o.created_at) AS ref_ts,
                    c.phone AS reg_phone, c.email AS reg_email, c.name AS reg_name
             FROM orders o
             LEFT JOIN customers c ON c.id = o.customer_id
             WHERE LOWER(COALESCE(o.fulfillment_status, '')) IN ('delivered', 'completed')
               AND COALESCE(o.customer_id, 0) > 0
               AND datetime(COALESCE(o.updated_at, o.created_at)) <= datetime('now', ?)
               AND datetime(COALESCE(o.updated_at, o.created_at)) >= datetime('now', ?)
               AND NOT EXISTS (
                   SELECT 1 FROM notifications_log nl
                   WHERE nl.order_number = o.order_number AND nl.event_type = 'review_invite'
               )
             ORDER BY o.id DESC
             LIMIT ?`
        )
            .bind(`-${safeDays} days`, `-${safeMaxDays} days`, safeLimit)
            .all()
            .catch(() => ({ results: [] }));
        orders = res2.results || [];
    }

    let queued = 0;
    let skipped = 0;
    if (!orders.length) return { ok: true, queued: 0, skipped: 0, checked: 0 };

    const ordIds = orders.map((o) => Number(o.id)).filter((n) => n > 0);
    const itemsByOrder = new Map();
    if (ordIds.length) {
        const ph = ordIds.map(() => '?').join(',');
        const itemRows = await env.DB.prepare(
            `SELECT order_id, product_id, product_title FROM order_items WHERE order_id IN (${ph})`
        )
            .bind(...ordIds)
            .all()
            .catch(() => ({ results: [] }));
        for (const it of itemRows.results || []) {
            const oid = Number(it.order_id);
            if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, it);
        }
    }

    for (const o of orders) {
        const firstItem = itemsByOrder.get(Number(o.id));
        const pid = Number(firstItem?.product_id || 0);
        if (!pid) {
            skipped += 1;
            continue;
        }
        // Skip if this customer already reviewed this product
        const alreadyRev = await env.DB.prepare(
            'SELECT id FROM reviews WHERE product_id = ? AND user_id = ? LIMIT 1'
        )
            .bind(pid, Number(o.customer_id))
            .first()
            .catch(() => null);
        if (alreadyRev) {
            skipped += 1;
            continue;
        }

        const phone = String(o.reg_phone || o.customer_phone || '').replace(/\D/g, '').slice(-10);
        const email = String(o.reg_email || o.customer_email || '').trim();
        const buyerName = String(o.reg_name || o.customer_name || 'Valued Customer').trim().split(/\s+/)[0];
        const prodTitle = String(firstItem?.product_title || 'your recent purchase').trim();
        const link = `${safeOrigin}/product.php?id=${pid}#pdpReviewsSection`;
        const msg = `Namaste ${buyerName} ji! Hope you loved ${prodTitle} (Order #${o.order_number}). Share your honest review & photo here: ${link}`;

        let channel = '';
        let recipient = '';
        if (phone.length === 10) {
            channel = 'whatsapp';
            recipient = `91${phone}`;
        } else if (email.includes('@')) {
            channel = 'email';
            recipient = email;
        } else {
            skipped += 1;
            continue;
        }

        await env.DB.prepare(
            `INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, mode, customer_id, order_number, event_type, recipient_source, queued_at, sent_at)
             VALUES (?, ?, 'post_delivery_review_invite', ?, ?, 'auto_review_invite', 'queued', 'automated', ?, ?, 'review_invite', 'order_owner_profile', CURRENT_TIMESTAMP, NULL)`
        )
            .bind(
                channel,
                recipient,
                `Share your feedback on ${prodTitle}`,
                msg,
                Number(o.customer_id),
                String(o.order_number)
            )
            .run()
            .then(() => {
                queued += 1;
            })
            .catch(() => {
                skipped += 1;
            });
    }

    return { ok: true, queued, skipped, checked: orders.length };
}

/**
 * Isolated unit tests for Wave 234 — Legitimate AI Review Automation Suite
 * Run: node --test tests/test_review_ai_w234.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    analyzeReviewModeration,
    buildAiReviewReplyDraft,
    buildBuyerReviewSuggestion,
    queuePostDeliveryReviewInvites,
    summarizeApprovedReviews,
} from '../cloudflare/lib/review-ai.js';

test('analyzeReviewModeration flags spam links, duplicates, phones & boosts verified buyers', () => {
    const seen = new Set();
    const clean = analyzeReviewModeration(
        { id: 1, user_id: 7, verified_buyer: 1, review_title: 'Loved the silk', review_text: 'Very soft fabric and exact colour as photo, fast delivery!' },
        seen
    );
    assert.equal(clean.recommended_status, 'approved');
    assert.equal(clean.risk_score, 0);

    const dup = analyzeReviewModeration(
        { id: 2, user_id: 0, verified_buyer: 0, review_title: 'Loved the silk', review_text: 'Very soft fabric and exact colour as photo, fast delivery!' },
        seen
    );
    assert.ok(dup.signals.includes('duplicate_text'));
    assert.ok(dup.risk_score >= 50);

    const spam = analyzeReviewModeration(
        { id: 3, user_id: 0, verified_buyer: 0, review_text: 'CHECK OUT http://scam.example whatsapp 9876543210 NOW!!!' },
        seen
    );
    assert.equal(spam.recommended_status, 'flagged');
    assert.ok(spam.signals.includes('spam_link_or_pattern'));
    assert.ok(spam.signals.includes('contains_phone'));
});

test('summarizeApprovedReviews returns null on empty list & accurate stats on real reviews', () => {
    assert.equal(summarizeApprovedReviews([]), null);
    const sum = summarizeApprovedReviews([
        { rating: 5, verified_buyer: 1, photos: ['/media/reviews/a.jpg'], review_text: 'Soft silk fabric and rich zari border, fast delivery!' },
        { rating: 4, verified_buyer: 1, review_text: 'True colour and great value for money.' },
        { rating: 3, verified_buyer: 0, review_text: 'Fabric quality is nice.' },
    ]);
    assert.equal(sum.total, 3);
    assert.equal(sum.avg_rating, 4);
    assert.equal(sum.positive_pct, 67);
    assert.equal(sum.verified_count, 2);
    assert.equal(sum.media_count, 1);
    assert.equal(sum.breakdown[5], 1);
    assert.ok(sum.highlights.some((h) => h.label === 'Soft Fabric'));
    assert.match(sum.summary_line, /3 real customer reviews/);
});

test('buildAiReviewReplyDraft adapts warmly in Hinglish & English by rating', () => {
    const pos = buildAiReviewReplyDraft({ customer_name: 'Priya Sharma', rating: 5 }, 'Banarasi Silk Saree');
    assert.match(pos, /Priya/);
    assert.match(pos, /Banarasi Silk Saree/);
    const low = buildAiReviewReplyDraft({ customer_name: 'Kavita', rating: 1 }, 'Silk Saree', { language: 'en' });
    assert.match(low, /sorry/i);
    assert.match(low, /WhatsApp/);
});

test('queuePostDeliveryReviewInvites queues ONLY delivered real buyers & deduplicates', async () => {
    const inserted = [];
    const env = {
        DB: {
            prepare(sql) {
                return {
                    bind(...args) {
                        return {
                            async all() {
                                if (sql.includes('FROM orders o')) {
                                    return {
                                        results: [
                                            { id: 10, order_number: 'DT-100', customer_id: 5, customer_name: 'Anita', reg_phone: '9876543210', reg_email: 'anita@example.com' },
                                            { id: 11, order_number: 'DT-101', customer_id: 6, customer_name: 'Meera', reg_phone: '9988776655', reg_email: '' },
                                        ],
                                    };
                                }
                                if (sql.includes('FROM order_items')) {
                                    return {
                                        results: [
                                            { order_id: 10, product_id: 19, product_title: 'South Silk Saree' },
                                            { order_id: 11, product_id: 20, product_title: 'Kanjivaram Saree' },
                                        ],
                                    };
                                }
                                return { results: [] };
                            },
                            async first() {
                                // Order 11 customer already reviewed product 20
                                if (sql.includes('FROM reviews WHERE product_id = ?') && args[0] === 20 && args[1] === 6) {
                                    return { id: 99 };
                                }
                                return null;
                            },
                            async run() {
                                if (sql.includes('INSERT INTO notifications_log')) inserted.push(args);
                                return { success: true };
                            },
                        };
                    },
                };
            },
        },
    };
    const res = await queuePostDeliveryReviewInvites(env, { daysAfterDelivery: 2, originUrl: 'https://dt.dt-brands.workers.dev' });
    assert.equal(res.ok, true);
    assert.equal(res.queued, 1, 'only delivered buyer without existing review gets invited');
    assert.equal(res.skipped, 1);
    assert.equal(inserted[0][0], 'whatsapp');
    assert.equal(inserted[0][1], '919876543210');
    assert.match(inserted[0][3], /product\.php\?id=19#pdpReviewsSection/);
});

test('pricing-reviews.js, worker.js cron, extended.js & singleproduct.js wire Wave 234+236 cleanly', () => {
    const pr = fs.readFileSync('cloudflare/lib/routes/pricing-reviews.js', 'utf8');
    const wk = fs.readFileSync('cloudflare/worker.js', 'utf8');
    const ex = fs.readFileSync('cloudflare/admin-modules/extended.js', 'utf8');
    const sp = fs.readFileSync('assets/js/singleproduct.js', 'utf8');
    assert.ok(pr.includes('ai_moderate') && pr.includes('ai_reply_draft') && pr.includes('ai_queue_invites') && pr.includes('ai_summary') && pr.includes('ai_review_helper'));
    assert.ok(wk.includes('queuePostDeliveryReviewInvites'));
    assert.ok(ex.includes('dtRevAiScanBtn') && ex.includes('dtRevAiInviteBtn') && ex.includes('data-rev-ai-reply'));
    assert.ok(!ex.includes("revs.length > 0 && !document.getElementById('dtRevBulkBar')"), 'Wave 235: AI toolbar visible even when 0 reviews exist');
    assert.ok(sp.includes('pdpAiReviewSummary') && sp.includes('dtRevAiAssistBox') && sp.includes('dtRevAiSuggestBtn'));
});

import { handlePricingReviewsRoutes } from '../cloudflare/lib/routes/pricing-reviews.js';

test('POST /api/reviews.php submits review cleanly (regression guard for Wave 237 TDZ bug)', async () => {
    const inserted = [];
    const env = {
        DB: {
            prepare(sql) {
                return {
                    bind(...args) {
                        return {
                            async run() {
                                if (sql.includes('INSERT INTO reviews')) inserted.push(args);
                                return { meta: { last_row_id: 42 } };
                            },
                            async first() {
                                return { cnt: 1, avg_r: 5 };
                            },
                            async all() {
                                return { results: [] };
                            },
                        };
                    },
                };
            },
        },
    };
    const req = new Request('https://dt.test/api/reviews.php', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            action: 'submit',
            product_id: 19,
            name: 'Ramya',
            city: 'Bangalore',
            rating: 5,
            review_title: 'Mast quality aur finish',
            review_text: 'South Silk Wedding Saree bahut achha laga. Fabric feel aur finishing photo jaisi hi hai.',
            photos: [],
            videos: [],
        }),
    });
    const res = await handlePricingReviewsRoutes(
        req,
        new URL(req.url),
        env,
        { isAdmin: false, user: null },
        '/api/reviews.php',
        { requireAdmin: () => null }
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(data.id, 42);
    assert.equal(data.status, 'approved');
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0][2], 'Ramya');
    assert.equal(inserted[0][5], 'Bangalore');
});

test('buildBuyerReviewSuggestion drafts honest editable review for positive & negative ratings', () => {
    const pos = buildBuyerReviewSuggestion({
        productTitle: 'South Silk Wedding Saree',
        fabric: 'Pure Silk',
        rating: 5,
        topics: ['Soft Fabric', 'Rich Zari'],
        language: 'hinglish',
    });
    assert.match(pos.headline, /Soft Fabric/);
    assert.match(pos.body, /South Silk Wedding Saree/);
    assert.match(pos.body, /soft fabric/i);

    const neg = buildBuyerReviewSuggestion({
        productTitle: 'South Silk Saree',
        rating: 2,
        topics: ['Colour Mismatch'],
        language: 'en',
    });
    assert.match(neg.headline, /Colour Mismatch/);
    assert.match(neg.body, /colour mismatch/i);
});

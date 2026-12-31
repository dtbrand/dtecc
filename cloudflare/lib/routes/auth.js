/**
 * DT Brand's API Domain Module: Auth, Admin Login, Customer OTP/Google Login & Personal Links
 * Owns: /api/auth.php
 */

import { sendMetaWhatsAppMessage } from '../phase2-handlers.js';
import {
    ADMIN_COOKIE,
    LINK_UNLOCK_COOKIE,
    REF_COOKIE,
    SESSION_COOKIE,
    buildCookieHeader,
    checkRateLimit,
    clearRateLimit,
    ensureB2bAndLinkSchema,
    ensurePersonalLinkForUser,
    escapeHtml,
    formatPersonalLink,
    generatePrivateLinkCode,
    getBrandIdentity,
    getSigningSecret,
    hashPassword,
    jsonResponse,
    logAudit,
    maskNotificationRecipient,
    normalizePhone10,
    readRequestBody,
    resolveRegisteredNotificationRecipient,
    signToken,
    verifyPassword,
} from '../utils.js';
import {
    resolveIntegrationConfig,
    sendSmsOtp,
    sendTransactionalEmail,
} from '../storage.js';

export async function handleAuthRoutes(request, url, env, session, deps) {
    const {
        normalizeCustomerType,
        formatAuthUser,
        findCustomerByIdentity,
        resolveAttributedLink,
        sendAutoWhatsAppEvent,
    } = deps;
    return handleAuth(request, url, env, session);

async function handleAuth(request, url, env, session) {
    const body = await readRequestBody(request);
    const action = String(url.searchParams.get('action') || body.action || 'session').trim();

    if (action === 'session' || action === 'me') {
        const secret = await getSigningSecret(env);
        const csrfToken = await signToken({ sid: session.sid, exp: Date.now() + 86400000 }, secret);
        const personalLink = session.user ? await ensurePersonalLinkForUser(env, session.user, url.origin) : null;
        return jsonResponse({
            success: true,
            authenticated: session.user !== null,
            user: session.user,
            personal_link: personalLink,
            admin_authenticated: session.isAdmin,
            admin: session.admin,
            csrf_token: csrfToken,
        });
    }

    if (action === 'admin_status') {
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
        return jsonResponse({
            success: true,
            admin_authenticated: session.isAdmin,
            admin: session.admin,
            needs_setup: Number(cnt?.c || 0) === 0,
        });
    }

    if (action === 'admin_setup') {
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
        if (Number(cnt?.c || 0) > 0) {
            return jsonResponse({ success: false, message: 'Admin account already exists. Please sign in.' }, 403);
        }
        const name = String(body.name || 'DT Brand Admin').trim();
        const email = String(body.email || '')
            .trim()
            .toLowerCase();
        const password = String(body.password || '');
        if (!email.includes('@') || password.length < 8) {
            return jsonResponse(
                { success: false, message: 'Valid admin email and 8+ character password required.' },
                400
            );
        }
        const hash = await hashPassword(password);
        const ins = await env.DB.prepare(
            "INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'super_admin', 'active')"
        )
            .bind(name, email, hash)
            .run();
        const aid = Number(ins.meta?.last_row_id || 0);
        const admin = { id: aid, name, email, role: 'super_admin' };
        const adminSid = crypto.randomUUID().replace(/-/g, '');
        const ua = String(request.headers.get('user-agent') || '').slice(0, 500);
        await env.DB.prepare(
            "INSERT INTO admin_sessions (session_id, user_id, user_name, role, ip_address, user_agent, status) VALUES (?, ?, ?, 'super_admin', ?, ?, 'active')"
        )
            .bind(adminSid, aid, name, request.headers.get('cf-connecting-ip') || '0.0.0.0', ua)
            .run()
            .catch(() => null);
        const secret = await getSigningSecret(env);
        const token = await signToken({ aid, sid: adminSid, exp: Date.now() + 86400000 * 3 }, secret);
        await logAudit(env, email, 'admin_setup', 'user', aid, 'Initial Cloudflare admin created', request);
        return jsonResponse({ success: true, admin, message: 'Super admin initialized and signed in.' }, 201, {
            'set-cookie': buildCookieHeader(ADMIN_COOKIE, token, 86400 * 3, true),
        });
    }

    if (action === 'admin_login') {
        const email = String(body.email || body.username || body.identity || '')
            .trim()
            .toLowerCase();
        const password = String(body.password || '');
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `admin_login:${ip}:${email}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    remaining: 0,
                    message: `Too many failed login attempts (10 max). Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const userRow = await env.DB.prepare("SELECT * FROM users WHERE LOWER(email) = ? AND status = 'active' LIMIT 1")
            .bind(email)
            .first();
        if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
            await logAudit(env, email || ip, 'admin_login_failed', 'auth', ip, 'Failed admin login attempt', request);
            return jsonResponse(
                {
                    success: false,
                    remaining: rl.remaining,
                    message:
                        rl.remaining > 0
                            ? `Invalid admin credentials. (${rl.remaining} of 10 attempts remaining)`
                            : 'Invalid admin credentials. Final warning: next attempt will trigger temporary lockout.',
                },
                401
            );
        }
        await clearRateLimit(env, `admin_login:${ip}:${email}`);
        await env.DB.prepare('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?').bind(userRow.id).run();
        const admin = {
            id: Number(userRow.id),
            name: userRow.name,
            email: userRow.email,
            role: String(userRow.role || 'admin').toLowerCase(),
        };
        const adminSid = crypto.randomUUID().replace(/-/g, '');
        const ua = String(request.headers.get('user-agent') || '').slice(0, 500);
        await env.DB.prepare(
            "INSERT INTO admin_sessions (session_id, user_id, user_name, role, ip_address, user_agent, status) VALUES (?, ?, ?, ?, ?, ?, 'active')"
        )
            .bind(adminSid, admin.id, admin.name, admin.role, ip, ua)
            .run()
            .catch(() => null);
        const secret = await getSigningSecret(env);
        const token = await signToken({ aid: admin.id, sid: adminSid, exp: Date.now() + 86400000 * 3 }, secret);
        const csrfToken = await signToken({ sid: session.sid, aid: admin.id, exp: Date.now() + 86400000 }, secret);
        await logAudit(env, admin.email, 'admin_login', 'user', admin.id, 'Admin logged in', request);
        return jsonResponse({ success: true, admin, csrf_token: csrfToken, message: 'Admin signed in.' }, 200, {
            'set-cookie': buildCookieHeader(ADMIN_COOKIE, token, 86400 * 3, true),
        });
    }

    if (action === 'admin_logout') {
        if (session?.admin?.sid) {
            await env.DB.prepare(
                "UPDATE admin_sessions SET status = 'revoked' WHERE session_id = ? AND status = 'active'"
            )
                .bind(String(session.admin.sid))
                .run()
                .catch(() => null);
        }
        return jsonResponse({ success: true, message: 'Admin logged out.' }, 200, {
            'set-cookie': buildCookieHeader(ADMIN_COOKIE, '', 0, true),
        });
    }

    if (action === 'logout') {
        return jsonResponse({ success: true, message: 'Logged out successfully.' }, 200, {
            'set-cookie': buildCookieHeader(SESSION_COOKIE, '', 0, true),
        });
    }

    if (action === 'register') {
        const name = String(body.name || '').trim();
        const phone = normalizePhone10(body.phone || '');
        const email = String(body.email || '')
            .trim()
            .toLowerCase();
        const businessName = String(body.business_name || '').trim();
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        const gstin = String(body.gstin || '')
            .trim()
            .toUpperCase();
        const pan = String(body.pan || '')
            .trim()
            .toUpperCase();
        const password = String(body.password || '');
        const reqType = normalizeCustomerType(body.type || 'customer');

        if (!name || phone.length < 10 || password.length < 6) {
            return jsonResponse(
                {
                    success: false,
                    message: 'Full name, valid 10-digit WhatsApp number, and password (6+ chars) are required.',
                },
                400
            );
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return jsonResponse({ success: false, message: 'Please enter a valid email address.' }, 400);
        }

        const existing = await env.DB.prepare(
            "SELECT * FROM customers WHERE (phone != '' AND phone = ?) OR (? != '' AND email != '' AND LOWER(email) = ?) LIMIT 1"
        )
            .bind(phone, email, email)
            .first();

        if (existing) {
            if (existing.password_hash) {
                if (await verifyPassword(password, existing.password_hash)) {
                    const exStatus = String(existing.status || '')
                        .trim()
                        .toLowerCase();
                    if (exStatus !== 'active') {
                        return jsonResponse(
                            {
                                success: false,
                                pending_approval: exStatus === 'pending',
                                status: exStatus || 'pending',
                                message: `Your account is currently ${exStatus || 'pending'}. Please await admin KYC approval or contact DT Brand's support on WhatsApp.`,
                            },
                            403
                        );
                    }
                    await env.DB.prepare(
                        "UPDATE customers SET city = COALESCE(NULLIF(?, ''), city), state = COALESCE(NULLIF(?, ''), state), business_name = COALESCE(NULLIF(?, ''), business_name) WHERE id = ?"
                    )
                        .bind(city, state, businessName, existing.id)
                        .run()
                        .catch(() => {});
                    const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1')
                        .bind(existing.id)
                        .first();
                    const user = formatAuthUser(fresh || existing);
                    const secret = await getSigningSecret(env);
                    const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
                    const csrfToken = await signToken(
                        { sid: session.sid, uid: user.id, exp: Date.now() + 86400000 },
                        secret
                    );
                    return jsonResponse(
                        {
                            success: true,
                            already_registered: true,
                            user,
                            csrf_token: csrfToken,
                            message: "Welcome back! You have successfully signed in to your DT Brand's account.",
                        },
                        200,
                        { 'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true) }
                    );
                }
                return jsonResponse(
                    {
                        success: false,
                        already_registered: true,
                        message:
                            'An account with this phone or email already exists. Please sign in with your password, or use Forgot Password.',
                    },
                    409
                );
            }

            // Block unauthenticated passwordless guest/stub takeover via register
            return jsonResponse(
                {
                    success: false,
                    already_registered: true,
                    needs_verification: true,
                    message:
                        "A guest or trade record already exists for this phone or email. Use Forgot Password to verify ownership, or contact DT Brand's support.",
                },
                409
            );
        }

        // Owner Decision A2: retail activates immediately; B2B trade roles enter admin/KYC pending queue
        const grantStatus = reqType === 'retail' || reqType === 'customer' ? 'active' : 'pending';
        const passwordHash = await hashPassword(password);
        const ins = await env.DB.prepare(
            'INSERT INTO customers (name, business_name, phone, email, password_hash, type, city, state, gstin, pan, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(name, businessName, phone, email, passwordHash, reqType, city, state, gstin, pan, grantStatus)
            .run();
        const uid = Number(ins.meta?.last_row_id || 0);
        const createdRow = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(uid).first();
        const user = formatAuthUser(
            createdRow || {
                id: uid,
                name,
                business_name: businessName,
                phone,
                email,
                type: reqType,
                city,
                state,
                gstin,
                pan,
                status: grantStatus,
            }
        );
        const refLink = await resolveAttributedLink(env, request, url, body);
        if (refLink && Number(refLink.customer_id) !== uid) {
            await env.DB.prepare(
                'UPDATE personal_links SET signups_count = signups_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
            )
                .bind(refLink.id)
                .run()
                .catch(() => {});
            await logAudit(
                env,
                email || phone,
                'personal_link_signup',
                'personal_link',
                refLink.id,
                `Code ${refLink.code}`,
                request
            );
        }
        const regBrand = await getBrandIdentity(env);
        const regBrandName = regBrand.name;
        if (grantStatus !== 'active') {
            if (email) {
                await sendTransactionalEmail(env, {
                    to: email,
                    subject: `B2B Application Received — ${escapeHtml(name)}`,
                    html: `<p>Namaste ${escapeHtml(name)},</p><p>Your <strong>${escapeHtml(reqType.toUpperCase())}</strong> partner application has been submitted for admin KYC approval on ${escapeHtml(regBrandName)}.</p>`,
                    eventType: 'customer_pending_kyc',
                });
            }
            if (phone) {
                await sendAutoWhatsAppEvent(env, {
                    to: phone,
                    subject: `B2B KYC Pending — ${name}`,
                    templateKey: 'customer_pending_kyc',
                    text: `Namaste ${name}! Your ${reqType.toUpperCase()} partner application on ${regBrandName} has been received and is under KYC review. We'll notify you on WhatsApp once activated.`,
                });
            }
            return jsonResponse(
                {
                    success: true,
                    pending_approval: true,
                    status: grantStatus,
                    user,
                    message:
                        'Your B2B partner application has been submitted for admin KYC approval. We will notify you once activated.',
                },
                201
            );
        }
        const personalLink = await ensurePersonalLinkForUser(env, user, url.origin);
        if (email) {
            await sendTransactionalEmail(env, {
                to: email,
                subject: `Welcome to ${regBrandName} — ${escapeHtml(name)}`,
                html: `<p>Namaste ${escapeHtml(name)},</p><p>Your <strong>${escapeHtml(reqType.toUpperCase())}</strong> account is now active on ${escapeHtml(regBrandName)}.</p>`,
                eventType: 'customer_welcome',
            });
        }
        if (phone) {
            await sendAutoWhatsAppEvent(env, {
                to: phone,
                subject: `Welcome — ${name}`,
                templateKey: 'customer_welcome',
                text: `Namaste ${name}! Welcome to ${regBrandName}. Your ${reqType.toUpperCase()} account is now active. Explore our latest Surat loom collections: ${url.origin}/shop.php`,
            });
        }
        const secret = await getSigningSecret(env);
        const token = await signToken({ uid, exp: Date.now() + 86400000 * 7 }, secret);
        const csrfToken = await signToken({ sid: session.sid, uid, exp: Date.now() + 86400000 }, secret);
        return jsonResponse(
            {
                success: true,
                user,
                personal_link: personalLink,
                csrf_token: csrfToken,
                message: 'Account created and signed in successfully.',
            },
            201,
            {
                'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true),
            }
        );
    }

    if (action === 'login') {
        const identity = String(body.identity || body.phone || body.email || '').trim();
        const password = String(body.password || '');
        if (!identity || !password) {
            return jsonResponse(
                { success: false, message: 'WhatsApp number or email and password are required.' },
                400
            );
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `user_login:${ip}:${identity.toLowerCase()}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    remaining: 0,
                    message: `Too many failed sign-in attempts (10 max). Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const row = await findCustomerByIdentity(env, identity);
        if (!row) {
            return jsonResponse(
                {
                    success: false,
                    remaining: rl.remaining,
                    message:
                        rl.remaining > 0
                            ? `Invalid WhatsApp number/email or password. (${rl.remaining} of 10 attempts remaining)`
                            : 'Invalid credentials. Final warning before temporary lockout.',
                },
                401
            );
        }
        if (!row.password_hash) {
            return jsonResponse(
                {
                    success: false,
                    needs_password_setup: true,
                    message:
                        "No portal password is set for this account yet. Use Forgot Password to create a password, or contact DT Brand's admin.",
                },
                401
            );
        }
        if (!(await verifyPassword(password, row.password_hash))) {
            return jsonResponse(
                {
                    success: false,
                    remaining: rl.remaining,
                    message:
                        rl.remaining > 0
                            ? `Invalid WhatsApp number/email or password. (${rl.remaining} of 10 attempts remaining)`
                            : 'Invalid credentials. Final warning before temporary lockout.',
                },
                401
            );
        }
        await clearRateLimit(env, `user_login:${ip}:${identity.toLowerCase()}`);
        const rowSt = String(row.status || '')
            .trim()
            .toLowerCase();
        if (rowSt !== 'active') {
            return jsonResponse(
                {
                    success: false,
                    pending_approval: rowSt === 'pending',
                    status: rowSt || 'pending',
                    message:
                        rowSt === 'pending'
                            ? "Your B2B account is awaiting admin KYC approval. Please contact DT Brand's support on WhatsApp."
                            : `Your account is currently ${rowSt || 'inactive'}. Please contact DT Brand's concierge on WhatsApp.`,
                },
                403
            );
        }
        const user = formatAuthUser(row);
        const secret = await getSigningSecret(env);
        const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
        const csrfToken = await signToken({ sid: session.sid, uid: user.id, exp: Date.now() + 86400000 }, secret);
        return jsonResponse({ success: true, user, csrf_token: csrfToken, message: 'Signed in successfully.' }, 200, {
            'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true),
        });
    }

    if (action === 'google_config') {
        const gDb = await resolveIntegrationConfig(env, ['google_oauth']);
        const fbDb = await resolveIntegrationConfig(env, ['firebase_auth']);
        const googleClientId = String(env.GOOGLE_CLIENT_ID || gDb.client_id || '').trim();
        const firebaseWebApiKey = String(env.FIREBASE_WEB_API_KEY || fbDb.web_api_key || '').trim();
        return jsonResponse({
            success: true,
            google_signin_enabled: Boolean(googleClientId),
            google_client_id: googleClientId,
            firebase_phone_enabled: Boolean(firebaseWebApiKey),
            firebase_auth_domain: String(env.FIREBASE_AUTH_DOMAIN || fbDb.auth_domain || '').trim(),
            firebase_project_id: String(env.FIREBASE_PROJECT_ID || fbDb.project_id || '').trim(),
        });
    }

    if (action === 'google_login') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST method required.' }, 405);
        }
        const gDb = await resolveIntegrationConfig(env, ['google_oauth']);
        const expectedClientId = String(env.GOOGLE_CLIENT_ID || gDb.client_id || '').trim();
        if (!expectedClientId) {
            return jsonResponse(
                {
                    success: false,
                    status: 'unconfigured',
                    message:
                        'Set GOOGLE_CLIENT_ID in Cloudflare Worker Variables to enable Continue with Google Sign-In.',
                },
                422
            );
        }
        const credential = String(body.credential || body.id_token || '').trim();
        if (!credential) {
            return jsonResponse({ success: false, message: 'Google ID token credential is required.' }, 400);
        }
        let gData = null;
        try {
            const resp = await fetch(
                `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
                { signal: AbortSignal.timeout(8000) }
            );
            if (!resp.ok) {
                return jsonResponse({ success: false, message: 'Invalid or expired Google credential.' }, 401);
            }
            gData = await resp.json();
        } catch {
            return jsonResponse({ success: false, message: 'Could not verify Google token right now.' }, 502);
        }
        const audOk = String(gData?.aud || '') === expectedClientId;
        const issOk = ['accounts.google.com', 'https://accounts.google.com'].includes(String(gData?.iss || ''));
        const emailVerified = gData?.email_verified === true || String(gData?.email_verified || '') === 'true';
        const notExpired = Number(gData?.exp || 0) * 1000 > Date.now();
        const gEmail = String(gData?.email || '')
            .trim()
            .toLowerCase();
        if (!audOk || !issOk || !emailVerified || !notExpired || !gEmail.includes('@')) {
            return jsonResponse(
                { success: false, message: 'Google account verification failed (invalid audience or unverified email).' },
                401
            );
        }
        const gName = String(gData?.name || gEmail.split('@')[0] || 'DT Member')
            .trim()
            .slice(0, 120);
        let row = await env.DB.prepare('SELECT * FROM customers WHERE LOWER(email) = ? LIMIT 1')
            .bind(gEmail)
            .first();
        if (row) {
            const curStatus = String(row.status || 'active').toLowerCase();
            if (curStatus !== 'active') {
                return jsonResponse(
                    {
                        success: false,
                        status: curStatus,
                        pending_approval: curStatus === 'pending',
                        message: `Your account is currently ${curStatus}. Please await admin approval or contact DT Brand's on WhatsApp.`,
                    },
                    403
                );
            }
        } else {
            // New Google Sign-In accounts always start as active retail (never auto-wholesale/admin)
            const randPass = new Uint8Array(18);
            crypto.getRandomValues(randPass);
            const dummyHash = await hashPassword(
                Array.from(randPass, (b) => b.toString(16).padStart(2, '0')).join('')
            );
            const ins = await env.DB.prepare(
                "INSERT INTO customers (name, phone, email, password_hash, type, status) VALUES (?, '', ?, ?, 'retail', 'active')"
            )
                .bind(gName, gEmail, dummyHash)
                .run();
            const newId = Number(ins.meta?.last_row_id || 0);
            row = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(newId).first();
        }
        const user = formatAuthUser(row);
        const personalLink = await ensurePersonalLinkForUser(env, user, url.origin).catch(() => null);
        const secret = await getSigningSecret(env);
        const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
        const csrfToken = await signToken({ sid: session.sid, uid: user.id, exp: Date.now() + 86400000 }, secret);
        return jsonResponse(
            {
                success: true,
                provider: 'google_oauth',
                user,
                personal_link: personalLink,
                csrf_token: csrfToken,
                message: `Signed in as ${user.name} via Google.`,
            },
            200,
            { 'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true) }
        );
    }

    if (action === 'firebase_phone_verify') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST method required.' }, 405);
        }
        const fbDb = await resolveIntegrationConfig(env, ['firebase_auth']);
        const fbKey = String(env.FIREBASE_WEB_API_KEY || fbDb.web_api_key || '').trim();
        if (!fbKey) {
            return jsonResponse(
                {
                    success: false,
                    status: 'unconfigured',
                    message:
                        'Set FIREBASE_WEB_API_KEY in Cloudflare Worker Variables to enable Google Firebase Phone SMS OTP verification.',
                },
                422
            );
        }
        const idToken = String(body.id_token || body.idToken || '').trim();
        if (!idToken) {
            return jsonResponse({ success: false, message: 'Firebase ID token is required.' }, 400);
        }
        let fbUser = null;
        try {
            const resp = await fetch(
                `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbKey)}`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ idToken }),
                    signal: AbortSignal.timeout(8000),
                }
            );
            const data = await resp.json().catch(() => ({}));
            fbUser = resp.ok && Array.isArray(data?.users) ? data.users[0] : null;
        } catch {
            return jsonResponse({ success: false, message: 'Could not verify Firebase phone token right now.' }, 502);
        }
        const verifiedPhone = String(fbUser?.phoneNumber || '').trim();
        const phone10 = normalizePhone10(verifiedPhone);
        if (!verifiedPhone || !phone10) {
            return jsonResponse(
                { success: false, message: 'Firebase token does not contain a verified phone number.' },
                401
            );
        }
        const secret = await getSigningSecret(env);
        const verifiedToken = await signToken(
            { verified: true, channel: 'firebase_sms', identity: phone10, phone: verifiedPhone, exp: Date.now() + 900000 },
            secret
        );
        return jsonResponse({
            success: true,
            verified: true,
            provider: 'firebase_phone_auth',
            phone: verifiedPhone,
            phone10,
            verification_token: verifiedToken,
            message: 'Mobile number verified via Google Firebase Authentication.',
        });
    }

    if (action === 'msg91_widget_config') {
        const msg91Db = await resolveIntegrationConfig(env, ['msg91_sms', 'sms']);
        const widgetId = String(env.MSG91_WIDGET_ID || msg91Db.widget_id || '').trim();
        const tokenAuth = String(env.MSG91_WIDGET_TOKEN_AUTH || msg91Db.widget_token_auth || '').trim();
        const serverVerifyReady = Boolean(String(env.MSG91_AUTH_KEY || msg91Db.auth_key || msg91Db.api_key || '').trim());
        return jsonResponse({
            success: true,
            configured: Boolean(widgetId && tokenAuth),
            server_verify_ready: serverVerifyReady,
            widget_id: widgetId && tokenAuth ? widgetId : '',
            token_auth: widgetId && tokenAuth ? tokenAuth : '',
        });
    }

    if (action === 'msg91_widget_verify') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST method required.' }, 405);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `msg91_widget_verify:${ip}`, 15, 600);
        if (rl.limited) {
            return jsonResponse(
                { success: false, rate_limited: true, message: `Too many verification attempts. Wait ${rl.retryAfter}s.` },
                429
            );
        }
        const msg91Db = await resolveIntegrationConfig(env, ['msg91_sms', 'sms']);
        const authKey = String(env.MSG91_AUTH_KEY || msg91Db.auth_key || msg91Db.api_key || '').trim();
        if (!authKey) {
            return jsonResponse(
                {
                    success: false,
                    status: 'unconfigured',
                    message: 'Set MSG91_AUTH_KEY in Cloudflare Worker Secrets (or Admin Integrations -> MSG91 SMS) to verify OTP tokens server-side.',
                },
                422
            );
        }
        const accessToken = String(body.access_token || body.accessToken || body['access-token'] || body.token || '').trim();
        if (!accessToken || accessToken.length < 8) {
            return jsonResponse({ success: false, message: 'MSG91 OTP access token is required.' }, 400);
        }
        let verifyResp = null;
        let verifyData = {};
        try {
            verifyResp = await fetch('https://control.msg91.com/api/v5/widget/verifyAccessToken', {
                method: 'POST',
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify({ authkey: authKey, 'access-token': accessToken }),
                signal: AbortSignal.timeout(8000),
            });
            verifyData = await verifyResp.json().catch(() => ({}));
        } catch {
            return jsonResponse({ success: false, message: 'Could not reach MSG91 verification service right now.' }, 502);
        }
        const typeStr = String(verifyData?.type || '').toLowerCase();
        if (!verifyResp.ok || (typeStr && typeStr !== 'success')) {
            return jsonResponse(
                {
                    success: false,
                    message: String(verifyData?.message || 'MSG91 OTP token verification failed.'),
                },
                401
            );
        }
        const rawMsg = String(verifyData?.message || verifyData?.data?.identifier || body.identifier || '').trim();
        const isEmail = rawMsg.includes('@');
        const verifiedPhone = isEmail ? '' : rawMsg;
        const phone10 = isEmail ? '' : normalizePhone10(verifiedPhone);
        const verifiedEmail = isEmail ? rawMsg.toLowerCase() : '';
        const identity = isEmail ? verifiedEmail : phone10 || verifiedPhone;
        if (!identity) {
            return jsonResponse({ success: false, message: 'MSG91 verified token did not return a valid mobile/email.' }, 401);
        }
        const secret = await getSigningSecret(env);
        const verificationToken = await signToken(
            {
                verified: true,
                channel: isEmail ? 'msg91_email' : 'msg91_sms',
                identity,
                phone: verifiedPhone,
                email: verifiedEmail,
                exp: Date.now() + 900000,
            },
            secret
        );
        return jsonResponse({
            success: true,
            verified: true,
            provider: 'msg91_widget',
            channel: isEmail ? 'email' : 'sms',
            phone: verifiedPhone,
            phone10,
            email: verifiedEmail,
            sent_to: maskNotificationRecipient(isEmail ? 'email' : 'sms', identity),
            verification_token: verificationToken,
            message: 'OTP verified securely via MSG91.',
        });
    }

    if (action === 'send_otp') {
        const channel = String(body.channel || (String(body.identity || '').includes('@') ? 'email' : 'sms'))
            .trim()
            .toLowerCase();
        const rawIdentity = String(body.identity || body.phone || body.email || '').trim();
        const purpose = String(body.purpose || 'verification').trim().toLowerCase().slice(0, 24);
        const resolvedRecip = await resolveRegisteredNotificationRecipient(env, {
            customerId: Number(session?.user?.id || 0),
            session,
            fallbackPhone: rawIdentity.includes('@') ? '' : rawIdentity,
            fallbackEmail: rawIdentity.includes('@') ? rawIdentity : '',
            channel,
            category: 'otp',
        });
        // Always route OTP to the saved registered profile phone/email when a profile exists
        const identity =
            channel === 'email'
                ? resolvedRecip.email || rawIdentity
                : resolvedRecip.phone || rawIdentity;
        if (!identity) {
            return jsonResponse({ success: false, message: 'Email address or 10-digit mobile number is required.' }, 400);
        }
        const maskedTarget = maskNotificationRecipient(channel, identity);
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `otp_send:${ip}:${identity.toLowerCase()}`, 5, 600);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    message: `Too many OTP requests. Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const randArr = new Uint32Array(1);
        crypto.getRandomValues(randArr);
        const otp = String(100000 + (randArr[0] % 900000));
        const otpHash = await hashPassword(otp);
        const otpKey = `otp:${channel}:${identity.toLowerCase()}`;
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
        await env.DB.prepare(
            'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        )
            .bind(otpKey, JSON.stringify({ otpHash, exp: Date.now() + 600000, attempts: 0, purpose, customer_id: resolvedRecip.customer_id || 0 }))
            .run();

        if (channel === 'email') {
            if (!identity.includes('@')) {
                return jsonResponse({ success: false, message: 'Valid email address is required for Email OTP.' }, 400);
            }
            const otpBrand = await getBrandIdentity(env);
            const sendRes = await sendTransactionalEmail(env, {
                to: identity,
                subject: `Your ${otpBrand.name} Verification OTP: ${otp}`,
                html: `<div style="font-family:Inter,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e5dec9;border-radius:14px;overflow:hidden;"><div style="background:#181512;color:#f8d67a;padding:18px 22px;font-weight:800;font-size:18px;">${escapeHtml(otpBrand.name)}</div><div style="padding:24px;color:#181512;"><p style="margin:0 0 12px;">Namaste,</p><p style="margin:0 0 16px;">Your one-time verification code for <strong>${escapeHtml(purpose)}</strong> is:</p><div style="background:#faf5e8;border:1.5px solid #d4af37;border-radius:10px;padding:14px;text-align:center;font-size:28px;font-weight:900;letter-spacing:6px;color:#181512;">${otp}</div><p style="font-size:12px;color:#6e624d;margin:16px 0 0;">Valid for 10 minutes. Never share this OTP with anyone.</p></div></div>`,
                text: `Your ${otpBrand.name} ${purpose} OTP is ${otp}. Valid for 10 minutes. Do not share with anyone.`,
                eventType: 'email_otp',
                category: 'otp',
                customerId: resolvedRecip.customer_id,
                recipientSource: resolvedRecip.recipient_source,
            });
            return jsonResponse(
                {
                    success: sendRes.status === 'sent',
                    channel: 'email',
                    provider: sendRes.provider,
                    status: sendRes.status,
                    sent_to: maskedTarget,
                    recipient_source: resolvedRecip.recipient_source,
                    message:
                        sendRes.status === 'sent'
                            ? `Verification OTP sent to your registered email (${maskedTarget}).`
                            : sendRes.note || 'Email sending domain is not yet configured in Cloudflare.',
                },
                sendRes.status === 'sent' ? 200 : 422
            );
        }

        if (channel === 'whatsapp') {
            const waOtpRes = await sendMetaWhatsAppMessage(env, {
                to: identity,
                text: `DT Brand's Verification OTP for ${purpose}: ${otp}\n\nValid for 10 minutes. Never share this OTP with anyone.`,
            });
            await env.DB.prepare(
                'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message, customer_id, order_number, event_type, recipient_source, provider_message_id, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, \'\', ?, ?, ?, ?)'
            )
                .bind(
                    'whatsapp',
                    identity,
                    waOtpRes.messageId || `otp_${purpose}`,
                    `DT Brand's OTP (${purpose})`,
                    `WhatsApp OTP dispatched (${purpose}).`,
                    waOtpRes.provider || 'whatsapp_cloud',
                    waOtpRes.status || (waOtpRes.ok ? 'sent' : 'failed'),
                    waOtpRes.ok ? '' : String(waOtpRes.error || '').slice(0, 300),
                    resolvedRecip.customer_id || null,
                    `otp_${purpose}`,
                    resolvedRecip.recipient_source,
                    waOtpRes.messageId || '',
                    waOtpRes.ok ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null
                )
                .run()
                .catch(() => null);
            return jsonResponse(
                {
                    success: waOtpRes.ok,
                    channel: 'whatsapp',
                    provider: waOtpRes.provider,
                    status: waOtpRes.status,
                    message_id: waOtpRes.messageId,
                    sent_to: maskedTarget,
                    recipient_source: resolvedRecip.recipient_source,
                    message: waOtpRes.ok
                        ? `Verification OTP sent to your registered WhatsApp (${maskedTarget})!`
                        : waOtpRes.error || 'Meta WhatsApp Cloud API is not configured.',
                },
                waOtpRes.ok ? 200 : waOtpRes.httpStatus || 422
            );
        }

        const smsRes = await sendSmsOtp(env, {
            phone: identity,
            otp,
            purpose,
            brandName: "DT Brand's",
            customerId: resolvedRecip.customer_id,
            recipientSource: resolvedRecip.recipient_source,
        });
        if (!smsRes.success) {
            const waFallback = await sendMetaWhatsAppMessage(env, {
                to: identity,
                text: `DT Brand's Verification OTP for ${purpose}: ${otp}\n\nValid for 10 minutes. Never share this OTP with anyone.`,
            });
            if (waFallback.ok) {
                await env.DB.prepare(
                    'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message, customer_id, order_number, event_type, recipient_source, provider_message_id, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, \'\', ?, \'\', ?, ?, ?, ?)'
                )
                    .bind(
                        'whatsapp',
                        identity,
                        waFallback.messageId || `otp_${purpose}`,
                        `DT Brand's OTP (${purpose})`,
                        `WhatsApp fallback OTP dispatched (${purpose}).`,
                        'whatsapp_cloud',
                        'sent',
                        resolvedRecip.customer_id || null,
                        `otp_${purpose}`,
                        resolvedRecip.recipient_source,
                        waFallback.messageId || '',
                        new Date().toISOString().slice(0, 19).replace('T', ' ')
                    )
                    .run()
                    .catch(() => null);
                return jsonResponse({
                    success: true,
                    channel: 'whatsapp',
                    provider: 'whatsapp_cloud',
                    status: 'sent',
                    message_id: waFallback.messageId,
                    sent_to: maskedTarget,
                    recipient_source: resolvedRecip.recipient_source,
                    message: `Verification OTP sent to your registered WhatsApp (${maskedTarget})!`,
                });
            }
        }
        return jsonResponse(
            {
                success: smsRes.success,
                channel: 'sms',
                provider: smsRes.provider,
                sender_id: smsRes.sender_id,
                status: smsRes.status,
                sent_to: maskedTarget,
                recipient_source: resolvedRecip.recipient_source,
                message: smsRes.success
                    ? `Verification OTP sent via SMS (${smsRes.sender_id}) to ${maskedTarget}.`
                    : smsRes.note || 'SMS OTP / WhatsApp Cloud API providers are not configured yet.',
            },
            smsRes.success ? 200 : 422
        );
    }

    if (action === 'verify_otp') {
        const channel = String(body.channel || (String(body.identity || '').includes('@') ? 'email' : 'sms'))
            .trim()
            .toLowerCase();
        const rawIdentity = String(body.identity || body.phone || body.email || '').trim();
        const resolvedVerify = await resolveRegisteredNotificationRecipient(env, {
            customerId: Number(session?.user?.id || 0),
            session,
            fallbackPhone: rawIdentity.includes('@') ? '' : rawIdentity,
            fallbackEmail: rawIdentity.includes('@') ? rawIdentity : '',
            channel,
            category: 'otp',
        });
        const identity =
            channel === 'email'
                ? resolvedVerify.email || rawIdentity
                : resolvedVerify.phone || rawIdentity;
        const code = String(body.code || body.otp || '').trim();
        if (!identity || !/^\d{6}$/.test(code)) {
            return jsonResponse({ success: false, message: 'Identity and valid 6-digit OTP code are required.' }, 400);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `otp_verify:${ip}:${identity.toLowerCase()}`, 10, 600);
        if (rl.limited) {
            return jsonResponse(
                { success: false, rate_limited: true, message: `Too many OTP attempts. Wait ${rl.retryAfter}s.` },
                429
            );
        }
        const otpKey = `otp:${channel}:${identity.toLowerCase()}`;
        const row = await env.DB.prepare('SELECT value FROM app_config WHERE key = ? LIMIT 1')
            .bind(otpKey)
            .first()
            .catch(() => null);
        let parsed = null;
        try {
            parsed = row && row.value ? JSON.parse(row.value) : null;
        } catch {
            parsed = null;
        }
        if (!parsed || !parsed.otpHash || Date.now() > Number(parsed.exp || 0) || Number(parsed.attempts || 0) >= 5) {
            return jsonResponse({ success: false, message: 'OTP is invalid or expired. Request a new code.' }, 400);
        }
        const ok = await verifyPassword(code, parsed.otpHash);
        if (!ok) {
            await env.DB.prepare(
                'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
            )
                .bind(otpKey, JSON.stringify({ ...parsed, attempts: Number(parsed.attempts || 0) + 1 }))
                .run();
            return jsonResponse({ success: false, message: 'Incorrect OTP code. Please try again.' }, 400);
        }
        await env.DB.prepare('DELETE FROM app_config WHERE key = ?').bind(otpKey).run();
        await clearRateLimit(env, `otp_verify:${ip}:${identity.toLowerCase()}`);
        const secret = await getSigningSecret(env);
        const verifiedToken = await signToken(
            { verified: true, channel, identity: identity.toLowerCase(), exp: Date.now() + 900000 },
            secret
        );
        return jsonResponse({
            success: true,
            verified: true,
            channel,
            verification_token: verifiedToken,
            message: `${channel.toUpperCase()} OTP verified successfully.`,
        });
    }

    if (action === 'forgot_password') {
        const identity = String(body.identity || body.phone || body.email || '').trim();
        if (!identity) {
            return jsonResponse(
                { success: false, message: 'Please enter your registered WhatsApp number or email.' },
                400
            );
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `pw_forgot:${ip}:${identity.toLowerCase()}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    message: `Too many reset requests. Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const row = await findCustomerByIdentity(env, identity);
        if (row && (!row.status || row.status === 'active')) {
            const randArr = new Uint32Array(1);
            crypto.getRandomValues(randArr);
            const code = String(100000 + (randArr[0] % 900000));
            const codeHash = await hashPassword(code);
            await env.DB.prepare(
                'CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)'
            ).run();
            await env.DB.prepare(
                'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
            )
                .bind(`pw_reset:${row.id}`, JSON.stringify({ codeHash, exp: Date.now() + 900000, attempts: 0 }))
                .run();
            if (row.email && String(row.email).includes('@')) {
                await sendTransactionalEmail(env, {
                    to: row.email,
                    subject: "DT Brand's Password Reset Verification Code",
                    html: `<p>Namaste ${escapeHtml(row.name || 'Member')},</p><p>Your 6-digit verification code to reset your DT Brand's account password is: <strong style="font-size:18px;letter-spacing:3px;">${code}</strong></p><p>This code expires in 15 minutes.</p>`,
                    eventType: 'password_reset',
                    category: 'otp',
                    customerId: Number(row.id || 0),
                    recipientSource: 'registered_profile',
                });
            }
            if (row.phone && String(row.phone).replace(/\D+/g, '').length >= 10) {
                const waResetRes = await sendMetaWhatsAppMessage(env, {
                    to: row.phone,
                    text: `Namaste ${row.name || 'Member'},\n\nYour DT Brand's password reset code is: ${code}\n\nValid for 15 minutes. Never share this code with anyone.`,
                }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
                await env.DB.prepare(
                    'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message, customer_id, order_number, event_type, recipient_source, provider_message_id, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, \'\', ?, ?, ?, ?)'
                )
                    .bind(
                        'whatsapp',
                        row.phone,
                        waResetRes?.messageId || 'password_reset',
                        "DT Brand's Password Reset",
                        'Password reset code dispatched (masked).',
                        waResetRes?.provider || 'whatsapp_cloud',
                        waResetRes?.status || (waResetRes?.ok ? 'sent' : 'unconfigured'),
                        waResetRes?.ok ? '' : String(waResetRes?.error || '').slice(0, 300),
                        Number(row.id || 0) || null,
                        'password_reset',
                        'registered_profile',
                        waResetRes?.messageId || '',
                        waResetRes?.ok ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null
                    )
                    .run()
                    .catch(() => null);
                if (!waResetRes?.ok) {
                    await sendSmsOtp(env, {
                        phone: row.phone,
                        otp: code,
                        purpose: 'password_reset',
                        brandName: "DT Brand's",
                        customerId: Number(row.id || 0),
                        recipientSource: 'registered_profile',
                    }).catch(() => null);
                }
            }
        }
        return jsonResponse({
            success: true,
            message:
                'If an account matches those details, a 6-digit password reset code has been sent to your registered WhatsApp / email (valid for 15 minutes).',
        });
    }

    if (action === 'reset_password') {
        const identity = String(body.identity || body.phone || body.email || '').trim();
        const code = String(body.code || body.token || '').trim();
        const newPw = String(body.new_password || body.password || '');
        if (!identity || !code) {
            return jsonResponse(
                { success: false, message: 'Account email/phone and 6-digit verification code are required.' },
                400
            );
        }
        if (newPw.length < 6) {
            return jsonResponse({ success: false, message: 'New password must be at least 6 characters.' }, 400);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `pw_reset:${ip}:${identity.toLowerCase()}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    message: `Too many reset verification attempts. Please wait ${rl.retryAfter}s.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const row = await findCustomerByIdentity(env, identity);
        if (!row) {
            return jsonResponse({ success: false, message: 'Invalid or expired reset code.' }, 400);
        }
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
        const cfg = await env.DB.prepare('SELECT value FROM app_config WHERE key = ? LIMIT 1')
            .bind(`pw_reset:${row.id}`)
            .first();
        let parsed = null;
        try {
            parsed = cfg && cfg.value ? JSON.parse(cfg.value) : null;
        } catch {
            parsed = null;
        }
        if (!parsed || !parsed.codeHash || Date.now() > Number(parsed.exp || 0) || Number(parsed.attempts || 0) >= 5) {
            return jsonResponse(
                { success: false, message: 'Verification code is invalid or expired. Please request a fresh code.' },
                400
            );
        }
        const ok = await verifyPassword(code, parsed.codeHash);
        if (!ok) {
            await env.DB.prepare(
                'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
            )
                .bind(`pw_reset:${row.id}`, JSON.stringify({ ...parsed, attempts: Number(parsed.attempts || 0) + 1 }))
                .run();
            return jsonResponse(
                { success: false, message: 'Incorrect verification code. Please check and try again.' },
                400
            );
        }
        await env.DB.prepare(
            "UPDATE customers SET password_hash = ?, status = CASE WHEN status = '' THEN 'active' ELSE status END WHERE id = ?"
        )
            .bind(await hashPassword(newPw), row.id)
            .run();
        await env.DB.prepare('DELETE FROM app_config WHERE key = ?').bind(`pw_reset:${row.id}`).run();
        await clearRateLimit(env, `pw_reset:${ip}:${identity.toLowerCase()}`);
        await clearRateLimit(env, `user_login:${ip}:${identity.toLowerCase()}`);

        const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(row.id).first();
        const user = formatAuthUser(fresh || row);
        const secret = await getSigningSecret(env);
        const csrfToken = await signToken({ sid: session.sid, uid: user.id, exp: Date.now() + 86400000 }, secret);
        if (String(user.status || '').toLowerCase() !== 'active') {
            return jsonResponse({
                success: true,
                user,
                message: 'Password updated! Your account remains pending admin approval.',
            });
        }
        const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
        return jsonResponse(
            {
                success: true,
                user,
                csrf_token: csrfToken,
                message: 'Password updated successfully! You are now signed in.',
            },
            200,
            { 'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true) }
        );
    }

    if (action === 'verify_personal_link') {
        const code = String(body.code || url.searchParams.get('code') || '').trim();
        const pin = String(body.pin || '').trim();
        if (!code) {
            return jsonResponse({ success: false, message: 'Personal link code is required.' }, 400);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `plink_pin:${ip}:${code}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    message: `Too many passcode attempts. Please wait ${rl.retryAfter}s.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        await ensureB2bAndLinkSchema(env);
        const row = await env.DB.prepare('SELECT * FROM personal_links WHERE code = ? LIMIT 1').bind(code).first();
        if (!row || row.status !== 'active') {
            return jsonResponse({ success: false, message: 'This personal link is paused or does not exist.' }, 404);
        }
        if (row.access_pin_hash && String(row.access_pin_hash).trim() !== '') {
            if (!pin || !(await verifyPassword(pin, row.access_pin_hash))) {
                return jsonResponse(
                    { success: false, message: `Invalid private passcode. (${rl.remaining} attempts left)` },
                    401
                );
            }
        }
        await clearRateLimit(env, `plink_pin:${ip}:${code}`);
        await env.DB.prepare(
            'UPDATE personal_links SET clicks_count = clicks_count + 1, last_visited_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        )
            .bind(row.id)
            .run();
        const secret = await getSigningSecret(env);
        const refTok = await signToken(
            { code: row.code, cid: Number(row.customer_id), exp: Date.now() + 86400000 * 30 },
            secret
        );
        const unlockTok = await signToken({ code: row.code, unlocked: true, exp: Date.now() + 86400000 }, secret);
        const headers = new Headers({
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
        });
        headers.append('set-cookie', buildCookieHeader(REF_COOKIE, refTok, 86400 * 30, true));
        headers.append('set-cookie', buildCookieHeader(LINK_UNLOCK_COOKIE, unlockTok, 86400, true));
        const dest =
            String(body.target || '').toLowerCase() === 'register'
                ? `/account.php?tab=register&invite=${encodeURIComponent(row.code)}`
                : `/shop.php?ref=${encodeURIComponent(row.code)}`;
        return new Response(
            JSON.stringify({ success: true, redirect_url: dest, message: 'Private access unlocked!' }),
            { status: 200, headers }
        );
    }

    if (!session.user) {
        return jsonResponse({ success: false, message: 'Please sign in to perform this action.' }, 401);
    }

    if (action === 'get_notification_preferences') {
        const row = await env.DB.prepare(
            'SELECT id, phone, email, marketing_opt_in, email_opt_out, sms_opt_out, whatsapp_opt_out FROM customers WHERE id = ? LIMIT 1'
        )
            .bind(Number(session.user.id))
            .first()
            .catch(() => null);
        if (!row) return jsonResponse({ success: false, message: 'Account not found.' }, 404);
        return jsonResponse({
            success: true,
            registered_phone: maskNotificationRecipient('sms', row.phone || ''),
            registered_email: maskNotificationRecipient('email', row.email || ''),
            preferences: {
                marketing_opt_in: Number(row.marketing_opt_in ?? 1) !== 0,
                email_opt_out: Number(row.email_opt_out || 0) === 1,
                sms_opt_out: Number(row.sms_opt_out || 0) === 1,
                whatsapp_opt_out: Number(row.whatsapp_opt_out || 0) === 1,
            },
        });
    }

    if (action === 'update_notification_preferences') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST required.' }, 405);
        }
        const mktOptIn = body.marketing_opt_in === undefined ? null : body.marketing_opt_in ? 1 : 0;
        const emailOptOut = body.email_opt_out === undefined ? null : body.email_opt_out ? 1 : 0;
        const smsOptOut = body.sms_opt_out === undefined ? null : body.sms_opt_out ? 1 : 0;
        const waOptOut = body.whatsapp_opt_out === undefined ? null : body.whatsapp_opt_out ? 1 : 0;
        const sets = [];
        const binds = [];
        if (mktOptIn !== null) { sets.push('marketing_opt_in = ?'); binds.push(mktOptIn); }
        if (emailOptOut !== null) { sets.push('email_opt_out = ?'); binds.push(emailOptOut); }
        if (smsOptOut !== null) { sets.push('sms_opt_out = ?'); binds.push(smsOptOut); }
        if (waOptOut !== null) { sets.push('whatsapp_opt_out = ?'); binds.push(waOptOut); }
        if (!sets.length) {
            return jsonResponse({ success: false, message: 'At least one preference toggle is required.' }, 400);
        }
        binds.push(Number(session.user.id));
        await env.DB.prepare(`UPDATE customers SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run();
        const updated = await env.DB.prepare(
            'SELECT marketing_opt_in, email_opt_out, sms_opt_out, whatsapp_opt_out FROM customers WHERE id = ? LIMIT 1'
        )
            .bind(Number(session.user.id))
            .first();
        return jsonResponse({
            success: true,
            preferences: {
                marketing_opt_in: Number(updated?.marketing_opt_in ?? 1) !== 0,
                email_opt_out: Number(updated?.email_opt_out || 0) === 1,
                sms_opt_out: Number(updated?.sms_opt_out || 0) === 1,
                whatsapp_opt_out: Number(updated?.whatsapp_opt_out || 0) === 1,
            },
            message: 'Notification preferences saved to your registered profile.',
        });
    }

    if (action === 'update_profile') {
        const name = String(body.name || session.user.name || '').trim();
        const email = String(body.email ?? session.user.email ?? '')
            .trim()
            .toLowerCase();
        const businessName = String(body.business_name ?? session.user.business_name ?? '').trim();
        const city = String(body.city ?? session.user.city ?? '').trim();
        const state = String(body.state ?? session.user.state ?? '').trim();
        const gstin = String(body.gstin ?? session.user.gstin ?? '')
            .trim()
            .toUpperCase();
        const pan = String(body.pan ?? session.user.pan ?? '')
            .trim()
            .toUpperCase();
        if (!name) {
            return jsonResponse({ success: false, message: 'Full name is required.' }, 400);
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return jsonResponse({ success: false, message: 'Please enter a valid email address.' }, 400);
        }
        if (email) {
            const dupEmail = await env.DB.prepare(
                "SELECT id FROM customers WHERE LOWER(email) = ? AND email != '' AND id != ? LIMIT 1"
            )
                .bind(email, session.user.id)
                .first();
            if (dupEmail) {
                return jsonResponse(
                    { success: false, message: 'That email address is already linked to another account.' },
                    409
                );
            }
        }
        await env.DB.prepare(
            'UPDATE customers SET name = ?, business_name = ?, email = ?, city = ?, state = ?, gstin = ?, pan = ? WHERE id = ?'
        )
            .bind(name, businessName, email, city, state, gstin, pan, session.user.id)
            .run();
        const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1')
            .bind(session.user.id)
            .first();
        return jsonResponse({
            success: true,
            user: formatAuthUser(
                fresh || { ...session.user, name, business_name: businessName, email, city, state, gstin, pan }
            ),
            message: 'Profile updated cleanly.',
        });
    }

    if (action === 'change_password') {
        const currentPw = String(body.current_password || '');
        const newPw = String(body.new_password || '');
        if (newPw.length < 6) return jsonResponse({ success: false, message: 'New password must be 6+ chars.' }, 400);
        const row = await env.DB.prepare('SELECT password_hash FROM customers WHERE id = ? LIMIT 1')
            .bind(session.user.id)
            .first();
        if (!row || (row.password_hash && !(await verifyPassword(currentPw, row.password_hash)))) {
            return jsonResponse({ success: false, message: 'Current password is incorrect.' }, 400);
        }
        await env.DB.prepare('UPDATE customers SET password_hash = ? WHERE id = ?')
            .bind(await hashPassword(newPw), session.user.id)
            .run();
        return jsonResponse({ success: true, message: 'Password updated successfully.' });
    }

    if (action === 'get_addresses') {
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [] });
    }

    if (action === 'save_address') {
        const line1 = String(body.address_line1 || body.address || '').trim();
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        const pincode = String(body.pincode || body.postal_code || '').trim();
        const recipientName = String(body.recipient_name || session.user.name || '').trim();
        const phone = normalizePhone10(body.phone || session.user.phone || '') || String(session.user.phone || '');
        const addressLine2 = String(body.address_line2 || body.landmark || '').trim();
        const rawType = String(body.address_type || 'shipping')
            .trim()
            .toLowerCase();
        const labelVal = String(body.label || '').trim();
        const addressType = rawType === 'billing' ? 'billing' : labelVal || rawType || 'home';
        const editId = Number(body.id || 0);
        if (!line1 || !city || !state || !pincode) {
            return jsonResponse({ success: false, message: 'Address, city, state, and pincode are required.' }, 400);
        }
        const existingCnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ?')
            .bind(session.user.id)
            .first();
        const makeDefault =
            Number(body.is_default) === 1 || body.is_default === true || Number(existingCnt?.c || 0) === 0 ? 1 : 0;
        if (makeDefault === 1 && addressType !== 'billing') {
            await env.DB.prepare(
                "UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .run();
        }
        if (editId > 0) {
            await env.DB.prepare(
                'UPDATE addresses SET recipient_name = ?, phone = ?, address_line1 = ?, address_line2 = ?, city = ?, state = ?, pincode = ?, address_type = ?, is_default = ? WHERE id = ? AND customer_id = ?'
            )
                .bind(
                    recipientName,
                    phone,
                    line1,
                    addressLine2,
                    city,
                    state,
                    pincode,
                    addressType,
                    makeDefault,
                    editId,
                    session.user.id
                )
                .run();
        } else {
            await env.DB.prepare(
                'INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    session.user.id,
                    recipientName,
                    phone,
                    line1,
                    addressLine2,
                    city,
                    state,
                    pincode,
                    addressType,
                    makeDefault
                )
                .run();
        }
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [], message: 'Address saved.' });
    }

    if (action === 'set_default_address') {
        const addressId = Number(body.address_id || body.id || 0);
        const type = String(body.type || 'shipping')
            .trim()
            .toLowerCase();
        if (addressId <= 0) {
            return jsonResponse({ success: false, message: 'Address ID required.' }, 400);
        }
        if (type === 'billing') {
            await env.DB.prepare('UPDATE addresses SET is_billing_default = 0 WHERE customer_id = ?')
                .bind(session.user.id)
                .run();
            await env.DB.prepare('UPDATE addresses SET is_billing_default = 1 WHERE id = ? AND customer_id = ?')
                .bind(addressId, session.user.id)
                .run();
        } else {
            await env.DB.prepare(
                "UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .run();
            await env.DB.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND customer_id = ?')
                .bind(addressId, session.user.id)
                .run();
        }
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [], message: 'Default address updated.' });
    }

    if (action === 'delete_address') {
        const addressId = Number(body.address_id || body.id || 0);
        if (addressId <= 0) {
            return jsonResponse({ success: false, message: 'Address ID required.' }, 400);
        }
        const row = await env.DB.prepare(
            'SELECT id, address_type FROM addresses WHERE id = ? AND customer_id = ? LIMIT 1'
        )
            .bind(addressId, session.user.id)
            .first();
        if (!row) {
            return jsonResponse({ success: false, message: 'Address not found.' }, 404);
        }
        if (String(row.address_type || 'shipping').toLowerCase() === 'billing') {
            await env.DB.prepare('DELETE FROM addresses WHERE id = ? AND customer_id = ?')
                .bind(addressId, session.user.id)
                .run();
        } else {
            const cntRes = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .first();
            if (Number(cntRes?.c || 0) <= 1) {
                return jsonResponse(
                    {
                        success: false,
                        message:
                            'Cannot delete your only saved shipping address. A customer must have at least one registered address.',
                    },
                    400
                );
            }
            await env.DB.prepare("DELETE FROM addresses WHERE id = ? AND customer_id = ? AND address_type != 'billing'")
                .bind(addressId, session.user.id)
                .run();
            const defCheck = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ? AND is_default = 1 AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .first();
            if (Number(defCheck?.c || 0) === 0) {
                await env.DB.prepare(
                    "UPDATE addresses SET is_default = 1 WHERE id = (SELECT id FROM addresses WHERE customer_id = ? AND address_type != 'billing' ORDER BY id DESC LIMIT 1)"
                )
                    .bind(session.user.id)
                    .run();
            }
        }
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [], message: 'Address deleted.' });
    }

    if (action === 'get_personal_link') {
        const personalLink = await ensurePersonalLinkForUser(env, session.user, url.origin);
        return jsonResponse({ success: true, personal_link: personalLink });
    }

    if (action === 'update_personal_link') {
        await ensurePersonalLinkForUser(env, session.user, url.origin);
        const cur = await env.DB.prepare('SELECT * FROM personal_links WHERE customer_id = ? LIMIT 1')
            .bind(session.user.id)
            .first();
        if (!cur) {
            return jsonResponse({ success: false, message: 'Personal link unavailable.' }, 500);
        }
        const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 80) : cur.title;
        const nextPrivate =
            body.is_private !== undefined
                ? body.is_private === true || Number(body.is_private) === 1
                    ? 1
                    : 0
                : cur.is_private;
        const nextStatus =
            body.status !== undefined
                ? String(body.status).toLowerCase() === 'paused'
                    ? 'paused'
                    : 'active'
                : cur.status;
        const nextCode =
            body.regenerate === true || Number(body.regenerate) === 1
                ? generatePrivateLinkCode(session.user.id)
                : cur.code;

        let nextPinHash = cur.access_pin_hash || '';
        if (body.clear_pin === true || Number(body.clear_pin) === 1) {
            nextPinHash = '';
        } else if (body.access_pin !== undefined && String(body.access_pin).trim() !== '') {
            const rawPin = String(body.access_pin).trim();
            if (rawPin.length < 4 || rawPin.length > 16) {
                return jsonResponse({ success: false, message: 'Passcode must be 4 to 16 characters.' }, 400);
            }
            nextPinHash = await hashPassword(rawPin);
        }

        await env.DB.prepare(
            'UPDATE personal_links SET code = ?, title = ?, is_private = ?, access_pin_hash = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND customer_id = ?'
        )
            .bind(
                nextCode,
                nextTitle || 'Private Collection Link',
                nextPrivate,
                nextPinHash,
                nextStatus,
                cur.id,
                session.user.id
            )
            .run();
        const updated = await env.DB.prepare('SELECT * FROM personal_links WHERE id = ? LIMIT 1').bind(cur.id).first();
        return jsonResponse({
            success: true,
            personal_link: formatPersonalLink(updated, url.origin),
            message:
                body.regenerate === true || Number(body.regenerate) === 1
                    ? 'Private link rotated! Previous link is now revoked.'
                    : 'Personal private link settings saved.',
        });
    }

    return jsonResponse({ success: false, message: 'Unsupported auth action.' }, 400);
}
}

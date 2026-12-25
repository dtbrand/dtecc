import assert from 'node:assert/strict';
import {
    handleMobileConfigApi,
    handleMobileDevicesApi,
    handleMobileAuthApi,
    handleUserNotificationsApi,
    handleImageSearchApi,
} from '../cloudflare/lib/mobile-handlers.js';

function makeEnv({ failDb = false } = {}) {
    const store = { config: [], devices: [], inbox: [{ id: 1, user_id: 7, title: 'Shipped', body: 'AWB123', category: 'order', is_read: 0 }] };
    const DB = {
        prepare(sql) {
            return {
                _sql: sql,
                _args: [],
                bind(...args) {
                    this._args = args;
                    return this;
                },
                async first() {
                    if (failDb) throw new Error('no such table');
                    if (sql.includes('FROM mobile_config')) {
                        return store.config[0] || null;
                    }
                    return null;
                },
                async all() {
                    if (failDb) throw new Error('no such table');
                    if (sql.includes('FROM user_notification_inbox')) {
                        return { results: store.inbox.filter((r) => r.user_id === this._args[0]) };
                    }
                    return { results: [] };
                },
                async run() {
                    if (failDb) throw new Error('no such table');
                    if (sql.includes('INSERT INTO mobile_config')) {
                        store.config = [{
                            min_version: this._args[1],
                            recommended_version: this._args[2],
                            maintenance_mode: this._args[3],
                            maintenance_message: this._args[4],
                            primary_color: this._args[5],
                            accent_color: this._args[6],
                            feature_flags_json: this._args[7],
                            config_status: this._args[0],
                        }];
                    }
                    if (sql.includes('INSERT INTO mobile_devices')) {
                        store.devices.push({ user_id: this._args[0], device_id: this._args[1], platform: this._args[2] });
                    }
                    return { meta: { changes: 1 } };
                },
            };
        },
    };
    return { DB };
}

let passed = 0;
async function check(name, fn) {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
}

await check('mobile_config returns safe published default when empty', async () => {
    const res = await handleMobileConfigApi(
        new Request('https://dt.test/api/mobile_config.php'),
        new URL('https://dt.test/api/mobile_config.php'),
        makeEnv(),
        { isAdmin: false }
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.config.primary_color, '#8A681F');
});

await check('mobile_config blocks unauthenticated draft read (401)', async () => {
    const res = await handleMobileConfigApi(
        new Request('https://dt.test/api/mobile_config.php?include_draft=1'),
        new URL('https://dt.test/api/mobile_config.php?include_draft=1'),
        makeEnv(),
        { isAdmin: false }
    );
    assert.equal(res.status, 401);
});

await check('mobile_config blocks non-admin publish (401)', async () => {
    const res = await handleMobileConfigApi(
        new Request('https://dt.test/api/mobile_config.php', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'publish', min_version: '1.1.0' }),
        }),
        new URL('https://dt.test/api/mobile_config.php'),
        makeEnv(),
        { isAdmin: false }
    );
    assert.equal(res.status, 401);
});

await check('mobile_devices rejects invalid platform (400) and registers valid device (200)', async () => {
    const bad = await handleMobileDevicesApi(
        new Request('https://dt.test/api/mobile_devices.php', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ platform: 'symbian', token: 'abcdef123456' }),
        }),
        new URL('https://dt.test/api/mobile_devices.php'),
        makeEnv(),
        { user: { id: 7 } }
    );
    assert.equal(bad.status, 400);

    const ok = await handleMobileDevicesApi(
        new Request('https://dt.test/api/mobile_devices.php', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ platform: 'android', token: 'fcm_token_example_123456' }),
        }),
        new URL('https://dt.test/api/mobile_devices.php'),
        makeEnv(),
        { user: { id: 7 } }
    );
    assert.equal(ok.status, 200);
});

await check('mobile_auth delete_account enforces authentication (401)', async () => {
    const res = await handleMobileAuthApi(
        new Request('https://dt.test/api/mobile_auth.php', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'delete_account' }),
        }),
        new URL('https://dt.test/api/mobile_auth.php'),
        makeEnv(),
        { user: null }
    );
    assert.equal(res.status, 401);
});

await check('user_notifications scopes inbox to signed-in owner only', async () => {
    const anon = await handleUserNotificationsApi(
        new Request('https://dt.test/api/user_notifications.php'),
        new URL('https://dt.test/api/user_notifications.php'),
        makeEnv(),
        { user: null }
    );
    assert.equal(anon.status, 401);

    const owner = await handleUserNotificationsApi(
        new Request('https://dt.test/api/user_notifications.php'),
        new URL('https://dt.test/api/user_notifications.php'),
        makeEnv(),
        { user: { id: 7 } }
    );
    const body = await owner.json();
    assert.equal(body.notifications.length, 1);

    const other = await handleUserNotificationsApi(
        new Request('https://dt.test/api/user_notifications.php'),
        new URL('https://dt.test/api/user_notifications.php'),
        makeEnv(),
        { user: { id: 99 } }
    );
    const otherBody = await other.json();
    assert.equal(otherBody.notifications.length, 0);
});

await check('image_search fails closed with 501 (never fake matches)', async () => {
    const res = await handleImageSearchApi(
        new Request('https://dt.test/api/image_search.php', {
            method: 'POST',
            headers: { 'content-type': 'image/jpeg' },
            body: new Uint8Array([0xff, 0xd8]),
        })
    );
    assert.equal(res.status, 501);
    const body = await res.json();
    assert.equal(body.error, 'VISION_INDEX_NOT_CONFIGURED');
});

console.log(`\nMobile Handlers Test Summary: ${passed} PASSED, 0 FAILED`);

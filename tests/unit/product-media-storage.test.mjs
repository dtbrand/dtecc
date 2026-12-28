import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    storeCloudObject, initChunkedUpload, putChunkedUploadPart, completeChunkedUpload,
    getChunkedUploadSession, readCloudObjectRange,
} from '../../cloudflare/lib/storage.js';

function harness({ failDb = false } = {}) {
    const map = new Map();
    const rows = new Map();
    const reads = [];
    const env = {
        KV: {
            async put(key, val) { map.set(key, typeof val === 'string' ? val : new Uint8Array(val).slice().buffer); },
            async get(key) { reads.push(key); return map.get(key) ?? null; },
            async delete(key) { map.delete(key); },
        },
        DB: {
            prepare() {
                return {
                    bind(...args) {
                        return {
                            async run() {
                                if (failDb) return { success: false };
                                rows.set(args[0], { file_key: args[0], content_type: args[2], size_bytes: args[3] });
                                return { success: true };
                            },
                            async first() { return rows.get(args[0]) ?? null; },
                        };
                    },
                };
            },
        },
    };
    return { env, map, rows, reads };
}
const config = {
    fileKey: 'uploads/test.mp4', filename: 'test.mp4', contentType: 'video/mp4',
    totalSize: 10, chunkSize: 4, totalChunks: 3,
};
async function parts(env, session) {
    await Promise.all([
        putChunkedUploadPart(env, session, 0, Uint8Array.of(0, 1, 2, 3)),
        putChunkedUploadPart(env, session, 1, Uint8Array.of(4, 5, 6, 7)),
        putChunkedUploadPart(env, session, 2, Uint8Array.of(8, 9)),
    ]);
}

test('missing object storage cannot register a fake metadata-only upload', async () => {
    const h = harness();
    delete h.env.KV;
    await assert.rejects(storeCloudObject(h.env, { ...config, bytes: Uint8Array.of(1) }), /bindings are required/);
    assert.equal(h.rows.size, 0);
});
test('chunk sessions require KV even when R2 exists', async () => {
    let created = false;
    const h = harness();
    delete h.env.KV;
    h.env.MEDIA_BUCKET = { createMultipartUpload: () => { created = true; } };
    await assert.rejects(initChunkedUpload(h.env, config), /KV session bindings/);
    assert.equal(created, false);
});
test('wrong declared chunk layout and incorrect byte lengths are rejected', async () => {
    const h = harness();
    await assert.rejects(initChunkedUpload(h.env, { ...config, totalChunks: 2 }), /Invalid declared chunk layout/);
    const session = await initChunkedUpload(h.env, config);
    await assert.rejects(putChunkedUploadPart(h.env, session, 0, Uint8Array.of(1)), /declared byte count/);
    await assert.rejects(completeChunkedUpload(h.env, session), /Missing chunk/);
    assert.equal(h.rows.size, 0);
});
test('verified chunks finalize with real D1 metadata and provide exact cross-chunk HTTP range', async () => {
    const h = harness();
    const session = await initChunkedUpload(h.env, config);
    await parts(h.env, session);
    const stored = await completeChunkedUpload(h.env, session);
    assert.equal(stored.size_bytes, 10);
    assert.equal(h.rows.get(config.fileKey).size_bytes, 10);
    assert.equal(await getChunkedUploadSession(h.env, session.uploadId), null);
    const range = await readCloudObjectRange(h.env, config.fileKey, 'bytes=3-8');
    assert.equal(range.status, 206);
    assert.equal(range.contentRange, 'bytes 3-8/10');
    assert.deepEqual([...new Uint8Array(await new Response(range.body).arrayBuffer())], [3, 4, 5, 6, 7, 8]);
    const invalid = await readCloudObjectRange(h.env, config.fileKey, 'bytes=100-110');
    assert.equal(invalid.status, 416);
});
test('corrupt physical chunk rejects finalization rather than writing media metadata', async () => {
    const h = harness();
    const session = await initChunkedUpload(h.env, config);
    await parts(h.env, session);
    h.map.set('blob:' + config.fileKey + ':chunk:1', Uint8Array.of(1).buffer);
    await assert.rejects(completeChunkedUpload(h.env, session), /incomplete or missing/);
    assert.equal(h.rows.size, 0);
});
test('database failure does not report success or discard the upload session markers', async () => {
    const h = harness({ failDb: true });
    const session = await initChunkedUpload(h.env, config);
    await parts(h.env, session);
    await assert.rejects(completeChunkedUpload(h.env, session), /metadata could not be saved/);
    assert.ok(await getChunkedUploadSession(h.env, session.uploadId));
    assert.equal(h.rows.size, 0);
});

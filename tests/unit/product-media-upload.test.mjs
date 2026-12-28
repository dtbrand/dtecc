import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const galleryCode = fs.readFileSync(new URL('../../admin/products/assets/js/product-gallery.js', import.meta.url), 'utf8');
const uploaderCode = fs.readFileSync(new URL('../../admin/assets/js/media-optimizer.js', import.meta.url), 'utf8');
const deepCode = fs.readFileSync(new URL('../../admin/assets/js/media-deep-optimizer.js', import.meta.url), 'utf8');
const MiB = 1024 * 1024;
const image = (name = 'saree.jpg') => ({ name, type: 'image/jpeg', size: 4 * MiB });
const video = (size = 100 * MiB) => ({
    name: 'catalog.webm', type: 'video/webm', size,
    slice: (start, end) => ({ size: end - start }),
});
const tick = () => delay(0);
function deferred() {
    let resolve, reject;
    const promise = new Promise((a, b) => { resolve = a; reject = b; });
    return { promise, resolve, reject };
}
function galleryHarness() {
    const nodes = [];
    const messages = [];
    const revoked = [];
    let previewCounter = 0;
    function el(connected = true) {
        const attr = new Map();
        const subs = new Map();
        const element = {
            isConnected: connected, style: {}, className: '', children: [], textContent: '',
            setAttribute(k, v) { attr.set(k, String(v)); },
            getAttribute(k) { return attr.get(k) ?? null; },
            removeAttribute(k) { attr.delete(k); },
            hasAttribute(k) { return attr.has(k); },
            appendChild(child) { child.isConnected = this.isConnected; this.children.push(child); },
            insertBefore(child) { this.appendChild(child); },
            remove() { this.isConnected = false; },
            querySelector(k) {
                if (k === '.dt-gallery-add-slot' || k === 'video') return null;
                if (!subs.has(k)) subs.set(k, el(this.isConnected));
                return subs.get(k);
            },
            querySelectorAll(sel) { return this.children.filter(c => c.isConnected && c.className === sel.slice(1)); },
        };
        nodes.push(element);
        return element;
    }
    const ids = Object.fromEntries([
        'mainPhotoImg', 'mainPhotoPreviewWrap', 'mainPhotoDropzone', 'mainPhotoDim',
        'mainPhotoFileInput', 'dtGalleryPreviewGrid', 'dtVideoItemsContainer', 'dtMediaCountText',
    ].map(k => [k, el()]));
    const document = {
        readyState: 'loading', addEventListener() {},
        getElementById: id => ids[id] ?? null,
        createElement: () => el(false),
        querySelectorAll(sel) {
            return nodes.filter(n => n.isConnected && (sel[0] === '.' ? n.className === sel.slice(1) : n.getAttribute('data-uploading') === '1'));
        },
    };
    const window = { location: { origin: 'https://example.invalid' }, dtProductMediaUploadMode: 'edge', showToast: m => messages.push(m) };
    class MockURL extends URL {
        static createObjectURL() { return 'blob:preview-' + ++previewCounter; }
        static revokeObjectURL(url) { revoked.push(url); }
    }
    const calls = [];
    window.dtSmartUploadMedia = (file, opts) => {
        const job = deferred();
        calls.push({ file, opts, ...job });
        return job.promise;
    };
    vm.runInNewContext(galleryCode, { window, document, URL: MockURL, setTimeout: fn => fn(), FormData: class {} });
    return { window, ids, calls, messages, revoked };
}
function uploaded(call, url, size = call.file.size) {
    call.resolve({ payload: { success: true, public_url: url, size_bytes: size }, opt: { file: call.file } });
}

test('cover is pending immediately and failed replacement retains the existing stored photo', async () => {
    const h = galleryHarness();
    h.ids.mainPhotoImg.setAttribute('data-server-url', '/media/original.jpg');
    h.window.handleMainPhotoUpload([image()]);
    assert.equal(h.window.dtCollectMedia().pending, 1);
    await tick();
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].opts.skipDeepOptimize, true);
    assert.equal(h.calls[0].opts.optimizeOpts.maxWidth, 3840);
    h.calls[0].reject(new Error('Network failed'));
    await tick();
    assert.equal(h.window.dtCollectMedia().primary_image, '/media/original.jpg');
    assert.equal(h.window.dtCollectMedia().pending, 0);
});
test('cover removal invalidates a late upload and releases its object URL', async () => {
    const h = galleryHarness();
    h.window.handleMainPhotoUpload([image()]);
    await tick();
    h.window.removeMainPhoto(true);
    uploaded(h.calls[0], '/media/late.jpg');
    await tick();
    assert.equal(h.window.dtCollectMedia().primary_image, '');
    assert.equal(h.window.dtCollectMedia().pending, 0);
    assert.equal(h.revoked.length, 1);
});
test('cover replacement uses latest selection; queued items are serialized', async () => {
    const h = galleryHarness();
    h.window.handleMainPhotoUpload([image('one.jpg')]);
    await tick();
    h.window.handleMainPhotoUpload([image('two.jpg')]);
    await tick();
    assert.equal(h.calls.length, 1);
    uploaded(h.calls[0], '/media/one.jpg');
    await tick();
    assert.equal(h.calls.length, 2);
    assert.equal(h.window.dtCollectMedia().pending, 1);
    uploaded(h.calls[1], '/media/two.jpg');
    await tick();
    assert.equal(h.window.dtCollectMedia().primary_image, '/media/two.jpg');
    assert.equal(h.window.dtCollectMedia().pending, 0);
    assert.equal(h.revoked.length, 2);
});
test('gallery queues files, saves only confirmed URLs, revokes previews and removes failed items', async () => {
    const h = galleryHarness();
    h.window.handleGalleryUpload([image('one.jpg'), image('two.jpg')]);
    assert.equal(h.window.dtCollectMedia().pending, 2);
    await tick();
    assert.equal(h.calls.length, 1);
    uploaded(h.calls[0], '/media/one.webp', 1000);
    await tick();
    assert.equal(h.calls.length, 2);
    h.calls[1].resolve({ payload: { success: true } });
    await tick();
    assert.deepEqual([...h.window.dtCollectMedia().gallery], ['/media/one.webp']);
    assert.equal(h.window.dtCollectMedia().pending, 0);
    assert.equal(h.revoked.length, 2);
});
test('WebM video uploads original using smart upload, and displays stored byte count without forcing MP4 MIME', async () => {
    const h = galleryHarness();
    h.window.handleProductVideoUpload([video()]);
    assert.equal(h.window.dtCollectMedia().pending, 1);
    await tick();
    assert.equal(h.calls[0].opts.skipOptimize, true);
    assert.equal(h.calls[0].opts.skipDeepOptimize, true);
    uploaded(h.calls[0], '/media/catalog.webm', 100 * MiB);
    await tick();
    const card = h.ids.dtVideoItemsContainer.children[0];
    assert.deepEqual([...h.window.dtCollectMedia().videos], ['/media/catalog.webm']);
    assert.equal(h.window.dtCollectMedia().pending, 0);
    assert.match(card.querySelector('.dt-v-sub').textContent, /100.00 MB/);
    assert.doesNotMatch(card.querySelector('.dt-video-card-thumb').innerHTML, /type="video\/mp4"/);
});
test('missing smart uploader rejects instead of silently using direct edge upload', async () => {
    const h = galleryHarness();
    delete h.window.dtSmartUploadMedia;
    await assert.rejects(h.window.dtUploadMedia(video()), /Smart upload is unavailable/);
});
test('non-HTTP media response is rejected', async () => {
    const h = galleryHarness();
    const promise = h.window.dtUploadMedia(image());
    await tick();
    uploaded(h.calls[0], 'blob:temporary');
    await assert.rejects(promise, /invalid media URL/);
});

function uploaderHarness({ failIndex = -1, singlePayload = null } = {}) {
    const log = [];
    let active = 0, peak = 0, initSize = 0;
    const attempts = new Map();
    const document = { querySelector: () => null };
    const window = {};
    const jsonResponse = data => ({ ok: true, json: async () => data });
    const fetch = async (url, opts) => {
        const data = JSON.parse(opts.body);
        if (url.includes('action=init')) {
            initSize = data.total_size;
            log.push('init');
            return jsonResponse({ success: true, upload_id: 'u1', chunk_size: 6 * MiB, total_chunks: Math.ceil(initSize / (6 * MiB)) });
        }
        if (url.includes('action=complete')) {
            log.push('complete');
            assert.equal(active, 0);
            return jsonResponse({ success: true, public_url: '/media/complete.webm', size: initSize });
        }
        if (url.includes('action=abort')) {
            log.push('abort');
            assert.equal(active, 0, 'all active chunk attempts settled before cleanup');
            return jsonResponse({ success: true });
        }
        throw Error('Unexpected request: ' + url);
    };
    class XHR {
        constructor() { this.upload = {}; }
        open(_method, url) { this.url = url; }
        setRequestHeader() {}
        send(body) {
            if (!this.url.includes('action=chunk')) {
                log.push('single');
                this.status = 200; this.responseText = JSON.stringify(singlePayload || { success: true, url: '/media/a.jpg' });
                queueMicrotask(() => this.onload());
                return;
            }
            const idx = Number(new URL(this.url, 'https://example.invalid').searchParams.get('chunk_index'));
            attempts.set(idx, (attempts.get(idx) || 0) + 1);
            log.push('chunk:' + idx);
            active++; peak = Math.max(peak, active);
            setTimeout(() => {
                active--;
                this.status = idx === failIndex ? 503 : 200;
                this.responseText = JSON.stringify({ success: idx !== failIndex });
                this.upload.onprogress({ lengthComputable: true, loaded: body.size });
                this.onload();
            }, idx === failIndex ? 1 : 5);
        }
    }
    vm.runInNewContext(uploaderCode, {
        window, document, fetch, XMLHttpRequest: XHR,
        FormData: class { append() {} }, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 10)), Date,
    });
    window.dtInspectMediaFile = async () => ({});
    return { window, log, attempts, peak: () => peak };
}
for (const size of [100 * MiB, 200 * MiB]) {
    test('smart upload handles ' + size / MiB + ' MiB using bounded chunk requests (mock transport)', async () => {
        const h = uploaderHarness();
        const result = await h.window.dtSmartUploadMedia(video(size), { skipOptimize: true, skipDeepOptimize: true });
        assert.equal(result.payload.size, size);
        assert.equal(h.attempts.size, Math.ceil(size / (6 * MiB)));
        assert.equal(h.peak(), 2);
        assert.equal(h.log.at(-1), 'complete');
    });
}
test('failed chunks retry 3 times and abort only after all active requests settle', async () => {
    const h = uploaderHarness({ failIndex: 0 });
    await assert.rejects(h.window.dtSmartUploadMedia(video(), { skipOptimize: true }), /Chunk 1 failed/);
    assert.equal(h.attempts.get(0), 3);
    assert.equal(h.log.at(-1), 'abort');
    assert.ok(!h.log.includes('complete'));
});
test('single request cannot emit upload success without a stored URL', async () => {
    const h = uploaderHarness({ singlePayload: { success: true } });
    const progress = [];
    await assert.rejects(h.window.dtSmartUploadMedia(image(), { skipOptimize: true, onProgress: p => progress.push(p) }), /stored media URL/);
    assert.ok(!progress.some(p => p.phase === 'done'));
});
test('deep optimization skips known oversized videos without requesting the original', async () => {
    let requested = 0;
    const window = {};
    vm.runInNewContext(deepCode, { window, localStorage: { getItem: () => null }, fetch: async () => { requested++; throw Error('Unexpected fetch'); } });
    const result = await window.dtReoptimizeGalleryItem({ url: '/media/large.mp4', size: 200 * MiB, kind: 'video', deletable: true });
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'too_large_for_browser_encode');
    assert.equal(requested, 0);
    const disabled = await window.dtReoptimizeGalleryItem({ url: '/media/disabled.mp4', size: 1 * MiB, kind: 'video', deletable: true }, { allowVideoReencode: false });
    assert.equal(disabled.reason, 'video_disabled');
    assert.equal(requested, 0);
});

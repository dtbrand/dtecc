import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { isCatalogVideoKey, isStreamManifest, lookupVideoPlayback, processVideoTranscodes } from '../cloudflare/lib/adaptive-video.js';

const script = fs.readFileSync(new URL('../assets/js/dt-adaptive-video.js', import.meta.url), 'utf8');
const manifest = 'https://customer-example.cloudflarestream.com/abc/manifest/video.m3u8';
function player(fetchImpl, Hls = undefined) {
    const window = { Hls, addEventListener() {} };
    const document = { readyState: 'loading', addEventListener() {}, hidden: false };
    const navigator = { onLine: true, connection: { effectiveType: '2g', saveData: true, addEventListener() {} } };
    const ctx = vm.createContext({ window, navigator, document, location: { href: 'https://shop.example/', origin: 'https://shop.example' }, fetch: fetchImpl, URL, AbortController, setTimeout, clearTimeout });
    vm.runInContext(script, ctx);
    return window.DTVideo;
}
function video(source, native = false) {
    const attrs = {}, events = {};
    return {
        dataset: { src: source }, isConnected: true, currentTime: 0, paused: true, readyState: 0,
        addEventListener(name, cb) { (events[name] ||= []).push(cb); },
        emit(name) { (events[name] || []).forEach(cb => cb()); },
        canPlayType() { return native ? 'probably' : ''; },
        getAttribute(name) { return attrs[name] || null; },
        removeAttribute(name) { delete attrs[name]; },
        set src(v) { attrs.src = v; }, get src() { return attrs.src; },
        play() { this.paused = false; this.emit('play'); this.emit('playing'); return Promise.resolve(); },
        pause() { this.paused = true; this.emit('pause'); }, load() {},
    };
}
test('original source is preserved and released on leaving the viewport', async () => {
    const engine = player(async () => ({ ok: true, json: async () => ({ hls: null }) }));
    const v = video('/media/uploads%2Fdt_demo.mp4');
    await engine.play(v);
    assert.equal(v.src, '/media/uploads%2Fdt_demo.mp4');
    engine.release(v);
    assert.equal(v.src, undefined);
    assert.equal(v.dataset.dtOriginal, '/media/uploads%2Fdt_demo.mp4');
    assert.equal(v.paused, true);
    await engine.play(v);
    assert.equal(v.paused, false);
});
test('native HLS uses verified manifest', async () => {
    const engine = player(async () => ({ ok: true, json: async () => ({ hls: manifest }) }));
    const v = video('/media/uploads%2Fdt_demo.mp4', true);
    await engine.play(v);
    assert.equal(v.src, manifest);
});
test('late manifest result cannot restart a released reel', async () => {
    let resolve;
    const engine = player(() => new Promise(r => { resolve = r; }));
    const v = video('/media/uploads%2Fdt_demo.mp4');
    const pending = engine.play(v);
    engine.release(v);
    resolve({ ok: true, json: async () => ({ hls: manifest }) });
    await pending;
    assert.equal(v.src, undefined);
    assert.equal(v.paused, true);
});
test('MSE adaptive player starts at lowest quality, caps slow connection and destroys on release', async () => {
    let controller;
    class MockHls {
        static isSupported() { return true; }
        static Events = { MANIFEST_PARSED:'manifest', ERROR:'error' };
        constructor(config) { controller = this; this.config = config; this.handlers = {}; this.levels = [{width:144,height:256},{width:480,height:854},{width:720,height:1280}]; }
        on(name, cb) { this.handlers[name] = cb; }
        attachMedia() {}
        loadSource(url) { this.url = url; this.handlers.manifest(); }
        startLoad() {}
        stopLoad() {}
        destroy() { this.destroyed = true; }
    }
    const engine = player(async () => ({ ok: true, json: async () => ({ hls: manifest }) }), MockHls);
    const v = video('/media/uploads%2Fdt_demo.mp4');
    await engine.play(v);
    assert.equal(controller.url, manifest);
    assert.equal(controller.config.startLevel, 0);
    assert.equal(controller.autoLevelCapping, 1);
    engine.release(v);
    assert.equal(controller.destroyed, true);
});
test('local PHP playlist is discovered only with valid MIME type', async () => {
    const engine = player(async (url, opts) => {
        assert.equal(url, '/assets/images/uploads/dt_demo.mp4.hls/master.m3u8');
        assert.equal(opts.method, 'HEAD');
        return { ok: true, headers: { get: () => 'application/vnd.apple.mpegurl' } };
    });
    const v = video('/assets/images/uploads/dt_demo.mp4', true);
    await engine.play(v);
    assert.equal(v.src, '/assets/images/uploads/dt_demo.mp4.hls/master.m3u8');
});
test('cloud public lookup rejects traversal/foreign hosts and disabled job never touches database', async () => {
    assert.equal(isCatalogVideoKey('uploads/dt_test.MP4'), true);
    assert.equal(isCatalogVideoKey('../uploads/dt_test.mp4'), false);
    assert.equal(isCatalogVideoKey('crm/dt_test.mp4'), false);
    assert.equal(isStreamManifest(manifest), true);
    assert.equal(isStreamManifest('https://cloudflarestream.com.attacker.test/video.m3u8'), false);
    assert.equal(await lookupVideoPlayback({}, '../secret.mp4'), null);
    assert.deepEqual(await processVideoTranscodes({}), { enabled: false });
});

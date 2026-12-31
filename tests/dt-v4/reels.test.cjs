const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = process.cwd();
const reelsSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-shared-reels.js'), 'utf8');
const reelsCss = fs.readFileSync(path.join(ROOT, 'assets/css/dt-shared-reels.css'), 'utf8');

const mod = { exports: {} };
vm.runInContext(
    reelsSrc,
    vm.createContext({ module: mod, exports: mod.exports, console, Object, Array, Number, String, Boolean, Math, RegExp }),
    { filename: 'dt-shared-reels.js' }
);
const { getNetworkProfile, mapStreamEntry, pickRendition, shouldWarmNext } = mod.exports;

const sampleEntry = {
    source: '/media/reels/saree-1.mp4',
    hls: '/media/reels/saree-1-abc/master.m3u8',
    poster: '/media/reels/saree-1-abc/poster.jpg',
    mp4: [
        { size: 240, bitrate_kbps: 350, url: '/media/reels/saree-1-abc/v240.mp4' },
        { size: 540, bitrate_kbps: 1200, url: '/media/reels/saree-1-abc/v540.mp4' },
        { size: 720, bitrate_kbps: 2200, url: '/media/reels/saree-1-abc/v720.mp4' },
    ],
};
const streamsMap = { '/media/reels/saree-1.mp4': sampleEntry };

test('mapStreamEntry ignores external, signed query & unmapped paths', () => {
    assert.equal(mapStreamEntry('/media/reels/saree-1.mp4', streamsMap), sampleEntry);
    assert.equal(mapStreamEntry('/media/reels/saree-1.mp4?Signature=abc', streamsMap), null);
    assert.equal(mapStreamEntry('https://youtube.com/watch?v=123', streamsMap), null);
    assert.equal(mapStreamEntry('/media/reels/unmapped.mp4', streamsMap), null);
});

test('getNetworkProfile detects Save-Data, 2G, 3G & low downlink as metered', () => {
    assert.equal(getNetworkProfile({ saveData: true, effectiveType: '4g', downlink: 10 }).metered, true);
    assert.equal(getNetworkProfile({ saveData: false, effectiveType: '3g', downlink: 2 }).metered, true);
    assert.equal(getNetworkProfile({ saveData: false, effectiveType: '4g', downlink: 0.9 }).metered, true);
    assert.equal(getNetworkProfile({ saveData: false, effectiveType: '4g', downlink: 12 }).metered, false);
});

test('pickRendition picks lowest MP4 on metered, HLS on healthy, conservative MP4 otherwise & step-down works', () => {
    const metered = getNetworkProfile({ saveData: true, effectiveType: '3g' });
    const fast = getNetworkProfile({ saveData: false, effectiveType: '4g', downlink: 15 });
    assert.equal(pickRendition(sampleEntry, metered, { nativeHls: true }).size, 240);
    assert.equal(pickRendition(sampleEntry, fast, { nativeHls: true }).kind, 'hls');
    assert.equal(pickRendition(sampleEntry, fast, { hasHlsJs: true }).mode, 'hlsjs');
    assert.equal(pickRendition(sampleEntry, fast, {}).size, 540);
    assert.equal(pickRendition(sampleEntry, fast, { forceStepDown: true, stepDownFromSize: 720 }).size, 540);
    assert.equal(pickRendition(sampleEntry, fast, { forceStepDown: true, stepDownFromSize: 540 }).size, 240);
    assert.equal(pickRendition(null, fast, { originalUrl: '/media/orig.mp4' }).kind, 'original');
});

test('shouldWarmNext requires healthy connection, >=4s buffered ahead & warms at most once per next slide', () => {
    const metered = getNetworkProfile({ saveData: true });
    const fast = getNetworkProfile({ saveData: false, effectiveType: '4g', downlink: 10 });
    assert.equal(shouldWarmNext(metered, 10, -1, 1), false);
    assert.equal(shouldWarmNext(fast, 3.2, -1, 1), false);
    assert.equal(shouldWarmNext(fast, 4.5, -1, 1), true);
    assert.equal(shouldWarmNext(fast, 6.0, 1, 1), false);
});

test('Reels player releases inactive decoders, respects user pause & background visibility, has V4 buffering ring CSS', () => {
    assert.match(reelsSrc, /function detachSlideMedia\(slide\)/);
    assert.match(reelsSrc, /v\.removeAttribute\('src'\)/);
    assert.match(reelsSrc, /_userPausedMap/);
    assert.match(reelsSrc, /visibilitychange/);
    assert.match(reelsSrc, /_MAX_STALL_RETRIES = 3/);
    assert.match(reelsSrc, /reel-retry-btn/);
    assert.match(reelsCss, /\.reel-buffer-ring\.dt-v4-ring/);
    assert.match(reelsCss, /#FFDB7C/);
    assert.match(reelsCss, /#D8E6FF/);
    assert.match(reelsCss, /prefers-reduced-motion: reduce/);
    // Critical regression guards: no load() after removeAttribute('src'), no async manifest blocking autoplay, no abort loop on original MP4
    const detachFn = reelsSrc.slice(reelsSrc.indexOf('function detachSlideMedia'), reelsSrc.indexOf('function detachSlideMedia') + 600);
    assert.equal(detachFn.includes('.load()'), false, 'detachSlideMedia must NOT call load() after removeAttribute(src)');
    assert.equal(/loadStreamsManifest\(\)\.then\(\s*function\(\)\s*\{\s*playSlide/.test(reelsSrc), false, 'playSlide must run synchronously inside tap gesture');
    assert.match(reelsSrc, /if \(!fromError && curSize <= 0\)/);
    // Wave 230 regression guard: Reel <video> must NOT flash the product cover photo as poster
    assert.equal(reelsSrc.includes('poster="\' + reEsc(pPoster)'), false, 'Reel video must not use product cover photo as poster');
    assert.equal(reelsSrc.includes('var pPoster ='), false, 'Unused product cover poster variable removed from Reel slide');
});

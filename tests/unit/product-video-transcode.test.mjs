import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transcodeProductVideo } from '../../tools/media/transcode-product-video.mjs';

test('FFmpeg engine preserves source, dimensions/audio, target size and similarity, refuses overwrite', () => {
    const directory = mkdtempSync(join(tmpdir(), 'dt-video-test-'));
    try {
        const source = join(directory, 'source.mp4');
        const output = join(directory, 'output.mp4');
        const refused = join(directory, 'refused.mp4');
        const generated = spawnSync('ffmpeg', [
            '-hide_banner', '-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24',
            '-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=44100', '-t', '8',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '0', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k', source,
        ], { encoding: 'utf8' });
        assert.equal(generated.status, 0, generated.stderr || String(generated.error || ''));
        const hash = () => createHash('sha256').update(readFileSync(source)).digest('hex');
        const before = hash();
        const result = transcodeProductVideo(source, output, { targetMiB: 2 });
        assert.equal(result.status, 'optimized', JSON.stringify(result));
        assert.ok(result.outputBytes <= 2 * 1024 * 1024);
        assert.ok(result.ssim >= 0.97);
        assert.deepEqual([result.width, result.height, result.audioTracks], [640, 360, 1]);
        assert.equal(hash(), before);
        assert.throws(() => transcodeProductVideo(source, output), /new file/);
        assert.throws(() => transcodeProductVideo(source, source), /new file/);
        const skipped = transcodeProductVideo(source, refused, { targetMiB: 0.01 });
        assert.equal(skipped.status, 'retained');
        assert.equal(skipped.reason, 'target_too_small_for_audio');
        assert.equal(existsSync(refused), false);
        assert.equal(hash(), before);
    } finally {
        // Remove only the test's private generated fixtures.
        rmSync(directory, { recursive: true, force: true });
    }
});

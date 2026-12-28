/**
 * Local FFmpeg compression engine for a future background media worker.
 * No network, storage mutation, automatic replacement, or deployment.
 * Usage: node tools/media/transcode-product-video.mjs source.mp4 output.mp4 20
 */
import { spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const MIB = 1024 * 1024;
const TIMEOUT_MS = 30 * 60 * 1000;
const MIN_SSIM = 0.97;

function run(program, args) {
    const result = spawnSync(program, args, { encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 8 * MIB, windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(program + ' failed: ' + (result.stderr || '').slice(-900));
    return result;
}

function probe(path) {
    return JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path]).stdout);
}

function dimensions(stream) {
    const rotation = Number(stream.side_data_list?.find(s => Number.isFinite(Number(s.rotation)))?.rotation || 0);
    return Math.abs(rotation) % 180 === 90 ? [stream.height, stream.width] : [stream.width, stream.height];
}

function seconds(info, stream) {
    return Number(stream?.duration || info.format?.duration || 0);
}

function finiteFrames(stream) {
    const count = Number(stream.nb_frames);
    return Number.isFinite(count) && count > 0 ? count : null;
}

/**
 * Output is created only if it is smaller, within target, decodes fully,
 * retains dimensions and audio streams, and passes the visual similarity gate.
 * Source and existing destination are never modified.
 */
export function transcodeProductVideo(sourcePath, outputPath, { targetMiB = 20, minSsim = MIN_SSIM } = {}) {
    const source = resolve(sourcePath);
    const output = resolve(outputPath);
    if (source === output || existsSync(output)) throw new Error('Destination must be a new file, never the source or an existing file.');
    if (!output.toLowerCase().endsWith('.mp4')) throw new Error('Destination must use the .mp4 extension.');
    if (!Number.isFinite(targetMiB) || targetMiB <= 0 || targetMiB > 200) throw new Error('Invalid target MiB (0–200).');
    if (!Number.isFinite(minSsim) || minSsim < MIN_SSIM || minSsim > 1) throw new Error('Visual similarity threshold must be between 0.97 and 1.');
    const sourceSize = statSync(source).size;
    const targetBytes = Math.floor(targetMiB * MIB);
    const retain = (reason, extra = {}) => ({ status: 'retained', reason, originalBytes: sourceSize, targetBytes, ...extra });
    if (sourceSize <= targetBytes) return retain('already_within_target');
    const info = probe(source);
    const video = info.streams.filter(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
    const audio = info.streams.filter(s => s.codec_type === 'audio');
    if (video.length !== 1) return retain('unsupported_video_stream_count');
    const original = video[0];
    const duration = seconds(info, original);
    const [width, height] = dimensions(original);
    if (!Number.isFinite(duration) || duration <= 0 || !width || !height) return retain('invalid_video_metadata');
    // No implicit HDR-to-SDR, 10-bit to 8-bit or odd-dimension scaling.
    // These inputs need a separately validated HDR/high bit-depth workflow.
    if (width % 2 || height % 2 || !['yuv420p', 'yuvj420p'].includes(original.pix_fmt) ||
        ['smpte2084', 'arib-std-b67'].includes(original.color_transfer)) {
        return retain('unsupported_color_or_dimensions', { width, height });
    }
    if (audio.some(a => !a.channels || a.channels > 8)) return retain('unsupported_audio_layout');
    const audioRates = audio.map(a => Math.max(96000, Math.min(384000, a.channels * 64000)));
    const audioBps = audioRates.reduce((sum, rate) => sum + rate, 0);
    const videoBps = Math.floor(targetBytes * 8 * 0.94 / duration - audioBps);
    if (videoBps <= 0) return retain('target_too_small_for_audio');
    const temp = mkdtempSync(join(dirname(output), '.dt-transcode-'));
    const candidate = join(temp, 'candidate.mp4');
    try {
        const common = [
            '-hide_banner', '-v', 'error', '-nostdin', '-i', source,
            '-map', '0:' + original.index, '-c:v', 'libx264', '-preset', 'fast',
            '-pix_fmt', 'yuv420p', '-b:v', String(videoBps), '-threads', '2',
            '-fps_mode', 'passthrough', '-passlogfile', join(temp, 'pass'),
        ];
        run('ffmpeg', [...common, '-pass', '1', '-an', '-f', 'null', '-']);
        const audioArgs = audio.flatMap((a, i) => ['-map', '0:' + a.index, '-b:a:' + i, String(audioRates[i])]);
        run('ffmpeg', [
            ...common, '-pass', '2', ...audioArgs, '-c:a', 'aac',
            '-map_metadata', '0', '-map_chapters', '-1', '-movflags', '+faststart', candidate,
        ]);
        const candidateSize = statSync(candidate).size;
        if (candidateSize > targetBytes || candidateSize >= sourceSize) return retain('target_not_met', { candidateBytes: candidateSize });
        const after = probe(candidate);
        const resultVideo = after.streams.find(s => s.codec_type === 'video');
        const resultAudio = after.streams.filter(s => s.codec_type === 'audio');
        const [outWidth, outHeight] = resultVideo ? dimensions(resultVideo) : [0, 0];
        const frameBefore = finiteFrames(original);
        const frameAfter = resultVideo ? finiteFrames(resultVideo) : null;
        if (outWidth !== width || outHeight !== height || !resultVideo ||
            Math.abs(seconds(after, resultVideo) - duration) > 0.25 ||
            (frameBefore && frameAfter && frameBefore !== frameAfter) ||
            resultAudio.length !== audio.length ||
            resultAudio.some((a, i) => a.channels !== audio[i].channels ||
                Math.abs(seconds(after, a) - seconds(info, audio[i])) > 0.25)) {
            return retain('metadata_validation_failed');
        }
        // Fully decode video and all audio tracks; reject decoder errors.
        run('ffmpeg', ['-hide_banner', '-v', 'error', '-xerror', '-nostdin', '-i', candidate, '-map', '0:v:0', '-map', '0:a?', '-f', 'null', '-']);
        // Compare full-length decoded frames at original display dimensions.
        const similarity = run('ffmpeg', [
            '-hide_banner', '-v', 'info', '-xerror', '-nostdin', '-i', source, '-i', candidate,
            '-filter_complex', '[0:' + original.index + ']setpts=PTS-STARTPTS,format=yuv420p[a];[1:v:0]setpts=PTS-STARTPTS,format=yuv420p[b];[a][b]ssim',
            '-an', '-f', 'null', '-',
        ]);
        const matches = [...similarity.stderr.matchAll(/All:([0-9.]+)/g)];
        const ssim = Number(matches.at(-1)?.[1]);
        if (!Number.isFinite(ssim) || ssim < minSsim) return retain('visual_quality_gate_failed', { ssim: Number.isFinite(ssim) ? ssim : null });
        // Atomic exclusive publish: no existing path can be overwritten.
        linkSync(candidate, output);
        return { status: 'optimized', output, originalBytes: sourceSize, outputBytes: candidateSize, targetBytes, width, height,
            duration, audioTracks: resultAudio.length, ssim, savedPct: Math.round((1 - candidateSize / sourceSize) * 100) };
    } finally {
        // Only remove this run's private temporary candidate and pass logs.
        rmSync(temp, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const [, , source, output, target = '20'] = process.argv;
        if (!source || !output) throw new Error('Usage: node tools/media/transcode-product-video.mjs source.mp4 output.mp4 20');
        console.log(JSON.stringify(transcodeProductVideo(source, output, { targetMiB: Number(target) }), null, 2));
    } catch (error) {
        console.error(JSON.stringify({ status: 'error', message: error.message }));
        process.exitCode = 1;
    }
}

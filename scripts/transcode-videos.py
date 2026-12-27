#!/usr/bin/env python3
"""Generate aligned VOD HLS variants for public, immutable PHP upload files.

Run once or from cron on a server with FFmpeg/FFprobe. Never overwrite originals,
never publish incomplete playlists, and never transcode files still being written.
"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import time

LADDER = [(144, 100, 40), (240, 230, 48), (360, 440, 64),
          (480, 750, 64), (720, 1500, 96), (1080, 2900, 128)]
EXTENSIONS = {".mp4", ".mov", ".webm", ".m4v"}

def run(args, timeout=1800):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=timeout)

def probe(source):
    data = json.loads(run(["ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe", "-format_whitelist", "mov,matroska,webm", "-show_streams", "-of", "json", str(source)], 30).stdout)
    v = next(s for s in data["streams"] if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic"))
    rotation = int(next((x.get("rotation", 0) for x in v.get("side_data_list", []) if "rotation" in x), 0))
    width, height = int(v["width"]), int(v["height"])
    if abs(rotation) % 180 == 90:
        width, height = height, width
    return width, height, any(s["codec_type"] == "audio" for s in data["streams"])

def dimensions(width, height, short):
    factor = min(1, short / min(width, height), 1920 / max(width, height))
    return max(2, int(width * factor) // 2 * 2), max(2, int(height * factor) // 2 * 2)

def encode(source):
    target = source.with_name(source.name + ".hls")
    if (target / "master.m3u8").is_file():
        return False
    if target.exists():
        raise RuntimeError("Incomplete target already exists; review it manually")
    stat = source.stat()
    width, height, audio = probe(source)
    # Include the highest source-native size, without creating duplicate or upscaled tiers.
    variants, seen = [], set()
    for short, kbps, audio_kbps in LADDER:
        w, h = dimensions(width, height, short)
        if (w, h) in seen:
            continue
        seen.add((w, h))
        variants.append((w, h, kbps, audio_kbps))
    # Temporary output resides on the same filesystem so final rename is atomic.
    # Apache denies directory indexes; dot-prefixed staging stays unreferenced.
    with tempfile.TemporaryDirectory(prefix=".dt-transcode-", dir=source.parent) as staging:
        root = Path(staging)
        out = root / "ready"
        out.mkdir(mode=0o755)
        master = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS"]
        for i, (w, h, kbps, audio_kbps) in enumerate(variants):
            name = f"v{i}"
            folder = out / name
            folder.mkdir(mode=0o755)
            cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-protocol_whitelist", "file,pipe", "-format_whitelist", "mov,matroska,webm", "-i", str(source),
                   "-map", "0:v:0", "-vf", f"scale={w}:{h}:flags=lanczos,fps=24,setsar=1",
                   "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
                   "-threads", "2", "-b:v", f"{kbps}k", "-maxrate", f"{kbps}k", "-bufsize", f"{kbps*2}k",
                   "-g", "48", "-keyint_min", "48", "-sc_threshold", "0", "-force_key_frames", "expr:gte(t,n_forced*2)"]
            if audio:
                cmd += ["-map", "0:a:0", "-c:a", "aac", "-b:a", f"{audio_kbps}k", "-ac", "2", "-ar", "48000"]
            else:
                cmd += ["-an"]
            cmd += ["-f", "hls", "-hls_time", "2", "-hls_playlist_type", "vod", "-hls_flags", "independent_segments",
                    "-hls_segment_filename", str(folder / "seg%05d.ts"), str(folder / "index.m3u8")]
            run(cmd)
            # Declare measured peak and average segment bitrates (including mux overhead).
            manifest = (folder / "index.m3u8").read_text()
            duration, peak, total_bytes, seconds = 0, 0, 0, 0
            for line in manifest.splitlines():
                if line.startswith("#EXTINF:"):
                    duration = float(line[8:].split(",")[0])
                elif line and not line.startswith("#") and duration:
                    size = (folder / line).stat().st_size
                    peak = max(peak, int(size * 8 / duration))
                    total_bytes += size
                    seconds += duration
            if not seconds or "#EXT-X-ENDLIST" not in manifest:
                raise RuntimeError("Invalid output playlist")
            master += [f"#EXT-X-STREAM-INF:BANDWIDTH={peak},AVERAGE-BANDWIDTH={int(total_bytes*8/seconds)},RESOLUTION={w}x{h},FRAME-RATE=24.000", f"{name}/index.m3u8"]
        (out / "master.m3u8").write_text("\n".join(master) + "\n")
        now = source.stat()
        if (stat.st_mtime_ns, stat.st_size) != (now.st_mtime_ns, now.st_size):
            raise RuntimeError("Source changed during transcoding")
        out.rename(target)
    return True

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--uploads", type=Path, default=Path(__file__).resolve().parent.parent / "assets/images/uploads")
    parser.add_argument("--limit", type=int, default=3)
    parser.add_argument("--min-age", type=int, default=60)
    parser.add_argument("--dry-run", action="store_true", help="List eligible videos without encoding")
    args = parser.parse_args()
    root = args.uploads.resolve(strict=True)
    # flock prevents overlapping cron runs on Linux/PHP hosts.
    import fcntl
    with open(root / ".dt-transcode.lock", "a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        attempted = failed = 0
        for source in sorted(root.iterdir()):
            if attempted >= max(1, args.limit):
                break
            if source.is_symlink() or not source.is_file() or source.suffix.lower() not in EXTENSIONS:
                continue
            if time.time() - source.stat().st_mtime < args.min_age or (source.with_name(source.name + ".hls") / "master.m3u8").is_file():
                continue
            # Failed videos are retried only after a cooldown to avoid starving subsequent files.
            marker = root / (".dt-failed-" + source.name)
            if marker.exists() and time.time() - marker.stat().st_mtime < 3600:
                continue
            attempted += 1
            if args.dry_run:
                print("Would encode:", source.name)
                continue
            try:
                if encode(source):
                    print("Ready:", source.name)
            except (RuntimeError, StopIteration, OSError, ValueError, subprocess.SubprocessError) as error:
                marker.touch()
                failed += 1
                print("Failed:", source.name, type(error).__name__)
        if failed:
            raise SystemExit(1)

if __name__ == "__main__":
    main()

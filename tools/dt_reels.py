#!/usr/bin/env python3
"""
tools/dt_reels.py — DT Brand Adaptive Reels Packager (PWA V4)

Generates real fast-start H.264 MP4 renditions (no upscaling), a JPEG poster,
aligned 2-second HLS VOD segments + master.m3u8, and atomically updates
assets/reels/streams.json for a same-origin /assets/ or /media/ video path.

Usage:
  python3 tools/dt_reels.py "/path/to/owned-clip.mp4" "/media/reels/actual-name.mp4"
  python3 tools/dt_reels.py input.mp4 /media/reels/demo.mp4 --out-dir ./staged_out --manifest ./staged_out/streams.json
  python3 tools/dt_reels.py input.mp4 /media/reels/demo.mp4 --hls-js node_modules/hls.js/dist/hls.light.min.js
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

SIZES = [240, 360, 540, 720, 1080]
BITRATES = {
    240: 350,
    360: 650,
    540: 1200,
    720: 2200,
    1080: 4200,
}


def validate_public_path(raw_path: str) -> str:
    if not raw_path or raw_path.startswith("//") or "://" in raw_path:
        raise ValueError(f"Expected same-origin path under /assets/ or /media/, got: {raw_path}")
    parts = urlsplit(raw_path)
    if parts.query or parts.fragment:
        raise ValueError(f"Signed/query URLs are not allowed in streams manifest: {raw_path}")
    norm = parts.path
    if not (norm.startswith("/media/") or norm.startswith("/assets/")):
        raise ValueError(f"Path must start with /media/ or /assets/, got: {norm}")
    if ".." in norm.split("/"):
        raise ValueError(f"Path traversal rejected: {norm}")
    return norm


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr[-1200:]}")
    return proc


def probe_source(src: Path) -> dict:
    proc = run([
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", str(src),
    ])
    data = json.loads(proc.stdout)
    v_stream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    if not v_stream:
        raise RuntimeError("Input contains no video stream.")
    has_audio = any(s.get("codec_type") == "audio" for s in data.get("streams", []))
    w = int(v_stream.get("width", 0))
    h = int(v_stream.get("height", 0))
    if w <= 0 or h <= 0:
        raise RuntimeError(f"Invalid video dimensions: {w}x{h}")
    duration = float(data.get("format", {}).get("duration") or v_stream.get("duration") or 0.0)
    return {"width": w, "height": h, "has_audio": has_audio, "duration": round(duration, 3)}


def pick_ladder(width: int, height: int) -> list[int]:
    short_side = min(width, height)
    ladder = [s for s in SIZES if s <= short_side]
    if not ladder:
        ladder = [max(2, short_side - (short_side % 2))]
    return ladder


def scale_filter(width: int, height: int, target_short: int) -> str:
    if width <= height:
        # Portrait or square: fix width to even target_short, auto even height
        return f"scale={target_short}:-2:flags=lanczos"
    return f"scale=-2:{target_short}:flags=lanczos"


def write_json_atomic(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".dt_streams_", suffix=".json", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2, sort_keys=True)
            f.write("\n")
        os.replace(tmp_name, path)
    finally:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)


def package_reel(input_file: Path, public_path: str, out_dir: Path, manifest_path: Path, hls_js: Path | None = None) -> dict:
    if not input_file.is_file():
        raise FileNotFoundError(f"Input video not found: {input_file}")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError("Both ffmpeg and ffprobe are required.")

    canon_path = validate_public_path(public_path)
    meta = probe_source(input_file)
    slug = re.sub(r"[^a-z0-9_-]+", "-", Path(canon_path).stem.lower()).strip("-") or "reel"
    digest = hashlib.sha1(canon_path.encode("utf-8")).hexdigest()[:8]
    bundle_name = f"{slug}-{digest}"
    bundle_dir = out_dir / bundle_name
    bundle_dir.mkdir(parents=True, exist_ok=True)

    url_prefix = f"/media/reels/{bundle_name}"
    ladder = pick_ladder(meta["width"], meta["height"])

    # 1. Poster JPEG (first reliable frame)
    poster_file = bundle_dir / "poster.jpg"
    run([
        "ffmpeg", "-y", "-i", str(input_file),
        "-vf", "scale='min(720,iw)':-2",
        "-frames:v", "1", "-q:v", "3",
        str(poster_file),
    ])

    mp4_variants = []
    master_lines = ["#EXTM3U", "#EXT-X-VERSION:3"]

    for short_px in ladder:
        kbps = BITRATES.get(short_px, max(250, short_px * 2))
        mp4_name = f"v{short_px}.mp4"
        mp4_path = bundle_dir / mp4_name
        vf = scale_filter(meta["width"], meta["height"], short_px)

        cmd = [
            "ffmpeg", "-y", "-i", str(input_file),
            "-vf", vf,
            "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main", "-pix_fmt", "yuv420p",
            "-b:v", f"{kbps}k", "-maxrate", f"{int(kbps * 1.35)}k", "-bufsize", f"{kbps * 2}k",
            "-g", "48", "-keyint_min", "48", "-sc_threshold", "0",
            "-movflags", "+faststart",
        ]
        if meta["has_audio"]:
            cmd += ["-c:a", "aac", "-b:a", "96k", "-ac", "2"]
        else:
            cmd += ["-an"]
        cmd.append(str(mp4_path))
        run(cmd)

        p_meta = probe_source(mp4_path)
        mp4_variants.append({
            "size": short_px,
            "width": p_meta["width"],
            "height": p_meta["height"],
            "bitrate_kbps": kbps,
            "url": f"{url_prefix}/{mp4_name}",
            "bytes": mp4_path.stat().st_size,
        })

        # 2. Aligned 2-second HLS VOD playlist & segments for this rendition
        hls_dir = bundle_dir / f"hls_{short_px}"
        hls_dir.mkdir(parents=True, exist_ok=True)
        seg_pattern = str(hls_dir / "seg_%03d.ts")
        pl_path = hls_dir / "index.m3u8"
        run([
            "ffmpeg", "-y", "-i", str(mp4_path),
            "-c", "copy",
            "-f", "hls", "-hls_time", "2", "-hls_playlist_type", "vod",
            "-hls_segment_filename", seg_pattern,
            str(pl_path),
        ])
        bw = kbps * 1000 + (96000 if meta["has_audio"] else 0)
        master_lines.append(f"#EXT-X-STREAM-INF:BANDWIDTH={bw},RESOLUTION={p_meta['width']}x{p_meta['height']}")
        master_lines.append(f"hls_{short_px}/index.m3u8")

    master_path = bundle_dir / "master.m3u8"
    master_path.write_text("\n".join(master_lines) + "\n", encoding="utf-8")

    if hls_js and hls_js.is_file():
        vendor_dir = out_dir / "vendor"
        vendor_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(hls_js, vendor_dir / "hls.light.min.js")

    entry = {
        "source": canon_path,
        "duration": meta["duration"],
        "has_audio": meta["has_audio"],
        "poster": f"{url_prefix}/poster.jpg",
        "hls": f"{url_prefix}/master.m3u8",
        "mp4": sorted(mp4_variants, key=lambda x: x["bitrate_kbps"]),
    }

    manifest = {}
    if manifest_path.is_file():
        try:
            loaded = json.loads(manifest_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                manifest = loaded
        except Exception:
            manifest = {}
    manifest[canon_path] = entry
    write_json_atomic(manifest_path, manifest)
    return entry


def main() -> int:
    parser = argparse.ArgumentParser(description="Package a DT Brand Reel into adaptive MP4 + 2s HLS VOD.")
    parser.add_argument("input", help="Local owned input video file")
    parser.add_argument("public_path", help="Same-origin public path under /assets/ or /media/")
    parser.add_argument("--out-dir", default="staged_reels", help="Local staging directory (do not commit large output)")
    parser.add_argument("--manifest", default="assets/reels/streams.json", help="Path to streams.json manifest")
    parser.add_argument("--hls-js", default="", help="Optional pinned local hls.light.min.js path")
    args = parser.parse_args()

    hls_path = Path(args.hls_js) if args.hls_js else None
    entry = package_reel(Path(args.input), args.public_path, Path(args.out_dir), Path(args.manifest), hls_path)
    print(json.dumps({"ok": True, "entry": entry}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

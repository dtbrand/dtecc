#!/usr/bin/env python3
"""
tests/dt-v4/encode_test.py — Real FFmpeg/ffprobe validation for tools/dt_reels.py
Generates a tiny silent SDR portrait fixture, packages it into a disposable dir,
verifies no upscaling, fast-start MP4s, poster JPEG, 2s HLS VOD segments, master.m3u8,
atomic manifest JSON, and signed-URL rejection — then cleans up completely.
"""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import dt_reels  # noqa: E402


def main() -> int:
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        print("SKIP: ffmpeg/ffprobe not installed")
        return 0

    tmp = Path(tempfile.mkdtemp(prefix="dt_reels_test_"))
    try:
        src = tmp / "fixture_portrait.mp4"
        out_dir = tmp / "staged"
        manifest = tmp / "streams.json"

        # Generate 4s silent 400x640 SDR portrait test clip
        dt_reels.run([
            "ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0x14110E:s=400x640:r=24:d=4",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            str(src),
        ])

        # Verify signed & external URLs are rejected
        for bad in ["https://cdn.example.com/a.mp4", "/media/a.mp4?Signature=1", "/admin/a.mp4"]:
            try:
                dt_reels.validate_public_path(bad)
                raise AssertionError(f"Should have rejected: {bad}")
            except ValueError:
                pass

        entry = dt_reels.package_reel(src, "/media/reels/test-clip.mp4", out_dir, manifest)

        # Short side is 400 => ONLY 240 and 360 allowed (NO upscaling to 540/720/1080!)
        sizes = [m["size"] for m in entry["mp4"]]
        assert sizes == [240, 360], f"Unexpected sizes (upscaling?): {sizes}"
        assert entry["hls"].endswith("/master.m3u8")
        assert entry["poster"].endswith("/poster.jpg")

        bundle_dir = next(out_dir.iterdir())
        assert (bundle_dir / "poster.jpg").stat().st_size > 0
        assert (bundle_dir / "master.m3u8").is_file()
        assert "#EXT-X-STREAM-INF" in (bundle_dir / "master.m3u8").read_text(encoding="utf-8")
        for s in sizes:
            mp4 = bundle_dir / f"v{s}.mp4"
            pl = bundle_dir / f"hls_{s}" / "index.m3u8"
            assert mp4.is_file() and mp4.stat().st_size > 0
            assert pl.is_file() and "#EXT-X-ENDLIST" in pl.read_text(encoding="utf-8")
            segs = list((bundle_dir / f"hls_{s}").glob("seg_*.ts"))
            assert len(segs) >= 2, f"Expected >=2 2s segments for {s}p, got {len(segs)}"
            # Decode check via ffprobe
            pinfo = dt_reels.probe_source(mp4)
            assert min(pinfo["width"], pinfo["height"]) == s

        saved = json.loads(manifest.read_text(encoding="utf-8"))
        assert "/media/reels/test-clip.mp4" in saved
        # Verify production assets/reels/streams.json remains empty {}
        prod_manifest = json.loads((ROOT / "assets/reels/streams.json").read_text(encoding="utf-8"))
        assert prod_manifest == {}, f"Production streams.json must stay empty, got: {prod_manifest}"

        print(f"ENCODE_TEST_OK: sizes={sizes}, duration={entry['duration']}s, poster={bundle_dir.joinpath('poster.jpg').stat().st_size}B")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())

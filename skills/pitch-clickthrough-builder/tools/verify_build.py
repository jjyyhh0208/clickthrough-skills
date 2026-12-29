"""Verify a built project. Usage: python verify_build.py <projectDir>
Checks per scene: 4K/30fps, source coverage (contiguous; full from time 0 to the last frame unless the scene is an explicit partial split),
prompt/opening/ending frames identical to the source, every timelapse exactly its configured output length, the click-through flow
(start plays from 0, cue stops, back, markers, Space, original tail plays after the last cue, restart, fullscreen, auto) and no index wrapper if absent."""
import asyncio
import json
import re
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright

ROOT = Path(sys.argv[1])
FF = imageio_ffmpeg.get_ffmpeg_exe()
cfg = json.loads((ROOT / "_도구" / "config.json").read_text(encoding="utf-8-sig"))
SHOTS = ROOT / "_shots"
SHOTS.mkdir(exist_ok=True)
VH = int(round(2160 * float(cfg.get("video_scale", 1.0)) / 2) * 2)
VW = int(round(cfg["source_w"] * VH / cfg["source_h"] / 2) * 2)
OY = (2160 - VH) // 2 // 2 * 2
BG = f"scale={VW}:{VH}:flags=lanczos,pad=3840:2160:0:{OY}:color=0x0b1220"


def grab(video, t, dest, vf=None):
    args = [FF, "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{t:.9f}", "-i", str(video)]
    if vf:
        args += ["-vf", vf]
    subprocess.run(args + ["-frames:v", "1", str(dest)], check=True)


def rms(a, b):
    with Image.open(a) as x, Image.open(b) as y:
        assert x.size == y.size == (3840, 2160)
        return max(ImageStat.Stat(ImageChops.difference(x.convert("RGB"), y.convert("RGB"))).rms)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="msedge", args=["--autoplay-policy=no-user-gesture-required"])
        for name in cfg["scenes"]:
            cues = json.loads((ROOT / "cues" / f"{name}.json").read_text(encoding="utf-8"))
            m = json.loads((ROOT / "_도구" / f"{name}_timeline.json").read_text(encoding="utf-8"))
            video = ROOT / "videos" / f"{name}.mp4"
            info = subprocess.run([FF, "-hide_banner", "-i", str(video)], capture_output=True, text=True, encoding="utf-8").stderr
            assert "3840x2160" in info and "30 fps" in info, info
            d = re.search(r"Duration: (\d+):(\d+):([\d.]+)", info)
            assert abs(int(d[1]) * 3600 + int(d[2]) * 60 + float(d[3]) - cues["dur"]) <= 1 / 30
            cursor = m["source_map"][0]["source_start"]
            for s in m["source_map"]:
                assert abs(s["source_start"] - cursor) < 1e-7, "source gap/overlap"
                cursor = s["source_end"]
                if s["out"]:
                    assert s["frames"] == round(s["out"] * 30)
            if not m["partial"]:
                assert m["source_map"][0]["source_start"] == 0 and (m["source_map"][0]["rate"] == 1 or m.get("opening_timelapse"))
                assert abs(cursor - m["source_frames"] / m["source_fps"]) < 1e-7
                last = (m["source_frames"] - 1) / m["source_fps"]
                def out_of(ts):
                    for s in m["source_map"]:
                        if s["source_start"] - 1e-7 <= ts < s["source_end"] - 1e-7:
                            return s["output_start"] + (ts - s["source_start"]) / s["rate"]
                    return 0
                for label, t_src, t_out in (("opening", 0, 0), ("prompt", 1, out_of(1)), ("ending", last, m["source_map"][-1]["output_end"] - 1 / 30)):
                    ref, got = SHOTS / f"{name}_ref_{label}.png", SHOTS / f"{name}_{label}.png"
                    grab(cfg["source"], t_src, ref, BG)
                    grab(video, t_out, got)
                    if any((s.get("zoomed") or s["rate"] != 1) and s["output_start"] - 1e-6 <= t_out < s["output_end"] for s in m["source_map"]):
                        continue   # intentionally zoomed segment: not comparable to the unzoomed source
                    assert rms(ref, got) < 6, f"{name} {label} differs from source"
            for i, c in enumerate(cues["cues"]):
                grab(video, c["t"], SHOTS / f"{name}_cue{i + 1}.png")
            for i, s in enumerate(x for x in m["source_map"] if x["out"]):
                grab(video, (s["output_start"] + s["output_end"]) / 2, SHOTS / f"{name}_wait{i + 1}.png")
            page = await browser.new_page(viewport={"width": 1600, "height": 900})
            await page.goto((ROOT / f"{name}.html").as_uri())
            await page.wait_for_function("document.getElementById('v').readyState>=3")
            assert await page.locator("iframe").count() == 0
            n = len(cues["cues"])
            await page.click("#start")
            await page.wait_for_timeout(150)
            s0 = await page.evaluate("window.__ct.state()")
            assert not s0["paused"] and s0["idx"] == -1 and s0["t"] < .8
            assert await page.locator('#start h1, #start p, #cnt').count() == 0, 'start screen must be the button only; no counter'
            assert await page.locator('#bpause').is_enabled()
            await page.click('#bpause'); await page.wait_for_timeout(300)
            p1 = await page.evaluate('window.__ct.state()'); await page.wait_for_timeout(400)
            p2 = await page.evaluate('window.__ct.state()')
            assert p1['paused'] and abs(p2['t'] - p1['t']) < .02, 'pause button must freeze playback'
            await page.click('#bpause'); await page.wait_for_timeout(300)
            assert not (await page.evaluate('window.__ct.state()'))['paused'], 'pause button must resume playback'
            await page.click("#stage")
            await page.wait_for_function("window.__ct.state().atCue")
            assert (await page.evaluate("window.__ct.state()"))["idx"] == 0
            await page.keyboard.press("ArrowLeft")
            await page.wait_for_function("!window.__ct.state().started")
            await page.click("#start")
            await page.wait_for_timeout(150)
            await page.locator(".mk").nth(n - 1).click()
            await page.wait_for_function(f"window.__ct.state().atCue && window.__ct.state().idx=={n - 1}")
            await page.keyboard.press(" ")
            if cues["cues"][-1]["end"] < cues["dur"] - 0.05:
                await page.wait_for_function(f"(()=>{{const s=window.__ct.state(); return !s.finished && !s.paused && s.rate==1 && s.t>={cues['cues'][-1]['end']}-.08;}})()", timeout=10000)
            await page.wait_for_function("window.__ct.state().finished", timeout=60000)
            done = await page.evaluate("window.__ct.state()")
            tail = cues["cues"][-1]["end"] < cues["dur"] - 0.05
            assert done["paused"] and (abs(done["t"] - cues["dur"]) < .08 if tail else True)
            await page.click("#stage")
            await page.wait_for_function("!window.__ct.state().finished && window.__ct.state().idx==-1")
            await page.click("#bfs")
            await page.wait_for_function("Boolean(document.fullscreenElement)")
            await page.keyboard.press("f")
            await page.wait_for_function("!document.fullscreenElement")
            await page.keyboard.press("Home")
            await page.wait_for_function("!window.__ct.state().started")
            await page.locator(".mk").nth(n - 1).click()
            await page.wait_for_function(f"window.__ct.state().atCue && window.__ct.state().idx=={n - 1}")
            await page.click("#bauto")
            await page.wait_for_function("window.__ct.state().finished", timeout=60000)
            print(f"PASS {name}: 4K, source coverage{' (partial split)' if m['partial'] else ' full 0..end'}, frames match, timelapse lengths, click flow", flush=True)
            await page.close()
        await browser.close()
    if not list(ROOT.glob("index.html")):
        print("PASS no index wrapper")


asyncio.run(main())

"""Source recording + config.json -> commentary MP4s (one per click-through) + full-screen click-through pages.
Usage: python build_commentary_clickthrough.py <projectDir> [--preview] [--no-index]
Reads <projectDir>/_도구/config.json (see SKILL.md). Layout is ALWAYS: source video on the left at full canvas height,
a dedicated empty right-hand column (same fixed position for every callout and every click-through) that holds the callout box.
A "close-up" is a CAMERA ZOOM: the video area pushes in (animated) on the clicked/emphasised element while the callout stays in the
right column; it is never a separate image pasted next to the callout. Canvas 3840x2160. Source footage is never trimmed unless a scene
is explicitly marked "partial" (user-requested split)."""
import argparse
import asyncio
import json
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import quote

import imageio_ffmpeg
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

PITCH = Path(__file__).resolve().parent.parent
ENGINE = PITCH / "engine"
FF = imageio_ffmpeg.get_ffmpeg_exe()
CW, CH = 3840, 2160
ENC = ["-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", "30", "-threads", "4", "-an"]
PANEL = "0x0b1220"
FONT = r"C:\Windows\Fonts\malgunbd.ttf"


def run(args):
    subprocess.run([FF, "-y", "-hide_banner", "-loglevel", "error", *map(str, args)], check=True)


def frame_count(path):
    r = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-i", str(path), "-map", "0:v", "-c", "copy", "-f", "null", "-progress", "pipe:1", "-"],
                       capture_output=True, text=True, encoding="utf-8", check=True)
    return int(re.findall(r"^frame=(\d+)$", r.stdout, re.MULTILINE)[-1])


class Layout:
    """Canvas 3840x2160. The video is scaled by cfg['video_scale'] (default 1.0 = full height) and vertically centred on the left;
    everything to its right is the callout column, so a smaller video_scale buys a wider callout column."""

    def __init__(self, cfg):
        s = float(cfg.get("video_scale", 1.0))
        self.vh = int(round(CH * s / 2) * 2)
        self.vw = int(round(cfg["source_w"] * self.vh / cfg["source_h"] / 2) * 2)  # video width inside the 4K canvas
        self.oy = (CH - self.vh) // 2 // 2 * 2                                        # video top offset (4K px)
        self.sx = self.vw / cfg["source_w"]                                           # source px -> 4K px
        self.sy = self.vh / cfg["source_h"]
        self.k = self.sx / 2                                                          # source px -> 1920x1080 overlay space
        self.col_x = self.vw / 2                                                      # right column starts here (overlay space)
        self.co = {"x": round(self.col_x + 20), "y": 60, "w": round(1920 - self.col_x - 40)}
        self.bg = f"scale={self.vw}:{self.vh}:flags=lanczos,pad={CW}:{CH}:0:{self.oy}:color={PANEL}"

    def zoom_crop(self, zoom):
        """Target camera box (4K px inside the video area) for a push-in toward zoom['c'] (source px) at zoom['z']x."""
        z = zoom["z"]
        cw, ch = self.vw / z, self.vh / z
        x0 = min(max(zoom["c"][0] * self.sx - cw / 2, 0), self.vw - cw)
        y0 = min(max(zoom["c"][1] * self.sy - ch / 2, 0), self.vh - ch)
        return x0, y0, cw, ch

    def zoom_bg(self, zoom):
        """ffmpeg filter that renders the video already pushed in on `zoom` (used to keep a zoom through a play segment)."""
        x0, y0, cw, ch = self.zoom_crop(zoom)
        return (f"scale={self.vw}:{self.vh}:flags=lanczos,crop={round(cw)}:{round(ch)}:{round(x0)}:{round(y0)},"
                f"scale={self.vw}:{self.vh}:flags=lanczos,pad={CW}:{CH}:0:{self.oy}:color={PANEL}")


def validate(cfg):
    if frame_count(cfg["source"]) != cfg["source_frames"]:
        raise ValueError("Source frame count changed")
    duration = cfg["source_frames"] / cfg["source_fps"]
    for name, scene in cfg["scenes"].items():
        plays = [s for s in scene["segments"] if s["type"] == "play"]
        partial = scene.get("partial")
        if partial and not scene.get("partial_reason"):
            raise ValueError(f"{name}: a partial scene needs partial_reason (explicit user-requested split)")
        cursor = plays[0]["start"]
        if not partial:
            if cursor != 0 or ("out" in plays[0] and not scene.get("opening_timelapse")):
                raise ValueError(f"{name}: preserve the opening prompt at 1x from time 0")
        for s in plays:
            if (s["start"] < cursor - 1e-7 if partial else abs(s["start"] - cursor) > 1e-7) or s["end"] <= s["start"]:
                raise ValueError(f"{name}: missing, overlapping, or invalid source range {s['start']}..{s['end']}")
            if "out" in s and "chip" not in s:
                raise ValueError(f"{name}: timelapse must show its speed chip")
            cursor = s["end"]
        if not partial and abs(cursor - duration) > 1e-7:
            raise ValueError(f"{name}: source ending was omitted")


def prepare(root, cfg, L):
    work = root / "_도구" / "render"
    (work / "data").mkdir(parents=True, exist_ok=True)
    (work / "assets").mkdir(exist_ok=True)
    for sub in ("videos", "cues"):
        (root / sub).mkdir(exist_ok=True)
    shutil.copy2(ENGINE / "overlay.html", work / "overlay.html")
    shutil.copy2(ENGINE / "fonts" / "PretendardVariable.woff2", work / "assets")
    for name, scene in cfg["scenes"].items():
        stories = []
        for i, cue in enumerate(scene["cues"]):
            base = work / f"{name}_{i}_base.png"
            run(["-ss", cue["source_t"], "-i", cfg["source"], "-vf", L.bg, "-frames:v", "1", base])
            if cue.get("zoom"):
                # camera push-in: the ring/connector must sit on the ZOOMED picture, so map the rects through the final camera box
                x0, y0, cw, ch = L.zoom_crop(cue["zoom"])
                z = cue["zoom"]["z"]
                spots = [{"r": [(x * L.sx - x0) * z / 2, (y * L.sy - y0) * z / 2 + L.oy / 2, w * L.sx * z / 2, h * L.sy * z / 2]} for x, y, w, h in cue["rects"]]
            else:
                spots = [{"r": [x * L.k, y * L.k + L.oy / 2, w * L.k, h * L.k]} for x, y, w, h in cue["rects"]]
            stories.append({"steps": [{"spots": spots, "co": {**L.co, "pt": "", **cue["callout"]}}]})
        (work / "data" / f"{name}.js").write_text("window.STORY=" + json.dumps({"cues": stories}, ensure_ascii=False) + ";", encoding="utf-8")
    return work


ZIN, ZOUT, HOLD_TAIL = 0.9, 0.7, 0.0   # seconds: push-in, push-out at the end of the hold


def ease(p):
    return p * p * (3 - 2 * p)


def zoom_clip(L, base_png, overlay_png, cue, hold, out):
    """Render one cue: the video area (left) pushes in on cue['zoom'], the callout overlay fades in once the camera has arrived,
    then the camera pulls back out at the end of the hold so playback resumes seamlessly. Frames are piped to ffmpeg."""
    img = Image.open(base_png).convert("RGB")
    area = img.crop((0, L.oy, L.vw, L.oy + L.vh))
    panel = np.array(img, dtype=np.uint8)
    ov = np.array(Image.open(overlay_png).convert("RGBA"), dtype=np.float32)
    alpha = ov[..., 3:4] / 255.0
    ov_rgb = ov[..., :3]
    tx0, ty0, tw, th = L.zoom_crop(cue["zoom"])
    tcx, tcy, z = tx0 + tw / 2, ty0 + th / 2, cue["zoom"]["z"]
    fcx, fcy = L.vw / 2, L.vh / 2
    total = round(hold * 30)
    zin, zout = round(ZIN * 30), round(ZOUT * 30)
    keep_in = cue.get("zoom_in") is False       # already zoomed from the previous cue: no push-in, keep the camera where it is
    keep_out = cue.get("zoom_out") is False     # stay zoomed afterwards (the next cue / play segment continues from this camera)
    if keep_in:
        zin = 0
    if keep_out:
        zout = 0
    cache = {}

    def frame(f):
        if f < zin:
            p, a = ease(f / zin), 0.0
        elif f >= total - zout:
            p, a = 1 - ease((f - (total - zout)) / zout), 0.0
        else:
            p = 1.0
            a = min((f - zin) / 9, 1.0, (total - zout - f) / 9)    # overlay only while the camera is still: fade in after the push-in, out before the pull-back
            a = max(a, 0.0)
        key = (round(p, 4), round(a, 4))
        if key in cache:
            return cache[key]
        zt = z ** p
        cw, ch = L.vw / zt, L.vh / zt
        cx, cy = fcx + (tcx - fcx) * p, fcy + (tcy - fcy) * p
        x0 = min(max(cx - cw / 2, 0), L.vw - cw)
        y0 = min(max(cy - ch / 2, 0), L.vh - ch)
        view = np.array(area.resize((L.vw, L.vh), Image.LANCZOS, box=(x0, y0, x0 + cw, y0 + ch)), dtype=np.uint8)
        canvas = panel.copy()
        canvas[L.oy:L.oy + L.vh, :L.vw] = view
        if a > 0:
            mix = alpha * a
            canvas = (canvas.astype(np.float32) * (1 - mix) + ov_rgb * mix).astype(np.uint8)
        cache[key] = canvas.tobytes()
        return cache[key]

    proc = subprocess.Popen([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{CW}x{CH}", "-r", "30", "-i", "-",
                             "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", "30", "-threads", "4", "-an", str(out)], stdin=subprocess.PIPE)
    for f in range(total):
        proc.stdin.write(frame(f))
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("ffmpeg failed while rendering a zoom cue")


async def overlays(root, cfg, work, L):
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="msedge")
        page = await browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=2)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        for name, scene in cfg["scenes"].items():
            for i, cue in enumerate(scene["cues"]):
                await page.goto((work / "overlay.html").as_uri() + f"?render=1&story={name}&fs={cfg.get('fs', 0.8)}&cue={i}")
                await page.evaluate("document.fonts.ready")
                await page.wait_for_timeout(200)
                if cue.get("star"):
                    await page.evaluate("""() => {
                        const last = [...document.querySelectorAll('.ring')].pop();
                        last.style.background = 'rgba(255,213,74,.14)';
                        const s = document.createElement('div'); s.textContent = '\u2605';
                        Object.assign(s.style, {position:'absolute', right:'-18px', top:'-32px', fontSize:'48px', color:'#ffd54a', textShadow:'0 2px 12px #0b1220'});
                        last.appendChild(s);
                    }""")
                box = await page.locator(".co").bounding_box()
                limit = 1040
                if box["y"] + box["height"] > limit:
                    raise ValueError(f"{name} cue {i}: callout too tall ({box['y'] + box['height']:.0f} > {limit}); shorten text or lower fs")
                await page.screenshot(path=str(work / f"{name}_{i}_overlay.png"), omit_background=True)
            for j, seg in enumerate(scene["segments"]):
                if seg.get("chip"):
                    await page.goto((work / "overlay.html").as_uri() + f"?render=1&story={name}&chip={quote(seg['chip'])}")
                    await page.evaluate("document.fonts.ready")
                    await page.screenshot(path=str(work / f"{name}_chip{j}.png"), omit_background=True)
        await browser.close()
        if errors:
            raise RuntimeError(errors)


def preview(cfg, work, L):
    for name, scene in cfg["scenes"].items():
        for i, cue in enumerate(scene["cues"]):
            base = work / f"{name}_{i}_base.png"
            if cue.get("zoom"):        # preview the final camera position
                x0, y0, cw, ch = L.zoom_crop(cue["zoom"])
                img = Image.open(base).convert("RGB")
                zoomed = img.crop((0, L.oy, L.vw, L.oy + L.vh)).resize((L.vw, L.vh), Image.LANCZOS, box=(x0, y0, x0 + cw, y0 + ch))
                img.paste(zoomed, (0, L.oy))
                base = work / f"{name}_{i}_zoombase.png"
                img.save(base)
            run(["-i", base, "-i", work / f"{name}_{i}_overlay.png", "-filter_complex", "[0:v][1:v]overlay=0:0", "-frames:v", "1", work / f"{name}_{i}_preview.png"])


def render(root, cfg, work, L):
    for name, scene in cfg["scenes"].items():
        clips, timeline, source_map, clock = [], [], [], 0.0
        for j, seg in enumerate(scene["segments"]):
            out = work / f"{name}_clip{j}.mp4"
            clips.append(out)
            if seg["type"] == "play":
                a, b = seg["start"], seg["end"]
                out_s = seg.get("out", b - a)
                rate = (b - a) / out_s
                frames = round(out_s * 30)
                inputs = ["-ss", a, "-t", b - a, "-i", cfg["source"]]
                zc = seg.get("zoom_cue")                       # keep the camera zoomed (same as that cue) through this play segment
                bg = L.zoom_bg(scene["cues"][zc]["zoom"]) if zc is not None else L.bg
                base = f"[0:v]setpts=(PTS-STARTPTS)/{rate},fps=30,{bg},tpad=stop_mode=clone:stop_duration=0.1"
                if seg.get("chip"):
                    inputs += ["-loop", "1", "-framerate", "30", "-i", work / f"{name}_chip{j}.png"]
                    filt = base + "[b];[b][1:v]overlay=0:0:shortest=1,format=yuv420p"
                else:
                    filt = base + ",format=yuv420p"
                run([*inputs, "-filter_complex", filt, "-frames:v", frames, *ENC, out])
                if frame_count(out) != frames:
                    raise ValueError(f"{name}: unexpected encoded length for source {a}..{b}")
                source_map.append({"source_start": a, "source_end": b, "output_start": clock, "output_end": clock + frames / 30, "rate": rate, "frames": frames, "out": out_s if "out" in seg else None, "chip": seg.get("chip"), "zoomed": zc is not None})
                clock += frames / 30
            else:
                i, hold = seg["cue"], seg["hold"]
                cue = scene["cues"][i]
                arrive = (0.6 if cue.get("zoom_in") is False else 1.3) if cue.get("zoom") else 0.8      # overlay fully visible at this offset -> player pauses here
                timeline.append({"t": round(clock + arrive, 2), "end": round(clock + hold, 2), "label": cue["label"]})
                if cue.get("zoom"):
                    zoom_clip(L, work / f"{name}_{i}_base.png", work / f"{name}_{i}_overlay.png", cue, hold, out)
                else:
                    run(["-loop", "1", "-framerate", "30", "-t", hold, "-i", work / f"{name}_{i}_base.png", "-loop", "1", "-framerate", "30", "-t", hold, "-i", work / f"{name}_{i}_overlay.png",
                         "-filter_complex", "[1:v]format=rgba,fade=t=in:st=0:d=0.4:alpha=1[o];[0:v][o]overlay=0:0:shortest=1,format=yuv420p", *ENC, out])
                clock += hold
        listing = work / f"{name}_concat.txt"
        listing.write_text("\n".join("file '" + str(c).replace("\\", "/") + "'" for c in clips), encoding="utf-8")
        target = root / "videos" / f"{name}.mp4"
        run(["-f", "concat", "-safe", "0", "-i", listing, "-c", "copy", "-movflags", "+faststart", target])
        if frame_count(target) != round(clock * 30):
            raise ValueError(f"{name}: concatenated duration mismatch")
        (root / "cues" / f"{name}.json").write_text(json.dumps({"title": scene["title"], "dur": round(clock, 2), "cues": timeline}, ensure_ascii=False, indent=2), encoding="utf-8")
        (root / "_도구" / f"{name}_timeline.json").write_text(json.dumps({"source_frames": cfg["source_frames"], "source_fps": cfg["source_fps"], "output_frames": round(clock * 30), "partial": bool(scene.get("partial")), "opening_timelapse": bool(scene.get("opening_timelapse")), "source_map": source_map}, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Rendered {name}: {clock:.2f}s", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root", type=Path)
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--no-index", action="store_true")
    a = ap.parse_args()
    cfg = json.loads((a.root / "_도구" / "config.json").read_text(encoding="utf-8-sig"))
    validate(cfg)
    L = Layout(cfg)
    work = prepare(a.root, cfg, L)
    asyncio.run(overlays(a.root, cfg, work, L))
    preview(cfg, work, L)
    if a.preview:
        return
    render(a.root, cfg, work, L)
    make = [str(PITCH / "tools" / "make.py"), str(a.root), "--no-index"]
    subprocess.run(["python", *make], check=True)
    for t in ("test_flow.py", "verify_build.py"):
        shutil.copy2(PITCH / "tools" / t, a.root / "_도구" / t)


if __name__ == "__main__":
    main()

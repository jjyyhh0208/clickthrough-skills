"""Find candidate commentary-callout windows in a commentary mp4 (navy callout pixels).
Usage: python detect_cues.py <video.mp4> [step_sec=0.2]
Prints start/end (s) of each stretch where the navy callout is visible. Pause time t = start + ~0.7 (after fade-in);
end = last visible time. ALWAYS confirm by viewing frames (callout fully opaque at t, not mid-fade)."""
import sys, re, subprocess, numpy as np, imageio_ffmpeg
FF = imageio_ffmpeg.get_ffmpeg_exe(); src = sys.argv[1]; step = float(sys.argv[2]) if len(sys.argv) > 2 else 0.2
r = subprocess.run([FF, '-i', src], capture_output=True, text=True).stderr
m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', r); dur = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])
W, H = 480, 270
p = subprocess.Popen([FF, '-loglevel', 'error', '-i', src, '-vf', f'fps={1/step},scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
vals = []
while True:
    b = p.stdout.read(W * H * 3)
    if len(b) < W * H * 3: break
    a = np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(int)
    mk = (a[..., 0] >= 22) & (a[..., 0] <= 46) & (a[..., 1] >= 26) & (a[..., 1] <= 54) & (a[..., 2] >= 62) & (a[..., 2] <= 110)
    vals.append(mk.sum())
vals = np.array(vals); on = vals > max(300, vals.max() * 0.25)
i = 0; k = 1
while i < len(on):
    if on[i]:
        j = i
        while j + 1 < len(on) and on[j + 1]: j += 1
        print(f'cue {k}: start {i*step:.1f}s end {j*step:.1f}s -> t~{i*step+0.7:.1f}'); k += 1; i = j + 1
    else: i += 1
print('duration', round(dur, 1))

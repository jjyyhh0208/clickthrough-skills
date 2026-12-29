# Retrofit mode: add the guided UX to an existing click-through package

Use when a team already has a click-through made of screenshots (stills) and timelapse frames with its own player (file layout: `demo-NN.html` + `data/demoNN.js` + `assets/player.js`). Do not rebuild the UI; add the overlay.

Rules: never modify the original folder. Copy it to the Desktop (for example `<package>_guided`) and work there.

## What the overlay does
- Dims the screen, highlights the area to click (`hot`) or to read (`focus`), shows a pastel-gradient popup (Pretendard, no emojis) with a one-line customer message.
- Prompt steps: `parts` shows how the prompt is written, one popup page per part (role, purpose, output format ...), then the Send button.
- Timelapse steps: `notes` show boxed explanations of what Copilot is doing, frame by frame, while the video plays.

## Files
- `overlay/guide.js`, `overlay/guide.css` -> copy into the package's `assets/`.
- `tools/` -> authoring helpers (Python 3 with Pillow and fonttools/brotli, Node).
- `example/guide07.js` -> data format reference (includes `parts` and `notes`). Run `node tools/validate.js <root>` to lint all data files, and `node tools/viewcheck.js <root>` to find hot/focus/parts/notes rects that fall outside the step zoom (they render as a plain gray screen); widen that step zoom in `data/demoNN.js` of the copy.

## Wiring (once per package)
1. Copy `guide.js`, `guide.css`, and a font css built with `python tools/build_font.py <root>` (base64 Pretendard subset -> `assets/guide-font.css`) into `assets/`; include them plus each `data/guideNN.js` in every `demo-NN.html` before `player.js`.
2. Patch `player.js` (names may differ): `GU = CT.guideUI`; call `GU.get(demoId, step)` for the step guide; `GU.show(guide, step, ctx)` after rendering a step (ctx = `{ next, prev, ... }`); `GU.clear()` when overlays are cleared; `GU.relayout()` on resize. In the timelapse loop call `GU.tick(frameIdx)` after each drawn frame and `GU.tlEnd()` when it finishes or is skipped. User-driven next/prev (buttons, keys, stage click) must first try `GU.advance(1|-1)` and only move to the next step if it returns false (this pages through `parts`).
3. Hot steps: the original click handling must still be used for steps where `hot` is set.

## Per-demo data `data/guideNN.js`
```js
CT.guide['NN'] = { sXX: { title: '...', msg: 'one line for the customer', hot: [x,y,w,h] | focus: [x,y,w,h] | none,
  parts: [ { tag: '역할', text: '...', rect: [x,y,w,h] } ],          // prompt steps only
  notes: [ { f: 0, text: '...', rect: [x,y,w,h] } ] } };           // timelapse steps only
```
Rects are fractions of the FULL image (0..1).

### Authoring rules
- Message: one line, what the action is and what changes; Korean polite tone, no emojis or symbols, `<b>` is the only HTML.
- `parts`: only for steps where the prompt text is visible; 2 to 4 parts; each rect tightly covers the exact words of that part; only tag components that really exist in the text (역할, 목적, 대상, 범위, 방법, 답변 형식, 조건, 시점, 요청 내용). The step's own msg tells the learner to press Send (`hot` = Send button).
- `notes`: `f` is a frame index; first note at f=0 or close; at least 24 frames (3 s) apart; max about 7; one line of about 40 characters saying what Copilot is doing now, following the real sequence in the frames; rect covers the relevant area in THAT frame.

## Study vs pitch mode
`data/config.js`: `window.CT_CONFIG = {"guideMode":"study"|"pitch"}`. Study = dim + strong spotlight, parts at every prompt (learner alone). Pitch = no dim, calm ring/glow, no zoom, compact one-line caption, prompt parts only in the first demo. Click steps advance only by clicking the highlight (Prev + a "다음" fallback button); read-only steps have Prev/Next. The only differently labelled button is the timelapse one: "영상 건너뛰기" while the video plays, then "다음". Every other button reads "다음" (last step: "홈으로"). The popup sits right next to its target (proximity first); a fixed corner per demo is used only when already near the target, and a quiet-area spot with a leader line only when a touching spot would cover too much.
Build a pitch copy: copy the study folder to a new Desktop folder, then
1. `python tools/quiet.py <pitch_root>` -> `data/quietNN.js` (density grids).
2. `node tools/pitchdata.js <study_root> <pitch_root>` -> regenerates `guideNN.js` in pitch form (drops parts except demo 01, strips trailing imperative sentences only on read-only steps (click steps keep "...를 누르세요"), appends quiet data; set per-demo chrome zones inside the script after looking at a contact sheet). A change log goes to `%TEMP%\pitch_changes.txt`.
3. Set `guideMode` to `pitch`, rebuild the font, then `python tools/shoot.py http://localhost:PORT <outdir> [demos]` and check `stats.json` (`ovT`/`ovA` = overlap with target/protected rects, `ink` = content under the card) and montage (`tools/montage.py`) the flagged steps.

## Workflow
1. `python tools/frames.py ...` to export grid stills; `python tools/tlframes.py <root> <out> 8` for timelapse contact sheets (use `one` for a single frame with grid); `python tools/crop.py <root> <demo> <step> x y w h out.png [frame]` for native-resolution crops with a 0.02 grid to read small prompt text and measure rects.
2. Write `guideNN.js`; run `node --check`.
3. `python tools/check.py <root> <frames_dir> NN` draws hot/focus/parts/notes on the frames and prints warnings (bounds, spacing, long text); view the images.
4. Serve with `python -m http.server` and click through with Playwright; stop the server and delete screenshots afterwards.
5. Rebuild the font subset (`build_font.py`) after the copy is final.

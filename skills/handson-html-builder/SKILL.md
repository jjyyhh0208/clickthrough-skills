---
name: handson-html-builder
description: Build a click-through guided hands-on (spotlight highlight + popup + click/type steps) as ONE self-contained HTML file from a UI screenshot plus the message the learner should take away. Use when asked to make an interactive hands-on, guided simulation, or click-through demo, e.g. "show how to change the model" given a screenshot.
---

# Hands-on HTML Builder

## Required inputs (ask if missing)
1. **UI screenshot** that contains the screen(s) to teach. Without it, stop and ask.
2. **Learning goal**: what the learner should understand or do (e.g. "how to change the model", "how to share a chat").

3. **Mode** (ask once if not stated): `study` (self-paced learning) or `pitch` (a presenter shows it live to an audience). See "Modes" below.

Output: one offline `.html` (UI replica with mock data + guided popups).

## Modes (same content, different density)
| | `study` (default) | `pitch` |
|---|---|---|
| Audience | one learner following alone | a presenter speaking to a room |
| Background | dimmed, spotlight | no dim at all; the whole screen stays readable |
| Focus | bright ring + strong glow | calm ring (`#6F7BB8`) + soft glow; the ring glides to the next target |
| Zoom / focus move | allowed | none; the layout never shifts |
| Popup | full message, hint, skip | compact: title + one-line caption, step count, Prev / Next; a darker mid-tone pastel (lavender/rose) with a visible border so it stands out from light screens |
| Popup placement | next to the target | priority 1 is proximity: the popup touches the target (about 1em gap, never over it, little cover of content). A fixed corner per demo is used only when it is already near the target. Only when every touching spot would cover too much does it go to a quiet area farther away, connected by a leader line with a dot |
| Advancing | click the highlight, or buttons | same as study: on click steps only the highlight advances (Prev + a "다음" fallback button); read-only steps Prev/Next. Labels: every button is "다음" except the timelapse/watch one, which reads "영상 건너뛰기" while the video plays and becomes "다음" when it ends. Keys and remotes are extras only |
| Prompt anatomy (`promptParts`) | at every prompt step | once, in the first scenario only; later prompts just type and send |
| Timelapse notes | boxed explanations | kept, as calm one-line cards that avoid the popup |

Rules for both: a pitch is never keyboard-only, and interactivity is identical to study. On click steps the presenter must click the highlighted area; the "다음" button is only a fallback. Do not drop information that explains a key element; shorten it to one line. Never strip the action sentence on click steps ("GPT를 누르세요"): the caption must say what to click. Only read-only steps may drop a trailing imperative.

New build: `build.js --mode study|pitch` (or `"mode"` in steps.json; CLI wins). Mark regions with `data-hs-quiet` (popup may sit there, e.g. title bar or header) and `data-hs-keep` (never cover: main content, composer). Step keys `quiet` / `cover` override zones per step. Revealed elements (open menus) are protected automatically.
Retrofit: set `window.CT_CONFIG.guideMode = 'pitch'` in `data/config.js` (see `retrofit/README.md`). Keep study and pitch as separate Desktop folders (e.g. `<name>_guided`, `<name>_pitch`).

## Layout
- `engine/engine.css|js` – reusable tour engine and popup design. Do not edit per demo.
- `engine/fonts/PretendardVariable.woff2` – default popup font (Pretendard, OFL). `build.js` embeds a per-page subset automatically.
- `scripts/build.js` – inlines font + `ui.html` + `steps.json` + engine into one HTML.
- `examples/copilot-home/` – `ui.html` plus two step sets (`steps.json`: full tour, `steps-model-change.json`: goal-driven).

## Workflow
1. **Read the screenshot** and list the UI regions/controls. Then **derive the click path for the goal**: find, by yourself, the control(s) that accomplish it and order them (open -> choose -> confirm -> result). One action per step; skip regions unrelated to the goal.
2. **Replicate the UI → `ui.html`** (body fragment, inline `<style>`, no external deps):
   - Match layout/colors/spacing/icons (inline SVG). Screenshot at 150% DPI: divide px by 1.5.
   - **Mock all personal data** (name, avatar, email, tenant, customer names, history titles, IDs).
   - Add `data-hs="name"` to every element a step may highlight.
   - Views the goal needs but the screenshot lacks (dropdown, dialog, result screen): build a plausible version, hidden by default, shown with step `reveal` (class `hs-on`) or as `<section class="screen" data-screen="id">`. Tell the user which states were assumed; ask for another capture if accuracy matters.
   - Typed input: empty element `data-typeable data-placeholder="..."`; style `.has-text`.
   - **Light theme is the default.** Build the replica in light colors; if the screenshot is dark, still deliver light unless the user asks for dark. Support both by keeping one theme as the base CSS and overriding the other with `html:not([data-theme=dark])` (see the example). Use `style="stroke:var(--inv,...)"` for SVG parts that must flip.
3. **Write `steps.json`** (schema below). Intro modal first, summary modal last, `click`/`type` for the key actions, `info` for explanations. **Prompt typing -> add `promptParts`** (show how the prompt is composed), then a `click` step on Send. **Long AI work -> add a `watch` step with notes.**
4. **Build**: `node <skill>/scripts/build.js --ui ui.html --steps steps.json --out "<Desktop>\demo.html" [--theme light|dark] [--mode study|pitch]` (default `light`, `study`). For both audiences, build two files from the same steps. **Always save outputs to the user's Desktop** (resolve with `[Environment]::GetFolderPath('Desktop')`, which may be a synced Desktop folder).
   (Subsetting the font needs `pip install fonttools brotli`; otherwise the full font is embedded.)
5. **Verify** by serving over `python -m http.server` (Playwright blocks file://): screenshot each step; the popup must not hide its target, `click` holes must be clickable, Back must work.

## steps.json schema
```json
{ "title": "...", "lang": "ko", "steps": [
  { "id": "x", "screen": "home", "target": "[data-hs=nav]" | ["sel1","sel2"],
    "title": "...", "text": "HTML allowed, use <b>",
    "action": "info|click|type|watch", "typeText": "for type", "promptParts": [...], "notes": [...] (watch), "hint": "override hint",
    "reveal": "selector|[selectors]", "placement": "right|left|top|bottom",
    "padding": 6, "radius": 12, "nextLabel": "..." } ] }
```
- No `target` -> centered modal. `screen` persists to later steps until changed.
- `click`: only the highlighted area is clickable and clicking advances. `type`: click auto-types `typeText`, then advances. A skip button is always shown on interactive steps.
- `reveal` applies `hs-on` to matches for that step only (menus, selected-state changes).

### Prompt anatomy (`promptParts`, on a `type` step)
When the learner types a prompt, show HOW it was written. After the text is typed, each part becomes one popup page (earlier parts stay outlined and numbered, the current one is spotlit); then the flow continues to the next step, normally the click on Send.
```json
"promptParts": [
  { "tag": "역할", "match": "너는 영업 지원 담당자야.", "text": "Copilot이 어떤 입장에서 답할지 정해 줍니다." },
  { "tag": "답변 형식", "match": "날짜별 표로 정리해줘.", "text": "결과를 어떤 모양으로 받을지 정해 줍니다." } ]
```
- `match` must be an exact substring of `typeText` (or use `target` with a selector). Order parts as they appear in the text.
- Write a realistic sample prompt for the goal: role, purpose, scope/target, method, output format, condition. Tag only parts that really exist; 2 to 4 parts; `text` is one line (about 45 characters) saying what that part does for Copilot.
- Tag vocabulary: 역할, 목적, 대상, 범위, 방법, 답변 형식, 조건, 시점, 요청 내용.
- Follow with a `click` step on the Send button so the learner is guided to press it.

### Live progress notes (`action: "watch"`)
For long-running AI work (timelapse, agent runs, deep research) use a `watch` step. The screen is not dimmed; notes appear in sequence, each with a box on its target and a small "Copilot 진행 중 k/n" card.
```json
{ "id": "working", "screen": "chat", "action": "watch", "tipAt": "top-right", "title": "Copilot이 작업하는 중", "text": "...",
  "notes": [ { "at": 300, "target": "[data-hs=x]", "text": "요청을 읽고 필요한 일정을 찾습니다.", "reveal": "[data-hs=y]" } ],
  "duration": 11000, "doneText": "답변이 완성되었습니다.", "endReveal": "[data-hs=done]" }
```
- `at` is ms from step start; keep notes at least 3 s apart, 3 to 7 notes, one short line each (about 40 characters, "~합니다" style) describing what Copilot is doing right now in that order.
- `target` = the area relevant at that moment; `reveal` shows state changes for that moment (cumulative until the next step). `tipAt` keeps the step popup in a corner so it does not cover the notes.
- Study: "건너뛰기" is shown while it runs, "다음" after `duration`. Pitch: "영상 건너뛰기" while it runs, "다음" after.

## Retrofit mode (existing click-through packages with screenshots/timelapse frames)
For existing packages made of still images + timelapse frames with their own player, do not rebuild the UI: layer the same UX on top. See `retrofit/README.md` (overlay `guide.js`/`guide.css`, per-demo `guideNN.js` with `title/msg/hot/focus`, `parts` for prompt anatomy, frame-indexed `notes` for timelapses, authoring tools `frames.py`, `tlframes.py`, `crop.py`, `check.py`). Never modify the originals; work in a Desktop copy. Pitch variant: copy the study folder, set `guideMode: 'pitch'`, regenerate data with `retrofit/tools/pitchdata.js` + `quiet.py`, verify with `shoot.py`.

## Design and copy rules
- Popup design is fixed by the engine: pastel gradient (peach / pink / lavender; pitch uses a darker mid-tone of the same palette), dark text, dark primary button, Pretendard. Keep it unless the user asks otherwise.
- **No emojis** and no decorative symbols (circled numbers, arrows, check marks) in titles or text; the step counter is already shown.
- Short, plain Korean (or the user's language); one idea per step; title = the thing, text = why/how.
- Output is self-contained: no network, no real data, no real links. State in the intro that it is a mock learning UI.

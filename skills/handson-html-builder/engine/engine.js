/* Hands-on tour engine. Reads window.HANDSON = { title, steps: [...] }.
   step: { id, screen?, target?: selector|selector[], title, text, hint?, action?: "info"|"click"|"type",
           typeText?, placement?: "right|left|top|bottom", padding?, radius?, nextLabel?, prevLabel? }
   - target omitted => centered modal (intro / outro).
   - action "click": user must click the highlighted target to continue.
   - action "type": clicking the target auto-types typeText into its [data-typeable] element.
   - reveal: selector|selector[] -> adds class "hs-on" to matches for this step only (menus, state changes).
   - promptParts (on an action "type" step): [{ tag, text, match?: "fragment of typeText", target?: selector }].
       After the prompt is typed, each part is shown as one popup page: its words are spotlit and tagged (1 역할, 2 답변 형식 ...),
       earlier parts stay outlined. Then the flow continues to the next step (usually the click on Send).
   - action "watch" (long-running AI work): { duration?: ms, tipAt?: "bottom-right|bottom-left|top-right|top-left", doneText?, endReveal?,
       notes: [{ at: ms, text, target?: selector, reveal?: selector|selector[] }] }.
       The screen is NOT dimmed; each note draws a box on its target plus a small "Copilot 진행 중 k/n" card until the next note.

   MODE  (build.js --mode study|pitch, or "mode" in steps.json; build.js writes data-hs-mode="pitch" on <html>; no attribute = study)
   - study (default): dim overlay, 330px popup, click steps are clicked by the learner (skip button).
   - pitch (presenter in front of an audience): no dimming, calm ring + glow (CSS vars --hs-ring, --hs-glow), compact 250px popup with
     title + one line, default padding 10, no hint line, small "n / N" badge. Interactivity is identical to study: on click/type steps
     only the highlight advances in practice (the button is labelled 다음 like everywhere, but it is just a fallback); during a timelapse/watch the button reads 영상 건너뛰기 and turns into 다음 when the video ends. Read-only steps have 이전/다음.
     promptParts pages only at the first `type` step that has them, watch notes as compact one-line cards (all notes kept).
   - Popup placement in pitch mode, driven by optional markers in ui.html. Priority 1 is proximity: the popup sits right next to the target
     (touching, never over it, little overlap with keep areas). Only when that would cover too much does it go to a quiet zone further away,
     and then a leader line with a dot connects it to the target.
       data-hs-quiet  area the audience need not read (ribbon, toolbar, title bar, status bar): preferred for the far fallback.
       data-hs-keep   protected work area (editor, canvas, answer): the popup avoids covering it. Revealed elements (class hs-on, e.g. an open menu)
                      are protected automatically.
     When the popup is more than ~40px from its target a thin leader line with a dot on the target is drawn.
   - Step overrides (pitch): quiet: "selector"  -> use these elements as the quiet zones for this step instead of [data-hs-quiet];
                            cover: "selector"  -> the popup may cover these elements (extra quiet zone, not treated as keep). */
(function () {
  const cfg = window.HANDSON || {};
  const steps = cfg.steps || [];
  if (!steps.length) return;
  const PITCH = document.documentElement.getAttribute('data-hs-mode') === 'pitch';
  let idx = -1, typing = false, typeTimer = null, phase = -1, watchTimers = [], watchDone = false, lastTip = null, lastCard = null;

  const root = document.createElement('div');
  root.className = 'hs-root';
  root.innerHTML =
    '<div class="hs-block"></div><div class="hs-spot"></div>' + (PITCH ? '<svg class="hs-lead"></svg>' : '') + '<div class="hs-layer"></div>' +
    '<div class="hs-cursor"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M5 3l14 7-6 2-2 6z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg></div>' +
    '<div class="hs-tip" role="dialog"><div class="hs-tip-head"><span class="hs-badge"></span><button class="hs-close" title="종료">×</button></div>' +
    '<h3 class="hs-title"></h3><div class="hs-text"></div><div class="hs-hint"></div>' +
    '<div class="hs-foot"><div class="hs-dots"></div><div class="hs-btns"><button class="hs-prev">이전</button><button class="hs-next">다음</button></div></div></div>' +
    '<div class="hs-bar"><i></i></div>';
  document.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  const block = q('.hs-block'), spot = q('.hs-spot'), tip = q('.hs-tip'), cursor = q('.hs-cursor'), layer = q('.hs-layer');
  const dots = q('.hs-dots');
  steps.forEach(() => dots.appendChild(document.createElement('i')));

  const isVisible = (el) => el.getClientRects().length > 0;
  const interactive = (s) => s.action === 'click' || s.action === 'type';

  function targetRect(s) {
    const els = [].concat(s.target || []).flatMap((sel) => [...document.querySelectorAll(sel)]).filter(isVisible);
    if (!els.length) return null;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    els.forEach((el) => { const c = el.getBoundingClientRect(); l = Math.min(l, c.left); t = Math.min(t, c.top); r = Math.max(r, c.right); b = Math.max(b, c.bottom); });
    const p = s.padding ?? (PITCH ? 10 : 6);
    return { left: l - p, top: t - p, w: r - l + 2 * p, h: b - t + 2 * p, right: r + p, bottom: b + p };
  }

  function showScreen(i) {
    const owner = steps.slice(0, i + 1).reverse().find((x) => x.screen);
    if (!owner) return;
    document.querySelectorAll('[data-screen]').forEach((el) => el.classList.toggle('active', el.dataset.screen === owner.screen));
  }

  function typeable(s) {
    const host = s.target && document.querySelector([].concat(s.target)[0]);
    return host && host.querySelector('[data-typeable]');
  }

  function syncTyped(i) {
    steps.forEach((s, j) => {
      if (s.action !== 'type') return;
      const el = typeable(s);
      if (!el) return;
      el.textContent = j < i ? s.typeText : '';
      el.classList.toggle('has-text', j < i);
    });
  }

  function placeTip(rect, pref) {
    const tw = tip.offsetWidth, th = tip.offsetHeight, vw = innerWidth, vh = innerHeight, g = 16, m = 12;
    if (!rect) { tip.style.left = (vw - tw) / 2 + 'px'; tip.style.top = (vh - th) / 2 + 'px'; return; }
    const cx = rect.left + rect.w / 2 - tw / 2, cy = rect.top + rect.h / 2 - th / 2;
    const c = {
      right: [rect.right + g, cy], left: [rect.left - g - tw, cy],
      bottom: [cx, rect.bottom + g], top: [cx, rect.top - g - th],
    };
    const order = [pref, 'right', 'bottom', 'left', 'top'].filter(Boolean);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    for (const k of order) {
      const [x, y] = c[k];
      if (x >= m && y >= m && x + tw <= vw - m && y + th <= vh - m) { tip.style.left = x + 'px'; tip.style.top = y + 'px'; return; }
    }
    const [x, y] = c[order[0]];
    tip.style.left = clamp(x, m, vw - tw - m) + 'px';
    tip.style.top = clamp(y, m, vh - th - m) + 'px';
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mkRect = (l, t, r, b, p) => ({ left: l - p, top: t - p, w: r - l + 2 * p, h: b - t + 2 * p, right: r + p, bottom: b + p });
  const el = (cls, html, css) => { const d = document.createElement('div'); d.className = cls; if (html) d.innerHTML = html; if (css) Object.assign(d.style, css); layer.appendChild(d); return d; };
  const clearLayer = () => { layer.innerHTML = ''; };
  const rectOf = (sel, p) => targetRect({ target: sel, padding: p ?? 4 });

  // Bounding rect of a text fragment inside an element that holds one text node (typed prompt).
  function fragRect(host, frag) {
    const node = host && host.firstChild, i = node ? host.textContent.indexOf(frag) : -1;
    if (!node || node.nodeType !== 3 || i < 0) return null;
    const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + frag.length);
    const rs = [...r.getClientRects()];
    if (!rs.length) return null;
    return mkRect(Math.min(...rs.map((x) => x.left)), Math.min(...rs.map((x) => x.top)), Math.max(...rs.map((x) => x.right)), Math.max(...rs.map((x) => x.bottom)), 5);
  }

  const overlap = (a, b) => a && b && a.left < b.left + b.w && a.left + a.w > b.left && a.top < b.top + b.h && a.top + a.h > b.top;

  // Place an absolutely positioned layer element beside a rect, avoiding another rect (the step popup).
  function placeBeside(node, rect, avoid) {
    const w = node.offsetWidth, h = node.offsetHeight, g = 14, m = 10, vw = innerWidth, vh = innerHeight;
    const cands = [[rect.right + g, rect.top], [rect.left, rect.bottom + g], [rect.left - g - w, rect.top], [rect.left, rect.top - g - h],
      [rect.left + 10, rect.top + 10], [rect.right - w - 10, rect.bottom - h - 10]];
    for (const [x, y] of cands) {
      const b = { left: x, top: y, w, h };
      if (x >= m && y >= m && x + w <= vw - m && y + h <= vh - m && !overlap(b, avoid)) { node.style.left = x + 'px'; node.style.top = y + 'px'; return; }
    }
    node.style.left = clamp(cands[0][0], m, vw - w - m) + 'px';
    node.style.top = clamp(cands[0][1], m, vh - h - m) + 'px';
  }

  const tipBox = () => ({ left: tip.offsetLeft, top: tip.offsetTop, w: tip.offsetWidth, h: tip.offsetHeight });

  function placeTipAt(where) {
    const tw = tip.offsetWidth, th = tip.offsetHeight, m = 16, w = where || 'bottom-right';
    tip.style.left = (w.includes('left') ? m : innerWidth - tw - m) + 'px';
    tip.style.top = (w.includes('top') ? m + 10 : innerHeight - th - m) + 'px';
  }

  /* ---- pitch mode: quiet-zone aware placement + leader line ---- */
  const lead = PITCH ? q('.hs-lead') : null;
  const domRect = (e) => { const c = e.getBoundingClientRect(); return { left: c.left, top: c.top, w: c.width, h: c.height, right: c.right, bottom: c.bottom }; };
  const visRects = (sel) => [...document.querySelectorAll(sel)].filter((e) => isVisible(e) && !root.contains(e)).map(domRect).filter((r) => r.w > 0 && r.h > 0);
  const area = (a, b) => { const w = Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left), h = Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top); return w > 0 && h > 0 ? w * h : 0; };
  const sumArea = (b, list) => list.reduce((a, r) => a + area(b, r), 0);

  // o: { step, rect (padded target or null), pref, keep: extra rects, avoid: hard-avoid box, prev, anchor: tipAt corner when there is no target }
  function pitchPlace(node, o) {
    const w = node.offsetWidth, h = node.offsetHeight, vw = innerWidth, vh = innerHeight, m = 10, g = 14, A = w * h, diag = Math.hypot(vw, vh);
    const s = o.step || {}, T = o.rect || null, prev = o.prev || null;
    const covers = s.cover ? [...document.querySelectorAll(s.cover)].filter(isVisible) : [];
    const zones = (s.quiet ? visRects(s.quiet) : visRects('[data-hs-quiet]')).concat(covers.map(domRect));
    const keeps = [...document.querySelectorAll('[data-hs-keep],.hs-on')]
      .filter((e) => isVisible(e) && !root.contains(e) && !covers.some((c) => c === e || c.contains(e))).map(domRect).concat(o.keep || []);
    const boxes = [...layer.children].map(domRect);
    const ax = (o.anchor || 'bottom-right').includes('left') ? m : vw - w - m, ay = (o.anchor || 'bottom-right').includes('top') ? m : vh - h - m;
    const cl = (x, y) => [clamp(x, m, Math.max(m, vw - w - m)), clamp(y, 6, Math.max(6, vh - h - 6))];
    const score = (x, y) => {
      const b = { left: x, top: y, w, h };
      const ft = T ? area(b, T) / A : 0, fk = sumArea(b, keeps) / A, fl = sumArea(b, boxes) / A, ha = o.avoid ? area(b, o.avoid) / A : 0;
      const cov = Math.min(1, sumArea(b, zones) / A);
      const d = (T ? Math.hypot(x + w / 2 - (T.left + T.w / 2), y + h / 2 - (T.top + T.h / 2)) : Math.hypot(x - ax, y - ay)) / diag;
      const p = prev ? Math.hypot(x - prev.left, y - prev.top) / diag : 0;
      return { x, y, ft, fk, fl, ha, cov, s: 10 * ft + 4 * fk + 8 * fl + 10 * ha + 0.8 * d + 0.5 * p };
    };
    const min = (list) => list.reduce((a, c) => (!a || c.s < a.s ? c : a), null);

    // (a)+(b) candidates fully (or almost fully) inside a quiet zone
    const qc = [];
    zones.forEach((z) => {
      const x0 = Math.max(m, z.left + 8), x1 = Math.min(vw - w - m, z.right - w - 8), xs = [];
      if (x1 < x0) xs.push(z.left + (z.w - w) / 2);
      else {
        for (let x = x0; x < x1; x += 40) xs.push(x);
        xs.push(x1);
        if (T) xs.push(clamp(T.left + T.w / 2 - w / 2, x0, x1));
        if (prev) xs.push(clamp(prev.left, x0, x1));
      }
      [z.top + 4, z.bottom - h - 6, z.top + (z.h - h) / 2].forEach((y) => xs.forEach((x) => { const [cx, cy] = cl(x, y); const c = score(cx, cy); c.s += 3 * (1 - c.cov); qc.push(c); }));
    });
    const ok = qc.filter((c) => c.ft === 0 && c.fk + c.fl <= 0.12 && c.cov >= 0.45 && c.ha < 0.02);
    const gapOf = (c) => (T ? Math.hypot(Math.max(0, T.left - (c.x + w), c.x - T.right), Math.max(0, T.top - (c.y + h), c.y - T.bottom)) : 0);

    // beside the target (or in a corner), least overlap with keep areas
    const fc = [], pref = o.pref || s.placement;
    if (T) {
      const cx = T.left + T.w / 2 - w / 2, cy = T.top + T.h / 2 - h / 2;
      const sides = {
        right: [[T.right + g, cy], [T.right + g, T.top], [T.right + g, T.bottom - h]], left: [[T.left - g - w, cy], [T.left - g - w, T.top], [T.left - g - w, T.bottom - h]],
        bottom: [[cx, T.bottom + g], [T.left, T.bottom + g], [T.right - w, T.bottom + g]], top: [[cx, T.top - g - h], [T.left, T.top - g - h], [T.right - w, T.top - g - h]],
      };
      [pref, 'right', 'bottom', 'left', 'top'].filter(Boolean).forEach((k, i) => (sides[k] || []).forEach(([x, y], j) => {
        const c = score(...cl(x, y)); c.s += i * 0.03 + j * 0.01 - (k === pref ? 0.3 : 0); fc.push(c);
      }));
    }

    // priority 1: right next to the target (touching, never over it, little keep overlap); quiet zones count only when they are near too
    let pick = null;
    if (T) {
      const near = fc.filter((c) => c.ft === 0 && c.fk + c.fl <= 0.12 && c.ha < 0.02).concat(ok.filter((c) => gapOf(c) <= g * 3));
      pick = min(near);
    }
    // priority 2: a quiet zone further away (a leader line connects it to the target)
    if (!pick) pick = min(ok);

    // priority 3: best of the rest (beside the target or a corner)
    if (!pick) {
      [[ax, ay], [m, ay], [ax, m + 10], [m, m + 10]].forEach(([x, y], i) => { const c = score(...cl(x, y)); c.s += i * 0.03 + (T ? 0.5 : 0); fc.push(c); });
      pick = min(fc.filter((c) => c.ha < 0.02)) || min(fc);
    }
    node.style.left = pick.x + 'px';
    node.style.top = pick.y + 'px';
    return { left: pick.x, top: pick.y, w, h, right: pick.x + w, bottom: pick.y + h };
  }

  // Thin leader lines from a popup/card to its target when they are not adjacent.
  function setLeads(items) {
    lead.classList.remove('on');
    let h = '';
    items.forEach(({ from, to }) => {
      if (!from || !to) return;
      const gx = Math.max(0, from.left - to.right, to.left - from.right), gy = Math.max(0, from.top - to.bottom, to.top - from.bottom);
      if (Math.hypot(gx, gy) <= 40) return;
      const fx = clamp(to.left + to.w / 2, from.left, from.right), fy = clamp(to.top + to.h / 2, from.top, from.bottom);
      const tx = clamp(fx, to.left, to.right), ty = clamp(fy, to.top, to.bottom);
      h += `<line x1="${fx}" y1="${fy}" x2="${tx}" y2="${ty}"/><circle cx="${tx}" cy="${ty}" r="4"/>`;
    });
    lead.innerHTML = h;
    if (h) { void lead.getBoundingClientRect(); lead.classList.add('on'); }
  }

  function placePitchTip(rect, s, extra) {
    lastTip = pitchPlace(tip, { step: s, rect, pref: s.placement, keep: extra, prev: lastTip, anchor: s.tipAt });
    setLeads(rect ? [{ from: lastTip, to: rect }] : []);
  }

  /* ---- prompt anatomy: one popup page per part of the typed prompt ---- */
  function partRects(s) {
    const host = typeable(s);
    return s.promptParts.map((p) => (p.target ? rectOf(p.target, 6) : fragRect(host, p.match || '')));
  }

  function renderPart() {
    const s = steps[idx], ps = s.promptParts, p = ps[phase], rects = partRects(s);
    clearLayer();
    cursor.classList.remove('on');
    block.style.clipPath = 'none';
    tip.classList.remove('hs-modal');
    rects.forEach((r, k) => {
      if (!r || k > phase) return;
      if (k < phase) el('hs-part', '', { left: r.left + 'px', top: r.top + 'px', width: r.w + 'px', height: r.h + 'px' });
      const tag = el('hs-ptag' + (k < phase ? ' dim' : ''), `<i>${k + 1}</i>${ps[k].tag}`);
      tag.style.left = r.left + 'px';
      tag.style.top = (r.top - tag.offsetHeight - 6 < 4 ? r.bottom + 6 : r.top - tag.offsetHeight - 6) + 'px';
    });
    const cur = rects[phase];
    if (cur) {
      Object.assign(spot.style, { left: cur.left + 'px', top: cur.top + 'px', width: cur.w + 'px', height: cur.h + 'px', borderRadius: '10px', outlineColor: PITCH ? '' : '#e8b9ff' });
    }
    if (PITCH) spot.classList.toggle('hs-off', !cur);
    spot.classList.remove('hs-pulse', 'hs-live');
    q('.hs-badge').textContent = `프롬프트 구성 ${phase + 1} / ${ps.length}`;
    q('.hs-title').textContent = p.tag;
    q('.hs-text').innerHTML = p.text;
    q('.hs-hint').textContent = '';
    const prev = q('.hs-prev'), next = q('.hs-next');
    prev.hidden = false; prev.textContent = '이전';
    next.textContent = '다음'; next.classList.remove('hs-skip');
    if (PITCH) placePitchTip(cur, s, [targetRect(s)].filter(Boolean));
    else placeTip(cur || { left: innerWidth / 2, top: innerHeight / 2, w: 0, h: 0, right: innerWidth / 2, bottom: innerHeight / 2 }, 'bottom');
  }

  function startParts() { phase = 0; renderPart(); }
  function leaveParts() { phase = -1; clearLayer(); }

  /* ---- timed notes for long-running work ---- */
  function stopWatch() { watchTimers.forEach(clearTimeout); watchTimers = []; watchDone = false; lastCard = null; }

  function showNote(s, k) {
    if (steps[idx] !== s) return;
    const n = s.notes[k];
    clearLayer();
    [].concat(n.reveal || []).forEach((sel) => document.querySelectorAll(sel).forEach((e) => e.classList.add('hs-on')));
    const r = n.target ? rectOf(n.target, PITCH ? 8 : 6) : null;
    if (r) el('hs-nbox', '', { left: r.left + 'px', top: r.top + 'px', width: r.w + 'px', height: r.h + 'px' });
    if (PITCH) {
      const card = el('hs-note', `<i></i><b>${k + 1} / ${s.notes.length}</b><span class="hs-ntext"></span>`);
      card.querySelector('.hs-ntext').textContent = n.text;
      lastCard = pitchPlace(card, { step: s, rect: r, avoid: lastTip, prev: lastCard, anchor: 'top-left' });
      setLeads(r ? [{ from: lastCard, to: r }] : []);
      return;
    }
    const card = el('hs-note', `<div class="hs-nhead"><i></i>Copilot 진행 중<b>${k + 1} / ${s.notes.length}</b></div><div class="hs-ntext"></div>`);
    card.querySelector('.hs-ntext').textContent = n.text;
    placeBeside(card, r || { left: innerWidth / 2 - 10, top: innerHeight / 2 - 10, w: 20, h: 20, right: innerWidth / 2 + 10, bottom: innerHeight / 2 + 10 }, tipBox());
  }

  function endWatch(s) {
    if (steps[idx] !== s) return;
    watchDone = true;
    [].concat(s.endReveal || []).forEach((sel) => document.querySelectorAll(sel).forEach((e) => e.classList.add('hs-on')));
    const next = q('.hs-next');
    next.textContent = idx === steps.length - 1 ? '처음부터 다시' : (PITCH ? (s.nextLabel || '다음') : '다음');
    next.classList.remove('hs-skip');
    if (PITCH) return;
    clearLayer();
    q('.hs-hint').textContent = s.doneText || '진행이 끝났습니다. 다음으로 넘어가세요.';
    placeTipAt(s.tipAt);
  }

  function startWatch(s) {
    stopWatch();
    const ns = s.notes || [];
    ns.forEach((n, k) => watchTimers.push(setTimeout(() => showNote(s, k), n.at || 0)));
    const last = ns.length ? ns[ns.length - 1].at || 0 : 0;
    watchTimers.push(setTimeout(() => endWatch(s), s.duration || last + 4000));
  }

  // After a step's own action is finished: show prompt parts if any, otherwise go on.
  function afterAction(s) {
    // pitch: the prompt anatomy is explained only the first time it appears in the deck
    const firstParts = PITCH ? steps.findIndex((x) => x.action === 'type' && x.promptParts && x.promptParts.length) : idx;
    if (s.promptParts && s.promptParts.length && typeable(s) && idx === firstParts) startParts(); else next();
  }

  function render(s) {
    const watching = s.action === 'watch';
    const rect = watching ? null : targetRect(s);
    const modal = !rect && !watching;
    tip.classList.toggle('hs-modal', modal);
    spot.classList.remove('hs-live');
    if (PITCH) { setLeads([]); spot.classList.toggle('hs-off', watching || modal); }

    if (watching) {
      spot.classList.add('hs-live');
      Object.assign(spot.style, { left: '50%', top: '50%', width: '0px', height: '0px', outlineColor: 'transparent' });
      spot.classList.remove('hs-pulse');
      block.style.clipPath = 'none';
      cursor.classList.remove('on');
    } else if (modal) {
      Object.assign(spot.style, { left: '50%', top: '50%', width: '0px', height: '0px', outlineColor: 'transparent' });
      spot.classList.remove('hs-pulse');
      block.style.clipPath = 'none';
      cursor.classList.remove('on');
    } else {
      Object.assign(spot.style, {
        left: rect.left + 'px', top: rect.top + 'px', width: rect.w + 'px', height: rect.h + 'px',
        borderRadius: (s.radius ?? 12) + 'px', outlineColor: PITCH ? '' : '#7aa7ff',
      });
      spot.classList.toggle('hs-pulse', interactive(s));
      block.style.clipPath = interactive(s)
        ? `path(evenodd,"M0 0H${innerWidth}V${innerHeight}H0Z M${rect.left} ${rect.top}h${rect.w}v${rect.h}h${-rect.w}Z")`
        : 'none';
      cursor.classList.toggle('on', interactive(s));
      cursor.style.left = Math.min(rect.right - 24, rect.left + rect.w / 2 + 10) + 'px';
      cursor.style.top = Math.min(rect.bottom - 14, rect.top + rect.h / 2 + 4) + 'px';
    }

    q('.hs-badge').textContent = s.badge || (modal ? (idx === 0 ? 'HANDS-ON' : '완료') : `${idx + 1} / ${steps.length}`);
    q('.hs-title').textContent = s.title || '';
    q('.hs-text').innerHTML = s.text || '';
    q('.hs-hint').textContent = PITCH ? '' : (s.hint || (s.action === 'click' ? '하이라이트된 영역을 직접 클릭해 보세요.' : s.action === 'type' ? '입력창을 클릭하면 예시가 자동 입력됩니다.' : ''));
    const prev = q('.hs-prev'), next = q('.hs-next');
    prev.hidden = idx === 0;
    prev.textContent = s.prevLabel || '이전';
    const lastLabel = s.nextLabel || (idx === steps.length - 1 ? '처음부터 다시' : idx === 0 ? '시작하기' : '다음');
    next.textContent = PITCH ? (watching ? '영상 건너뛰기' : lastLabel) : (interactive(s) || watching ? '건너뛰기' : lastLabel);
    next.classList.toggle('hs-skip', !PITCH && (interactive(s) || watching));
    [...dots.children].forEach((d, i) => { d.className = i === idx ? 'on' : i < idx ? 'done' : ''; });
    q('.hs-bar i').style.width = (steps.length > 1 ? (idx / (steps.length - 1)) * 100 : 100) + '%';
    if (watching) {
      if (PITCH) placePitchTip(null, s, (s.notes || []).map((n) => n.target && rectOf(n.target, 8)).filter(Boolean));
      else placeTipAt(s.tipAt);
      startWatch(s);
    } else if (PITCH && rect) placePitchTip(rect, s);
    else placeTip(rect, s.placement);
  }

  function cancelTyping() { clearInterval(typeTimer); typing = false; }

  function applyReveal(s) {
    document.querySelectorAll('.hs-on').forEach((el) => el.classList.remove('hs-on'));
    [].concat(s.reveal || []).forEach((sel) => document.querySelectorAll(sel).forEach((el) => el.classList.add('hs-on')));
  }

  function go(i) {
    if (i < 0 || i >= steps.length) return;
    cancelTyping();
    stopWatch();
    leaveParts();
    idx = i;
    showScreen(i);
    applyReveal(steps[i]);
    syncTyped(i);
    render(steps[i]);
  }

  function typeInto(s, done) {
    const el = typeable(s);
    if (!el) return done && done();
    typing = true; el.textContent = ''; let k = 0;
    typeTimer = setInterval(() => {
      el.textContent = s.typeText.slice(0, ++k);
      el.classList.add('has-text');
      if (k >= s.typeText.length) { cancelTyping(); done && done(); }
    }, 45);
  }

  const next = () => (idx >= steps.length - 1 ? go(0) : go(idx + 1));
  const prev = () => go(idx - 1);

  // Inner pages (prompt parts) first, then the neighbouring step.
  function uNext() {
    const s = steps[idx];
    if (phase >= 0) { if (phase < s.promptParts.length - 1) { phase++; renderPart(); } else { leaveParts(); next(); } return; }
    if (s.action === 'type') { cancelTyping(); const t = typeable(s); if (t) { t.textContent = s.typeText; t.classList.add('has-text'); } afterAction(s); return; }
    next();
  }
  function uPrev() {
    const s = steps[idx];
    if (phase > 0) { phase--; renderPart(); return; }
    if (phase === 0) { leaveParts(); render(s); return; }
    prev();
  }

  q('.hs-next').addEventListener('click', (e) => { if (PITCH) e.currentTarget.blur(); uNext(); });
  q('.hs-prev').addEventListener('click', (e) => { if (PITCH) e.currentTarget.blur(); uPrev(); });
  q('.hs-close').addEventListener('click', () => { root.style.display = 'none'; });

  document.addEventListener('click', (e) => {
    const s = steps[idx];
    if (!s || phase >= 0 || !interactive(s) || typing || root.contains(e.target)) return;
    const hit = [].concat(s.target).some((sel) => e.target.closest(sel));
    if (!hit) return;
    e.preventDefault();
    if (s.action === 'click') next();
    else typeInto(s, () => setTimeout(() => afterAction(s), 650));
  }, true);

  document.addEventListener('keydown', (e) => {
    const s = steps[idx];
    if (!s) return;
    if (PITCH) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); uNext(); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); uPrev(); }
      return;
    }
    if (interactive(s) && phase < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'Enter') uNext();
    if (e.key === 'ArrowLeft') uPrev();
  });
  addEventListener('resize', () => { if (idx < 0) return; if (phase >= 0) renderPart(); else { render(steps[idx]); } });

  go(0);
})();

/* Guided overlay for the clickthrough player: dim + spotlight on the target, click-only hole, and a popup with
   title + one-line customer message. Data lives in data/guideNN.js as CT.guide[demoId][stepId]:
     { title, msg,
       hot:[x,y,w,h]   -> learner must click this area to advance
       focus:[x,y,w,h] -> highlighted but read-only, advance with the popup button
       place:'r|l|t|b' (optional preferred side)
       parts:[{rect:[x,y,w,h], tag:'role', text:'one line'}, ...]
             -> prompt anatomy. Shown first, one part per popup page (earlier parts stay outlined with a numbered tag),
                then the step's own title/msg/hot|focus (e.g. "click Send") as the last page.
       partsLabel:'text' (optional kicker, default: prompt composition)
       notes:[{f:frameIndex, rect:[x,y,w,h], text:'what Copilot is doing now'}, ...]
             -> timelapse steps only. While the timelapse plays, a boxed callout appears from frame `f` until the next
                note's frame. 
       Pitch mode extras: also:[[x,y,w,h],...] extra thin rings, wide:true wider caption, chrome:[[x,y,w,h]]|false zones
       where the card may sit (ribbon/header); CT.quiet / CT.quietChrome (from tools/quiet.py + pitchdata.js) drive placement. }
   Rects are normalized to the full screen image (same convention as `zoom`). Steps without guide data fall back to the
   original caption + hotspot behavior. */
(function () {
  'use strict';
  var CT = window.CT = window.CT || {};
  CT.guide = CT.guide || {};
  var tip = null, cur = null;
  /* mode: CT_CONFIG.guideMode = 'study' (default, learner alone) | 'pitch' (presenter on stage: no dim, calm ring + glow,
     compact caption, quiet-zone placement with a leader line, Prev/Next always visible). */
  var PITCH = ((window.CT_CONFIG || {}).guideMode === 'pitch');
  var lastSpot = null, lastTip = null, lead = null;
  if (PITCH) { document.documentElement.classList.add('gd-pitch'); }
  var GX = 48, GY = 27, CHROME_W = 0.12, NEAR_INK = 4.5;

  var L = {
    kicker: '\ud504\ub86c\ud504\ud2b8 \uad6c\uc131', prev: '\uc774\uc804', next: '\ub2e4\uc74c', skip: '\uac74\ub108\ub6f0\uae30', skipVideo: '\uc601\uc0c1 \uac74\ub108\ub6f0\uae30',
    home: '\ud648\uc73c\ub85c', hint: '\ud558\uc774\ub77c\uc774\ud2b8\ub41c \uc601\uc5ed\uc744 \ud074\ub9ad\ud558\uc138\uc694',
    live: 'Copilot \uc9c4\ud589 \uc911', nextStep: '\ub2e4\uc74c \ub2e8\uacc4'
  };

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (html != null) { e.innerHTML = html; }
    return e;
  }
  function rm(e) { if (e && e.parentNode) { e.parentNode.removeChild(e); } }
  function removeTip() { rm(tip); tip = null; dropLead('tip'); }
  function dropLead(k) { if (cur && cur.leads && cur.leads[k]) { rm(cur.leads[k]); cur.leads[k] = null; } }
  function removeAnnots() {
    if (!cur) { return; }
    (cur.annots || []).forEach(function (a) { rm(a.el); });
    cur.annots = [];
  }
  function removeLayer() { if (cur) { rm(cur.layer); cur.layer = null; } }
  function removeNote() { if (cur && cur.note) { rm(cur.note.box); rm(cur.note.card); cur.note = null; dropLead('note'); } }

  function toStage(r, v) {
    return { x: r[0] * v.SW * v.s + v.tx, y: r[1] * v.SH * v.s + v.ty, w: r[2] * v.SW * v.s, h: r[3] * v.SH * v.s };
  }
  function overlap(a, b, pad) {
    var ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w + pad) - Math.max(a.x, b.x - pad));
    var oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h + pad) - Math.max(a.y, b.y - pad));
    return ox * oy;
  }

  /* Put a card next to a target rect on the preferred side, falling back to the side with the least overlap. */
  function putBeside(card, rect, pref, avoid, v, fs) {
    card.style.left = '0px'; card.style.top = '0px';
    var tw = card.offsetWidth, th = card.offsetHeight, SW = v.SW, SH = v.SH, m = fs * 0.8, x, y;
    if (!rect) {
      x = (SW - tw) / 2;
      y = pref === 't' ? SH * 0.1 : SH - th - SH * 0.05;
    } else {
      var gap = Math.max(14, fs * 0.9);
      var order = ['r', 'l', 'b', 't'];
      if (pref && order.indexOf(pref) > 0) { order.splice(order.indexOf(pref), 1); order.unshift(pref); }
      var best = null, bestOv = Infinity;
      for (var i = 0; i < order.length; i++) {
        var px, py, side = order[i];
        if (side === 'r') { px = rect.x + rect.w + gap; py = rect.y + rect.h / 2 - th / 2; }
        else if (side === 'l') { px = rect.x - gap - tw; py = rect.y + rect.h / 2 - th / 2; }
        else if (side === 'b') { px = rect.x + rect.w / 2 - tw / 2; py = rect.y + rect.h + gap; }
        else { px = rect.x + rect.w / 2 - tw / 2; py = rect.y - gap - th; }
        px = Math.min(SW - tw - m, Math.max(m, px));
        py = Math.min(SH - th - m, Math.max(m, py));
        var box = { x: px, y: py, w: tw, h: th };
        var ov = overlap(box, rect, 6);
        for (var k = 0; k < avoid.length; k++) { ov += overlap(box, avoid[k], 0) * 2; }
        if (ov < bestOv) { bestOv = ov; best = [px, py]; }
        if (ov === 0) { break; }
      }
      x = best[0]; y = best[1];
    }
    card.style.left = Math.round(x) + 'px';
    card.style.top = Math.round(y) + 'px';
    return { x: x, y: y, w: tw, h: th };
  }

  /* ---- pitch placement: put the card where the screen has the least ink (precomputed density grid in CT.quiet),
     treating chrome zones (ribbon, title bar) as cheap, and keep it away from the target and protected boxes. */
  function gridOf(c) {
    if (c.grid !== undefined) { return c.grid; }
    var demo = window.CT_DEMO, d = (CT.quiet || {})[demo], str = d && d[c.s.id], n = GX * GY;
    var zones = c.g.chrome === false ? [] : (c.g.chrome || (CT.quietChrome || {})[demo] || []);
    var raw = new Float32Array(n), w = new Float32Array(n), ch = new Uint8Array(n), i, x, y;
    for (y = 0; y < GY; y++) {
      for (x = 0; x < GX; x++) {
        i = y * GX + x;
        raw[i] = str ? (str.charCodeAt(i) - 48) : 0;
        var cx = (x + .5) / GX, cy = (y + .5) / GY;
        for (var z = 0; z < zones.length; z++) {
          var r = zones[z];
          if (cx >= r[0] && cx <= r[0] + r[2] && cy >= r[1] && cy <= r[1] + r[3]) { ch[i] = 1; break; }
        }
        w[i] = ch[i] ? raw[i] * CHROME_W : raw[i];
      }
    }
    function integral(a) {
      var I = new Float32Array((GX + 1) * (GY + 1));
      for (var yy = 0; yy < GY; yy++) {
        for (var xx = 0; xx < GX; xx++) {
          I[(yy + 1) * (GX + 1) + xx + 1] = a[yy * GX + xx] + I[yy * (GX + 1) + xx + 1] + I[(yy + 1) * (GX + 1) + xx] - I[yy * (GX + 1) + xx];
        }
      }
      return I;
    }
    var rawOut = new Float32Array(n);
    for (i = 0; i < n; i++) { rawOut[i] = ch[i] ? 0 : raw[i]; }
    c.grid = { Iw: integral(w), Ir: integral(rawOut), Ic: integral(Float32Array.from(ch)) };
    return c.grid;
  }
  function isum(I, c0, r0, c1, r1) {
    var s = GX + 1;
    return I[r1 * s + c1] - I[r0 * s + c1] - I[r1 * s + c0] + I[r0 * s + c0];
  }
  function clampPt(p, b) { return { x: Math.min(b.x + b.w, Math.max(b.x, p.x)), y: Math.min(b.y + b.h, Math.max(b.y, p.y)) }; }

  function putQuiet(card, tgt, avoid, v, fs, key) {
    card.style.left = '0px'; card.style.top = '0px';
    var tw = card.offsetWidth, th = card.offsetHeight, SW = v.SW, SH = v.SH, m = fs * 0.8;
    var G = gridOf(cur), cw = SW / GX, chh = SH / GY, area = tw * th, cells = area / (cw * chh);
    var pad = fs * 0.7, tp = tgt ? { x: tgt.x - pad, y: tgt.y - pad, w: tgt.w + 2 * pad, h: tgt.h + 2 * pad } : null;
    var mem = lastTip && lastTip[key], step = Math.max(6, Math.round(SW / 120)), best = null, bestCost = Infinity;
    for (var y = m; y <= SH - th - m + 0.5; y += step) {
      for (var x = m; x <= SW - tw - m + 0.5; x += step) {
        var c0 = Math.max(0, Math.floor(x / cw)), c1 = Math.min(GX, Math.ceil((x + tw) / cw));
        var r0 = Math.max(0, Math.floor(y / chh)), r1 = Math.min(GY, Math.ceil((y + th) / chh));
        var nc = Math.max(1, (c1 - c0) * (r1 - r0));
        var cost = isum(G.Iw, c0, r0, c1, r1) / nc * cells;
        var box = { x: x, y: y, w: tw, h: th };
        if (tp) {
          cost += overlap(box, tp, 0) / area * 1500;
          cost += Math.hypot(x + tw / 2 - (tgt.x + tgt.w / 2), y + th / 2 - (tgt.y + tgt.h / 2)) / SW * 120;
        }
        for (var k = 0; k < avoid.length; k++) { cost += overlap(box, avoid[k], 0) / area * 800; }
        if (mem) { cost += Math.hypot(x - mem.x, y - mem.y) / SW * 25; }
        if (cost < bestCost) { bestCost = cost; best = box; }
      }
    }
    if (!best) { return putBeside(card, tgt, null, avoid, v, fs); }
    card.style.left = Math.round(best.x) + 'px';
    card.style.top = Math.round(best.y) + 'px';
    var bx = best.x, by = best.y, bc0 = Math.max(0, Math.floor(bx / cw)), bc1 = Math.min(GX, Math.ceil((bx + tw) / cw));
    var br0 = Math.max(0, Math.floor(by / chh)), br1 = Math.min(GY, Math.ceil((by + th) / chh));
    var bn = Math.max(1, (bc1 - bc0) * (br1 - br0)), chromeN = isum(G.Ic, bc0, br0, bc1, br1);
    best.stat = {
      ink: isum(G.Ir, bc0, br0, bc1, br1) / Math.max(1, bn - chromeN), chrome: chromeN / bn,
      ovT: tp ? overlap(best, tp, 0) / area : 0,
      ovA: avoid.reduce(function (a, r) { return a + overlap(best, r, 0) / area; }, 0)
    };
    lastTip = lastTip || {}; lastTip[key] = { x: best.x, y: best.y };
    return best;
  }

  /* ---- pitch stability: the card lives in one corner per demo (the cheapest over all of its steps) and only moves
     to another corner when that corner would cover the target or a protected box. ---- */
  var homeCache = {};
  function cornerBoxes(tw, th, v, fs) {
    var m = fs * 0.8, SW = v.SW, SH = v.SH, ty = m, chip = document.querySelector('.ct-draft');
    if (chip && chip.offsetWidth) {
      var sb = cur.ctx.stage.getBoundingClientRect(), cb = chip.getBoundingClientRect();
      ty = Math.max(m, cb.bottom - sb.top + fs * 0.4);
    }
    return [{ x: m, y: ty, w: tw, h: th }, { x: SW - tw - m, y: ty, w: tw, h: th },
            { x: m, y: SH - th - m, w: tw, h: th }, { x: SW - tw - m, y: SH - th - m, w: tw, h: th }];
  }
  function inkOf(raw, zones, box, v) {
    var cw = v.SW / GX, chh = v.SH / GY, s = 0, n = 0;
    for (var y = Math.max(0, Math.floor(box.y / chh)); y < Math.min(GY, Math.ceil((box.y + box.h) / chh)); y++) {
      for (var x = Math.max(0, Math.floor(box.x / cw)); x < Math.min(GX, Math.ceil((box.x + box.w) / cw)); x++) {
        var cx = (x + .5) / GX, cy = (y + .5) / GY, inCh = false;
        for (var z = 0; z < zones.length; z++) { var r = zones[z]; if (cx >= r[0] && cx <= r[0] + r[2] && cy >= r[1] && cy <= r[1] + r[3]) { inCh = true; break; } }
        s += (raw ? raw.charCodeAt(y * GX + x) - 48 : 0) * (inCh ? CHROME_W : 1); n++;
      }
    }
    return n ? s / n : 0;
  }
  function homeCorner(boxes, v, fs, tw, th) {
    var demo = window.CT_DEMO;
    if (homeCache[demo] !== undefined) { return homeCache[demo]; }
    var g = CT.guide[demo] || {}, q = (CT.quiet || {})[demo] || {}, zones = (CT.quietChrome || {})[demo] || [], area = tw * th;
    var pad = fs * 0.7, cost = [0, 0, 0, 0];
    Object.keys(g).forEach(function (sid) {
      var s = g[sid], rs = [s.hot || s.focus].concat(s.also || []).filter(Boolean).map(function (r) { return toStage(r, v); });
      boxes.forEach(function (b, i) {
        cost[i] += inkOf(q[sid], s.chrome === false ? [] : (s.chrome || zones), b, v);
        rs.forEach(function (r, k) {
          var rp = k === 0 ? { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad } : r;
          cost[i] += overlap(b, rp, 0) / area * (k === 0 ? 40 : 15);
        });
      });
    });
    var bi = 0; for (var i = 1; i < 4; i++) { if (cost[i] < cost[bi]) { bi = i; } }
    homeCache[demo] = bi;
    return bi;
  }
  function putCorner(card, tgt, avoid, v, fs, key) {
    card.style.left = '0px'; card.style.top = '0px';
    var tw = card.offsetWidth, th = card.offsetHeight, area = tw * th, c = cur;
    var boxes = cornerBoxes(tw, th, v, fs), pad = fs * 0.7;
    var tp = tgt ? { x: tgt.x - pad, y: tgt.y - pad, w: tgt.w + 2 * pad, h: tgt.h + 2 * pad } : null;
    var demo = window.CT_DEMO, raw = ((CT.quiet || {})[demo] || {})[c.s.id];
    var zones = c.g.chrome === false ? [] : (c.g.chrome || (CT.quietChrome || {})[demo] || []);
    var home = key === 'tip' ? homeCorner(boxes, v, fs, tw, th) : -1, last = lastTip && lastTip[key] && lastTip[key].corner;
    var order = [];
    if (last !== undefined && last !== null) { order.push(last); }
    if (home >= 0 && order.indexOf(home) < 0) { order.push(home); }
    [0, 1, 2, 3].forEach(function (i) { if (order.indexOf(i) < 0) { order.push(i); } });
    for (var pass = 0; pass < 2; pass++) {
      for (var k = 0; k < order.length; k++) {
        var b = boxes[order[k]], ovT = tp ? overlap(b, tp, 0) / area : 0;
        var ovA = avoid.reduce(function (a, r) { return a + overlap(b, r, 0) / area; }, 0), ink = inkOf(raw, zones, b, v);
        var ok = pass === 0 ? (ovT <= 0.001 && ovA <= 0.02 && ink <= 3.5) : (key === 'tip' && !c.g.hot && ovT <= 0.35 && ovA <= 0.02 && ink <= 6);
        if (ok) {
          card.style.left = Math.round(b.x) + 'px'; card.style.top = Math.round(b.y) + 'px';
          b.stat = { ink: ink, chrome: 0, ovT: ovT, ovA: ovA, corner: order[k], home: home };
          lastTip = lastTip || {}; lastTip[key] = { x: b.x, y: b.y, corner: order[k] };
          return b;
        }
      }
    }
    return null;
  }

  /* when the corner card would sit far from the action, put it right beside the target instead (never over it) */
  function gapTo(box, tgt) {
    return Math.hypot(Math.max(tgt.x - (box.x + box.w), box.x - (tgt.x + tgt.w), 0), Math.max(tgt.y - (box.y + box.h), box.y - (tgt.y + tgt.h), 0));
  }
  function putNear(card, tgt, avoid, v, fs) {
    var tw = card.offsetWidth, th = card.offsetHeight, SW = v.SW, SH = v.SH, m = fs * 0.8, area = tw * th, c = cur;
    var gap = fs * 0.9, pad = fs * 0.5, tp = { x: tgt.x - pad, y: tgt.y - pad, w: tgt.w + 2 * pad, h: tgt.h + 2 * pad };
    var demo = window.CT_DEMO, raw = ((CT.quiet || {})[demo] || {})[c.s.id];
    var zones = c.g.chrome === false ? [] : (c.g.chrome || (CT.quietChrome || {})[demo] || []);
    var cands = [], best = null, bestCost = Infinity;
    [[tgt.x + tgt.w + gap, null], [tgt.x - tw - gap, null], [null, tgt.y + tgt.h + gap], [null, tgt.y - th - gap]].forEach(function (s) {
      for (var t = 0; t <= 4; t++) {
        if (s[0] !== null) { cands.push({ x: s[0], y: tgt.y + tgt.h / 2 - th / 2 + (t - 2) * th * 0.35 }); }
        else { cands.push({ x: tgt.x + tgt.w / 2 - tw / 2 + (t - 2) * tw * 0.35, y: s[1] }); }
      }
    });
    /* an `also` region that holds the target (e.g. the prompt box around the send button): stack the card right above it */
    var anchors = (c.g.also || []).map(function (r) { return toStage(r, v); }).filter(function (a) { return overlap(a, tgt, 0) > 0; });
    anchors.forEach(function (a) {
      for (var t = 0; t <= 2; t++) { cands.push({ x: a.x + a.w - tw - t * tw * 0.25, y: a.y - th - gap * 1.8, anchored: true }); }
    });
    cands.forEach(function (p) {
      var b = { x: Math.min(SW - tw - m, Math.max(m, p.x)), y: Math.min(SH - th - m, Math.max(m, p.y)), w: tw, h: th };
      var ovT = overlap(b, tp, 0) / area;
      if (ovT > 0.001) { return; }
      var ovA = avoid.reduce(function (a, r) { return a + overlap(b, r, 0) / area; }, 0), ink = inkOf(raw, zones, b, v);
      if (ovA > 0.02 || ink > (p.anchored ? NEAR_INK * 1.8 : NEAR_INK)) { return; }
      var cost = ink + ovA * 60 + gapTo(b, tgt) / SW * 30 - (p.anchored ? 6 : 0);
      if (cost < bestCost) { bestCost = cost; best = b; best.stat = { ink: ink, chrome: 0, ovT: ovT, ovA: ovA, corner: 'n', home: -1 }; best.noLead = !!p.anchored; }
    });
    if (!best) { return null; }
    card.style.left = Math.round(best.x) + 'px'; card.style.top = Math.round(best.y) + 'px';
    return best;
  }

  function leaderLine(key, box, tgt, fs, v) {
    var c = cur;
    c.leads = c.leads || {};
    if (c.leads[key]) { rm(c.leads[key]); c.leads[key] = null; }
    if (!tgt || !box) { return; }
    var dx = Math.max(tgt.x - (box.x + box.w), box.x - (tgt.x + tgt.w), 0), dy = Math.max(tgt.y - (box.y + box.h), box.y - (tgt.y + tgt.h), 0);
    if (Math.hypot(dx, dy) < fs * 1.8) { return; }
    var q = clampPt({ x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h / 2 }, box), p = clampPt(q, tgt);
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'gd-lead'); svg.setAttribute('width', v.SW); svg.setAttribute('height', v.SH);
    var sw = Math.max(2, fs * 0.11);
    [['gd-lead-bg', sw * 2.2], ['gd-lead-fg', sw]].forEach(function (a) {
      var ln = document.createElementNS(ns, 'line');
      ln.setAttribute('class', a[0]); ln.setAttribute('x1', q.x); ln.setAttribute('y1', q.y); ln.setAttribute('x2', p.x); ln.setAttribute('y2', p.y);
      ln.setAttribute('stroke-width', a[1]); ln.setAttribute('stroke-linecap', 'round'); svg.appendChild(ln);
    });
    var dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('class', 'gd-lead-dot'); dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y); dot.setAttribute('r', fs * 0.24);
    svg.appendChild(dot);
    c.ctx.stage.appendChild(svg);
    c.leads[key] = svg;
  }

  function placePitch() {
    var c = cur, v = c.ctx.view(), SW = v.SW, fs = Math.max(14, SW * 0.0118);
    var avoid = (c.g.also || []).map(function (r) { return toStage(r, v); });
    (c.g.parts || []).forEach(function (p) { avoid.push(toStage(p.rect, v)); });
    (c.notes || []).forEach(function (n) { avoid.push(toStage(n.rect, v)); });
    var hud = c.ctx.stage.querySelector('#hud');
    if (hud && hud.offsetWidth && getComputedStyle(hud).display !== 'none' && c.s.type === 'timelapse') {
      avoid.push({ x: hud.offsetLeft, y: hud.offsetTop, w: hud.offsetWidth, h: hud.offsetHeight });
    }
    var chip = document.querySelector('.ct-draft');
    if (chip && chip.offsetWidth) {
      var sb = c.ctx.stage.getBoundingClientRect(), cb = chip.getBoundingClientRect();
      avoid.push({ x: cb.left - sb.left, y: cb.top - sb.top, w: cb.width, h: cb.height });
    }
    (c.annots || []).forEach(function (a) {
      a.el.style.setProperty('--gdfs', fs + 'px');
      var r = toStage(a.rect, v), w = a.el.offsetWidth, h = a.el.offsetHeight;
      var x = Math.min(SW - w - 4, Math.max(4, r.x)), y = r.y - h - 5;
      if (y < 4) { y = r.y + r.h + 5; }
      a.el.style.left = Math.round(x) + 'px'; a.el.style.top = Math.round(y) + 'px';
      avoid.push({ x: x, y: y, w: w, h: h });
    });
    var tipBox = null, tgt = c.rect ? toStage(c.rect, v) : null;
    c.stats = {};
    if (tip) {
      tip.style.setProperty('--gdfs', fs + 'px');
      tipBox = putCorner(tip, tgt, avoid, v, fs, 'tip') || putQuiet(tip, tgt, avoid, v, fs, 'tip');
      if (tgt && gapTo(tipBox, tgt) > fs * 3) {
        var nearBox = putNear(tip, tgt, avoid, v, fs);
        if (nearBox) { tipBox = nearBox; }
      }
      c.stats.tip = tipBox.stat; if (tgt) { c.stats.tip.gap = gapTo(tipBox, tgt) / fs; }
      leaderLine('tip', tipBox.noLead ? null : tipBox, tgt, fs, v);
    }
    if (c.note) {
      c.note.card.style.setProperty('--gdfs', fs + 'px');
      var nt = toStage(c.note.rect, v), av2 = avoid.slice();
      if (tipBox) { av2.push(tipBox); }
      var nb = putCorner(c.note.card, nt, av2, v, fs, 'note') || putQuiet(c.note.card, nt, av2, v, fs, 'note');
      if (gapTo(nb, nt) > fs * 3) { nb = putNear(c.note.card, nt, av2, v, fs) || nb; }
      c.stats.note = nb.stat;
      leaderLine('note', nb, nt, fs, v);
    }
  }

  function place() {
    if (!cur) { return; }
    if (PITCH) { placePitch(); return; }
    var c = cur, v = c.ctx.view(), SW = v.SW;
    var fs = Math.max(14, SW * 0.0125);
    var tipBox = null;
    if (tip) {
      tip.style.setProperty('--gdfs', fs + 'px');
      var avoidParts = (c.g.parts || []).map(function (p) { return toStage(p.rect, v); });
      tipBox = putBeside(tip, c.rect ? toStage(c.rect, v) : null, c.g.place, avoidParts, v, fs);
    }
    (c.annots || []).forEach(function (a) {
      a.el.style.setProperty('--gdfs', fs + 'px');
      var r = toStage(a.rect, v), w = a.el.offsetWidth, h = a.el.offsetHeight;
      var x = Math.min(SW - w - 4, Math.max(4, r.x)), y = r.y - h - 5;
      if (y < 4) { y = r.y + r.h + 5; }
      a.el.style.left = Math.round(x) + 'px'; a.el.style.top = Math.round(y) + 'px';
    });
    if (c.note) {
      c.note.card.style.setProperty('--gdfs', fs + 'px');
      putBeside(c.note.card, toStage(c.note.rect, v), c.note.pref, tipBox ? [tipBox] : [], v, fs);
    }
  }

  function phases(g) {
    var a = (g.parts || []).map(function (p, i) { return { kind: 'part', p: p, i: i }; });
    a.push({ kind: 'main' });
    return a;
  }

  function setRect(sp, rect) {
    sp.style.left = (rect[0] * 100) + '%'; sp.style.top = (rect[1] * 100) + '%';
    sp.style.width = (rect[2] * 100) + '%'; sp.style.height = (rect[3] * 100) + '%';
  }
  function addSpot(layer, rect, isClick, ctx) {
    layer.appendChild(el('div', 'gd-block' + (isClick ? ' on' : '')));
    var sp = el(isClick ? 'button' : 'div', 'gd-spot' + (isClick ? ' click' : ''));
    if (isClick) { sp.type = 'button'; sp.setAttribute('aria-label', L.nextStep); }
    /* pitch: the ring glides from the previous target to the new one instead of popping in */
    var from = PITCH && lastSpot;
    setRect(sp, from || rect);
    if (from) { sp.style.animation = 'none'; }
    if (isClick) {
      sp.addEventListener('click', function (e) {
        e.stopPropagation();
        var rp = el('div', 'gd-ripple');
        rp.style.left = ((rect[0] + rect[2] / 2) * 100) + '%'; rp.style.top = ((rect[1] + rect[3] / 2) * 100) + '%';
        layer.appendChild(rp);
        setTimeout(ctx.next, 230);
      });
    }
    layer.appendChild(sp);
    if (from) { void sp.offsetWidth; setRect(sp, rect); }
    lastSpot = rect;
    return sp;
  }
  function addAlso(layer, rects) {
    (rects || []).forEach(function (r) { var a = el('div', 'gd-spot also'); setRect(a, r); layer.appendChild(a); });
  }

  function addTag(n, text, rect, dim) {
    var t = el('div', 'gd-ptag' + (dim ? ' dim' : ''), '<i>' + n + '</i><span></span>');
    t.lastChild.textContent = text;
    cur.ctx.stage.appendChild(t);
    cur.annots.push({ el: t, rect: rect });
  }

  function renderPhase() {
    var c = cur, g = c.g, ctx = c.ctx, ph = c.phases[c.ph];
    removeTip(); removeAnnots(); removeLayer();
    var isMain = ph.kind === 'main';
    var rect = isMain ? (g.hot || g.focus || null) : ph.p.rect;
    var isClick = isMain && !!g.hot;
    var isVideo = PITCH && isMain && !isClick && c.s.type === 'timelapse' && !c.tlDone;
    c.rect = rect;
    c.layer = el('div', 'gd-layer');
    ctx.hotLayer.appendChild(c.layer);
    if (!isMain) {
      for (var k = 0; k < ph.i; k++) {
        var pr = g.parts[k].rect, o = el('div', 'gd-part');
        o.style.left = (pr[0] * 100) + '%'; o.style.top = (pr[1] * 100) + '%';
        o.style.width = (pr[2] * 100) + '%'; o.style.height = (pr[3] * 100) + '%';
        c.layer.appendChild(o);
        addTag(k + 1, g.parts[k].tag, pr, true);
      }
    }
    if (rect) { addSpot(c.layer, rect, isClick, ctx); } else { lastSpot = null; }
    if (isMain && PITCH) { addAlso(c.layer, g.also); }
    if (!isMain) { addTag(ph.i + 1, ph.p.tag, ph.p.rect, false); }

    var isLast = ctx.idx === ctx.N - 1;
    var title = isMain ? g.title : ph.p.tag, msg = isMain ? g.msg : ph.p.text;
    var kick = isMain ? '' : '<span class="gd-kicker">' + (g.partsLabel || L.kicker) + ' ' + (ph.i + 1) + '/' + g.parts.length + '</span>';
    var h;
    if (PITCH) {
      h = (kick ? '<div class="gd-top">' + kick + '</div>' : '') +
        '<div class="gd-title">' + title + '</div>' +
        (msg ? '<div class="gd-msg">' + msg + '</div>' : '') +
        '<div class="gd-btns"><span class="gd-count">' + (ctx.idx + 1) + ' / ' + ctx.N + '</span>' +
        '<button type="button" class="gd-prev"' + (ctx.idx > 0 || c.ph > 0 ? '' : ' disabled') + '>' + L.prev + '</button>' +
                (isClick ? '<button type="button" class="gd-skip">' + L.next + '</button>'
          : (isMain && isLast ? '<button type="button" class="gd-next gd-home">' + (isVideo ? L.skipVideo : L.home) + '</button>' : '<button type="button" class="gd-next">' + (isVideo ? L.skipVideo : L.next) + '</button>')) +
        '</div>';
    } else {
      h = '<div class="gd-top"><span class="gd-chip">' + (ctx.idx + 1) + ' / ' + ctx.N + '</span>' + kick + '</div>' +
        '<div class="gd-title">' + title + '</div>' +
        (msg ? '<div class="gd-msg">' + msg + '</div>' : '') +
        (isClick ? '<div class="gd-hint">' + L.hint + '</div>' : '') +
        '<div class="gd-btns">' + (ctx.idx > 0 || c.ph > 0 ? '<button type="button" class="gd-prev">' + L.prev + '</button>' : '') +
        (isClick ? '<button type="button" class="gd-skip">' + L.skip + '</button>'
          : (isMain && isLast ? '<button type="button" class="gd-next gd-home">' + L.home + '</button>' : '<button type="button" class="gd-next">' + L.next + '</button>')) +
        '</div>';
    }
    tip = el('div', 'gd-tip' + (PITCH && g.wide ? ' gd-wide' : ''), h);
    tip.addEventListener('click', function (e) { e.stopPropagation(); });
    var b;
    if ((b = tip.querySelector('.gd-prev'))) { b.addEventListener('click', function () { api.advance(-1) || ctx.prev(); }); }
    if ((b = tip.querySelector('.gd-skip'))) { b.addEventListener('click', ctx.next); }
    if ((b = tip.querySelector('.gd-next'))) {
      b.addEventListener('click', function () { if (isMain) { (isLast ? ctx.home : ctx.next)(); } else { api.advance(1); } });
    }
    ctx.stage.appendChild(tip);
    place();
  }

  function renderNote(k) {
    removeNote();
    if (!cur) { return; }
    cur.ni = k;
    if (k < 0) { return; }
    var n = cur.notes[k], ctx = cur.ctx;
    var box = el('div', 'gd-nbox');
    box.style.left = (n.rect[0] * 100) + '%'; box.style.top = (n.rect[1] * 100) + '%';
    box.style.width = (n.rect[2] * 100) + '%'; box.style.height = (n.rect[3] * 100) + '%';
    ctx.hotLayer.appendChild(box);
    var card = el('div', 'gd-note', '<div class="gd-nhead"><i></i><span>' + L.live + '</span><b>' + (k + 1) + ' / ' + cur.notes.length + '</b></div>' +
      '<div class="gd-ntext">' + n.text + '</div>');
    ctx.stage.appendChild(card);
    cur.note = { box: box, card: card, rect: n.rect, pref: n.place };
    place();
  }

  var api = {
    get: function (demoId, s) { var d = CT.guide[demoId]; return (d && d[s.id]) || null; },
    clear: function () { removeNote(); removeAnnots(); removeTip(); removeLayer(); cur = null; },
    relayout: place,
    stats: function () { return cur ? cur.stats || null : null; },
    /* Move within the current step's pages (prompt parts). Returns false when the step has no further page that way. */
    advance: function (dir) {
      if (!cur) { return false; }
      var nph = cur.ph + dir;
      if (nph < 0 || nph >= cur.phases.length || (dir > 0 && cur.phases[cur.ph].kind === 'main')) { return false; }
      cur.ph = nph;
      renderPhase();
      return true;
    },
    /* Timelapse hooks: called with the frame index being shown / when the timelapse finishes. */
    tick: function (i) {
      if (!cur || !cur.notes) { return; }
      var k = -1;
      for (var j = 0; j < cur.notes.length; j++) { if (cur.notes[j].f <= i) { k = j; } }
      if (k !== cur.ni) { renderNote(k); }
    },
    tlEnd: function () {
      if (!cur) { return; }
      cur.tlDone = true;
      if (PITCH && tip) {
        var nb = tip.querySelector('.gd-next');
        if (nb) { nb.textContent = nb.classList.contains('gd-home') ? L.home : L.next; }
      }
      if (cur.notes) { renderNote(-1); }
    },
    show: function (g, s, ctx) {
      api.clear();
      cur = { g: g, s: s, ctx: ctx, rect: null, ph: 0, phases: phases(g), annots: [], layer: null, note: null, ni: -2, notes: null };
      if (s.type === 'timelapse' && g.notes && g.notes.length) {
        cur.notes = g.notes.slice().sort(function (a, b) { return a.f - b.f; });
      }
      renderPhase();
    }
  };
  CT.guideUI = api;
})();

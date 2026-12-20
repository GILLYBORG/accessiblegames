/* Draw layer: pen, highlighter and eraser on top of any game, for smartboards.

   A "Draw" button goes into the game's top bar (and floats in the top-left
   corner when the top bar is hidden, like in full screen).
   - Draw is OFF by default. While it is off, this layer does nothing at all:
     every tap, pen and mouse goes to the game as before, so a smartboard's own
     ink (like SMART Ink) works the same as without it. Ink already drawn stays
     on screen, but taps go through it.
   - While Draw is ON, the layer covers the whole page and takes every touch,
     pen and mouse, so nothing can grab a piece by mistake. Pieces wait until
     Draw is turned off ("Done").
   - Tools: pen (4 colours, 2 sizes), highlighter, eraser, undo, clear.
   - Opt-in "Pen draws, finger moves": a pen (Apple Pencil, most smartboard
     pens, Surface pen) always draws, even with Draw off, while fingers keep
     moving pieces. Only for boards that tell the browser it is a pen.
   - Ink is kept in memory only: a refresh or closing the page wipes it.
     Only the tool choice is saved (localStorage ag-draw-prefs).

   Use: <script src="../shared/draw-layer.js?v=..." data-before="#btn-settings"></script>
   data-before: the top-bar button the Draw button goes in front of.
   Test hook: DrawLayer.state(), DrawLayer.on(true|false), DrawLayer.clear() */
(function () {
  "use strict";
  if (window.DrawLayer) return;

  var me = document.currentScript;
  var beforeSel = (me && me.getAttribute("data-before")) || "#btn-settings";
  var PREF_KEY = "ag-draw-prefs";

  var COLOURS = [
    { id: "black", name: "Black", c: "#14213d" },
    { id: "red", name: "Red", c: "#dc2626" },
    { id: "blue", name: "Blue", c: "#2563eb" },
    { id: "green", name: "Green", c: "#16a34a" }
  ];
  var HIGHLIGHT = "rgba(250, 204, 21, .42)";

  var prefs = { tool: "pen", colour: "black", size: "thin", side: "right", penDraws: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF_KEY) || "{}")); } catch (e) { /* ignore */ }
  function savePrefs() { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } }

  var strokes = [];        // { tool, colour, width, pts: [x, y, ...] } in CSS pixels of the window
  var live = {};           // pointerId -> stroke being drawn
  var penOnly = {};        // pointerId -> true while a pen draws with Draw off
  var drawing = false;
  var ui = {};
  var canvas, ctx, dpr = 1;

  /* ---------- Look ---------- */
  var PEN_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 20l1.2-4.8L16 4.4a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.8 18.8z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M14 6.5l3.5 3.5" stroke="currentColor" stroke-width="2.4"/></svg>';
  var HL_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 21h10" stroke="#facc15" stroke-width="4" stroke-linecap="round"/><path d="M7 16.5l-1-3L15.5 4l4.5 4.5-9.5 9.5z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>';
  var ERASE_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8.5 20H20M4.8 14.6l8.6-8.6a2 2 0 0 1 2.8 0l3.3 3.3a2 2 0 0 1 0 2.8L12 19.6a1.5 1.5 0 0 1-1 .4H8.4a1.5 1.5 0 0 1-1-.4l-2.6-2.6a1.7 1.7 0 0 1 0-2.4z" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/><path d="M9 10.5l5 5" stroke="currentColor" stroke-width="2.3"/></svg>';
  var UNDO_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 7 4 12l5 5M4.5 12H15a5 5 0 0 1 0 10h-3" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var CLEAR_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var DONE_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SIDE_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var MORE_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 11v6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.6" fill="currentColor"/></svg>';

  function addStyle() {
    var s = document.createElement("style");
    s.textContent =
      ".dl-canvas{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:25;pointer-events:none;touch-action:none}" +
      ".dl-on .dl-canvas{pointer-events:auto;cursor:crosshair}" +
      ".dl-on .dl-canvas.dl-erase{cursor:cell}" +
      ".dl-float{position:fixed;z-index:21;top:max(10px,env(safe-area-inset-top,0px));left:max(10px,env(safe-area-inset-left,0px));min-height:48px;opacity:.9}" +
      ".dl-float[hidden],.dl-bar[hidden],.dl-tip[hidden]{display:none!important}" +
      ".dl-draw-btn[aria-pressed='true']{background:var(--pick,#7c3aed);border-color:var(--pick,#7c3aed);color:#fff}" +
      ".dl-bar{position:fixed;z-index:26;top:50%;transform:translateY(-50%);right:max(10px,env(safe-area-inset-right,0px));display:flex;flex-direction:column;gap:6px;" +
      "padding:8px;max-height:calc(100vh - 20px);overflow-y:auto;background:#fff;border:3px solid #14213d;border-radius:18px;box-shadow:0 6px 20px rgba(0,0,0,.25);" +
      "font-family:'Atkinson Hyperlegible',Verdana,system-ui,sans-serif;touch-action:manipulation}" +
      ".dl-bar.dl-left{right:auto;left:max(10px,env(safe-area-inset-left,0px))}" +
      ".dl-bar button{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:2px;width:auto;min-width:64px;min-height:56px;padding:4px;" +
      "border:3px solid #b8c4de;border-radius:12px;background:#fff;color:#14213d;font-family:inherit;font-weight:700;font-size:12px;line-height:1.1;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent}" +
      ".dl-bar button svg{width:26px;height:26px}" +
      ".dl-bar button:focus-visible{outline:4px solid #c2410c;outline-offset:2px}" +
      ".dl-bar button[aria-pressed='true']{border-color:#7c3aed;background:#ede4ff}" +
      ".dl-bar .dl-dot{width:28px;height:28px;border-radius:50%;border:3px solid rgba(0,0,0,.25)}" +
      ".dl-bar .dl-row{display:grid;grid-template-columns:1fr 1fr;gap:6px}" +
      ".dl-bar .dl-row button{width:auto;min-height:48px}" +
      ".dl-bar .dl-sep{height:2px;background:#e2e8f3;margin:2px 0}" +
      ".dl-bar .dl-done{background:#14213d;border-color:#14213d;color:#fff}" +
      ".dl-tip{position:fixed;z-index:27;top:50%;transform:translateY(-50%);right:calc(max(10px,env(safe-area-inset-right,0px)) + 168px);width:min(340px,calc(100vw - 200px));" +
      "padding:14px 16px;background:#fff;color:#14213d;border:3px solid #14213d;border-radius:16px;box-shadow:0 6px 20px rgba(0,0,0,.25);font:16px/1.4 'Atkinson Hyperlegible',Verdana,system-ui,sans-serif}" +
      ".dl-tip.dl-left{right:auto;left:calc(max(10px,env(safe-area-inset-left,0px)) + 168px)}" +
      ".dl-tip h3{margin:0 0 6px;font-size:18px}.dl-tip p{margin:0 0 10px}" +
      ".dl-tip label{display:flex;gap:10px;align-items:flex-start;margin-bottom:8px;cursor:pointer}" +
      ".dl-tip input{width:24px;height:24px;flex:none;margin:0}" +
      ".dl-tip button{min-height:44px;padding:0 16px;border:3px solid #14213d;border-radius:12px;background:#14213d;color:#fff;font-family:inherit;font-weight:700;font-size:16px;cursor:pointer}" +
      ":root.hc .dl-bar,:root.hc .dl-tip{background:#000;color:#fff;border-color:#fff}" +
      ":root.hc .dl-bar button{background:#000;color:#fff;border-color:#fff}" +
      ":root.hc .dl-bar button[aria-pressed='true']{background:#ff00ff;color:#000}";
    document.head.appendChild(s);
  }

  /* ---------- Ink ---------- */
  function widthFor(tool) {
    var base = Math.max(1, Math.min(window.innerWidth, window.innerHeight) / 800);
    if (tool === "highlight") return 26 * base;
    if (tool === "erase") return 40 * base;
    return (prefs.size === "thick" ? 9 : 4) * base;
  }
  function colourOf(id) { for (var i = 0; i < COLOURS.length; i++) if (COLOURS[i].id === id) return COLOURS[i].c; return COLOURS[0].c; }

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    redraw();
  }
  function paint(s) {
    var p = s.pts;
    if (!p.length) return;
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = s.width;
    ctx.globalCompositeOperation = s.tool === "erase" ? "destination-out" : "source-over";
    ctx.strokeStyle = s.tool === "erase" ? "#000" : s.tool === "highlight" ? HIGHLIGHT : s.colour;
    ctx.fillStyle = ctx.strokeStyle;
    if (p.length === 2) {
      ctx.beginPath(); ctx.arc(p[0], p[1], s.width / 2, 0, Math.PI * 2); ctx.fill();
    } else {
      // One path per stroke, smoothed through midpoints, so a highlighter never darkens where it crosses itself.
      ctx.beginPath(); ctx.moveTo(p[0], p[1]);
      for (var i = 2; i < p.length - 2; i += 2) {
        ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
      }
      ctx.lineTo(p[p.length - 2], p[p.length - 1]);
      ctx.stroke();
    }
    ctx.restore();
  }
  function redraw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    strokes.forEach(paint);
    Object.keys(live).forEach(function (k) { paint(live[k]); });
  }

  function startStroke(e, tool) {
    var s = { tool: tool, colour: colourOf(prefs.colour), width: widthFor(tool), pts: [e.clientX, e.clientY] };
    live[e.pointerId] = s;
    redraw();
  }
  function moveStroke(e) {
    var s = live[e.pointerId];
    if (!s) return false;
    var evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    if (!evs.length) evs = [e];
    evs.forEach(function (ev) {
      var n = s.pts.length;
      var dx = ev.clientX - s.pts[n - 2], dy = ev.clientY - s.pts[n - 1];
      if (dx * dx + dy * dy >= 2) s.pts.push(ev.clientX, ev.clientY);
    });
    redraw();
    return true;
  }
  function endStroke(e) {
    var s = live[e.pointerId];
    if (!s) return false;
    delete live[e.pointerId];
    strokes.push(s);
    redraw();
    updateButtons();
    return true;
  }

  /* While Draw is on, the canvas covers the page and gets every pointer. */
  function onCanvasDown(e) {
    if (!drawing) return;
    e.preventDefault(); e.stopPropagation();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    startStroke(e, prefs.tool);
  }

  /* "Pen draws, finger moves": a pen draws even with Draw off. Runs before the game sees the press. */
  function penDown(e) {
    if (drawing || !prefs.penDraws || e.pointerType !== "pen") return;
    // A pen still presses real controls (top bar, tray, dock, settings). On the board, pieces included, it draws.
    if (e.target && e.target.closest && e.target.closest(".dl-bar, .dl-tip, .dl-draw-btn, .overlay, [role='dialog'], a, input, select, label, textarea, button:not(.piece)")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    penOnly[e.pointerId] = true;
    startStroke(e, prefs.tool === "erase" || prefs.tool === "highlight" ? prefs.tool : "pen");
  }
  function penMove(e) {
    if (!penOnly[e.pointerId]) return;
    e.preventDefault(); e.stopImmediatePropagation();
    moveStroke(e);
  }
  function penUp(e) {
    if (!penOnly[e.pointerId]) return;
    e.preventDefault(); e.stopImmediatePropagation();
    delete penOnly[e.pointerId];
    endStroke(e);
    blockClickUntil = Date.now() + 500; // the pen's tap must not also pick the piece under it
  }
  var blockClickUntil = 0;
  function noClick(e) { if (Date.now() < blockClickUntil) { e.preventDefault(); e.stopImmediatePropagation(); blockClickUntil = 0; } }

  /* ---------- Buttons ---------- */
  function btn(html, label, fn, cls) {
    var b = document.createElement("button");
    b.type = "button";
    if (cls) b.className = cls;
    b.innerHTML = html + "<span>" + label + "</span>";
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
    return b;
  }
  function sep() { var d = document.createElement("div"); d.className = "dl-sep"; return d; }

  function buildBar() {
    var bar = document.createElement("div");
    bar.className = "dl-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Drawing tools");
    bar.hidden = true;

    ui.pen = btn(PEN_SVG, "Pen", function () { setTool("pen"); });
    ui.hl = btn(HL_SVG, "Highlight", function () { setTool("highlight"); });
    ui.erase = btn(ERASE_SVG, "Eraser", function () { setTool("erase"); });
    bar.appendChild(ui.pen); bar.appendChild(ui.hl); bar.appendChild(ui.erase);
    bar.appendChild(sep());

    var row = document.createElement("div"); row.className = "dl-row";
    ui.colours = COLOURS.map(function (c) {
      var b = btn('<span class="dl-dot" style="background:' + c.c + '"></span>', "", function () { prefs.colour = c.id; if (prefs.tool !== "pen") prefs.tool = "pen"; savePrefs(); updateButtons(); });
      b.setAttribute("aria-label", c.name + " pen");
      b.querySelector("span:last-child").remove();
      b.dataset.colour = c.id;
      row.appendChild(b);
      return b;
    });
    bar.appendChild(row);
    var sizes = document.createElement("div"); sizes.className = "dl-row";
    ui.thin = btn('<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 17c4-8 10-8 14-10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>', "Thin", function () { prefs.size = "thin"; savePrefs(); updateButtons(); });
    ui.thick = btn('<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 17c4-8 10-8 14-10" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>', "Thick", function () { prefs.size = "thick"; savePrefs(); updateButtons(); });
    sizes.appendChild(ui.thin); sizes.appendChild(ui.thick);
    bar.appendChild(sizes);
    bar.appendChild(sep());

    var row2 = document.createElement("div"); row2.className = "dl-row";
    ui.undo = btn(UNDO_SVG, "Undo", undo);
    ui.clear = btn(CLEAR_SVG, "Clear", clear);
    row2.appendChild(ui.undo); row2.appendChild(ui.clear);
    bar.appendChild(row2);
    var row3 = document.createElement("div"); row3.className = "dl-row";
    ui.side = btn(SIDE_SVG, "Move bar", function () { prefs.side = prefs.side === "left" ? "right" : "left"; savePrefs(); place(); });
    ui.more = btn(MORE_SVG, "Tips", function () { ui.tip.hidden = !ui.tip.hidden; ui.more.setAttribute("aria-pressed", String(!ui.tip.hidden)); place(); });
    ui.more.setAttribute("aria-pressed", "false");
    ui.more.setAttribute("aria-controls", "dl-tip");
    row3.appendChild(ui.side); row3.appendChild(ui.more);
    bar.appendChild(row3);
    ui.done = btn(DONE_SVG, "Done drawing", function () { on(false); }, "dl-done");
    bar.appendChild(ui.done);
    ui.bar = bar;

    var tip = document.createElement("div");
    tip.className = "dl-tip"; tip.id = "dl-tip"; tip.hidden = true;
    tip.innerHTML =
      "<h3>Drawing tips</h3>" +
      "<p>While Draw is on, pieces stay still. Tap <b>Done drawing</b> to move pieces again. The ink stays until you clear it.</p>" +
      "<p><b>Smartboard:</b> use one ink at a time. Turn off or close the board's own floating ink toolbar (like SMART Ink) while you draw here, or leave Draw off and use the board's ink.</p>" +
      "<p>Ink is not saved. Refreshing the page wipes it.</p>" +
      '<label><input type="checkbox" id="dl-pen-draws"> <span><b>Pen draws, finger moves.</b> A pen always draws, even with Draw off; fingers still move pieces. For boards and tablets that know a pen from a finger (Apple Pencil, most smartboard pens). Keep this off when the board\'s own ink is on.</span></label>' +
      '<button type="button" id="dl-tip-close">Close tips</button>';
    ui.tip = tip;
    tip.querySelector("#dl-tip-close").addEventListener("click", function () { tip.hidden = true; ui.more.setAttribute("aria-pressed", "false"); });
    var pd = tip.querySelector("#dl-pen-draws");
    pd.checked = !!prefs.penDraws;
    pd.addEventListener("change", function () { prefs.penDraws = pd.checked; savePrefs(); });

    document.body.appendChild(bar);
    document.body.appendChild(tip);
    place();
  }
  function place() {
    var left = prefs.side === "left";
    ui.bar.classList.toggle("dl-left", left);
    ui.tip.classList.toggle("dl-left", left);
    // The tips card sits right next to the bar, on the side away from the edge.
    var w = ui.bar.hidden ? 0 : ui.bar.getBoundingClientRect().width;
    var gap = (w ? w + 22 : 168) + "px";
    ui.tip.style.right = left ? "auto" : gap;
    ui.tip.style.left = left ? gap : "auto";
  }

  function drawButton(cls) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn dl-draw-btn" + (cls ? " " + cls : "");
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = PEN_SVG + "<span>Draw</span>";
    b.addEventListener("click", function () { on(!drawing); });
    return b;
  }
  function buildButtons() {
    var before = document.querySelector(beforeSel);
    if (before && before.parentNode) {
      ui.drawBtn = drawButton("");
      before.parentNode.insertBefore(ui.drawBtn, before);
    }
    ui.floatBtn = drawButton("dl-float");
    ui.floatBtn.hidden = true;
    document.body.appendChild(ui.floatBtn);
  }
  // Floating Draw button only when the top-bar one can't be seen (full screen hides the top bar).
  function checkFloat() {
    var shown = ui.drawBtn && ui.drawBtn.offsetParent !== null && ui.drawBtn.getClientRects().length > 0;
    var hide = !!shown || drawing;
    if (ui.floatBtn.hidden !== hide) ui.floatBtn.hidden = hide; // only on a change: the page's class watcher sees this too
  }

  function setTool(t) { prefs.tool = t; savePrefs(); updateButtons(); }
  function updateButtons() {
    if (!ui.bar) return;
    ui.pen.setAttribute("aria-pressed", String(prefs.tool === "pen"));
    ui.hl.setAttribute("aria-pressed", String(prefs.tool === "highlight"));
    ui.erase.setAttribute("aria-pressed", String(prefs.tool === "erase"));
    ui.colours.forEach(function (b) { b.setAttribute("aria-pressed", String(prefs.tool === "pen" && b.dataset.colour === prefs.colour)); });
    ui.thin.setAttribute("aria-pressed", String(prefs.size !== "thick"));
    ui.thick.setAttribute("aria-pressed", String(prefs.size === "thick"));
    ui.undo.disabled = !strokes.length; ui.undo.style.opacity = strokes.length ? "" : ".45";
    ui.clear.disabled = !strokes.length; ui.clear.style.opacity = strokes.length ? "" : ".45";
    canvas.classList.toggle("dl-erase", prefs.tool === "erase");
    [ui.drawBtn, ui.floatBtn].forEach(function (b) { if (b) b.setAttribute("aria-pressed", String(drawing)); });
  }

  function undo() { strokes.pop(); redraw(); updateButtons(); }
  function clear() { strokes = []; live = {}; redraw(); updateButtons(); }

  function on(v) {
    drawing = !!v;
    document.documentElement.classList.toggle("dl-on", drawing);
    ui.bar.hidden = !drawing;
    if (!drawing) { ui.tip.hidden = true; ui.more.setAttribute("aria-pressed", "false"); live = {}; redraw(); }
    updateButtons();
    checkFloat();
    if (drawing) { try { ui.pen.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    else { var b = ui.floatBtn.hidden ? ui.drawBtn : ui.floatBtn; try { if (b) b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  function init() {
    addStyle();
    canvas = document.createElement("canvas");
    canvas.className = "dl-canvas";
    canvas.setAttribute("aria-hidden", "true");
    ctx = canvas.getContext("2d");
    document.body.appendChild(canvas);
    buildButtons();
    buildBar();
    size();
    updateButtons();
    checkFloat();

    canvas.addEventListener("pointerdown", onCanvasDown);
    canvas.addEventListener("pointermove", function (e) { if (live[e.pointerId] && !penOnly[e.pointerId]) { e.preventDefault(); moveStroke(e); } });
    canvas.addEventListener("pointerup", function (e) { if (!penOnly[e.pointerId]) endStroke(e); });
    canvas.addEventListener("pointercancel", function (e) { if (!penOnly[e.pointerId]) endStroke(e); });
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    // Pen draws, finger moves: listen on window in the capture phase, ahead of the game.
    var cap = { capture: true, passive: false };
    window.addEventListener("pointerdown", penDown, cap);
    window.addEventListener("pointermove", penMove, cap);
    window.addEventListener("pointerup", penUp, cap);
    window.addEventListener("pointercancel", penUp, cap);
    window.addEventListener("click", noClick, true);

    // Esc leaves Draw (keyboard users); Space and Enter stay with the game's switch.
    document.addEventListener("keydown", function (e) {
      if (drawing && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); on(false); }
    }, true);

    window.addEventListener("resize", function () { size(); checkFloat(); });
    document.addEventListener("fullscreenchange", function () { setTimeout(checkFloat, 50); });
    document.addEventListener("webkitfullscreenchange", function () { setTimeout(checkFloat, 50); });
    // The page may hide its top bar by a class (pretend full screen on iPhone): watch for that too.
    try { new MutationObserver(function () { checkFloat(); }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["class", "hidden"] }); } catch (e) { /* ignore */ }
  }

  window.DrawLayer = {
    on: function (v) { if (ui.bar) on(v === undefined ? true : v); },
    clear: function () { if (canvas) clear(); },
    state: function () { return { drawing: drawing, strokes: strokes.length, tool: prefs.tool, colour: prefs.colour, penDraws: !!prefs.penDraws, floatShown: !!(ui.floatBtn && !ui.floatBtn.hidden) }; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

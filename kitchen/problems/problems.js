/* Pizza Problems: slideshows of pizza math problems for the board. Students build
   each pizza in Pizza Kitchen on their iPads, then answer.

   Four kinds of problems (each a set of 1 to 10, 5 to start):
     make     Make it:       "Put 3 pepperoni and 2 mushrooms on your pizza. How many toppings in all?"
     missing  Missing part:  "Your pizza needs 7 toppings. You have 4 olives. How many green peppers?"
     groups   Equal groups:  "Your pizza has 4 slices. Put 2 pepperoni on each slice. How many in all?"
     compare  More or fewer: "Put 5 mushrooms on. Now put MORE green peppers than mushrooms."

   Starting problems are in ../js/config.js (problems). The teacher can change
   them with Change problems (saved on this device) or share them as a link:
   ?kind=make&make=pepperoni.3_mushroom.2~olive.4_green-pepper.1
     &missing=7.olive.4.green-pepper  &groups=pepperoni.2.4  &compare=mushroom.5.more.green-pepper
     &pics=0 (numbers only). The old ?p= (Make it) still works. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var cfg = window.GAME_CONFIG || {};
  var pizza = (cfg.bases || []).filter(function (b) { return b.id === "pizza"; })[0] || { toppings: [] };
  var imageVersion = cfg.imageVersion ? String(cfg.imageVersion) : "";
  var toppings = {};
  pizza.toppings.forEach(function (t) { toppings[t.id] = t; });
  var IDS = pizza.toppings.map(function (t) { return t.id; });
  var MAX_PROBLEMS = 10, MAX_COUNT = 20, MAX_PARTS = 3, MAX_EACH = 5, MAX_SLICES = 8;
  var STORE = "kitchen-problems";
  var KINDS = ["make", "missing", "groups", "compare"];
  var KIND_NAMES = { make: "Make it", missing: "Missing part", groups: "Equal groups", compare: "More or fewer" };
  var RELS = ["more", "fewer", "same"];

  var FALLBACK = {
    make: [[["pepperoni", 3], ["mushroom", 2]], [["olive", 4], ["green-pepper", 1]], [["pineapple", 2], ["tomato", 5]],
           [["basil", 6], ["pepperoni", 3]], [["mushroom", 5], ["olive", 5]]],
    missing: [[7, "olive", 4, "green-pepper"], [5, "pepperoni", 2, "mushroom"], [10, "tomato", 6, "basil"],
              [8, "pineapple", 3, "olive"], [9, "mushroom", 5, "pepperoni"]],
    groups: [["pepperoni", 2, 4], ["olive", 3, 2], ["mushroom", 1, 6], ["basil", 2, 3], ["tomato", 3, 3]],
    compare: [["mushroom", 5, "more", "green-pepper"], ["pepperoni", 6, "fewer", "olive"], ["basil", 4, "same", "tomato"],
              ["pineapple", 3, "more", "anchovy"], ["olive", 8, "fewer", "mushroom"]]
  };
  var START = {};
  (function () {
    var c = cfg.problems;
    if (Array.isArray(c)) c = { make: c }; // older config: a list of Make it problems
    KINDS.forEach(function (k) { START[k] = (c && c[k] && c[k].length) ? c[k] : FALLBACK[k]; });
  })();

  /* ---------- Words ---------- */
  function pic(t) {
    var src = "../" + t.picture;
    if (imageVersion) src += "?v=" + encodeURIComponent(imageVersion);
    return src;
  }
  function many(t) { return t.plural || t.name + "s"; }
  // "pepperoni slices" and "pineapple pieces" read badly next to pizza slices.
  function short(t) { return many(t).replace(/ (slices|pieces)$/, ""); }
  function words(n, t) { return n + " " + (n === 1 ? t.name : many(t)); }
  function shortWords(n, t) { return n + " " + (n === 1 ? t.name : short(t)); }
  function listJoin(a, joiner) {
    joiner = joiner || " and ";
    if (a.length < 2) return a.join("");
    return a.slice(0, -1).join(", ") + (a.length > 2 ? "," : "") + joiner + a[a.length - 1];
  }
  function toppingsWord(n) { return n === 1 ? "topping" : "toppings"; }

  /* ---------- Problems: clean, load, save, link ---------- */
  function int(v) { return Math.round(Number(v)); }
  function ok(id) { return !!toppings[id]; }
  function other(id) { return IDS.filter(function (x) { return x !== id; })[0] || id; }

  var cleaners = {
    make: function (p) {
      var parts = [];
      (p || []).forEach(function (part) {
        var id = part && part[0], n = int(part && part[1]);
        if (ok(id) && n >= 1 && n <= MAX_COUNT && parts.length < MAX_PARTS) parts.push([id, n]);
      });
      return parts.length ? parts : null;
    },
    missing: function (p) {
      if (!p) return null;
      var total = int(p[0]), have = p[1], n = int(p[2]), need = p[3];
      if (!ok(have) || !ok(need) || !(total >= 2 && total <= MAX_COUNT) || !(n >= 1 && n < total)) return null;
      if (need === have) need = other(have);
      return [total, have, n, need];
    },
    groups: function (p) {
      if (!p) return null;
      var id = p[0], each = int(p[1]), slices = int(p[2]);
      if (!ok(id) || !(each >= 1 && each <= MAX_EACH) || !(slices >= 2 && slices <= MAX_SLICES)) return null;
      return [id, each, slices];
    },
    compare: function (p) {
      if (!p) return null;
      var a = p[0], n = int(p[1]), rel = p[2], b = p[3];
      if (!ok(a) || !ok(b) || RELS.indexOf(rel) < 0 || !(n >= 1 && n <= MAX_COUNT)) return null;
      if (rel === "fewer" && n < 2) n = 2;
      if (b === a) b = other(a);
      return [a, n, rel, b];
    }
  };
  function clean(kind, list) {
    var out = [];
    (list || []).forEach(function (p) {
      var c = cleaners[kind](p);
      if (c && out.length < MAX_PROBLEMS) out.push(c);
    });
    return out;
  }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }

  var codes = {
    make: {
      to: function (p) { return p.map(function (x) { return x[0] + "." + x[1]; }).join("_"); },
      from: function (s) { return s.split("_").map(function (x) { return x.split("."); }); }
    },
    missing: { to: function (p) { return p.join("."); }, from: function (s) { return s.split("."); } },
    groups: { to: function (p) { return p.join("."); }, from: function (s) { return s.split("."); } },
    compare: { to: function (p) { return p.join("."); }, from: function (s) { return s.split("."); } }
  };
  function toCode(kind, list) { return list.map(codes[kind].to).join("~"); }
  function fromCode(kind, s) { return clean(kind, String(s || "").split("~").map(codes[kind].from)); }

  var state = { kind: "make", sets: {}, pics: true, words: false, contrast: false };
  KINDS.forEach(function (k) { state.sets[k] = clean(k, START[k]); });
  var params = new URLSearchParams(location.search);
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || "null"); } catch (e) { saved = null; }
  if (saved) {
    if (saved.problems) saved.sets = { make: saved.problems }; // first version saved Make it only
    KINDS.forEach(function (k) {
      var s = saved.sets && clean(k, saved.sets[k]);
      if (s && s.length) state.sets[k] = s;
    });
    if (KINDS.indexOf(saved.kind) >= 0) state.kind = saved.kind;
    if (typeof saved.pics === "boolean") state.pics = saved.pics;
    if (typeof saved.contrast === "boolean") state.contrast = saved.contrast;
    if (typeof saved.words === "boolean") state.words = saved.words;
  }
  if (params.has("p")) params.set("make", params.get("p"));
  KINDS.forEach(function (k) {
    if (!params.has(k)) return;
    var l = fromCode(k, params.get(k));
    if (l.length) state.sets[k] = l;
  });
  if (KINDS.indexOf(params.get("kind")) >= 0) state.kind = params.get("kind");
  else if (params.has("p")) state.kind = "make";
  if (params.has("pics")) state.pics = params.get("pics") !== "0";
  if (params.has("words")) state.words = params.get("words") === "1";
  KINDS.forEach(function (k) { if (!state.sets[k].length) state.sets[k] = clean(k, FALLBACK[k]); });

  function shareLink() {
    var q = "?kind=" + state.kind;
    KINDS.forEach(function (k) { q += "&" + k + "=" + toCode(k, state.sets[k]); });
    if (!state.pics) q += "&pics=0";
    if (state.words) q += "&words=1";
    return location.origin + location.pathname + q;
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ }
    // Keep the address bar matching, so a bookmark or refresh shows the same problems.
    try { history.replaceState(null, "", shareLink()); } catch (e) { /* ignore */ }
  }

  /* ---------- Voice ---------- */
  var synth = window.speechSynthesis || null, voice = null, lastUtterance = null;
  function pickVoice() {
    if (!synth || !synth.getVoices) return;
    var best = null, bestScore = -1;
    (synth.getVoices() || []).forEach(function (v) {
      var lang = (v.lang || "").replace("_", "-").toLowerCase(), name = v.name || "", s = 0;
      if (lang.indexOf("en") !== 0) return;
      if (/premium/i.test(name)) s += 80;
      if (/enhanced|neural|natural/i.test(name)) s += 70;
      if (/google/i.test(name)) s += 60;
      if (/\b(ava|samantha|allison|zoe|jenny|aria|michelle|karen|daniel|kate|moira|tessa)\b/i.test(name)) s += 40;
      if (/eloquence|espeak|compact|albert|zarvox|bad news|bells|boing|bubbles|cellos|jester|organ|trinoids|whisper|wobble/i.test(name)) s -= 100;
      if (lang === "en-us" || lang === "en-ca") s += 10;
      if (s > bestScore) { bestScore = s; best = v; }
    });
    voice = best;
  }
  if (synth) {
    pickVoice();
    if (synth.addEventListener) synth.addEventListener("voiceschanged", pickVoice);
  }
  function speak(text) {
    if (!synth || !window.SpeechSynthesisUtterance) return;
    if (!voice) pickVoice();
    var u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = "en"; }
    u.rate = cfg.voiceRate || 0.9;
    lastUtterance = u; // Safari can drop an utterance that is not kept somewhere.
    if (synth.speaking || synth.pending) {
      synth.cancel();
      setTimeout(function () { synth.speak(u); }, 80);
    } else {
      synth.speak(u);
    }
  }
  function announce(text) {
    var live = $("live");
    live.textContent = "";
    setTimeout(function () { live.textContent = text; }, 30);
  }

  /* ---------- Building blocks for the slide ---------- */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function img(t, cls) {
    var i = el("img", cls);
    i.src = pic(t);
    i.alt = "";
    i.draggable = false;
    return i;
  }
  // A box with pictures to count (or one picture when pictures are off), a number and a name.
  function groupBox(t, n, opts) {
    opts = opts || {};
    var g = el("div", "group" + (opts.cls ? " " + opts.cls : ""));
    if (!t) {
      // A box with just a number (the total).
    } else if (state.pics && n > 0 && !opts.onePic) {
      var pics = el("div", "pics");
      pics.style.setProperty("--cols", String(Math.min(5, n)));
      for (var k = 0; k < n; k++) pics.appendChild(img(t));
      g.appendChild(pics);
    } else {
      g.appendChild(img(t, "one" + (opts.faded ? " faded" : "")));
    }
    g.appendChild(el("span", "num", opts.numText != null ? opts.numText : String(n)));
    g.appendChild(el("span", "name", opts.name != null ? opts.name : (n === 1 ? t.name : many(t))));
    return g;
  }
  function answerBox(shown, numText, name, hiddenName) {
    var g = el("div", "group group-answer" + (shown ? " shown" : ""));
    g.appendChild(el("span", "num", shown ? numText : "?"));
    g.appendChild(el("span", "name", shown ? name : hiddenName));
    return g;
  }
  function sign(s) { return el("span", "sign", s); }
  function strong(text) { return el("strong", "word", text); }

  // A pizza cut into slices, with the toppings on each slice.
  function slicedPizza(t, each, slices) {
    var wrap = el("div", "sliced");
    var base = el("img", "sliced-base");
    base.src = pic({ picture: pizza.picture });
    base.alt = "";
    wrap.appendChild(base);
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("class", "sliced-cuts");
    svg.setAttribute("aria-hidden", "true");
    var R = (pizza.area && pizza.area.rx ? pizza.area.rx + 9 : 45);
    var step = 360 / slices, start = -90;
    for (var i = 0; i < slices; i++) {
      var a = (start + i * step) * Math.PI / 180;
      var line = document.createElementNS(ns, "line");
      line.setAttribute("x1", "50"); line.setAttribute("y1", "50");
      line.setAttribute("x2", String(50 + R * Math.cos(a))); line.setAttribute("y2", String(50 + R * Math.sin(a)));
      svg.appendChild(line);
    }
    wrap.appendChild(svg);
    if (state.pics) {
      var inner = (pizza.area && pizza.area.rx) || 36;
      // Where the toppings go on one slice: [how far out (0 middle to 1 edge), sideways (part of the slice)].
      var SPOTS = {
        1: [[0.6, 0]],
        2: [[0.45, 0], [0.8, 0]],
        3: [[0.42, 0], [0.76, -0.2], [0.76, 0.2]],
        4: [[0.38, 0], [0.62, -0.2], [0.62, 0.2], [0.88, 0]],
        5: [[0.36, 0], [0.6, -0.21], [0.6, 0.21], [0.86, -0.2], [0.86, 0.2]]
      }[each];
      var pts = [];
      for (var s = 0; s < slices; s++) {
        SPOTS.forEach(function (sp) {
          var ang = (start + (s + 0.5 + sp[1]) * step) * Math.PI / 180;
          pts.push([50 + inner * sp[0] * Math.cos(ang), 50 + inner * sp[0] * Math.sin(ang)]);
        });
      }
      // As big as fits without the toppings piling on top of each other.
      var gap = 99;
      for (var i1 = 0; i1 < pts.length; i1++) for (var j1 = i1 + 1; j1 < pts.length; j1++) {
        gap = Math.min(gap, Math.hypot(pts[i1][0] - pts[j1][0], pts[i1][1] - pts[j1][1]));
      }
      var size = Math.max(5, Math.min(15, gap * 0.95));
      pts.forEach(function (pt) {
        var im = img(t, "sliced-top");
        im.style.left = pt[0] + "%";
        im.style.top = pt[1] + "%";
        im.style.width = size + "%";
        wrap.appendChild(im);
      });
    }
    return wrap;
  }

  // The finished pizza for Show answer: crust, tomato sauce, cheese, then the toppings
  // spread evenly (a sunflower pattern) and mixed, the same way each time.
  function assembledPizza(parts, seed) {
    var wrap = el("div", "assembled");
    var layers = [pizza.picture];
    (pizza.spreads || []).forEach(function (sp) {
      if (sp.id === "tomato-sauce" || sp.id === "cheese") layers.push(sp.picture);
    });
    layers.forEach(function (src) {
      var b = el("img", "assembled-layer");
      b.src = pic({ picture: src });
      b.alt = "";
      b.draggable = false;
      wrap.appendChild(b);
    });
    var r = seed * 9301 + 49297;
    function rand() { r = (r * 9301 + 49297) % 233280; return r / 233280; }
    var items = [];
    parts.forEach(function (x) { for (var k = 0; k < x[1]; k++) items.push(toppings[x[0]]); });
    for (var i = items.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var tmp = items[i]; items[i] = items[j]; items[j] = tmp; }
    var N = items.length, R = ((pizza.area && pizza.area.rx) || 36) * 0.86;
    var turn = rand() * 360;
    var spacing = 2 * R * Math.sqrt(1 / Math.max(1, N)) * 0.95;
    items.forEach(function (t, i) {
      var rad = N === 1 ? 0 : R * Math.sqrt((i + 0.5) / N);
      var ang = (turn + i * 137.508) * Math.PI / 180;
      var im = img(t, "assembled-top");
      im.style.left = (50 + rad * Math.cos(ang)) + "%";
      im.style.top = (50 + rad * Math.sin(ang)) + "%";
      // Big enough to see on the board, small enough not to pile up.
      im.style.width = Math.min((t.size || pizza.toppingSize || 14) * 1.6, spacing) + "%";
      im.style.transform = "translate(-50%, -50%) rotate(" + Math.round(rand() * 360) + "deg)";
      wrap.appendChild(im);
    });
    return wrap;
  }

  /* ---------- The four kinds of problem ---------- */
  // Each gives: text (nodes for the big sentence), said (the sentence spoken),
  // question, sum (the picture row), answer (said and shown when revealed), label (for screen readers).
  var kinds = {
    make: function (p, shown) {
      var total = p.reduce(function (s, x) { return s + x[1]; }, 0);
      var parts = p.map(function (x) { return words(x[1], toppings[x[0]]); });
      var text = [document.createTextNode("Put ")];
      p.forEach(function (x, i) {
        if (i > 0) text.push(document.createTextNode(i === p.length - 1 ? (p.length > 2 ? ", and " : " and ") : ", "));
        text.push(strong(parts[i]));
      });
      text.push(document.createTextNode(" on your pizza."));
      var sum = [];
      p.forEach(function (x, i) {
        if (i > 0) sum.push(sign("+"));
        sum.push(groupBox(toppings[x[0]], x[1]));
      });
      sum.push(sign("="), answerBox(shown, String(total), toppingsWord(total), "in all"));
      var nums = p.map(function (x) { return x[1]; });
      return {
        text: text, said: "Put " + listJoin(parts) + " on your pizza.",
        question: "How many toppings in all?",
        sum: sum, cols: Math.max.apply(null, nums), parts: p.length, finished: p,
        eq: nums.join(" + ") + " = " + total, eqSaid: nums.join(" plus ") + " equals " + total,
        answer: total + " " + toppingsWord(total) + " in all!",
        label: parts.join(" plus ") + " equals " + (shown ? total + " " + toppingsWord(total) : "how many?")
      };
    },
    missing: function (p, shown) {
      var total = p[0], have = toppings[p[1]], n = p[2], need = toppings[p[3]], gap = total - n;
      var text = [document.createTextNode("Your pizza needs "), strong(total + " " + toppingsWord(total)),
        document.createTextNode(". You have "), strong(words(n, have)),
        document.createTextNode(". The rest are " + many(need) + ".")];
      var sum = [groupBox(have, n), sign("+"),
        shown ? groupBox(need, gap, { cls: "group-answer shown" })
              : groupBox(need, 0, { cls: "group-answer", faded: true, onePic: true, numText: "?", name: many(need) }),
        sign("="), groupBox(null, total, { cls: "group-total", numText: String(total), name: toppingsWord(total) })];
      return {
        text: text,
        said: "Your pizza needs " + total + " " + toppingsWord(total) + ". You have " + words(n, have) + ". The rest are " + many(need) + ".",
        question: "How many " + many(need) + " do you need?",
        sum: sum, cols: Math.max(n, shown ? gap : 1), parts: 2, finished: [[p[1], n], [p[3], gap]],
        eq: n + " + " + gap + " = " + total, eqSaid: n + " plus " + gap + " equals " + total,
        answer: words(gap, need) + "!",
        label: words(n, have) + " plus how many " + many(need) + " equals " + total + " " + toppingsWord(total) +
          (shown ? ". Answer: " + words(gap, need) : "")
      };
    },
    groups: function (p, shown) {
      var t = toppings[p[0]], each = p[1], slices = p[2], total = each * slices;
      var text = [document.createTextNode("Your pizza has "), strong(slices + " slices"),
        document.createTextNode(". Put "), strong(shortWords(each, t)), document.createTextNode(" on each slice.")];
      var adds = [];
      for (var i = 0; i < slices; i++) adds.push(each);
      var sum = [slicedPizza(t, each, slices), sign("="),
        answerBox(shown, String(total), total === 1 ? t.name : short(t), "in all")];
      return {
        text: text,
        said: "Your pizza has " + slices + " slices. Put " + shortWords(each, t) + " on each slice.",
        question: "How many " + short(t) + " in all?",
        sum: sum, cols: 1, parts: 1, groups: true,
        eq: adds.join(" + ") + " = " + total + "\n" + slices + " groups of " + each + " = " + total,
        eqSaid: slices + " groups of " + each + " is " + total,
        answer: shortWords(total, t) + " in all!",
        label: "A pizza cut into " + slices + " slices, with " + shortWords(each, t) + " on each slice" +
          (shown ? ". " + shortWords(total, t) + " in all." : ".")
      };
    },
    compare: function (p, shown) {
      var a = toppings[p[0]], n = p[1], rel = p[2], b = toppings[p[3]];
      var relWord = { more: "more", fewer: "fewer", same: "the same number of" }[rel];
      // The sign reads from the first topping to the second: "more peppers than mushrooms" is 5 < ?.
      var relSign = { more: "<", fewer: ">", same: "=" }[rel];
      var relName = { more: "more than", fewer: "fewer than", same: "same as" }[rel];
      var text = [document.createTextNode("Put "), strong(words(n, a)), document.createTextNode(" on your pizza. Now put "),
        strong(relWord + " " + many(b)), document.createTextNode(rel === "same" ? "." : " than " + many(a) + ".")];
      if (rel === "same") text[4] = document.createTextNode(" as " + many(a) + ".");
      var ans, numText, eq;
      if (rel === "more") {
        ans = "Any number more than " + n + ": " + (n + 1) + ", " + (n + 2) + ", " + (n + 3) + " or more " + many(b) + ".";
        numText = (n + 1) + "+"; eq = "more than " + n;
      } else if (rel === "fewer") {
        var opts = [];
        for (var k = 1; k < n; k++) opts.push(k);
        ans = (opts.length > 1 ? "Any number fewer than " + n + ": " + listJoin(opts, " or ") : "Just 1") + " " + (opts.length > 1 ? many(b) : b.name) + ".";
        numText = opts.length > 1 ? "1–" + (n - 1) : "1"; eq = "fewer than " + n;
      } else {
        ans = words(n, b) + ", the same as the " + many(a) + ".";
        numText = String(n); eq = n + " = " + n;
      }
      var sum = [groupBox(a, n), el("span", "sign sign-rel", relSign),
        shown ? groupBox(b, 0, { cls: "group-answer shown", onePic: true, numText: numText, name: many(b) })
              : groupBox(b, 0, { cls: "group-answer", faded: true, onePic: true, numText: "?", name: many(b) })];
      return {
        text: text,
        said: "Put " + words(n, a) + " on your pizza. Now put " + relWord + " " + many(b) + (rel === "same" ? " as " : " than ") + many(a) + ".",
        question: "How many " + many(b) + " could you put on?",
        sum: sum, cols: n, parts: 2, relName: relName,
        finished: [[p[0], n], [p[3], rel === "more" ? n + 1 : rel === "fewer" ? n - 1 : n]], joiner: relSign, noTotal: true,
        eq: eq, eqSaid: "",
        answer: ans,
        label: words(n, a) + ", then " + relName + " that many " + many(b) + (shown ? ". " + ans : ".")
      };
    }
  };

  /* ---------- The slide ---------- */
  var index = 0, answerShown = false;
  function list() { return state.sets[state.kind]; }
  function current() { return kinds[state.kind](list()[index], answerShown); }

  function render() {
    var l = list();
    if (index >= l.length) index = l.length - 1;
    if (index < 0) index = 0;
    var s = current();
    $("slide-count").textContent = (index + 1) + " of " + l.length;
    $("slide-count").setAttribute("aria-label", KIND_NAMES[state.kind] + ": problem " + (index + 1) + " of " + l.length);
    root.classList.toggle("no-words", !state.words);
    var text = $("slide-text");
    text.textContent = "";
    s.text.forEach(function (n) { text.appendChild(n); });
    var sum = $("sum");
    sum.textContent = "";
    sum.className = "sum" + (state.pics ? "" : " no-pics") + (s.groups ? " sum-groups" : "");
    sum.style.setProperty("--cols", String(Math.max(1, Math.min(5, s.cols))));
    sum.style.setProperty("--parts", String(s.parts));
    sum.setAttribute("aria-label", s.label);
    if (answerShown && s.finished) {
      // Big reveal: the finished pizza in the middle, with a short strip of the numbers under it.
      sum.classList.add("reveal");
      sum.appendChild(assembledPizza(s.finished, index + 1 + KINDS.indexOf(state.kind) * 17));
      var strip = el("div", "strip");
      var total = 0;
      s.finished.forEach(function (x, i) {
        if (i > 0) strip.appendChild(el("span", "strip-sign", s.joiner || "+"));
        var item = el("span", "strip-item");
        item.appendChild(img(toppings[x[0]]));
        item.appendChild(el("span", "strip-num", String(x[1])));
        strip.appendChild(item);
        total += x[1];
      });
      if (!s.noTotal) {
        strip.appendChild(el("span", "strip-sign", "="));
        strip.appendChild(el("span", "strip-num strip-total", String(total)));
      }
      sum.appendChild(strip);
    } else {
      s.sum.forEach(function (n) { sum.appendChild(n); });
    }
    $("slide-question").textContent = s.question;
    var a = $("slide-answer");
    a.hidden = !answerShown || !state.words;
    a.textContent = "";
    if (answerShown && state.words) {
      if (s.eq && state.kind !== "compare") a.appendChild(el("span", "eq", s.eq));
      a.appendChild(el("span", "ans", s.answer));
    }
    $("btn-answer").setAttribute("aria-pressed", answerShown ? "true" : "false");
    $("answer-label").textContent = answerShown ? "Hide answer" : "Show answer";
    $("btn-back").disabled = index === 0;
    $("next-label").textContent = index === l.length - 1 ? "Start over" : "Next";
    document.querySelectorAll("#kinds .btn").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-kind") === state.kind ? "true" : "false");
    });
    fit();
  }

  // Make the pictures as big as the screen allows: try sizes until the slide just fits.
  function fit() {
    var slide = $("slide"), sum = $("sum");
    if (!slide.clientHeight) return;
    var lo = 24, hi = 420;
    function fits(px) {
      sum.style.setProperty("--pic", px + "px");
      return slide.scrollHeight <= slide.clientHeight + 1 && sum.scrollWidth <= sum.clientWidth + 1 &&
        slide.scrollWidth <= slide.clientWidth + 1;
    }
    if (fits(hi)) return;
    for (var i = 0; i < 9; i++) {
      var mid = Math.floor((lo + hi) / 2);
      if (fits(mid)) lo = mid; else hi = mid;
    }
    fits(lo);
  }
  var fitTimer = 0;
  window.addEventListener("resize", function () { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 80); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  window.addEventListener("load", fit);
  function spokenAnswer(s) {
    return (s.eqSaid ? s.eqSaid + ". " : "") + s.answer;
  }
  function readAloud() {
    var s = current();
    var t = "Problem " + (index + 1) + ". " + s.said + " " + s.question;
    if (answerShown) t += " " + spokenAnswer(s);
    speak(t);
  }
  function go(to) {
    var n = list().length;
    index = (to + n) % n;
    answerShown = false;
    if (synth) synth.cancel();
    render();
    var s = current();
    announce("Problem " + (index + 1) + " of " + n + ". " + s.said + " " + s.question);
  }
  function toggleAnswer() {
    answerShown = !answerShown;
    render();
    if (answerShown) {
      var t = spokenAnswer(current());
      announce(t);
      speak(t);
    }
  }
  function setKind(k) {
    if (KINDS.indexOf(k) < 0) return;
    state.kind = k;
    index = 0;
    answerShown = false;
    if (synth) synth.cancel();
    save();
    render();
    announce(KIND_NAMES[k] + ". " + list().length + " problems.");
  }

  $("btn-back").addEventListener("click", function () { if (index > 0) go(index - 1); });
  $("btn-next").addEventListener("click", function () { go(index + 1); });
  $("btn-answer").addEventListener("click", toggleAnswer);
  $("btn-read").addEventListener("click", readAloud);
  document.querySelectorAll("#kinds .btn").forEach(function (b) {
    b.addEventListener("click", function () { setKind(b.getAttribute("data-kind")); });
  });

  // Board clickers send Page Down / Page Up; arrow keys work too.
  document.addEventListener("keydown", function (e) {
    if (openPanel || e.altKey || e.ctrlKey || e.metaKey) return;
    var tag = (e.target && e.target.tagName) || "";
    if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
    var k = e.key;
    if (k === "ArrowRight" || k === "PageDown") { e.preventDefault(); go(index + 1); }
    else if (k === "ArrowLeft" || k === "PageUp") { e.preventDefault(); if (index > 0) go(index - 1); }
    else if (k === "a" || k === "A") { toggleAnswer(); }
    else if (k === "r" || k === "R") { readAloud(); }
    else if (k === "Home") { e.preventDefault(); go(0); }
  });

  /* ---------- Change problems ---------- */
  function numberSelect(value, label, from, to) {
    var s = el("select");
    s.setAttribute("aria-label", label);
    for (var n = from; n <= to; n++) {
      var o = el("option", null, String(n));
      o.value = String(n);
      s.appendChild(o);
    }
    s.value = String(value);
    return s;
  }
  function toppingSelect(value, label, allowNone) {
    var s = el("select");
    s.setAttribute("aria-label", label);
    if (allowNone) {
      var none = el("option", null, "None");
      none.value = "";
      s.appendChild(none);
    }
    pizza.toppings.forEach(function (t) {
      var o = el("option", null, many(t));
      o.value = t.id;
      s.appendChild(o);
    });
    s.value = value || "";
    return s;
  }
  function wordSelect(value, label, choices) {
    var s = el("select");
    s.setAttribute("aria-label", label);
    choices.forEach(function (c) {
      var o = el("option", null, c[1]);
      o.value = c[0];
      s.appendChild(o);
    });
    s.value = value;
    return s;
  }
  function row(nodes) {
    var r = el("div", "edit-row");
    nodes.forEach(function (n) { r.appendChild(typeof n === "string" ? el("span", "edit-word", n) : n); });
    return r;
  }
  function firstUnused(used) {
    return IDS.filter(function (id) { return used.indexOf(id) < 0; })[0] || IDS[0];
  }
  function on(sel, fn) { sel.addEventListener("change", function () { fn(sel.value); changed(sel); }); }

  // The rows for one problem in the editor.
  var editors = {
    make: function (p, name) {
      var rows = [];
      for (var i = 0; i < MAX_PARTS; i++) {
        var part = p[i];
        // Show the toppings in use, plus one "None" row to add another.
        if (!part && i > p.length) break;
        var what = name + ", topping " + (i + 1);
        var ts = toppingSelect(part ? part[0] : "", what, i > 0);
        var ns = numberSelect(part ? part[1] : 2, what + ", how many", 1, MAX_COUNT);
        ns.disabled = !part;
        (function (i, ts, ns) {
          on(ts, function (v) {
            if (!v) p.splice(i, 1);
            else if (p[i]) p[i][0] = v;
            else p.push([v, Number(ns.value)]);
          });
          on(ns, function (v) { if (p[i]) p[i][1] = Number(v); });
        })(i, ts, ns);
        rows.push(row([ns, ts]));
      }
      return rows;
    },
    missing: function (p, name) {
      var total = numberSelect(p[0], name + ", toppings needed", 2, MAX_COUNT);
      var n = numberSelect(p[2], name + ", how many you have", 1, p[0] - 1);
      var have = toppingSelect(p[1], name + ", topping you have");
      var need = toppingSelect(p[3], name + ", topping to find");
      on(total, function (v) { p[0] = Number(v); if (p[2] >= p[0]) p[2] = p[0] - 1; });
      on(n, function (v) { p[2] = Number(v); });
      on(have, function (v) { p[1] = v; if (p[3] === v) p[3] = firstUnused([v]); });
      on(need, function (v) { p[3] = v; if (p[1] === v) p[1] = firstUnused([v]); });
      return [row(["Needs", total, "toppings"]), row(["Has", n, have]), row(["The rest are", need])];
    },
    groups: function (p, name) {
      var slices = numberSelect(p[2], name + ", slices", 2, MAX_SLICES);
      var each = numberSelect(p[1], name + ", on each slice", 1, MAX_EACH);
      var t = toppingSelect(p[0], name + ", topping");
      on(slices, function (v) { p[2] = Number(v); });
      on(each, function (v) { p[1] = Number(v); });
      on(t, function (v) { p[0] = v; });
      return [row([slices, "slices"]), row([each, t, "on each slice"])];
    },
    compare: function (p, name) {
      var n = numberSelect(p[1], name + ", how many first", 1, MAX_COUNT);
      var a = toppingSelect(p[0], name + ", first topping");
      var rel = wordSelect(p[2], name + ", more or fewer", [["more", "more"], ["fewer", "fewer"], ["same", "the same number of"]]);
      var b = toppingSelect(p[3], name + ", second topping");
      on(n, function (v) { p[1] = Number(v); if (p[2] === "fewer" && p[1] < 2) p[1] = 2; });
      on(a, function (v) { p[0] = v; if (p[3] === v) p[3] = firstUnused([v]); });
      on(rel, function (v) { p[2] = v; if (v === "fewer" && p[1] < 2) p[1] = 2; });
      on(b, function (v) { p[3] = v; if (p[0] === v) p[0] = firstUnused([v]); });
      return [row(["Put", n, a]), row(["Then", rel, b])];
    }
  };
  function totalLine(p) {
    var s = kinds[state.kind](p, true);
    return "Answer: " + s.answer.replace(/!$/, "");
  }
  var NEW = {
    make: function () { return [["pepperoni", 2], ["mushroom", 3]]; },
    missing: function () { return [6, "pepperoni", 2, "olive"]; },
    groups: function () { return ["pepperoni", 2, 3]; },
    compare: function () { return ["mushroom", 4, "more", "olive"]; }
  };

  function buildEditor() {
    var listEl = $("edit-list");
    listEl.textContent = "";
    $("edit-title").textContent = "Change problems: " + KIND_NAMES[state.kind];
    var l = list();
    l.forEach(function (p, pi) {
      var li = el("li", "edit-item");
      var fs = el("fieldset");
      var name = "Problem " + (pi + 1);
      fs.appendChild(el("legend", null, name));
      editors[state.kind](p, name).forEach(function (r) { fs.appendChild(r); });
      fs.appendChild(el("p", "edit-total", totalLine(p)));
      if (l.length > 1) {
        var rm = el("button", "btn btn-small", "Remove problem " + (pi + 1));
        rm.type = "button";
        rm.addEventListener("click", function () {
          l.splice(pi, 1);
          changed($("btn-add"));
        });
        fs.appendChild(rm);
      }
      li.appendChild(fs);
      listEl.appendChild(li);
    });
    $("btn-add").disabled = l.length >= MAX_PROBLEMS;
    $("set-pics").checked = state.pics;
    $("set-contrast").checked = state.contrast;
    $("set-words").checked = state.words;
    $("share-link").value = shareLink();
  }
  function changed(focusAfter) {
    state.sets[state.kind] = clean(state.kind, list());
    save();
    answerShown = false;
    render();
    // Rebuild the list (numbers allowed can change), keeping focus on the same control.
    var label = focusAfter && focusAfter.getAttribute && focusAfter.getAttribute("aria-label");
    buildEditor();
    var again = label && document.querySelector('#edit-list [aria-label="' + label + '"]');
    (again || focusAfter || $("edit-title")).focus();
  }
  $("btn-add").addEventListener("click", function () {
    var l = list();
    if (l.length >= MAX_PROBLEMS) return;
    l.push(NEW[state.kind]());
    changed(null);
    var fs = document.querySelectorAll("#edit-list fieldset");
    var last = fs[fs.length - 1];
    var first = last && last.querySelector("select");
    if (first) first.focus();
  });
  $("btn-reset").addEventListener("click", function () {
    state.sets[state.kind] = clean(state.kind, copy(START[state.kind]));
    index = 0;
    changed($("btn-reset"));
  });
  $("set-pics").addEventListener("change", function (e) { state.pics = e.target.checked; save(); render(); $("share-link").value = shareLink(); });
  $("set-words").addEventListener("change", function (e) { state.words = e.target.checked; save(); render(); $("share-link").value = shareLink(); });
  $("set-contrast").addEventListener("change", function (e) {
    state.contrast = e.target.checked;
    root.classList.toggle("hc", state.contrast);
    save();
  });
  $("btn-copy").addEventListener("click", function () {
    var input = $("share-link"), msg = $("copied");
    function done() { msg.textContent = "Link copied."; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(input.value).then(done, function () { input.select(); msg.textContent = "Press and hold the link to copy it."; });
    } else {
      input.select();
      try { document.execCommand("copy"); done(); } catch (e) { msg.textContent = "Press and hold the link to copy it."; }
    }
  });

  /* ---------- Panels ---------- */
  var openPanel = null, opener = null;
  function showPanel(id, from) {
    openPanel = $(id);
    opener = from || null;
    if (id === "panel-edit") buildEditor();
    $("copied").textContent = "";
    openPanel.hidden = false;
    var h = openPanel.querySelector("h2");
    if (h) h.focus();
  }
  function hidePanel() {
    if (!openPanel) return;
    openPanel.hidden = true;
    openPanel = null;
    if (opener) opener.focus();
  }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", hidePanel); });
  document.querySelectorAll(".overlay").forEach(function (o) {
    o.addEventListener("click", function (e) { if (e.target === o) hidePanel(); });
  });
  document.addEventListener("keydown", function (e) {
    if (!openPanel) return;
    if (e.key === "Escape") { hidePanel(); return; }
    if (e.key !== "Tab") return;
    // Keep Tab inside the open panel.
    var f = Array.prototype.filter.call(
      openPanel.querySelectorAll("button, select, input, [tabindex]"),
      function (x) { return !x.disabled && x.offsetParent !== null && x.tabIndex >= 0; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  $("btn-edit").addEventListener("click", function (e) { showPanel("panel-edit", e.currentTarget); });

  /* ---------- Full screen (the slide and the buttons under it stay) ---------- */
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    return !!((root.requestFullscreen || root.webkitRequestFullscreen) &&
              (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  }
  function updateFs() {
    var on = !!fsElement();
    root.classList.toggle("is-fullscreen", on);
    $("btn-exit-fs").hidden = !on;
    $("fullscreen-label").textContent = on ? "Exit full screen" : "Full screen";
    setTimeout(fit, 120);
  }
  function toggleFs(e) {
    if (fsElement()) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { var r = exit.call(document); if (r && r.catch) r.catch(function () {}); }
      return;
    }
    var btn = e.currentTarget;
    if (!fsSupported()) { showPanel("panel-fullscreen", btn); return; }
    try {
      var req = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen();
      if (req && req.catch) req.catch(function () { showPanel("panel-fullscreen", btn); });
    } catch (err) { showPanel("panel-fullscreen", btn); }
  }
  $("btn-fullscreen").addEventListener("click", toggleFs);
  $("btn-exit-fs").addEventListener("click", toggleFs);
  document.addEventListener("fullscreenchange", updateFs);
  document.addEventListener("webkitfullscreenchange", updateFs);

  root.classList.toggle("hc", state.contrast);
  render();
})();

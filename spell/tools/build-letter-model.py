import re, sys, json, collections, os
src = sys.argv[1]; out = sys.argv[2]
books = ["austen-emma","austen-persuasion","austen-sense","bryant-stories","burgess-busterbrown","carroll-alice",
         "chesterton-ball","chesterton-brown","chesterton-thursday","edgeworth-parents","melville-moby_dick"]
wc = collections.Counter()
shown_as = collections.defaultdict(collections.Counter)  # dont -> don't
for b in books:
    t = open(os.path.join(src, b + ".txt"), encoding="utf-8", errors="replace").read().lower()
    t = t.replace("’", "'")
    for w in re.findall(r"[a-z]+(?:'[a-z]+)?", t):
        if "'" in w: shown_as[w.replace("'", "")][w] += 1
        w = w.replace("'", "")
        if (len(w) > 1 or w in ("a", "i")) and len(w) <= 20: wc[w] += 1
# Everyday words students say (core vocabulary), added so they count like common book words.
core = """i you me my it is a the and to want like more go stop help yes no not do don't can play eat drink
mom dad mum home school friend toilet bathroom hurt sad happy mad tired hungry thirsty please thank thanks
hi hello bye love good bad all done finished again turn look see come get give make open need feel what where
who when why how this that here there now later music ipad game tv watch read book outside inside sleep""".split()
top = wc.most_common(1)[0][1]
for w0 in core:
    w = w0.replace("'", "")
    wc[w] += max(wc[w], top // 40)
    if w0 != w: shown_as[w][w0] += wc[w]
N = [collections.defaultdict(collections.Counter) for _ in range(4)]
for w, c in wc.items():
    s = "^" + w
    for i in range(1, len(s) + 1):
        nxt = s[i] if i < len(s) else "_"
        for k in (1, 2, 3):
            if i - k < 0: break
            ctx = s[i - k:i]
            N[k][ctx][nxt] += c
            if ctx[0] == "^": break  # do not reach before the start of the word
MIN = {1: 50, 2: 200, 3: 400}
model = {}
for k in (1, 2, 3):
    for ctx, cnt in N[k].items():
        tot = sum(cnt.values())
        if tot < MIN[k]: continue
        parts = []
        for ch, n in cnt.most_common():
            p = round(1000 * n / tot)
            if p < 3: break
            parts.append(ch + str(p))
        if parts: model[ctx] = "".join(parts)
js = ("/* Smart letter order: which letter usually comes next in English.\n"
      "   Made by spell/tools/build-letter-model.py from public domain books (Project Gutenberg, NLTK copies)\n"
      "   plus everyday words students say. Key: the last 1-3 letters of the word (^ = start of the word).\n"
      "   Value: next letters with how often they come next, per 1000 (_ = the word ends: Space). */\n"
      "window.LETTER_MODEL = " + json.dumps(model, separators=(",", ":"), sort_keys=True) + ";\n")
# Word guesses: the most common words, most common first (no one-letter words but a and I).
def shown(w):
    f = shown_as.get(w)
    return f.most_common(1)[0][0] if f and f.most_common(1)[0][1] * 2 > wc[w] else w
words = [shown(w) for w, c in wc.most_common() if c >= 8 and (len(w) > 1)][:5000]
js += ("/* Word guesses: common words, most common first. */\n"
       "window.WORD_LIST = \"" + " ".join(words).replace("'", "\\'") + "\";\n")
open(out, "w").write(js)
print("words", len(words), words[:40])
print(len(model), "contexts", len(js), "bytes", len(wc), "words")
print("^th", model.get("^th")); print("^", model.get("^")); print("q", model.get("q")); print("^wa", model.get("^wa"))

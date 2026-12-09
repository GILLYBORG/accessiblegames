# Picture symbols for the word guesses: maps a common word to a Mulberry symbol (../stamps/symbols/mulberry/).
# Usage: python3 spell/tools/build-word-symbols.py  (run from the repo root, after build-letter-model.py)
import json, re
idx = json.load(open("stamps/symbols/mulberry/index.json"))
words = re.search(r'WORD_LIST = "([^"]*)"', open("spell/js/letter-model.js").read()).group(1).replace("\\'", "'").split()
best = {}
for sid, name, cat, tags in idx["symbols"]:
    if cat == 0: continue  # alphabet letters
    n = name.lower().strip()
    if " " in n or "-" in n: continue
    rank = 0 if sid == n else 1 if sid == "to_" + n else 2 if re.fullmatch(re.escape(n) + r"_\w+", sid) else 3
    if n not in best or rank < best[n][0]: best[n] = (rank, sid)
SKIP = {"a", "i", "the", "it", "is", "be", "to", "of", "and", "an", "in", "on", "at", "or", "as", "so", "if", "by", "for"}
out = {}
for w in words:
    p = w.replace("'", "")
    if p in SKIP: continue
    hit = best.get(p) or (best.get(p[:-1]) if p.endswith("s") and len(p) > 3 else None)
    if hit: out[p] = hit[1]
open("spell/js/word-symbols.js", "w").write(
    "/* Picture symbols for word guesses: Mulberry Symbols by Steve Lee (mulberrysymbols.org), CC BY-SA 4.0.\n"
    "   Made by spell/tools/build-word-symbols.py. Pictures are in ../stamps/symbols/mulberry/<name>.svg. */\n"
    "window.WORD_SYMBOLS = " + json.dumps(out, separators=(",", ":"), sort_keys=True) + ";\n")
print(len(out), [ (k, out[k]) for k in list(out)[:60]])

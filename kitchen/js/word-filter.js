/* Kitchen Math: a kind filter for "Write a name".
   Students type a name or word to pipe in icing. Words on these lists are not
   allowed: the game says "Let's pick a different word" and never says the word.

   The words are written BACKWARDS here, so this file is not a list of rude words
   to anyone who opens it. To add one, write it in capitals, backwards.
   - anywhere: blocked even inside a longer word (FUCK in FUCKING).
   - whole:    blocked only as a whole word, so real names that contain them are
               fine (ASS in CASSIE, DICK in DICKSON, HELL in HELLO, TIT in TITUS).
   Repeated letters (FUUUCK) and spaced-out letters (F U C K) are caught too. */
(function () {
  "use strict";
  var ANYWHERE = ["KCUF", "KUF", "TIHS", "TNUC", "HCTIB", "REGGIN", "AGGIN", "EROHW", "TULS", "TOGGAF", "DRATER", "DRATSAB", "ELOHSSA", "SSAKCAJ", "SSABMUD", "SSADAB", "ODLID", "SINEP", "ANIGAV", "NROP", "ZZIJ", "KNAW", "TAWT", "SKCOLLOB", "KCABTEW", "YSSUP", "FREHTOM", "SEIBOOB", "SEITTIT", "BOJWOLB", "BOJDNAH", "TILC", "MUTORCS", "MREPS", "EHCUOD", "KNAKS", "TNVC", "TNVK", "KCVF", "KCUHP", "KUHP", "KUCF", "HCTAIB", "HCTOIB", "HCTOEB", "HCTYB", "ETYHS"];
  var WHOLE = ["SSA", "SESSA", "ESRA", "KCID", "SKCID", "KCOC", "SKCOC", "KCIRP", "TIT", "STIT", "YTTIT", "BOOB", "SBOOB", "MUC", "XES", "YXES", "EDUN", "DEKAN", "YNROH", "LANA", "SUNA", "RENOB", "GAF", "SGAF", "EKYD", "CIPS", "KNIHC", "EKIK", "YNNART", "NOOC", "KOOG", "IKAP", "EOH", "SEOH", "SSIP", "DESSIP", "NMAD", "LLEH", "PARC", "REGGUB", "IZAN", "RELTIH", "EPAR", "TSIPAR", "FTW", "UFTS", "KCF", "CUF", "THS", "HCIB", "SYK", "DRUT", "KCUS", "SKCUS", "TTUB", "ELOHTTUB", "EEP", "OOP", "QUF", "TYHS", "KCOK", "KOC", "KID", "ZZA", "ZBOOB", "ZTIT", "YTNUC", "TNUK", "STNUK", "TNUQ", "STNUQ"];
  function back(s) { return s.split("").reverse().join(""); }
  function squeeze(s) { return s.replace(/(.)\1+/g, "$1"); }
  var any = ANYWHERE.map(function (w) { return squeeze(back(w)); });
  var whole = WHOLE.map(back);
  function wholeHit(tok) {
    if (!tok) return false;
    var sq = squeeze(tok);
    return whole.some(function (w) { return tok === w || (sq === squeeze(w) && tok.length >= w.length); });
  }
  // true when the text should not be piped
  function isBlocked(text) {
    var t = String(text || "").toUpperCase().replace(/[^A-Z ]/g, "").replace(/\s+/g, " ").trim();
    if (!t) return false;
    var tokens = t.split(" "), joined = t.replace(/ /g, "");
    var sqJoined = squeeze(joined);
    if (any.some(function (w) { return sqJoined.indexOf(w) >= 0; })) return true;
    if (tokens.some(wholeHit)) return true;
    // letters typed in pieces: "AS S", "D I C K"
    if (tokens.length > 1 && wholeHit(joined)) return true;
    for (var i = 0; i < tokens.length; i++) {
      for (var j = i + 2; j <= tokens.length; j++) {
        if (wholeHit(tokens.slice(i, j).join(""))) return true;
      }
    }
    return false;
  }
  window.KitchenWordFilter = { isBlocked: isBlocked };
})();

/* MédiJ · lecture des anciens PowerPoint (.ppt, 97-2003) directement sur le téléphone.
   lirePpt(ArrayBuffer) -> [{ text, img: Uint8Array|null, type }] , une entrée par diapo. */
(function (g) {
  "use strict";
  function cfb(buf) {
    var u = new Uint8Array(buf), v = new DataView(buf), sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    if (u.length < 1536 || sig.some(function (b, i) { return u[i] !== b; })) throw new Error("ce fichier n'est pas un PowerPoint");
    var ss = 1 << v.getUint16(30, true), ms = 1 << v.getUint16(32, true), per = ss / 4, END = 0xFFFFFFFA, max = Math.ceil(u.length / ss) + 1;
    var off = function (s) { return (s + 1) * ss; }, fatS = [], i, s, n;
    for (i = 0; i < 109; i++) { s = v.getUint32(76 + i * 4, true); if (s < END) fatS.push(s); }
    for (s = v.getUint32(68, true), n = 0; s < END && n < max && off(s) + ss <= u.length; n++) {
      for (i = 0; i < per - 1; i++) { var x = v.getUint32(off(s) + i * 4, true); if (x < END) fatS.push(x); }
      s = v.getUint32(off(s) + (per - 1) * 4, true);
    }
    var fat = [];
    fatS.forEach(function (f) { for (var k = 0; k < per; k++) fat.push(off(f) + k * 4 + 4 <= u.length ? v.getUint32(off(f) + k * 4, true) : 0xFFFFFFFF); });
    var chain = function (st) { var P = [], c = 0; while (st < END && c++ < max && off(st) < u.length) { P.push(u.subarray(off(st), Math.min(off(st) + ss, u.length))); st = fat[st]; } var L = P.reduce(function (a, p) { return a + p.length; }, 0), o = new Uint8Array(L), q = 0; P.forEach(function (p) { o.set(p, q); q += p.length; }); return o; };
    var dir = chain(v.getUint32(48, true)), dv = new DataView(dir.buffer), mf = chain(v.getUint32(60, true)), mfv = new DataView(mf.buffer), E = {}, root = null;
    for (i = 0; i + 128 <= dir.length; i += 128) {
      var nl = dv.getUint16(i + 64, true), nm = ""; for (var k = 0; k < Math.min(nl, 64) - 2; k += 2) nm += String.fromCharCode(dv.getUint16(i + k, true));
      var e = { s: dv.getUint32(i + 116, true), n: dv.getUint32(i + 120, true) }, t = dir[i + 66]; if (t === 5) root = e; else if (t === 2 && !E[nm]) E[nm] = e;
    }
    var mini = root ? chain(root.s) : new Uint8Array(0), cut = v.getUint32(56, true);
    return function (name) {
      var f = E[name]; if (!f) return null; if (f.n >= cut) return chain(f.s).slice(0, f.n);
      var o = new Uint8Array(f.n), q = 0, st = f.s; while (st < END && q < f.n && st * 4 + 4 <= mf.length) { var p = mini.subarray(st * ms, Math.min(st * ms + ms, st * ms + f.n - q)); o.set(p, q); q += ms; st = mfv.getUint32(st * 4, true); } return o;
    };
  }
  function lirePpt(buf) {
    var get = cfb(buf), D = get("PowerPoint Document"); if (!D) throw new Error("ce fichier n'est pas un PowerPoint");
    var v = new DataView(D.buffer, D.byteOffset, D.length), cu = get("Current User"), pics = get("Pictures");
    var rec = function (o) { if (o + 8 > D.length) return null; var vi = v.getUint16(o, true), l = v.getUint32(o + 4, true); return { v: vi & 15, i: vi >> 4, t: v.getUint16(o + 2, true), a: o + 8, z: Math.min(o + 8 + l, D.length) }; };
    var walk = function (a, z, fn) { while (a + 8 <= z) { var r = rec(a); if (!r) return; if (fn(r) !== false && r.v === 15) walk(r.a, r.z, fn); a = r.z; } };
    var txt = function (r) { var s = "", k; if (r.t === 4000) for (k = r.a; k + 1 < r.z; k += 2) s += String.fromCharCode(v.getUint16(k, true)); else s = new TextDecoder("windows-1252").decode(D.subarray(r.a, r.z)); return s.replace(/[\r\v\x0b]/g, "\n").replace(/[\x00-\x08\x0c\x0e-\x1f]/g, " "); };
    /* numéros internes -> position de chaque diapo, en partant du dernier enregistrement du fichier */
    var P = {}, docRef = 0, S = [], docs = [], bse = [];
    if (cu && cu.length >= 20) {
      var cv = new DataView(cu.buffer, cu.byteOffset); if (cv.getUint32(12, true) === 0xF3D1C4DF) throw new Error("ce PowerPoint est protégé par un mot de passe");
      var ed = cv.getUint32(16, true), n = 0;
      while (ed && n++ < 500) {
        var r = rec(ed); if (!r || r.t !== 4085) break; if (!docRef) docRef = v.getUint32(r.a + 16, true);
        var d = rec(v.getUint32(r.a + 12, true)); if (d && d.t === 6002) for (var a = d.a; a + 4 <= d.z;) { var h = v.getUint32(a, true), id = h & 0xFFFFF, c = h >>> 20; a += 4; for (var k = 0; k < c && a + 4 <= d.z; k++, a += 4) if (!(id + k in P)) P[id + k] = v.getUint32(a, true); }
        ed = v.getUint32(r.a + 8, true);
      }
    }
    var doc = docRef in P ? rec(P[docRef]) : null;
    if (!doc || doc.t !== 1000) { doc = null; walk(0, D.length, function (r) { if (r.t === 1000) docs.push(r); return false; }); doc = docs.pop() || null; }
    var ajoute = function (s, r) { if (r.t === 4000 || r.t === 4008) txt(r).split("\n").forEach(function (l) { l = l.replace(/\s+/g, " ").trim(); if (l && l !== "*" && s.L.indexOf(l) < 0) s.L.push(l); }); };
    var contenu = function (s, r) { walk(r.a, r.z, function (x) { ajoute(s, x); if (x.t === 0xF00B) for (var q = 0; q < x.i && x.a + q * 6 + 6 <= x.z; q++) if ((v.getUint16(x.a + q * 6, true) & 0x3FFF) === 0x0104) s.pib.push(v.getUint32(x.a + q * 6 + 2, true)); }); };
    if (doc) walk(doc.a, doc.z, function (r) {
      if (r.t === 0xF007) { bse.push(r.a + 32 <= r.z ? v.getUint32(r.a + 28, true) : -1); return false; }
      if (r.t !== 4080) return true; if (r.i !== 0) return false;
      var cur = null; walk(r.a, r.z, function (x) { if (x.t === 1011) S.push(cur = { p: v.getUint32(x.a, true), L: [], pib: [] }); else if (cur) ajoute(cur, x); }); return false;
    });
    S.forEach(function (s) { var r = s.p in P ? rec(P[s.p]) : null; if (r && r.t === 1006) contenu(s, r); });
    if (!S.some(function (s) { return s.L.length || s.pib.length; })) { S = []; walk(0, D.length, function (r) { if (r.t === 1006) { var s = { L: [], pib: [] }; contenu(s, r); S.push(s); } return false; }); }
    var image = function (n) {
      var o = bse[n - 1]; if (!pics || o == null || o < 0 || o + 8 > pics.length) return null;
      var w = new DataView(pics.buffer, pics.byteOffset), i = w.getUint16(o, true) >> 4, t = w.getUint16(o + 2, true), l = w.getUint32(o + 4, true);
      var jpg = t === 0xF01D || t === 0xF02A; if (!jpg && t !== 0xF01E) return null;
      return { b: pics.slice(o + 8 + (i & 1 ? 33 : 17), o + 8 + l), t: jpg ? "image/jpeg" : "image/png" };
    };
    return S.map(function (s) { var m = null; s.pib.forEach(function (n) { var x = image(n); if (x && x.b.length > 8000 && (!m || x.b.length > m.b.length)) m = x; }); return { text: s.L.join("\n"), img: m && m.b, type: m && m.t }; });
  }
  g.lirePpt = lirePpt;
})(typeof window !== "undefined" ? window : globalThis);

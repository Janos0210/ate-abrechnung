/* TE - Abrechnung · kleiner PDF-Generator (A4, Barlow eingebettet, offline) */
(function () {
  'use strict';
  var W = 595.28, H = 841.89, M = 46;
  var C = {
    orange: [0.941, 0.267, 0.031], ink: [0.078, 0.078, 0.078], muted: [0.38, 0.38, 0.38],
    grey: [0.949, 0.949, 0.949], line: [0.82, 0.82, 0.82], accent: [0.729, 0.204, 0], white: [1, 1, 1]
  };

  // ---- WinAnsi-Kodierung ----
  var WIN = {};
  for (var i = 32; i < 127; i++) WIN[i] = i;
  for (i = 161; i < 256; i++) WIN[i] = i;
  var EXTRA = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88,
    0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94,
    0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  for (var k in EXTRA) WIN[k] = EXTRA[k];
  var NOGLYPH = { 0x83: 1, 0x86: 1, 0x87: 1, 0x89: 1, 0x8A: 1, 0x8E: 1, 0x9A: 1, 0x9E: 1, 0x9F: 1 };
  function enc(str) {
    var out = [];
    for (var ch of String(str)) {
      var cp = ch.codePointAt(0), b = WIN[cp];
      if (b === undefined || NOGLYPH[b]) {
        var base = ch.normalize('NFD').charCodeAt(0);
        if (base !== cp && base >= 32 && base < 127) { out.push(base); continue; }
        if (NOGLYPH[b]) b = undefined;
      }
      if (b === undefined) {
        if (cp === 0xA0 || cp === 0x202F || cp === 0x2009 || cp === 0x2007 || cp === 9) b = 32;
        else if (cp === 0x2212 || cp === 0x2010 || cp === 0x2011) b = 45;
        else if (cp === 10 || cp === 13) b = 32;
        else b = 63;
      }
      out.push(b);
    }
    return out;
  }
  function lit(bytes) {
    var s = '(';
    for (var j = 0; j < bytes.length; j++) {
      var b = bytes[j];
      if (b === 40 || b === 41 || b === 92) s += '\\' + String.fromCharCode(b);
      else if (b < 32 || b > 126) s += '\\' + ('00' + b.toString(8)).slice(-3);
      else s += String.fromCharCode(b);
    }
    return s + ')';
  }
  function u16(s) {
    var h = '<FEFF';
    for (var j = 0; j < s.length; j++) h += ('000' + s.charCodeAt(j).toString(16)).slice(-4).toUpperCase();
    return h + '>';
  }
  function b64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var j = 0; j < bin.length; j++) u[j] = bin.charCodeAt(j); return u; }
  function ascii(s) { var u = new Uint8Array(s.length); for (var j = 0; j < s.length; j++) u[j] = s.charCodeAt(j) & 255; return u; }
  var FONTKEY = { R: 'F1', B: 'F2', D: 'F3' };
  var cache = null;
  function assets() {
    if (cache) return cache;
    var A = self.PDF_ASSETS;
    cache = { fonts: {}, logo: { w: A.logo.w, h: A.logo.h, data: b64(A.logo.data) } };
    for (var f in A.fonts) cache.fonts[f] = Object.assign({}, A.fonts[f], { bin: b64(A.fonts[f].data) });
    return cache;
  }
  function width(str, font, size, spacing) {
    var w = assets().fonts[font].widths, bytes = enc(str), t = 0;
    for (var j = 0; j < bytes.length; j++) t += w[bytes[j] - 32] || 0;
    return t * size / 1000 + (spacing || 0) * Math.max(0, bytes.length - 1);
  }
  function wrap(str, font, size, maxW) {
    var words = String(str).split(/\s+/).filter(Boolean), lines = [], cur = '';
    words.forEach(function (wd) {
      var test = cur ? cur + ' ' + wd : wd;
      if (width(test, font, size) <= maxW) { cur = test; return; }
      if (cur) lines.push(cur);
      while (width(wd, font, size) > maxW) {
        var cut = wd.length - 1;
        while (cut > 1 && width(wd.slice(0, cut), font, size) > maxW) cut--;
        lines.push(wd.slice(0, cut)); wd = wd.slice(cut);
      }
      cur = wd;
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  function n(v) { return (Math.round(v * 100) / 100).toString(); }

  // ---- Seite ----
  function Page() { this.ops = []; }
  Page.prototype = {
    fill: function (c) { this.ops.push(c.map(n).join(' ') + ' rg'); },
    stroke: function (c) { this.ops.push(c.map(n).join(' ') + ' RG'); },
    text: function (x, y, str, font, size, color, o) {
      o = o || {};
      var sp = o.spacing || 0, tw = width(str, font, size, sp);
      if (o.align === 'right') x -= tw; else if (o.align === 'center') x -= tw / 2;
      this.fill(color || C.ink);
      this.ops.push('BT /' + FONTKEY[font] + ' ' + n(size) + ' Tf ' + n(sp) + ' Tc 1 0 0 1 ' + n(x) + ' ' + n(H - y) + ' Tm ' + lit(enc(str)) + ' Tj ET');
      return tw;
    },
    rect: function (x, y, w, h, c) { this.fill(c); this.ops.push(n(x) + ' ' + n(H - y - h) + ' ' + n(w) + ' ' + n(h) + ' re f'); },
    rrect: function (x, y, w, h, r, c) {
      var k = 0.5523 * r, b = H - y - h, t = H - y;
      this.fill(c);
      this.ops.push([
        n(x + r) + ' ' + n(b) + ' m', n(x + w - r) + ' ' + n(b) + ' l',
        n(x + w - r + k) + ' ' + n(b) + ' ' + n(x + w) + ' ' + n(b + r - k) + ' ' + n(x + w) + ' ' + n(b + r) + ' c',
        n(x + w) + ' ' + n(t - r) + ' l',
        n(x + w) + ' ' + n(t - r + k) + ' ' + n(x + w - r + k) + ' ' + n(t) + ' ' + n(x + w - r) + ' ' + n(t) + ' c',
        n(x + r) + ' ' + n(t) + ' l',
        n(x + r - k) + ' ' + n(t) + ' ' + n(x) + ' ' + n(t - r + k) + ' ' + n(x) + ' ' + n(t - r) + ' c',
        n(x) + ' ' + n(b + r) + ' l',
        n(x) + ' ' + n(b + r - k) + ' ' + n(x + r - k) + ' ' + n(b) + ' ' + n(x + r) + ' ' + n(b) + ' c', 'f'
      ].join(' '));
    },
    line: function (x1, y1, x2, y2, c, w) {
      this.stroke(c || C.line);
      this.ops.push(n(w || 0.6) + ' w ' + n(x1) + ' ' + n(H - y1) + ' m ' + n(x2) + ' ' + n(H - y2) + ' l S');
    },
    image: function (x, y, w, h) { this.ops.push('q ' + n(w) + ' 0 0 ' + n(h) + ' ' + n(x) + ' ' + n(H - y - h) + ' cm /Im1 Do Q'); }
  };

  // ---- Datei schreiben ----
  function write(pages, info) {
    var A = assets(), chunks = [], pos = 0, offs = [], id = 0;
    function push(u) { if (typeof u === 'string') u = ascii(u); chunks.push(u); pos += u.length; }
    function alloc() { return ++id; }
    function obj(oid, parts) { offs[oid] = pos; push(oid + ' 0 obj\n'); [].concat(parts).forEach(push); push('\nendobj\n'); }
    push('%PDF-1.4\n%âãÏÓ\n');
    var cat = alloc(), pgs = alloc(), img = alloc(), inf = alloc(), fids = {};
    ['R', 'B', 'D'].forEach(function (f) { fids[f] = { font: alloc(), desc: alloc(), file: alloc() }; });
    var pids = pages.map(function () { return { page: alloc(), cont: alloc() }; });
    obj(cat, '<< /Type /Catalog /Pages ' + pgs + ' 0 R /ViewerPreferences << /DisplayDocTitle true >> >>');
    obj(pgs, '<< /Type /Pages /Kids [' + pids.map(function (p) { return p.page + ' 0 R'; }).join(' ') + '] /Count ' + pages.length + ' >>');
    obj(img, ['<< /Type /XObject /Subtype /Image /Width ' + A.logo.w + ' /Height ' + A.logo.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + A.logo.data.length + ' >>\nstream\n', A.logo.data, '\nendstream']);
    ['R', 'B', 'D'].forEach(function (f) {
      var F = A.fonts[f], ids = fids[f];
      obj(ids.file, ['<< /Length ' + F.bin.length + ' /Length1 ' + F.bin.length + ' >>\nstream\n', F.bin, '\nendstream']);
      obj(ids.desc, '<< /Type /FontDescriptor /FontName /' + F.name + ' /Flags 32 /FontBBox [' + F.bbox.join(' ') + '] /ItalicAngle 0 /Ascent ' + F.ascent +
        ' /Descent ' + F.descent + ' /CapHeight ' + F.capHeight + ' /StemV ' + (f === 'R' ? 80 : 140) + ' /FontFile2 ' + ids.file + ' 0 R >>');
      obj(ids.font, '<< /Type /Font /Subtype /TrueType /BaseFont /' + F.name + ' /FirstChar 32 /LastChar 255 /Widths [' + F.widths.join(' ') +
        '] /Encoding /WinAnsiEncoding /FontDescriptor ' + ids.desc + ' 0 R >>');
    });
    var res = '<< /Font << /F1 ' + fids.R.font + ' 0 R /F2 ' + fids.B.font + ' 0 R /F3 ' + fids.D.font + ' 0 R >> /XObject << /Im1 ' + img + ' 0 R >> /ProcSet [/PDF /Text /ImageC] >>';
    pages.forEach(function (p, ix) {
      var body = ascii(p.ops.join('\n'));
      obj(pids[ix].cont, ['<< /Length ' + body.length + ' >>\nstream\n', body, '\nendstream']);
      obj(pids[ix].page, '<< /Type /Page /Parent ' + pgs + ' 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources ' + res + ' /Contents ' + pids[ix].cont + ' 0 R >>');
    });
    var d = new Date(), p2 = function (x) { return ('0' + x).slice(-2); };
    var ds = 'D:' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
    obj(inf, '<< /Title ' + u16(info.title) + ' /Author ' + u16(info.author || '') + ' /Creator (TE - Abrechnung) /Producer (TE - Abrechnung) /CreationDate (' + ds + ') >>');
    var xref = pos, x = 'xref\n0 ' + (id + 1) + '\n0000000000 65535 f \n';
    for (var j = 1; j <= id; j++) x += ('000000000' + offs[j]).slice(-10) + ' 00000 n \n';
    push(x + 'trailer\n<< /Size ' + (id + 1) + ' /Root ' + cat + ' 0 R /Info ' + inf + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(pos), o = 0;
    chunks.forEach(function (c) { out.set(c, o); o += c.length; });
    return out;
  }

  // ---- Layout der Abrechnung ----
  function build(d) {
    var A = assets(), pages = [], pg, y, BOTTOM = H - 64, CW = W - 2 * M;

    function eyebrow(x, yy, s, color, align) { return pg.text(x, yy, s.toUpperCase(), 'B', 7.6, color || C.accent, { spacing: 1.1, align: align }); }
    function newPage(first) {
      pg = new Page(); pages.push(pg);
      pg.rect(0, 0, W, 7, C.orange);
      if (first) return;
      pg.image(M, 18, 32, 32);
      pg.text(W - M, 34, d.period, 'D', 13, C.ink, { align: 'right' });
      pg.text(W - M, 46, 'Abrechnung Trainingseinheiten · Fortsetzung', 'R', 8.5, C.muted, { align: 'right' });
      pg.line(M, 60, W - M, 60, C.line, 0.6);
      y = 80;
    }

    // Kopf
    newPage(true);
    var LH = 62;
    pg.image(M, 22, LH, LH);
    pg.text(M + LH + 12, 50, d.person.club || 'Bernauer Lauffreunde', 'D', 15, C.ink);
    pg.text(M + LH + 12, 64, d.person.group || 'Trainingseinheiten', 'R', 9, C.muted);
    eyebrow(W - M, 40, 'Abrechnung Trainingseinheiten', C.accent, 'right');
    pg.text(W - M, 66, d.period, 'D', 24, C.ink, { align: 'right' });
    pg.text(W - M, 82, d.range, 'R', 9.5, C.muted, { align: 'right' });
    pg.line(M, 96, W - M, 96, C.ink, 1.2);

    // Angaben in drei Spalten
    y = 114;
    var colW = CW / 3, cols = [
      { h: 'Von', lines: [[d.person.name || '–', 'B', 11]].concat((d.person.address || []).map(function (l) { return [l, 'R', 9.5]; })) },
      { h: 'Verein', lines: [[d.person.club || '–', 'B', 11]].concat(d.person.group ? [[d.person.group, 'R', 9.5]] : []).concat([['Erstellt am ' + d.created, 'R', 9.5, C.muted]]) },
      { h: 'Qualifikation', lines: [[d.qual, 'B', 11], [d.rate, 'R', 9.5]] }
    ];
    var maxY = y;
    cols.forEach(function (c, ci) {
      var x = M + ci * colW, yy = y;
      eyebrow(x, yy, c.h, C.muted);
      yy += 15;
      c.lines.forEach(function (l) {
        wrap(l[0], l[1], l[2], colW - 14).forEach(function (s) { pg.text(x, yy, s, l[1], l[2], l[3] || C.ink); yy += l[2] + 3.5; });
      });
      maxY = Math.max(maxY, yy);
    });
    y = maxY + 8;

    // Zusammenfassung
    var rowH = 32, boxH = 34 + d.groups.length * rowH + 50, bx = M, bw = CW;
    pg.rrect(bx, y, bw, boxH, 10, C.grey);
    eyebrow(bx + 16, y + 20, 'Zusammenfassung', C.accent);
    var yy = y + 34;
    d.groups.forEach(function (g, gi) {
      if (gi) pg.line(bx + 16, yy, bx + bw - 16, yy, C.line, 0.5);
      pg.text(bx + 16, yy + 13, g.label, 'B', 10.5, C.ink);
      pg.text(bx + 16, yy + 25, g.detail, 'R', 9, C.muted);
      pg.text(bx + bw - 16, yy + 18, g.amount, 'B', 11, C.ink, { align: 'right' });
      yy += rowH;
    });
    pg.line(bx + 16, yy, bx + bw - 16, yy, C.ink, 1);
    pg.text(bx + 16, yy + 22, 'Gesamtbetrag', 'B', 12, C.ink);
    pg.text(bx + 16, yy + 36, d.total.detail, 'R', 9, C.muted);
    pg.text(bx + bw - 16, yy + 34, d.total.amount, 'D', 24, C.accent, { align: 'right' });
    y += boxH + 22;

    // Einzelaufstellung
    var cl = [
      { k: 'no', t: 'Nr.', w: 22 }, { k: 'date', t: 'Datum', w: 58 }, { k: 'day', t: 'Tag', w: 26 }, { k: 'art', t: 'Training', w: 48 },
      { k: 'content', t: 'Inhalt der Einheit', w: 0 }
    ];
    if (d.mixedQual) cl.push({ k: 'qual', t: 'Qualifikation', w: 70 });
    cl.push({ k: 'te', t: 'TE', w: 34, r: true }, { k: 'amount', t: 'Betrag', w: 62, r: true });
    var fixed = cl.reduce(function (s, c) { return s + c.w; }, 0);
    cl.forEach(function (c) { if (!c.w) c.w = CW - fixed; });
    var contentW = cl.filter(function (c) { return c.k === 'content'; })[0].w;
    function head() {
      eyebrow(M, y, 'Einzelaufstellung', C.accent);
      y += 18;
      var x = M;
      cl.forEach(function (c) {
        pg.text(c.r ? x + c.w : x, y, c.t, 'B', 8, C.muted, { align: c.r ? 'right' : null });
        x += c.w;
      });
      y += 7;
      pg.line(M, y, W - M, y, C.ink, 0.9);
    }
    head();
    d.rows.forEach(function (r, ri) {
      var lines = wrap(r.content, 'R', 9.5, contentW - 10).slice(0, 4);
      var qlines = d.mixedQual ? wrap(r.qual || '', 'R', 8.5, 66) : [];
      var rh = Math.max(lines.length, qlines.length, 1) * 12 + 9;
      if (y + rh > BOTTOM) { newPage(false); head(); }
      if (ri % 2) pg.rect(M, y + 0.4, CW, rh - 0.8, [0.975, 0.975, 0.975]);
      var x = M, base = y + 14;
      cl.forEach(function (c) {
        if (c.k === 'content') lines.forEach(function (s, li) { pg.text(x, base + li * 12, s, 'R', 9.5, C.ink); });
        else if (c.k === 'qual') qlines.forEach(function (s, li) { pg.text(x, base + li * 12, s, 'R', 8.5, C.muted); });
        else pg.text(c.r ? x + c.w : x, base, r[c.k], c.k === 'amount' || (c.k === 'day' && r.abw) ? 'B' : 'R', 9.5, c.k === 'no' ? C.muted : c.k === 'day' && r.abw ? C.accent : C.ink, { align: c.r ? 'right' : null });
        x += c.w;
      });
      y += rh;
      if (ri < d.rows.length - 1) pg.line(M, y, W - M, y, C.line, 0.4);
    });
    pg.line(M, y, W - M, y, C.ink, 0.9);
    if (d.hasAbw) pg.text(M, y + 12, '* abweichender Termin (Ersatz- oder Zusatztraining)', 'R', 8, C.muted);
    pg.text(W - M, y + 12, '1 TE = 90 Minuten', 'R', 8, C.muted, { align: 'right' });
    y += 34;

    // Bankverbindung (links) + Unterschriften (rechts)
    var bankRows = [['Kontoinhaber', d.bank.holder], ['IBAN', d.bank.iban], ['BIC', d.bank.bic], ['Bank', d.bank.bank]].filter(function (r) { return r[1]; });
    if (!d.bank.iban) bankRows.push(['IBAN', '– bitte ergänzen –']);
    var bw2 = CW * 0.56, bh = 38 + bankRows.length * 15, sx = M + bw2 + 24, sw = W - M - sx;
    if (y + Math.max(bh, 96) > BOTTOM) { newPage(false); }
    pg.rrect(M, y, bw2, bh, 10, C.grey);
    eyebrow(M + 14, y + 19, 'Auszahlung von ' + d.total.amount + ' an', C.accent);
    var by = y + 37;
    bankRows.forEach(function (r) {
      var isI = r[0] === 'IBAN';
      pg.text(M + 14, by, r[0], 'R', 9, C.muted);
      var vx = M + 88, vs = isI ? 10.5 : 9.5, vf = isI ? 'B' : 'R';
      var s = r[1]; while (s.length > 3 && width(s, vf, vs, isI ? 0.3 : 0) > bw2 - 102) s = s.slice(0, -2);
      pg.text(vx, by, s === r[1] ? s : s + '…', vf, vs, C.ink, { spacing: isI ? 0.3 : 0 });
      by += 15;
    });
    var s1 = y + 34, s2 = y + 84;
    pg.line(sx, s1, W - M, s1, C.ink, 0.8);
    wrap('Datum, Unterschrift' + (d.person.name ? ' ' + d.person.name : ''), 'R', 8, sw).slice(0, 2).forEach(function (s, i) { pg.text(sx, s1 + 11 + i * 10, s, 'R', 8, C.muted); });
    pg.line(sx, s2, W - M, s2, C.ink, 0.8);
    wrap('Sachlich richtig / Freigabe ' + (d.person.club || 'Verein'), 'R', 8, sw).slice(0, 2).forEach(function (s, i) { pg.text(sx, s2 + 11 + i * 10, s, 'R', 8, C.muted); });

    // Fußzeilen
    pages.forEach(function (p, ix) {
      pg = p;
      p.line(M, H - 40, W - M, H - 40, C.line, 0.5);
      p.text(M, H - 26, d.footer, 'R', 8, C.muted);
      p.text(W - M, H - 26, 'Seite ' + (ix + 1) + ' von ' + pages.length, 'R', 8, C.muted, { align: 'right' });
    });
    return write(pages, { title: d.docTitle, author: d.person.name });
  }

  self.TEPDF = { build: build, width: width };
})();

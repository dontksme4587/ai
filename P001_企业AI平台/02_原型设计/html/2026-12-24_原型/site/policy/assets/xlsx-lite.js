/* ============================================================================
 * v0.19 新增：零依赖 Excel 解析器（XLSX / CSV）
 *   设计目标：
 *     1) 浏览器与 Node 均可运行（XML 解析用正则，不用 DOMParser；解压用 DecompressionStream）
 *     2) 真实解析 .xlsx：ZIP 中央目录 → deflate-raw 解压 → workbook / rels / sharedStrings /
 *        styles（日期格式判定）/ worksheet（单元格、共享字符串、内联字符串、日期序列号）
 *     3) 输出可供平台使用的结构：Sheet 名、表头、数据行、字段类型、主键候选、空值率、指纹
 *   ⚠ 能力边界（如实）：只支持 .xlsx（不含 .xlsm 宏文件）与 .csv；
 *     公式取缓存值不重算；合并单元格只取左上角；日期依赖 numFmt 判定，个别可能误判（会标注）。
 * ==========================================================================*/
(function (global) {
  'use strict';
  var SIG = { LSTART: 0x04034b50, CSTART: 0x02014b50, EOCD: 0x06054b50 };
  var DATE_BUILTIN = [14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57];
  function bytesOf(input) {
    if (input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (input && input.buffer instanceof ArrayBuffer) return new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength);
    throw new Error('无法识别的输入类型（需要 ArrayBuffer / Uint8Array）');
  }
  function u16(b, p) { return b[p] | (b[p + 1] << 8); }
  function u32(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0; }
  function decodeUtf8(u8) { return new TextDecoder('utf-8').decode(u8); }
  function decodeSmart(u8) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch (e) { try { return new TextDecoder('gbk').decode(u8); } catch (e2) { return decodeUtf8(u8); } }
  }
  function unesc(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(+d); })
      .replace(/&#x([0-9a-fA-F]+);/g, function (m, d) { return String.fromCharCode(parseInt(d, 16)); })
      .replace(/&amp;/g, '&');
  }
  function colIdx(letters) {
    var n = 0; for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }
  function trimNum(v) {
    var n = parseFloat(v);
    if (isNaN(n)) return String(v);
    if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return String(Math.round(n * 1e6) / 1e6);
  }
  function serialToDate(serial) {
    if (!isFinite(serial)) return '';
    var ms = Math.round(serial) * 86400000;
    var d = new Date(Date.UTC(1899, 11, 30) + ms);
    function p2(n) { return ('0' + n).slice(-2); }
    return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
  }
  /* ---------------- ZIP ---------------- */
  function findEOCD(b) {
    var min = Math.max(0, b.length - 65557);
    for (var i = b.length - 22; i >= min; i--) { if (u32(b, i) === SIG.EOCD) return i; }
    return -1;
  }
  function zipEntries(b) {
    var e = findEOCD(b); if (e < 0) return null;
    var n = u16(b, e + 10), off = u32(b, e + 16), out = [], p = off;
    if (off <= 0 || off >= b.length) return null;
    for (var i = 0; i < n; i++) {
      if (p + 46 > b.length || u32(b, p) !== SIG.CSTART) break;
      var method = u16(b, p + 10), csize = u32(b, p + 20), usize = u32(b, p + 24);
      var nlen = u16(b, p + 28), elen = u16(b, p + 30), clen = u16(b, p + 32), lho = u32(b, p + 42);
      var name = decodeUtf8(b.subarray(p + 46, p + 46 + nlen));
      var lnlen = u16(b, lho + 26), lelen = u16(b, lho + 28);
      out.push({ name: name, method: method, csize: csize, usize: usize, ds: lho + 30 + lnlen + lelen });
      p += 46 + nlen + elen + clen;
    }
    return out;
  }
  function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined' || typeof Response === 'undefined') {
      return Promise.reject(new Error('当前运行环境不支持 DecompressionStream（无法解压 xlsx）'));
    }
    var ds = new DecompressionStream('deflate-raw');
    return new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }
  function readEntry(b, ent) {
    if (!ent) return Promise.resolve('');
    var slice = b.subarray(ent.ds, ent.ds + (ent.csize || 0));
    var p = ent.method === 0 ? Promise.resolve(slice) : inflateRaw(slice);
    return p.then(function (u8) { return decodeUtf8(u8); });
  }
  /* ---------------- 工作簿结构 ---------------- */
  function parseWorkbook(xml) {
    var out = [], re = /<sheet\b([^>]*)\/>/g, m;
    while ((m = re.exec(xml))) {
      var a = m[1];
      var nm = /name="([^"]*)"/.exec(a), rid = /r:id="([^"]*)"/.exec(a), sid = /sheetId="([^"]*)"/.exec(a);
      out.push({ name: nm ? unesc(nm[1]) : ('Sheet' + (out.length + 1)), rid: rid ? rid[1] : '', sheetId: sid ? sid[1] : '' });
    }
    if (!out.length) {
      var re2 = /<sheet\b([\s\S]*?)<\/sheet>/g;
      while ((m = re2.exec(xml))) {
        var nm2 = /name="([^"]*)"/.exec(m[1]);
        out.push({ name: nm2 ? unesc(nm2[1]) : ('Sheet' + (out.length + 1)), rid: '', sheetId: '' });
      }
    }
    return out;
  }
  function parseRels(xml) {
    var map = {}, re = /<Relationship\b([^>]*)\/>/g, m;
    while ((m = re.exec(xml))) {
      var id = /Id="([^"]*)"/.exec(m[1]), tg = /Target="([^"]*)"/.exec(m[1]);
      if (id && tg) map[id[1]] = unesc(tg[1]);
    }
    return map;
  }
  function parseShared(xml) {
    var out = [], re = /<si\b([^>]*)>([\s\S]*?)<\/si>/g, m;
    while ((m = re.exec(xml))) {
      var body = m[2].replace(/<rPh[\s\S]*?<\/rPh>/g, '');
      var txt = '', tr = /<t[^>]*>([\s\S]*?)<\/t>/g, tm;
      while ((tm = tr.exec(body))) txt += unesc(tm[1]);
      out.push(txt);
    }
    return out;
  }
  function isDateCode(code) {
    if (!code) return false;
    var c = String(code).replace(/\[[^\]]*\]/g, '').replace(/"([^"]*)"/g, '');
    return /[yYdD]/.test(c) || /(^|[^a-zA-Z])[hHsS]([^a-zA-Z]|$)/.test(c);
  }
  function parseStyles(xml) {
    var custom = {}, re = /<numFmt\b([^>]*)\/>/g, m;
    while ((m = re.exec(xml))) {
      var id = /numFmtId="(\d+)"/.exec(m[1]), cd = /formatCode="([^"]*)"/.exec(m[1]);
      if (id && cd) custom[+id[1]] = unesc(cd[1]);
    }
    var xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    var flags = [];
    if (xfs) {
      var xre = /<xf\b([^>]*)(?:\/>|>)/g, xm;
      while ((xm = xre.exec(xfs[1]))) {
        var nf = /numFmtId="(\d+)"/.exec(xm[1]);
        var fid = nf ? +nf[1] : 0;
        flags.push(DATE_BUILTIN.indexOf(fid) >= 0 || (custom[fid] ? isDateCode(custom[fid]) : false));
      }
    }
    return flags;
  }
  function parseSheet(xml, shared, dateXf) {
    var rows = [], rowRe = /<row\b([^>]*)\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g, m;
    while ((m = rowRe.exec(xml))) {
      var attrs = m[1] || m[2] || '', body = m[3] || '';
      var rIdx = /r="(\d+)"/.exec(attrs);
      var ri = rIdx ? (+rIdx[1] - 1) : rows.length;
      if (ri > 200000) break;
      var cells = [], cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, cm;
      while ((cm = cellRe.exec(body))) {
        var ca = cm[1] || '', cb = cm[2] || '';
        var ref = /r="([A-Za-z]+)\d+"/.exec(ca);
        var t = /t="([^"]+)"/.exec(ca), s = /s="(\d+)"/.exec(ca);
        var ci = ref ? colIdx(ref[1].toUpperCase()) : cells.length;
        var type = t ? t[1] : '';
        var vv = /<v>([\s\S]*?)<\/v>/.exec(cb), iv = /<t[^>]*>([\s\S]*?)<\/t>/.exec(cb);
        var val = '';
        if (type === 's' && vv) val = shared[+vv[1]] === undefined ? '' : shared[+vv[1]];
        else if (type === 'inlineStr' && iv) val = unesc(iv[1]);
        else if (type === 'str' && vv) val = unesc(vv[1]);
        else if (type === 'b' && vv) val = vv[1] === '1' ? 'TRUE' : 'FALSE';
        else if (vv) val = (dateXf && s && dateXf[+s[1]]) ? serialToDate(parseFloat(vv[1])) : trimNum(vv[1]);
        if (val !== '') cells[ci] = val;
      }
      var arr = [];
      for (var k = 0; k < cells.length; k++) arr.push(cells[k] === undefined ? '' : cells[k]);
      rows[ri] = arr;
    }
    var out = [];
    for (var i = 0; i < rows.length; i++) out.push(rows[i] || []);
    return out;
  }
  /* ---------------- 表头 / 字段类型 / 主键候选 ---------------- */
  var RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
  var RE_NUM = /^-?\d+(\.\d+)?$/;
  function profile(head, rows) {
    var cols = head.length, fields = [];
    for (var c = 0; c < cols; c++) {
      var vals = [], blanks = 0, dates = 0, nums = 0, uniqv = {}, sample = [];
      for (var r = 0; r < rows.length; r++) {
        var v = rows[r][c] === undefined ? '' : String(rows[r][c]);
        if (v === '') { blanks++; continue; }
        vals.push(v); uniqv[v] = 1;
        if (RE_DATE.test(v)) dates++;
        if (RE_NUM.test(v)) nums++;
        if (sample.length < 3) sample.push(v);
      }
      var n = vals.length, uq = Object.keys(uniqv).length;
      var type = '字符';
      if (n && dates === n) type = '日期';
      else if (n && nums === n) type = '数值';
      else if (n && uq <= Math.max(2, Math.min(12, Math.floor(n * 0.3)))) type = '枚举';
      fields.push({ col: c, name: head[c] || ('列' + (c + 1)), type: type, count: n, blank: blanks,
        blankRate: rows.length ? Math.round(blanks / rows.length * 1000) / 10 : 0, unique: uq, samples: sample });
    }
    return fields;
  }
  function pkCandidates(head, rows, fields) {
    var out = [], maxTry = Math.min(head.length, 6);
    function uniqOf(cols) {
      var seen = {}, dup = 0, blankRow = 0;
      for (var r = 0; r < rows.length; r++) {
        var parts = [], empty = 0;
        for (var i = 0; i < cols.length; i++) {
          var v = rows[r][cols[i]] === undefined ? '' : String(rows[r][cols[i]]);
          if (v === '') empty++;
          parts.push(v);
        }
        if (empty) { blankRow++; continue; }
        var k = parts.join('\u0001');
        if (seen[k]) dup++; else seen[k] = 1;
      }
      return { dup: dup, blank: blankRow };
    }
    for (var c = 0; c < maxTry; c++) {
      var u = uniqOf([c]);
      if (!u.dup && !u.blank && rows.length) out.push({ cols: [c], label: head[c], unique: true, confidence: '高' });
    }
    if (!out.length) {
      for (var a = 0; a < maxTry && out.length < 3; a++) {
        for (var b = a + 1; b < maxTry && out.length < 3; b++) {
          var u2 = uniqOf([a, b]);
          if (!u2.dup && !u2.blank && rows.length) out.push({ cols: [a, b], label: head[a] + ' + ' + head[b], unique: true, confidence: '高' });
        }
      }
    }
    if (!out.length) {
      var best = null;
      for (var i = 0; i < maxTry; i++) {
        var u3 = uniqOf([i]);
        var rate = rows.length ? (rows.length - u3.dup - u3.blank) / rows.length : 0;
        if (!best || rate > best.rate) best = { cols: [i], label: head[i], rate: rate };
      }
      if (best) out.push({ cols: best.cols, label: best.label, unique: false, confidence: '中',
        note: '唯一率 ' + Math.round(best.rate * 1000) / 10 + '%，可作为候选但需人工确认' });
    }
    return out;
  }
  function hash32(s) {
    var x = 2166136261, i;
    for (i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = (x * 16777619) >>> 0; }
    return ('0000000' + x.toString(16)).slice(-8);
  }
  function sheetResult(name, table, path) {
    var raw = table.filter(function (r) { return r && r.length; });
    var head = raw.length ? raw[0].map(function (v) { return String(v === undefined ? '' : v).trim(); }) : [];
    var w = 0;
    head.forEach(function (h) { });
    var dataRows = raw.slice(1).map(function (r) {
      var a = []; for (var i = 0; i < head.length; i++) a.push(r[i] === undefined ? '' : String(r[i]));
      return a;
    });
    dataRows = dataRows.filter(function (r) { return r.some(function (v) { return v !== ''; }); });
    w = head.length;
    var fields = profile(head, dataRows);
    var pk = pkCandidates(head, dataRows, fields);
    return { name: name, path: path || '', head: head, rows: dataRows, rowCount: dataRows.length,
      colCount: w, fields: fields, pkCandidates: pk, fingerprint: hash32(name + '|' + head.join(',') + '|' + dataRows.length) };
  }
  /* ---------------- CSV ---------------- */
  function parseCsvText(text) {
    text = text.replace(/^\uFEFF/, '');
    var first = (text.split(/\r?\n/)[0] || '');
    var cands = [',', '\t', ';', '|'], d = ',', best = -1;
    cands.forEach(function (c) { var n = first.split(c).length; if (n > best) { best = n; d = c; } });
    var rows = [], row = [], cell = '', q = false, i = 0;
    while (i < text.length) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i += 2; continue; } q = false; i++; continue; }
        cell += ch; i++; continue;
      }
      if (ch === '"') { q = true; i++; continue; }
      if (ch === d) { row.push(cell); cell = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; continue; }
      cell += ch; i++;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  /* ---------------- 对外入口 ---------------- */
  function parse(input, fileName) {
    var b = bytesOf(input), fname = String(fileName || '未命名文件');
    var es = zipEntries(b);
    if (!es) {
      var txt = decodeSmart(b.subarray(0, Math.min(b.length, 4000000)));
      var head = (txt.split(/\r?\n/)[0] || '');
      if (/[,\t;|]/.test(head)) {
        return Promise.resolve(finish(fname, b.length, [sheetResult('Sheet1', parseCsvText(txt), 'CSV')], 'CSV'));
      }
      return Promise.reject(new Error('既不是有效的 .xlsx（未找到 ZIP 目录结构），也不是可识别的 CSV（首行未发现分隔符）'));
    }
    var idx = {};
    es.forEach(function (e) { idx[e.name] = e; });
    if (!idx['xl/workbook.xml']) return Promise.reject(new Error('不是有效的 .xlsx：缺少 xl/workbook.xml'));
    return Promise.all([
      readEntry(b, idx['xl/workbook.xml']),
      readEntry(b, idx['xl/sharedStrings.xml']),
      readEntry(b, idx['xl/styles.xml']),
      readEntry(b, idx['xl/_rels/workbook.xml.rels'])
    ]).then(function (rs) {
      var sheetsMeta = parseWorkbook(rs[0]), shared = rs[1] ? parseShared(rs[1]) : [];
      var dateXf = rs[2] ? parseStyles(rs[2]) : null, rels = rs[3] ? parseRels(rs[3]) : {};
      var targets = sheetsMeta.map(function (s) {
        var t = s.rid ? rels[s.rid] : '';
        if (!t) return 'xl/worksheets/sheet' + (sheetsMeta.indexOf(s) + 1) + '.xml';
        t = t.replace(/^\/+/, '');
        return t.indexOf('xl/') === 0 ? t : ('xl/' + t);
      });
      return Promise.all(targets.map(function (t) { return readEntry(b, idx[t]); })).then(function (xmls) {
        var out = [];
        sheetsMeta.forEach(function (s, i) {
          if (!xmls[i]) return;
          var table = parseSheet(xmls[i], shared, dateXf);
          var sr = sheetResult(s.name, table, targets[i]);
          if (sr.rowCount > 0 || sr.head.length) out.push(sr);
        });
        return finish(fname, b.length, out, 'XLSX');
      });
    });
  }
  function finish(fileName, size, sheets, kind) {
    return { file: fileName, size: size, kind: kind, sheets: sheets,
      totalRows: sheets.reduce(function (t, s) { return t + s.rowCount; }, 0),
      fingerprint: hash32(fileName + '|' + size + '|' + sheets.map(function (s) { return s.name + ':' + s.rowCount; }).join(',')) };
  }
  global.XL = { parse: parse, parseCsvText: parseCsvText, serialToDate: serialToDate, hash32: hash32,
    profile: profile, pkCandidates: pkCandidates, bytesOf: bytesOf, isDateCode: isDateCode };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));

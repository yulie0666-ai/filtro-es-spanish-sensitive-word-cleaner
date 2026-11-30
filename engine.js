/* =========================================================
   Filtro ES — 匹配引擎
   纯函数，无依赖。浏览器与 Node 均可使用。
   ========================================================= */
(function (root) {
  'use strict';

  /* 重音字母容错：用户常常漏打重音符，词库统一小写 */
  var ACCENT = {
    'á': '[áa]', 'é': '[ée]', 'í': '[íi]', 'ó': '[óo]', 'ú': '[úu]',
    'ü': '[üu]', 'ñ': '[ñn]', 'à': '[àa]', 'è': '[èe]', 'ì': '[ìi]', 'ò': '[òo]'
  };
  var SPECIAL = /[.*+?^${}()|[\]\\\/]/;
  var EDGE = 'a-záéíóúüñàèìò0-9';

  function lit(ch) { return SPECIAL.test(ch) ? '\\' + ch : ch; }

  function termToRegex(term) {
    if (/^re:/i.test(term)) return new RegExp(term.replace(/^re:/i, ''), 'gi');
    var t = String(term).trim().toLowerCase();
    if (!t) return null;
    var body = '';
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (ch === ' ') body += '\\s+';
      else if (ACCENT[ch]) body += ACCENT[ch];
      else body += lit(ch);
    }
    var first = t[0], last = t[t.length - 1];
    var pre = new RegExp('[' + EDGE + ']', 'i').test(first) ? '(?<![' + EDGE + '])' : '';
    var suf = new RegExp('[' + EDGE + ']', 'i').test(last) ? '(?![' + EDGE + '])' : '';
    return new RegExp(pre + body + suf, 'gi');
  }

  function buildRules(lexicon) {
    var out = [];
    (lexicon || []).forEach(function (e) {
      if (!e || !e.t) return;
      try {
        var re = termToRegex(e.t);
        if (re) out.push({ e: e, re: re });
      } catch (err) { /* 无效正则应跳过而不是中断整批 */ }
    });
    return out;
  }

  /* 找出所有命中区间，长词优先，去除重叠 */
  function analyze(text, rules, minLevel) {
    if (!text) return [];
    var min = minLevel || 1;
    var found = [];
    rules.forEach(function (r) {
      if ((r.e.lv || 2) < min) return;
      var re = r.re;
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(text)) !== null) {
        if (!m[0].length) { re.lastIndex++; continue; }
        found.push({ start: m.index, end: m.index + m[0].length, text: m[0], e: r.e });
        if (found.length > 8000) break;
      }
    });
    found.sort(function (a, b) { return a.start - b.start || (b.end - b.start) - (a.end - a.start); });
    var kept = [];
    found.forEach(function (m) {
      var last = kept[kept.length - 1];
      if (last && m.start < last.end) {
        if (m.start <= last.start && m.end > last.end) kept[kept.length - 1] = m;
        return;
      }
      kept.push(m);
    });
    return kept;
  }

  function matchCase(rep, original) {
    if (!rep) return '';
    var first = original.charAt(0);
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
      return rep.charAt(0).toUpperCase() + rep.slice(1);
    }
    return rep;
  }

  function normalize(s) {
    return s
      .replace(/[ \t\u00a0]{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
      .replace(/^[\s,.;:]+/, '')
      .replace(/[\s,;:]+$/, '')
      .trim();
  }

  /* mode:
     mark   = 只标注，不改原文
     smart  = 智能替换：有建议表达的替换，没有的保留并标红（不破坏语句）
     delete = 强力清洗：替换 + 无建议的直接删除（可能改变句子结构） */
  function apply(text, matches, mode) {
    if (mode === 'mark') return { plain: text, replaced: 0, deleted: 0, kept: 0 };
    var out = text, replaced = 0, deleted = 0, kept = 0;
    for (var i = matches.length - 1; i >= 0; i--) {
      var m = matches[i];
      var rep;
      if (mode === 'delete') rep = '';
      else if (m.e.rep) rep = matchCase(m.e.rep, m.text);
      else { kept++; continue; }

      var s = m.start, e = m.end;
      if (rep === '') {
        if (out.charAt(e) === ' ') e++;
        else if (s > 0 && out.charAt(s - 1) === ' ') s--;
        deleted++;
      } else {
        replaced++;
      }
      out = out.slice(0, s) + rep + out.slice(e);
    }
    return { plain: normalize(out), replaced: replaced, deleted: deleted, kept: kept };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function buildHighlight(text, matches) {
    if (!matches.length) return escapeHtml(text);
    var html = '', pos = 0;
    matches.forEach(function (m) {
      if (m.start < pos) return;
      html += escapeHtml(text.slice(pos, m.start));
      var cat = (m.e.c || '');
      var tip = cat + ' · L' + (m.e.lv || 2) + (m.e.rep ? ' → ' + m.e.rep : ' → 建议删除');
      html += '<mark class="mk lv' + (m.e.lv || 2) + '" data-tip="' + escapeHtml(tip) + '">' +
              escapeHtml(text.slice(m.start, m.end)) + '</mark>';
      pos = m.end;
    });
    html += escapeHtml(text.slice(pos));
    return html;
  }

  /* 单条完整处理 */
  function processLine(line, rules, mode, minLevel) {
    var matches = analyze(line, rules, minLevel);
    var res = apply(line, matches, mode);
    var residual = analyze(res.plain, rules, minLevel);
    return {
      raw: line,
      plain: res.plain,
      html: buildHighlight(res.plain, residual),
      hits: matches.map(function (m) { return { text: m.text, c: m.e.c, lv: m.e.lv || 2, rep: m.e.rep || '' }; }),
      replaced: res.replaced,
      deleted: res.deleted,
      kept: res.kept,
      residual: residual.length,
      shrink: line.length ? (1 - res.plain.length / line.length) : 0
    };
  }

  var API = {
    termToRegex: termToRegex,
    buildRules: buildRules,
    analyze: analyze,
    apply: apply,
    processLine: processLine,
    normalize: normalize,
    escapeHtml: escapeHtml,
    buildHighlight: buildHighlight
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.ESEngine = API;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));

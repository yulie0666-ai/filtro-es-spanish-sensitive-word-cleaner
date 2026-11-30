/* Filtro ES — 工作台逻辑 */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var DEFAULT_LEX = (window.ES_LEXICON || []).slice();
  var KEY_LEX = 'filtroES.lexicon.v1';
  var KEY_SET = 'filtroES.settings.v1';

  var lexicon = [];
  var rules = [];
  var rows = [];
  var joiner = '\n';

  /* ---------------- 存储 ---------------- */
  function loadLexicon() {
    try {
      var raw = localStorage.getItem(KEY_LEX);
      if (raw) {
        var arr = JSON.parse(raw);
        if (arr && arr.length) return arr;
      }
    } catch (e) {}
    return DEFAULT_LEX.slice();
  }

  function saveLexicon() {
    try { localStorage.setItem(KEY_LEX, JSON.stringify(lexicon)); } catch (e) {}
  }

  function saveSettings() {
    try {
      localStorage.setItem(KEY_SET, JSON.stringify({
        split: el('split').value,
        mode: el('mode').value,
        level: el('level').value,
        onlyHits: el('onlyHits').checked
      }));
    } catch (e) {}
  }

  function setSelect(id, val) {
    var s = el(id);
    if (!val) return;
    for (var i = 0; i < s.options.length; i++) {
      if (s.options[i].value === val) { s.value = val; return; }
    }
  }

  function loadSettings() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY_SET) || '{}');
      setSelect('split', s.split);
      setSelect('mode', s.mode);
      setSelect('level', s.level);
      el('onlyHits').checked = !!s.onlyHits;
    } catch (e) {}
  }

  /* ---------------- 通用 ---------------- */
  var toastTimer = null;
  function toast(msg) {
    var t = el('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1900);
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var self = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function catName(c) {
    return (window.ES_CATS && window.ES_CATS[c]) ? window.ES_CATS[c].name : (c || '其他');
  }

  function esc(s) { return ESEngine.escapeHtml(s); }

  function splitText(text, mode) {
    if (mode === 'single') {
      joiner = '\n\n';
      return text.trim() ? [text.trim()] : [];
    }
    if (mode === 'blank') {
      joiner = '\n\n';
      return text.split(/\n\s*\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    }
    joiner = '\n';
    return text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  /* ---------------- 清洗 ---------------- */
  function run() {
    var text = el('raw').value || '';
    el('charCount').textContent = text.length + ' 字符';
    var mode = el('mode').value;
    var minLevel = parseInt(el('level').value, 10) || 1;

    rows = splitText(text, el('split').value).map(function (line, i) {
      var r = ESEngine.processLine(line, rules, mode, minLevel);
      r.index = i + 1;
      return r;
    });

    renderResults();
    renderKpi();
  }

  function renderKpi() {
    var hits = 0, danger = 0, uniq = {};
    rows.forEach(function (r) {
      hits += r.hits.length;
      if (r.hits.some(function (h) { return h.lv >= 3; })) danger++;
      r.hits.forEach(function (h) { uniq[h.text.toLowerCase()] = 1; });
    });
    el('kL1').textContent = rows.length;
    el('kL2').textContent = hits;
    el('kL3').textContent = danger;
    el('kL4').textContent = Object.keys(uniq).length;
  }

  function renderResults() {
    var box = el('results');
    var mode = el('mode').value;
    var list = el('onlyHits').checked ? rows.filter(function (r) { return r.hits.length; }) : rows;

    if (!list.length) {
      box.innerHTML = '<div class="empty">' +
        (rows.length ? '没有命中的条目，文案暂时干净 ✓' : '把西语文案粘贴到左侧，结果会自动出现在这里') +
        '</div>';
      return;
    }

    box.innerHTML = list.map(function (r) {
      var lv = 0;
      r.hits.forEach(function (h) { if (h.lv > lv) lv = h.lv; });
      var cls = r.hits.length ? ('hit' + lv) : 'ok';

      var chips = r.hits.length
        ? r.hits.slice(0, 6).map(function (h) {
            return '<span class="chip c' + h.lv + '">' + esc(h.text) +
              ' <em style="font-style:normal;opacity:.6">' + (h.c || '') + '</em></span>';
          }).join('') +
          (r.hits.length > 6 ? '<span class="chip">+' + (r.hits.length - 6) + '</span>' : '')
        : '<span class="chip ok">未命中</span>';

      var flags = '';
      var parts = [];
      if (r.replaced) parts.push(r.replaced + ' 处替换');
      if (r.deleted) parts.push(r.deleted + ' 处删除');
      if (r.kept) parts.push(r.kept + ' 处待人工');
      if (parts.length) flags += '<span class="idx gold">' + parts.join(' · ') + '</span>';
      if (mode !== 'mark' && !r.kept && r.residual > 0) {
        flags += '<span class="idx red">残留 ' + r.residual + '</span>';
      }
      if (r.hits.length && !r.plain) {
        flags += '<span class="idx red">整句被删空，需重写</span>';
      } else if (r.shrink > 0.45) {
        flags += '<span class="idx amber">改动过大，建议重写</span>';
      }

      return '<div class="card ' + cls + '">' +
        '<div class="card-top"><span class="idx">#' + r.index + '</span>' +
        '<div class="chips">' + chips + '</div>' + flags +
        '<button class="mini" data-copy="' + r.index + '">复制结果</button></div>' +
        (r.hits.length ? '<div class="raw">' + esc(r.raw) + '</div>' : '') +
        '<div class="clean">' + r.html + '</div></div>';
    }).join('');

    Array.prototype.forEach.call(box.querySelectorAll('[data-copy]'), function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.getAttribute('data-copy'), 10);
        for (var i = 0; i < rows.length; i++) {
          if (rows[i].index === idx) { copy(rows[i].plain); return; }
        }
      });
    });
  }

  /* ---------------- 复制 / 下载 ---------------- */
  function copy(text) {
    if (!text) { toast('没有可复制的内容'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制到剪贴板'); },
        function () { legacyCopy(text); });
    } else legacyCopy(text);
  }

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('已复制到剪贴板'); }
    catch (e) { toast('复制失败，请手动选择'); }
    document.body.removeChild(ta);
  }

  function download(filename, content, mime) {
    var blob = new Blob(['\ufeff' + content], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  function csvCell(v) {
    v = String(v == null ? '' : v);
    return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  function stamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function exportCsv() {
    if (!rows.length) { toast('没有结果可导出'); return; }
    var head = ['序号', '原文', '清洗后', '命中敏感词', '涉及分类', '最高风险', '替换数', '删除数', '残留数'];
    var lines = [head.map(csvCell).join(',')];
    rows.forEach(function (r) {
      var lv = 0, cats = {};
      r.hits.forEach(function (h) {
        if (h.lv > lv) lv = h.lv;
        cats[catName(h.c)] = 1;
      });
      lines.push([
        r.index, r.raw, r.plain,
        r.hits.map(function (h) { return h.text; }).join('; '),
        Object.keys(cats).join('; '),
        lv ? 'L' + lv : '',
        r.replaced, r.deleted, r.residual
      ].map(csvCell).join(','));
    });
    download('filtro-es-result-' + stamp() + '.csv', lines.join('\r\n'), 'text/csv;charset=utf-8');
    toast('已导出 ' + rows.length + ' 条结果');
  }

  /* ---------------- 词库表 ---------------- */
  function catOptions(cur) {
    var cats = window.ES_CATS || {};
    var keys = Object.keys(cats);
    if (cur && keys.indexOf(cur) < 0) keys.push(cur);
    return keys.map(function (k) {
      return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' +
        ((cats[k] && cats[k].name) || k) + '</option>';
    }).join('');
  }

  function lvOptions(cur) {
    var map = { 3: 'L3 高危', 2: 'L2 中危', 1: 'L1 提示' };
    return [3, 2, 1].map(function (n) {
      return '<option value="' + n + '"' + (n === cur ? ' selected' : '') + '>' + map[n] + '</option>';
    }).join('');
  }

  function renderLex() {
    var q = (el('lexSearch').value || '').trim().toLowerCase();
    var body = el('lexBody');
    var list = [];
    lexicon.forEach(function (w, i) {
      if (!q || (w.t || '').toLowerCase().indexOf(q) >= 0 ||
          catName(w.c).toLowerCase().indexOf(q) >= 0 ||
          (w.c || '').toLowerCase().indexOf(q) >= 0) {
        list.push({ w: w, i: i });
      }
    });

    el('lexCount').textContent = '词库 ' + lexicon.length + ' 条';
    el('lexMeta').textContent = q ? ('筛选 ' + list.length + ' / ' + lexicon.length) : '内置 + 自定义';

    body.innerHTML = list.map(function (o) {
      return '<tr data-i="' + o.i + '">' +
        '<td><input class="term" value="' + esc(o.w.t) + '"></td>' +
        '<td><select class="cat">' + catOptions(o.w.c) + '</select></td>' +
        '<td><select class="lv">' + lvOptions(o.w.lv) + '</select></td>' +
        '<td><input class="rep" value="' + esc(o.w.rep || '') + '" placeholder="留空=删除"></td>' +
        '<td><button class="del">删除</button></td></tr>';
    }).join('');

    Array.prototype.forEach.call(body.querySelectorAll('tr'), function (tr) {
      var i = parseInt(tr.getAttribute('data-i'), 10);
      tr.querySelector('.term').addEventListener('change', function (e) {
        lexicon[i].t = e.target.value.trim();
        saveLexicon(); rebuild(); run();
      });
      tr.querySelector('.cat').addEventListener('change', function (e) {
        lexicon[i].c = e.target.value;
        saveLexicon(); run();
      });
      tr.querySelector('.lv').addEventListener('change', function (e) {
        lexicon[i].lv = parseInt(e.target.value, 10);
        saveLexicon(); rebuild(); run();
      });
      tr.querySelector('.rep').addEventListener('change', function (e) {
        lexicon[i].rep = e.target.value;
        saveLexicon(); run();
      });
      tr.querySelector('.del').addEventListener('click', function () {
        lexicon.splice(i, 1);
        saveLexicon(); rebuild(); renderLex(); run();
        toast('已删除该词条');
      });
    });
  }

  function rebuild() { rules = ESEngine.buildRules(lexicon); }

  /* ---------------- CSV 导入 ---------------- */
  function parseCsv(text) {
    var out = [], row = [], cur = '', inside = false;
    text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (inside) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { cur += '"'; i++; }
          else inside = false;
        } else cur += ch;
      } else if (ch === '"') inside = true;
      else if (ch === ',' || ch === '\t' || ch === ';') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); out.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur.length || row.length) { row.push(cur); out.push(row); }
    return out.filter(function (r) {
      return r.some(function (c) { return c.trim(); });
    });
  }

  function importCsv(text) {
    var list = parseCsv(text);
    if (list.length && /^(term|词条|palabra|t[eé]rmino)$/i.test(list[0][0].trim())) list.shift();
    var added = 0, updated = 0;
    list.forEach(function (r) {
      var t = (r[0] || '').trim();
      if (!t) return;
      var c = (r[1] || '').trim().toUpperCase() || 'ABS';
      var lv = parseInt((r[2] || '').replace(/[^\d]/g, ''), 10) || 3;
      lv = Math.min(Math.max(lv, 1), 3);
      var rep = (r[3] || '').trim();
      var exist = null;
      for (var i = 0; i < lexicon.length; i++) {
        if ((lexicon[i].t || '').toLowerCase() === t.toLowerCase()) { exist = lexicon[i]; break; }
      }
      if (exist) { exist.c = c; exist.lv = lv; exist.rep = rep; updated++; }
      else { lexicon.push({ t: t, c: c, lv: lv, rep: rep }); added++; }
    });
    saveLexicon(); rebuild(); renderLex(); run();
    toast('导入完成：新增 ' + added + ' 条，更新 ' + updated + ' 条');
  }

  /* ---------------- 示例 ---------------- */
  var SAMPLE = [
    'Envío gratis en 24 horas · Vestido midi de satén, el mejor para tu armario',
    '100% algodón, hipoalergénico y ecológico · Oferta 2x1 con descuento extra',
    'Estilo Chanel, calidad premium original · Contáctanos por WhatsApp o visita nuestra web',
    'Precio más bajo garantizado, entrega inmediata y devolución garantizada',
    'Falda plisada de talle alto, tejido suave y transpirable, disponible en 5 colores'
  ].join('\n');

  /* ---------------- 初始化 ---------------- */
  function init() {
    lexicon = loadLexicon();
    rebuild();
    loadSettings();
    renderLex();

    el('raw').addEventListener('input', debounce(run, 320));
    ['split', 'mode', 'level'].forEach(function (id) {
      el(id).addEventListener('change', function () { saveSettings(); run(); });
    });
    el('onlyHits').addEventListener('change', function () { saveSettings(); renderResults(); });

    el('btnRun').addEventListener('click', run);
    el('btnClear').addEventListener('click', function () {
      el('raw').value = '';
      run();
      el('raw').focus();
    });
    el('btnSample').addEventListener('click', function () {
      el('raw').value = SAMPLE;
      run();
      toast('已载入 5 条示例文案');
    });
    el('btnPaste').addEventListener('click', function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) { toast('当前环境不支持读取剪贴板'); return; }
      navigator.clipboard.readText().then(function (t) {
        el('raw').value = t;
        run();
        toast('已读取剪贴板');
      }, function () { toast('读取剪贴板被拒绝，请手动粘贴'); });
    });

    el('btnCopyAll').addEventListener('click', function () {
      if (!rows.length) { toast('没有结果可复制'); return; }
      copy(rows.map(function (r) { return r.plain; }).join(joiner));
    });
    el('btnCsv').addEventListener('click', exportCsv);
    el('btnTxt').addEventListener('click', function () {
      if (!rows.length) { toast('没有结果可导出'); return; }
      download('filtro-es-result-' + stamp() + '.txt',
        rows.map(function (r) { return r.plain; }).join(joiner));
      toast('已导出 TXT');
    });

    el('lexSearch').addEventListener('input', debounce(renderLex, 200));
    el('btnAddWord').addEventListener('click', function () {
      lexicon.unshift({ t: '', c: 'ABS', lv: 3, rep: '' });
      saveLexicon();
      renderLex();
      var first = el('lexBody').querySelector('.term');
      if (first) first.focus();
    });
    el('btnReset').addEventListener('click', function () {
      if (!confirm('恢复内置词库？你添加或修改的词条会被清除。')) return;
      lexicon = DEFAULT_LEX.slice();
      saveLexicon(); rebuild(); renderLex(); run();
      toast('已恢复内置词库');
    });
    el('btnLexCsv').addEventListener('click', function () {
      var lines = ['term,category,level,replacement'];
      lexicon.forEach(function (w) {
        lines.push([w.t, w.c, 'L' + (w.lv || 3), w.rep || ''].map(csvCell).join(','));
      });
      download('filtro-es-lexicon.csv', lines.join('\r\n'), 'text/csv;charset=utf-8');
      toast('已导出词库 CSV');
    });
    el('lexFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () { importCsv(String(reader.result)); };
      reader.readAsText(f, 'utf-8');
      e.target.value = '';
    });

    run();

    if (window.chrome && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get('filtroES.pending', function (res) {
        var p = res && res['filtroES.pending'];
        if (p && p.text) {
          el('raw').value = p.text;
          run();
          chrome.storage.local.remove('filtroES.pending');
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();

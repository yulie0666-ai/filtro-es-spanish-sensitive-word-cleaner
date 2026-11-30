'use strict';

var $ = function (id) { return document.getElementById(id); };

function msg(text, ok) {
  var m = $('msg');
  m.textContent = text;
  m.style.color = ok ? '#9ed3ab' : '#e0a35c';
}

function openTool() {
  chrome.tabs.create({ url: chrome.runtime.getURL('tool.html') });
  window.close();
}

function handoff(text) {
  chrome.storage.local.set({ 'filtroES.pending': { text: text, ts: Date.now() } }, function () {
    openTool();
  });
}

function init() {
  var n = (window.ES_LEXICON || []).length;
  try {
    var raw = localStorage.getItem('filtroES.lexicon.v1');
    if (raw) n = JSON.parse(raw).length;
  } catch (e) {}
  $('count').textContent = n + ' 词条';

  $('open').addEventListener('click', function () {
    chrome.runtime.sendMessage({ type: 'open-tool' });
    window.close();
  });

  $('sel').addEventListener('click', function () {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || !tab.id) { msg('没有可用的活动标签页'); return; }
      chrome.scripting.executeScript(
        { target: { tabId: tab.id }, func: function () { return String(window.getSelection ? window.getSelection().toString() : ''); } },
        function (res) {
          if (chrome.runtime.lastError) { msg('这个页面不允许读取，请换普通网页或用剪贴板'); return; }
          var t = (res && res[0] && res[0].result) || '';
          if (!t.trim()) { msg('没有选中文字，请先在页面上选中西语文案'); return; }
          handoff(t);
        }
      );
    });
  });

  $('clip').addEventListener('click', function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) { msg('当前环境不支持读取剪贴板'); return; }
    navigator.clipboard.readText().then(function (t) {
      if (!t || !t.trim()) { msg('剪贴板是空的'); return; }
      handoff(t);
    }, function () {
      msg('读取剪贴板被拒绝，可直接在工作台粘贴');
    });
  });
}

document.addEventListener('DOMContentLoaded', init);

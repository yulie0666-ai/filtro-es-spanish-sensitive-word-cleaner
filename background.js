'use strict';

var TOOL_PAGE = 'tool.html';
var MENU_ID = 'filtro-es-clean';

function ensureMenu() {
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Filtro ES：清洗选中文本中的西语敏感词',
      contexts: ['selection', 'editable']
    });
  });
}

chrome.runtime.onInstalled.addListener(ensureMenu);
chrome.runtime.onStartup.addListener(ensureMenu);

chrome.contextMenus.onClicked.addListener(function (info) {
  if (info.menuItemId !== MENU_ID) return;
  var text = info.selectionText || '';
  if (!text.trim()) {
    openTool();
    return;
  }
  chrome.storage.local.set({ 'filtroES.pending': { text: text, ts: Date.now() } }, function () {
    openTool();
  });
});

function openTool() {
  chrome.tabs.create({ url: chrome.runtime.getURL(TOOL_PAGE) });
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg && msg.type === 'open-tool') {
    openTool();
    sendResponse({ ok: true });
  }
  if (msg && msg.type === 'pending-text') {
    chrome.storage.local.set({ 'filtroES.pending': { text: msg.text || '', ts: Date.now() } }, function () {
      openTool();
      sendResponse({ ok: true });
    });
    return true;
  }
});

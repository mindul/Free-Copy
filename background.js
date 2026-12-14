// Free Copy 서비스 워커
// - 사이트별/전체 "복사 방지 해제" 콘텐츠 스크립트 등록 관리
// - 선택 텍스트 강제 복사 (컨텍스트 메뉴, 단축키, 팝업)

const UNLOCK_CSS = `
*, *::before, *::after {
  -webkit-user-select: text !important;
  user-select: text !important;
  -webkit-touch-callout: default !important;
}
::selection {
  background-color: #b3d4fc !important;
  color: #000 !important;
}
`;

const SCRIPT_IDS = ['fc-main', 'fc-isolated'];

async function getSettings() {
  const { globalEnabled = false, sites = [] } = await chrome.storage.sync.get(['globalEnabled', 'sites']);
  return { globalEnabled, sites };
}

// 설정에 맞게 document_start 콘텐츠 스크립트를 다시 등록한다.
async function syncRegistration() {
  const { globalEnabled, sites } = await getSettings();
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: SCRIPT_IDS });
  if (existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: existing.map((s) => s.id) });
  }
  const matches = globalEnabled ? ['<all_urls>'] : sites.map((h) => `*://${h}/*`);
  if (!matches.length) return;
  const common = {
    matches,
    runAt: 'document_start',
    allFrames: true,
    matchOriginAsFallback: true,
    persistAcrossSessions: true,
  };
  await chrome.scripting.registerContentScripts([
    { id: 'fc-main', js: ['unlock-main.js'], world: 'MAIN', ...common },
    { id: 'fc-isolated', js: ['unlock-isolated.js'], ...common },
  ]);
}

// 이미 열린 탭에 즉시 적용 (가장 확실한 건 새로고침)
async function unlockTabNow(tabId) {
  const target = { tabId, allFrames: true };
  await chrome.scripting.executeScript({ target, files: ['unlock-main.js'], world: 'MAIN', injectImmediately: true });
  await chrome.scripting.insertCSS({ target, css: UNLOCK_CSS, origin: 'USER' });
}

function hostOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname : null;
  } catch {
    return null;
  }
}

// ---------- 클립보드 쓰기 (offscreen 문서) ----------
let creatingOffscreen;
async function ensureOffscreen() {
  const url = chrome.runtime.getURL('offscreen.html');
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (contexts.length) return;
  creatingOffscreen ??= chrome.offscreen
    .createDocument({ url, reasons: ['CLIPBOARD'], justification: '선택한 텍스트를 클립보드에 쓰기' })
    .finally(() => (creatingOffscreen = null));
  await creatingOffscreen;
}

async function writeClipboard(text) {
  await ensureOffscreen();
  const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'fc-write-clipboard', text });
  return !!res?.ok;
}

// ---------- 강제 복사 ----------
// 페이지 스크립트와 분리된 ISOLATED world 에서 선택 영역을 직접 읽는다.
function readSelectionInPage() {
  const el = document.activeElement;
  if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|url|tel|email)$/i.test(el.type)))) {
    const { selectionStart: s, selectionEnd: e } = el;
    if (s != null && e != null && e > s) return el.value.slice(s, e);
  }
  return String(window.getSelection() || '');
}

async function flashBadge(tabId, ok) {
  await chrome.action.setBadgeBackgroundColor({ color: ok ? '#2e7d32' : '#c62828', tabId });
  await chrome.action.setBadgeText({ text: ok ? 'OK' : '×', tabId });
  setTimeout(() => chrome.action.setBadgeText({ text: '', tabId }).catch(() => {}), 1500);
}

async function forceCopy(tabId, fallbackText) {
  let text = '';
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: readSelectionInPage,
    });
    // 가장 긴 선택을 사용 (선택은 보통 한 프레임에만 있다)
    for (const r of results) if (r.result && r.result.length > text.length) text = r.result;
  } catch (e) {
    console.warn('selection read failed', e);
  }
  if (!text && fallbackText) text = fallbackText;
  const ok = !!text && (await writeClipboard(text));
  await flashBadge(tabId, ok).catch(() => {});
  return { ok, length: text.length };
}

// ---------- 이벤트 ----------
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'fc-force-copy', title: '선택 텍스트 강제 복사', contexts: ['selection'] });
  syncRegistration();
});
chrome.runtime.onStartup.addListener(syncRegistration);

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'fc-force-copy' && tab?.id != null) forceCopy(tab.id, info.selectionText);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'force-copy') return;
  tab ??= (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (tab?.id != null) forceCopy(tab.id);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target === 'offscreen') return; // offscreen.js 가 처리
  (async () => {
    switch (msg?.type) {
      case 'fc-inject-css':
        await chrome.scripting.insertCSS({
          target: { tabId: sender.tab.id, frameIds: [sender.frameId] },
          css: UNLOCK_CSS,
          origin: 'USER',
        });
        return { ok: true };

      case 'fc-get-state': {
        const tab = await chrome.tabs.get(msg.tabId);
        const host = hostOf(tab.url);
        const { globalEnabled, sites } = await getSettings();
        return { host, globalEnabled, siteEnabled: !!host && sites.includes(host) };
      }

      case 'fc-set-site': {
        const { sites } = await getSettings();
        const next = new Set(sites);
        msg.enabled ? next.add(msg.host) : next.delete(msg.host);
        await chrome.storage.sync.set({ sites: [...next] });
        await syncRegistration();
        if (msg.enabled) await unlockTabNow(msg.tabId).catch(() => {});
        return { ok: true };
      }

      case 'fc-set-global':
        await chrome.storage.sync.set({ globalEnabled: msg.enabled });
        await syncRegistration();
        if (msg.enabled && msg.tabId != null) await unlockTabNow(msg.tabId).catch(() => {});
        return { ok: true };

      case 'fc-force-copy':
        return forceCopy(msg.tabId);
    }
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
  return true;
});

// 확장 전용 오프스크린 문서에서 클립보드에 쓴다.
// 웹 페이지와 완전히 분리되어 있어 페이지의 copy 이벤트 가로채기에 영향받지 않는다.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen' || msg.type !== 'fc-write-clipboard') return;
  const ta = document.getElementById('buf');
  ta.value = msg.text;
  ta.select();
  const ok = document.execCommand('copy');
  ta.value = '';
  sendResponse({ ok });
});

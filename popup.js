const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const state = await send({ type: 'fc-get-state', tabId: tab.id });

  $('host').textContent = state.host || '이 페이지에서는 사용할 수 없습니다';
  $('site').checked = state.siteEnabled;
  $('site').disabled = !state.host;
  $('global').checked = state.globalEnabled;

  const showReload = (text) => {
    $('msg').textContent = text;
    $('reload').hidden = false;
  };

  $('site').addEventListener('change', async (e) => {
    await send({ type: 'fc-set-site', tabId: tab.id, host: state.host, enabled: e.target.checked });
    showReload(e.target.checked ? '적용됨. 일부 사이트는 새로고침이 필요합니다.' : '해제하려면 새로고침하세요.');
  });

  $('global').addEventListener('change', async (e) => {
    await send({ type: 'fc-set-global', tabId: tab.id, enabled: e.target.checked });
    showReload(e.target.checked ? '모든 사이트에 적용됨.' : '전체 적용 해제됨.');
  });

  $('reload').addEventListener('click', () => {
    chrome.tabs.reload(tab.id);
    window.close();
  });

  $('copy').addEventListener('click', async () => {
    const res = await send({ type: 'fc-force-copy', tabId: tab.id });
    $('msg').style.color = res.ok ? '#2e7d32' : '#c62828';
    $('msg').textContent = res.ok ? `${res.length}자 복사됨` : '선택된 텍스트가 없습니다';
  });
})();

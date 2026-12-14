// 격리된 콘텐츠 스크립트: 이 프레임에 USER 등급 CSS 를 넣어달라고 백그라운드에 요청한다.
// (USER 등급 !important 는 페이지의 인라인 style="user-select:none !important" 보다도 우선한다.)
chrome.runtime.sendMessage({ type: 'fc-inject-css' }).catch(() => {});

# Free Copy — 복사 방지 해제 크롬 확장

## 설치
1. `chrome://extensions` → 우측 상단 **개발자 모드** 켜기
2. **압축해제된 확장 프로그램 로드** → 이 폴더 선택

## 사용
- 툴바 아이콘 → **이 사이트의 복사 방지 해제** 체크 (또는 **모든 사이트에 적용**)
- 이후 평소처럼 드래그 → Ctrl/Cmd+C
- 해제 없이도: 텍스트 선택 후 **우클릭 → 선택 텍스트 강제 복사**, 또는 **Alt+Shift+C**

### 강제 복사 시 출처 문구 삭제
일부 사이트는 복사할 때 클립보드에 `출처: example.com`, `무단 전재 금지` 같은 문구를 덧붙이거나, 복사한 내용을 그 문구로 바꿔치기합니다.
웹 페이지에서 원하는 텍스트를 마우스로 드래그해 블럭을 만든 뒤 **선택 텍스트 강제 복사**를 실행하면, 이렇게 덧붙는 **출처 문구가 삭제되고 선택한 텍스트만** 클립보드에 복사됩니다.

- 원리: 강제 복사는 페이지의 `copy` 이벤트를 아예 발생시키지 않습니다. 선택 영역을 확장 프로그램이 직접 읽어 확장 전용 offscreen 문서에서 클립보드에 쓰므로, 페이지가 출처 문구를 끼워 넣을 기회가 없습니다.
- 예: `test/protected.html` 은 복사 시 `무단 복사 금지! 출처: example.com` 으로 바꿔치기하지만, 강제 복사 결과는 선택한 원문 그대로입니다.
- 주의: 화면에 실제로 보이는 텍스트 안에 들어 있는 출처 문구는 지우지 않습니다. 블럭을 잡을 때 그 부분을 빼고 선택하세요.

## 막는 기법과 대응
| 방지 기법 | 대응 |
|---|---|
| CSS `user-select: none` (인라인 `!important` 포함) | USER 등급 CSS 주입 → 페이지 CSS보다 우선 |
| `::selection { background: transparent }` | 선택 색상 강제 지정 |
| `onselectstart/oncopy/oncontextmenu="return false"` 속성 | 속성 제거 (MutationObserver로 계속 감시) |
| `document.oncopy = ...`, `addEventListener('copy', ...)` | window 캡처 단계에서 가장 먼저 `stopImmediatePropagation` → 페이지 핸들러 미실행, 기본 복사는 유지 |
| 복사 시 클립보드를 "출처" 문구로 바꿔치기 | 위와 동일 (copy 핸들러 차단) |
| Ctrl+C/A/X, mousedown, dragstart 에서 `preventDefault()` / `returnValue=false` / `return false` | `Event.prototype.preventDefault`, `returnValue`, `on*` 속성 setter 패치로 해당 동작의 취소만 무효화 |
| 그래도 안 될 때 | 강제 복사: 격리된 환경에서 선택 영역을 직접 읽어 확장 전용 offscreen 문서로 클립보드에 기록 (페이지 개입 불가) |

스크립트는 `document_start` 에 페이지(MAIN) 컨텍스트로 주입되어 페이지 스크립트보다 먼저 실행됩니다.
사이트별로 켜는 방식인 이유: copy/contextmenu 를 가로채면 Google Docs 같은 웹 에디터의 자체 복사·우클릭 메뉴가 동작하지 않기 때문입니다.

## 한계
- 텍스트가 이미지/canvas 로 그려진 경우 (OCR 필요)
- 투명한 레이어를 텍스트 위에 덮어 클릭을 가로채는 경우
- 타이머로 선택을 계속 지우는 경우 (`removeAllRanges`) — 에디터 호환성 때문에 막지 않음
- 다른 도메인 iframe 은 해당 도메인을 따로 켜거나 "모든 사이트에 적용" 필요

## 테스트
`test/protected.html` 은 흔한 복사 방지 기법을 모두 넣은 페이지입니다.

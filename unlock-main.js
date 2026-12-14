// 페이지(MAIN world)에서 document_start 시점에 실행되어 페이지 스크립트보다 먼저 자리를 잡는다.
// 페이지의 복사/선택 방지 자바스크립트를 무력화한다.
(() => {
  if (window.__freeCopyInstalled) return;
  window.__freeCopyInstalled = true;

  // 1) 페이지 핸들러에 아예 전달하지 않을 이벤트.
  //    window 캡처 단계에서 가장 먼저 가로채 stopImmediatePropagation 한다.
  //    전파만 막을 뿐 브라우저 기본 동작(선택, 복사, 우클릭 메뉴)은 그대로 일어난다.
  //    → oncopy="return false", 복사 시 "출처" 문구 덧붙이기, 우클릭 차단 등을 무력화.
  const HARD_BLOCK = ['copy', 'cut', 'beforecopy', 'beforecut', 'selectstart', 'contextmenu'];
  const stop = (e) => e.stopImmediatePropagation();
  for (const type of HARD_BLOCK) {
    window.addEventListener(type, stop, { capture: true });
  }

  // 2) 핸들러는 실행되게 두되, 선택/복사를 막는 "취소"만 무효화할 이벤트.
  const COPY_KEYS = new Set(['c', 'x', 'a', 'insert']);
  function shouldAllow(e) {
    switch (e.type) {
      case 'keydown':
      case 'keyup':
      case 'keypress':
        return (e.ctrlKey || e.metaKey) && COPY_KEYS.has(String(e.key).toLowerCase());
      case 'mousedown':
      case 'mouseup':
      case 'dragstart':
      case 'select':
        return true;
      default:
        return HARD_BLOCK.includes(e.type);
    }
  }

  // preventDefault() 무력화
  const origPreventDefault = Event.prototype.preventDefault;
  Event.prototype.preventDefault = function preventDefault() {
    if (this.isTrusted && shouldAllow(this)) return;
    return origPreventDefault.call(this);
  };

  // event.returnValue = false 무력화
  const rvDesc = Object.getOwnPropertyDescriptor(Event.prototype, 'returnValue');
  if (rvDesc && rvDesc.set) {
    Object.defineProperty(Event.prototype, 'returnValue', {
      ...rvDesc,
      set(v) {
        if (v === false && this.isTrusted && shouldAllow(this)) return;
        rvDesc.set.call(this, v);
      },
    });
  }

  // 3) el.onmousedown = () => false 처럼 "return false" 로 취소하는 속성 핸들러 무력화.
  //    (return false 는 내부적으로 취소되므로 preventDefault 패치로 못 잡는다.)
  const HANDLER_PROPS = ['onkeydown', 'onmousedown', 'onmouseup', 'ondragstart', 'onselect'];
  const wrapped = new WeakMap();
  const protos = [HTMLElement.prototype, Document.prototype, Window.prototype, window];
  for (const proto of protos) {
    for (const prop of HANDLER_PROPS) {
      const d = Object.getOwnPropertyDescriptor(proto, prop);
      if (!d || !d.set || !d.configurable) continue;
      Object.defineProperty(proto, prop, {
        configurable: true,
        enumerable: d.enumerable,
        get() {
          const fn = d.get.call(this);
          return (fn && wrapped.get(fn)) || fn;
        },
        set(fn) {
          if (typeof fn !== 'function') return d.set.call(this, fn);
          const w = function (e) {
            const r = fn.apply(this, arguments);
            return r === false && e && e.isTrusted && shouldAllow(e) ? undefined : r;
          };
          wrapped.set(w, fn);
          d.set.call(this, w);
        },
      });
    }
  }

  // 4) HTML 속성으로 박힌 핸들러 제거: <body onselectstart="return false" ...>
  const ATTRS_ALWAYS = ['onselectstart', 'oncopy', 'oncut', 'oncontextmenu', 'ondragstart', 'onbeforecopy'];
  const ATTRS_IF_RETURN_FALSE = ['onmousedown', 'onmouseup', 'onkeydown'];
  const RETURN_FALSE = /return\s+false/i;
  function cleanElement(el) {
    if (!el || el.nodeType !== 1 || !el.hasAttributes()) return;
    for (const a of ATTRS_ALWAYS) if (el.hasAttribute(a)) el.removeAttribute(a);
    for (const a of ATTRS_IF_RETURN_FALSE) {
      const v = el.getAttribute(a);
      if (v && RETURN_FALSE.test(v)) el.removeAttribute(a);
    }
  }
  const SELECTOR = [...ATTRS_ALWAYS, ...ATTRS_IF_RETURN_FALSE].map((a) => `[${a}]`).join(',');
  function cleanTree(root) {
    cleanElement(root);
    if (root.querySelectorAll) root.querySelectorAll(SELECTOR).forEach(cleanElement);
  }

  // document.oncopy = ... 처럼 window/document 에 직접 지정된 것도 정리
  function clearGlobalHandlers() {
    for (const t of [window, document, document.documentElement, document.body]) {
      if (!t) continue;
      for (const p of ATTRS_ALWAYS) {
        try { if (t[p]) t[p] = null; } catch (_) {}
      }
    }
  }

  new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes') cleanElement(m.target);
      else m.addedNodes.forEach((n) => n.nodeType === 1 && cleanTree(n));
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [...ATTRS_ALWAYS, ...ATTRS_IF_RETURN_FALSE],
  });

  const fullClean = () => {
    cleanTree(document.documentElement);
    clearGlobalHandlers();
  };
  if (document.documentElement) fullClean();
  document.addEventListener('DOMContentLoaded', fullClean);
  window.addEventListener('load', fullClean);
})();

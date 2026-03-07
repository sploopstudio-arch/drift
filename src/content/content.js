(function() {
  'use strict';

  // --- 状態管理 ---
  let currentConversationId = null;
  let currentUrl = location.href;

  // --- 会話ID管理 ---
  function getConversationIdFromUrl() {
    const match = location.pathname.match(/\/chat\/([0-9a-f-]{36})/);
    return match ? match[1] : null;
  }

  function getOrCreateConversationId() {
    const urlId = getConversationIdFromUrl();
    if (urlId) {
      return urlId;
    }
    // URLにIDがない場合はタイムスタンプベースで生成
    if (!currentConversationId || !currentConversationId.startsWith('drift_')) {
      currentConversationId = 'drift_' + Date.now();
    }
    return currentConversationId;
  }

  function updateConversationId() {
    const newUrl = location.href;
    if (newUrl !== currentUrl) {
      currentUrl = newUrl;
      currentConversationId = getOrCreateConversationId();
      console.log('[drift] URL変更検出, conversationId:', currentConversationId);
    }
  }

  // --- メッセージ要素の検出 ---
  function detectRole(element) {
    const s = SELECTORS.claude;

    // プライマリセレクタで判定
    if (element.matches(s.userMessage) || element.closest(s.userMessage)) {
      return 'user';
    }
    if (element.matches(s.assistantMessage) || element.closest(s.assistantMessage)) {
      return 'assistant';
    }

    // フォールバックセレクタで判定
    if (element.matches(s.userFallback) || element.closest(s.userFallback)) {
      return 'user';
    }
    if (element.matches(s.assistantFallback) || element.closest(s.assistantFallback)) {
      return 'assistant';
    }

    return null;
  }

  function findMessageElements(root) {
    const s = SELECTORS.claude;
    const selectors = [
      s.assistantMessage,
      s.userMessage,
      s.assistantFallback,
      s.userFallback
    ];
    const combined = selectors.join(', ');
    return root.querySelectorAll(combined);
  }

  // --- ストリーミング判定 ---
  function isStreaming(element) {
    const s = SELECTORS.claude;
    return element.matches(s.streaming) || !!element.closest(s.streaming) || !!element.querySelector(s.streaming);
  }

  // --- メッセージキャプチャ ---
  function captureMessage(element) {
    // 重複防止チェック
    if (element.hasAttribute('data-drift-captured')) {
      return;
    }

    // ストリーミング中はスキップ
    if (isStreaming(element)) {
      return;
    }

    const role = detectRole(element);
    if (!role) {
      return;
    }

    const text = element.innerText.trim();
    if (!text) {
      return;
    }

    // キャプチャ済みマーク
    element.setAttribute('data-drift-captured', 'true');

    const conversationId = getOrCreateConversationId();
    const now = new Date().toISOString();
    const message = {
      id: 'msg_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      role: role,
      text: text,
      timestamp: now,
      charCount: text.length
    };

    saveMessage(conversationId, message);
  }

  // --- Storage保存 ---
  async function saveMessage(conversationId, message) {
    try {
      const data = await chrome.storage.local.get('drift_conversations');
      const conversations = data.drift_conversations || {};

      if (!conversations[conversationId]) {
        conversations[conversationId] = {
          id: 'conv_' + conversationId,
          service: 'claude',
          url: location.href,
          createdAt: message.timestamp,
          updatedAt: message.timestamp,
          messages: []
        };
      }

      const conv = conversations[conversationId];
      const isDuplicate = conv.messages.some(m => m.role === message.role && m.text === message.text);
      if (isDuplicate) {
        console.log('[drift] 重複メッセージをスキップ:', message.role, '(' + message.charCount + '文字)');
        return;
      }
      conv.messages.push(message);
      conv.updatedAt = message.timestamp;
      conv.url = location.href;

      await chrome.storage.local.set({ drift_conversations: conversations });
      console.log('[drift] メッセージ保存:', message.role, '(' + message.charCount + '文字)');
    } catch (e) {
      console.warn('[drift] storage書き込み失敗:', e);
    }
  }

  // --- MutationObserver ---
  function handleMutations(mutations) {
    for (const mutation of mutations) {
      // 属性変更: data-is-streaming が削除された場合（ストリーミング完了）
      if (mutation.type === 'attributes' && mutation.attributeName === 'data-is-streaming') {
        const target = mutation.target;
        if (target.getAttribute('data-is-streaming') === 'false') {
          // ストリーミング完了 → メッセージ要素を探してキャプチャ
          const role = detectRole(target);
          if (role) {
            captureMessage(target);
          } else {
            // 子孫にメッセージ要素がある場合
            const elements = findMessageElements(target);
            elements.forEach(el => captureMessage(el));
          }
        }
      }

      // 子ノード追加: 新しいメッセージ要素の検出
      if (mutation.type === 'childList') {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) {
            continue;
          }

          // 追加されたノード自体がメッセージ要素か
          const role = detectRole(node);
          if (role && !isStreaming(node)) {
            captureMessage(node);
          }

          // 追加されたノードの子孫にメッセージ要素があるか
          const elements = findMessageElements(node);
          elements.forEach(el => {
            if (!isStreaming(el)) {
              captureMessage(el);
            }
          });
        }
      }
    }

  }

  function startObserver() {
    const observer = new MutationObserver(handleMutations);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-is-streaming']
    });
    console.log('[drift] MutationObserver開始');
    return observer;
  }

  // --- SPA遷移検知 ---
  function setupSpaDetection() {
    // popstate イベント（ブラウザの戻る/進む）
    window.addEventListener('popstate', () => {
      updateConversationId();
    });

    // title変更の監視（SPA遷移時にtitleが変わることが多い）
    const titleObserver = new MutationObserver(() => {
      updateConversationId();
    });

    const titleEl = document.querySelector('head > title');
    if (titleEl) {
      titleObserver.observe(titleEl, {
        childList: true,
        characterData: true,
        subtree: true
      });
    }

    // History API のラップ（pushState/replaceState はpopstateを発火しない）
    const originalPushState = history.pushState.bind(history);
    const originalReplaceState = history.replaceState.bind(history);

    history.pushState = function(...args) {
      originalPushState(...args);
      updateConversationId();
    };

    history.replaceState = function(...args) {
      originalReplaceState(...args);
      updateConversationId();
    };
  }

  // --- 初期化 ---
  function scanExistingMessages() {
    const elements = findMessageElements(document);
    let count = 0;
    elements.forEach(el => {
      if (!isStreaming(el) && !el.hasAttribute('data-drift-captured')) {
        captureMessage(el);
        count++;
      }
    });
    if (count > 0) {
      console.log('[drift] メッセージ取得:', count + '件');
    }
  }

  function init() {
    currentConversationId = getOrCreateConversationId();
    console.log('[drift] 初期化, conversationId:', currentConversationId);

    scanExistingMessages();
    startObserver();
    setupSpaDetection();

    // 定期スキャン: ストリーミング完了後のassistantメッセージを確実にキャプチャ
    setInterval(scanExistingMessages, 3000);
  }

  // document_idle で実行されるので body は存在するはず
  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();

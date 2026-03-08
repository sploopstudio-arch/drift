(function() {
  'use strict';

  // --- サービス検出 ---
  function detectService() {
    const host = location.hostname;
    if (host.includes('claude.ai')) return 'claude';
    if (host.includes('chatgpt.com')) return 'chatgpt';
    if (host.includes('gemini.google.com')) return 'gemini';
    if (host.includes('perplexity.ai')) return 'perplexity';
    return null;
  }

  const currentService = detectService();
  if (!currentService) {
    console.log('[drift] 未対応サービス:', location.hostname);
    return;
  }
  const selectors = SELECTORS[currentService];

  // --- 状態管理 ---
  let currentConversationId = null;
  let currentUrl = location.href;
  let scanIntervalId = null;
  let observer = null;

  // --- Extension context有効性チェック ---
  function isContextValid() {
    try {
      return !!chrome.runtime?.id;
    } catch (e) {
      return false;
    }
  }

  function cleanup() {
    console.log('[drift] Extension context無効化 — 監視を停止');
    if (scanIntervalId) {
      clearInterval(scanIntervalId);
      scanIntervalId = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  // --- 会話ID管理 ---
  function getConversationIdFromUrl() {
    const path = location.pathname;
    switch (currentService) {
      case 'claude': {
        const m = path.match(/\/chat\/([0-9a-f-]{36})/);
        return m ? m[1] : null;
      }
      case 'chatgpt': {
        const m = path.match(/\/c\/([0-9a-f-]{36})/);
        return m ? m[1] : null;
      }
      case 'gemini': {
        const m = path.match(/\/app\/([a-zA-Z0-9_-]+)/);
        return m ? m[1] : null;
      }
      default:
        return null;
    }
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
    const s = selectors;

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
    const s = selectors;
    // プライマリセレクタで検索
    const primary = root.querySelectorAll([s.assistantMessage, s.userMessage].join(', '));
    if (primary.length > 0) {
      return primary;
    }
    // プライマリでヒットしなければフォールバック
    return root.querySelectorAll([s.assistantFallback, s.userFallback].join(', '));
  }

  // --- ストリーミング判定 ---
  function isStreaming(element) {
    const s = selectors;
    return element.matches(s.streaming) || !!element.closest(s.streaming) || !!element.querySelector(s.streaming);
  }

  // --- メッセージコンテナ解決 ---
  function resolveMessageContainer(element) {
    const s = selectors;
    // 要素自体がメッセージコンテナならそのまま返す
    if (element.matches(s.assistantMessage) || element.matches(s.userMessage)) {
      return element;
    }
    if (element.matches(s.assistantFallback) || element.matches(s.userFallback)) {
      return element;
    }
    // 子要素の場合、最も近い親コンテナを返す
    return element.closest(s.assistantMessage) ||
           element.closest(s.userMessage) ||
           element.closest(s.assistantFallback) ||
           element.closest(s.userFallback);
  }

  // --- メッセージキャプチャ（メタデータのみ — テキスト内容は保存しない） ---
  function captureMessage(element) {
    // 子要素をメッセージコンテナに解決
    const container = resolveMessageContainer(element);
    if (!container) {
      return;
    }

    // 重複防止チェック（コンテナ単位）
    if (container.hasAttribute('data-drift-captured')) {
      return;
    }

    // ストリーミング中はスキップ
    if (isStreaming(container)) {
      return;
    }

    const role = detectRole(container);
    if (!role) {
      return;
    }

    // テキストは文字数計測にのみ使用し、保存しない
    const text = (container.innerText || '').trim();
    if (!text) {
      return;
    }

    // キャプチャ済みマーク（コンテナに付与）
    container.setAttribute('data-drift-captured', 'true');

    const conversationId = getOrCreateConversationId();
    const now = new Date().toISOString();
    const message = {
      role: role,
      charCount: text.length,
      timestamp: now,
    };

    saveMessage(conversationId, message);
  }

  // --- Storage保存 ---
  const STORAGE_QUOTA_WARN = 9 * 1024 * 1024; // 9MB（10MB上限の90%）

  // ストレージ容量ベースの緊急クリーンアップ（古い順に削除）
  // ※ 日数ベースの定期クリーンアップは panel.js の cleanupOldData() で実施
  async function autoCleanupOldest() {
    try {
      const data = await chrome.storage.local.get('drift_conversations');
      const conversations = data.drift_conversations;
      if (!conversations || typeof conversations !== 'object') return;

      // updatedAtが最も古い会話を最大10件削除
      const entries = Object.entries(conversations);
      if (entries.length === 0) return;

      entries.sort((a, b) => {
        const tsA = new Date(a[1].updatedAt || a[1].createdAt || 0).getTime();
        const tsB = new Date(b[1].updatedAt || b[1].createdAt || 0).getTime();
        return tsA - tsB;
      });

      const deleteCount = Math.min(10, Math.ceil(entries.length * 0.2));
      for (let i = 0; i < deleteCount; i++) {
        delete conversations[entries[i][0]];
      }

      await chrome.storage.local.set({ drift_conversations: conversations });
      console.log('[drift] 古いデータを' + deleteCount + '件削除しました');
    } catch (e) {
      console.warn('[drift] autoCleanupエラー:', e);
    }
  }

  async function saveMessage(conversationId, message) {
    if (!isContextValid()) {
      cleanup();
      return;
    }
    try {
      // ストレージ使用量チェック
      const bytesInUse = await chrome.storage.local.getBytesInUse(null);
      if (bytesInUse > STORAGE_QUOTA_WARN) {
        console.warn('[drift] ストレージ使用量が90%超過 (' + Math.round(bytesInUse / 1024 / 1024 * 10) / 10 + 'MB)。古いデータを自動削除します');
        await autoCleanupOldest();
      }

      const data = await chrome.storage.local.get('drift_conversations');
      const conversations = data.drift_conversations || {};

      if (!conversations[conversationId]) {
        conversations[conversationId] = {
          id: conversationId,
          service: currentService,
          url: location.href,
          createdAt: message.timestamp,
          updatedAt: message.timestamp,
          messages: []
        };
      }

      const conv = conversations[conversationId];

      // 重複チェック: role + timestampの近接性（同一role + 3秒以内）
      const isDuplicate = conv.messages.some(m => {
        if (m.role !== message.role) return false;
        const timeDiff = Math.abs(new Date(m.timestamp) - new Date(message.timestamp));
        return timeDiff < 3000;
      });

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
    if (!isContextValid()) {
      cleanup();
      return;
    }
    for (const mutation of mutations) {
      // 属性変更: ストリーミング完了の検知（サービス別）
      if (mutation.type === 'attributes') {
        const target = mutation.target;
        const streamingCompleted = (
          (currentService === 'claude' && mutation.attributeName === 'data-is-streaming' && target.getAttribute('data-is-streaming') === 'false') ||
          (currentService === 'chatgpt' && mutation.attributeName === 'class' && !target.classList.contains('result-streaming'))
        );

        if (streamingCompleted) {
          const role = detectRole(target);
          if (role) {
            captureMessage(target);
          } else {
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
    observer = new MutationObserver(handleMutations);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    console.log('[drift] MutationObserver開始');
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

  // --- Phase 2: テキスト内容の一括取得 ---
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // sender検証: 自拡張機能からのメッセージのみ受け付ける
    if (sender.id !== chrome.runtime.id) {
      return;
    }
    // actionホワイトリスト
    if (request.action !== 'captureConversation') {
      return;
    }
    if (request.action === 'captureConversation') {
      try {
        const elements = findMessageElements(document);
        const messages = [];
        const seen = new Set();

        for (const el of elements) {
          const container = resolveMessageContainer(el);
          if (!container) continue;

          // ストリーミング中チェック
          if (isStreaming(container)) {
            sendResponse({ status: 'streaming' });
            return true;
          }

          const role = detectRole(container);
          if (!role) continue;

          const text = (container.innerText || '').trim();
          if (!text) continue;

          // 重複除去: role+textの組み合わせ
          const key = role + '::' + text;
          if (seen.has(key)) continue;
          seen.add(key);

          messages.push({
            role: role,
            text: text,
            charCount: text.length
          });
        }

        if (messages.length === 0) {
          sendResponse({ status: 'empty' });
          return true;
        }

        sendResponse({
          status: 'ok',
          service: currentService,
          conversationId: getOrCreateConversationId(),
          url: location.href,
          messages: messages
        });
      } catch (e) {
        console.error('[drift] captureConversationエラー:', e);
        sendResponse({ status: 'error', message: e.message });
      }
    }
    return true; // 非同期応答を許可
  });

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
    console.log('[drift] 初期化 [' + currentService + '], conversationId:', currentConversationId);

    scanExistingMessages();
    startObserver();
    setupSpaDetection();

    // 定期スキャン: ストリーミング完了後のassistantメッセージを確実にキャプチャ
    scanIntervalId = setInterval(() => {
      if (!isContextValid()) {
        cleanup();
        return;
      }
      scanExistingMessages();
    }, 3000);
  }

  // document_idle で実行されるので body は存在するはず
  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();

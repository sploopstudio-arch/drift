'use strict';

const STORAGE_KEY = 'drift_conversations';

/**
 * ストレージからデータを読み込み、UIを更新する
 */
async function loadAndDisplay() {
  console.log('[drift] データを読み込み中...');

  try {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const conversations = result[STORAGE_KEY];

    updateStats(conversations);
    updateJsonDisplay(conversations);

    console.log('[drift] データ表示を更新しました');
  } catch (err) {
    console.error('[drift] データ読み込みエラー:', err);
    document.getElementById('json-output').innerHTML =
      '<span class="empty">データの読み込みに失敗しました</span>';
  }
}

/**
 * 統計情報を更新する
 */
function updateStats(conversations) {
  const countEl = document.getElementById('conversation-count');
  const msgEl = document.getElementById('message-count');
  const sizeEl = document.getElementById('storage-size');

  if (!conversations || Object.keys(conversations).length === 0) {
    countEl.textContent = '0';
    msgEl.textContent = '0';
    sizeEl.textContent = '0 B';
    return;
  }

  const entries = Object.values(conversations);
  const conversationCount = entries.length;
  const messageCount = entries.reduce((sum, conv) => {
    const messages = conv.messages || conv.turns || [];
    return sum + (Array.isArray(messages) ? messages.length : 0);
  }, 0);

  const jsonStr = JSON.stringify(conversations);
  const sizeBytes = new Blob([jsonStr]).size;

  countEl.textContent = conversationCount.toLocaleString();
  msgEl.textContent = messageCount.toLocaleString();
  sizeEl.textContent = formatBytes(sizeBytes);
}

/**
 * バイト数を読みやすい形式にフォーマットする
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const value = (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1);
  return `${value} ${units[i] || 'MB'}`;
}

/**
 * JSON表示エリアを更新する
 */
function updateJsonDisplay(conversations) {
  const outputEl = document.getElementById('json-output');

  if (!conversations || Object.keys(conversations).length === 0) {
    outputEl.innerHTML = '<span class="empty">会話データなし</span>';
    return;
  }

  outputEl.textContent = JSON.stringify(conversations, null, 2);
}

// storage変更時に自動更新
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[STORAGE_KEY]) {
    console.log('[drift] ストレージ変更を検知、自動更新します');
    loadAndDisplay();
  }
});

// リフレッシュボタン
document.getElementById('refresh-btn').addEventListener('click', () => {
  console.log('[drift] 手動リフレッシュ');
  loadAndDisplay();
});

// 初期読み込み
loadAndDisplay();

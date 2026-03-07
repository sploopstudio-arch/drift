import { DriftEngine, getTodayDateString } from '../engine/engine.js';
import { RiverRenderer } from './river.js';

const STORAGE_KEY = 'drift_conversations';

// --- DOM要素 ---
const dateLabel = document.getElementById('date-label');
const tabs = document.querySelectorAll('.tab');
const tabContents = {
  river: document.getElementById('tab-river'),
  debug: document.getElementById('tab-debug'),
};
const riverCanvas = document.getElementById('river-canvas');
const riverEmpty = document.getElementById('river-empty');
const refreshBtn = document.getElementById('refresh-btn');

// --- 初期化 ---
const renderer = new RiverRenderer(riverCanvas);
let activeTab = 'river';

// 日付表示
dateLabel.textContent = getTodayDateString() + 'の川';

// --- タブ切り替え ---
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.tab;
    if (target === activeTab) return;

    activeTab = target;
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === target));
    Object.entries(tabContents).forEach(([key, el]) => {
      el.style.display = key === target ? 'block' : 'none';
      if (key === target) el.classList.add('active');
      else el.classList.remove('active');
    });

    if (target === 'river') updateRiver();
    if (target === 'debug') loadAndDisplayDebug();
  });
});

// --- River更新 ---
async function updateRiver() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const conversations = result[STORAGE_KEY];

    if (!conversations || Object.keys(conversations).length === 0) {
      // 初回利用（データ自体がゼロ）
      riverCanvas.style.display = 'none';
      riverEmpty.style.display = 'block';
      riverEmpty.textContent = 'claude.aiで会話を始めると、ここに思考の川が現れます';
      return;
    }

    const segments = DriftEngine.processToday(conversations);

    if (segments.length === 0) {
      // データはあるが今日分なし
      riverCanvas.style.display = 'none';
      riverEmpty.style.display = 'block';
      riverEmpty.textContent = '今日はまだ川が流れていません';
      return;
    }

    riverCanvas.style.display = 'block';
    riverEmpty.style.display = 'none';
    renderer.render(segments);
  } catch (err) {
    console.error('[drift] River更新エラー:', err);
  }
}

// --- Debug表示（既存ロジック維持） ---
async function loadAndDisplayDebug() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const conversations = result[STORAGE_KEY];
    updateStats(conversations);
    updateJsonDisplay(conversations);
  } catch (err) {
    console.error('[drift] Debug読み込みエラー:', err);
    document.getElementById('json-output').innerHTML =
      '<span class="empty">データの読み込みに失敗しました</span>';
  }
}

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

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const value = (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1);
  return `${value} ${units[i] || 'MB'}`;
}

function updateJsonDisplay(conversations) {
  const outputEl = document.getElementById('json-output');
  if (!conversations || Object.keys(conversations).length === 0) {
    outputEl.innerHTML = '<span class="empty">会話データなし</span>';
    return;
  }
  outputEl.textContent = JSON.stringify(conversations, null, 2);
}

// --- storage変更時の自動更新 ---
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[STORAGE_KEY]) {
    console.log('[drift] ストレージ変更を検知、自動更新');
    if (activeTab === 'river') updateRiver();
    if (activeTab === 'debug') loadAndDisplayDebug();
  }
});

// --- リサイズ対応 ---
window.addEventListener('resize', () => {
  if (activeTab === 'river') renderer.resize();
});

// --- リフレッシュボタン ---
refreshBtn.addEventListener('click', () => {
  if (activeTab === 'river') updateRiver();
  else loadAndDisplayDebug();
});

// --- 初期読み込み ---
updateRiver();

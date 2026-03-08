import { DriftEngine, getTodayDateString } from '../engine/engine.js';
import { RiverRenderer } from './river.js';
import { TfIdf } from '../engine/tfidf.js';

const STORAGE_KEY = 'drift_conversations';

// --- DOM要素 ---
const dateLabel = document.getElementById('date-label');
const tabs = document.querySelectorAll('.tab');
const tabContents = {
  river: document.getElementById('tab-river'),
  keywords: document.getElementById('tab-keywords'),
  debug: document.getElementById('tab-debug'),
};
const riverCanvas = document.getElementById('river-canvas');
const riverEmpty = document.getElementById('river-empty');
const keywordsContainer = document.getElementById('keywords-container');
const keywordsEmpty = document.getElementById('keywords-empty');
const refreshBtn = document.getElementById('refresh-btn');
const saveBtn = document.getElementById('save-btn');
const saveFeedback = document.getElementById('save-feedback');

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
    if (target === 'keywords') loadAndDisplayKeywords();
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

// --- サービス色定義 ---
const SERVICE_COLORS = {
  claude: '#2563EB',
  chatgpt: '#10B981',
  gemini: '#F59E0B',
  perplexity: '#A855F7',
};

const SERVICE_LABELS = {
  claude: 'Claude',
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  perplexity: 'Perplexity',
};

// --- Keywords表示 ---
async function loadAndDisplayKeywords() {
  try {
    const result = await chrome.storage.local.get('drift_saved');
    const saved = result.drift_saved;

    if (!saved || Object.keys(saved).length === 0) {
      keywordsContainer.style.display = 'none';
      keywordsEmpty.style.display = 'block';
      return;
    }

    const conversations = Object.values(saved);
    const keywordResults = TfIdf.extractKeywords(conversations);

    if (keywordResults.length === 0) {
      keywordsContainer.style.display = 'none';
      keywordsEmpty.style.display = 'block';
      return;
    }

    // 保存日時の降順でソート
    keywordResults.sort((a, b) => {
      const dateA = a.savedAt ? new Date(a.savedAt).getTime() : 0;
      const dateB = b.savedAt ? new Date(b.savedAt).getTime() : 0;
      return dateB - dateA;
    });

    // DOM構築
    keywordsContainer.style.display = 'block';
    keywordsEmpty.style.display = 'none';

    // 既存の子要素をクリア
    while (keywordsContainer.firstChild) {
      keywordsContainer.removeChild(keywordsContainer.firstChild);
    }

    for (const item of keywordResults) {
      const group = document.createElement('div');
      group.className = 'keyword-group';

      // ヘッダー
      const header = document.createElement('div');
      header.className = 'keyword-group-header';

      const badge = document.createElement('span');
      badge.className = 'service-badge';
      badge.textContent = SERVICE_LABELS[item.service] || item.service || 'Unknown';
      badge.style.backgroundColor = SERVICE_COLORS[item.service] || '#6b7280';

      const info = document.createElement('span');
      info.className = 'group-info';
      info.textContent = item.savedAt ? formatDateTime(item.savedAt) : '';

      const count = document.createElement('span');
      count.className = 'group-count';
      count.textContent = item.keywords.length + '語';

      const toggle = document.createElement('span');
      toggle.className = 'toggle-icon';
      toggle.textContent = '\u25B6';

      header.appendChild(badge);
      header.appendChild(info);
      header.appendChild(count);
      header.appendChild(toggle);

      // クリックで開閉
      header.addEventListener('click', () => {
        group.classList.toggle('open');
      });

      // ボディ
      const body = document.createElement('div');
      body.className = 'keyword-group-body';

      if (item.keywords.length === 0) {
        const emptyMsg = document.createElement('div');
        emptyMsg.className = 'empty';
        emptyMsg.style.padding = '8px';
        emptyMsg.style.fontSize = '12px';
        emptyMsg.textContent = 'キーワードが見つかりませんでした';
        body.appendChild(emptyMsg);
      } else {
        for (const kw of item.keywords) {
          const kwItem = document.createElement('div');
          kwItem.className = 'keyword-item';

          const wordEl = document.createElement('span');
          wordEl.className = 'keyword-word';
          wordEl.textContent = kw.word;

          const scoreEl = document.createElement('span');
          scoreEl.className = 'keyword-score';
          scoreEl.textContent = kw.score.toFixed(2);

          kwItem.appendChild(wordEl);
          kwItem.appendChild(scoreEl);
          body.appendChild(kwItem);
        }
      }

      group.appendChild(header);
      group.appendChild(body);
      keywordsContainer.appendChild(group);
    }
  } catch (err) {
    console.error('[drift] Keywords読み込みエラー:', err);
  }
}

function formatDateTime(isoString) {
  const d = new Date(isoString);
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${month}月${day}日 ${hours}:${minutes}`;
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
  if (areaName === 'local' && changes.drift_saved) {
    console.log('[drift] 保存データ変更を検知');
    if (activeTab === 'keywords') loadAndDisplayKeywords();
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

// --- 保存ボタン ---
function showFeedback(text, color) {
  saveFeedback.textContent = text;
  saveFeedback.style.color = color;
  setTimeout(() => { saveFeedback.textContent = ''; }, 3000);
}

async function checkSaveButtonState() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url || '';
    const isSupported = ['claude.ai', 'chatgpt.com', 'gemini.google.com'].some(h => url.includes(h));
    saveBtn.disabled = !isSupported;
    if (!isSupported && !saveFeedback.textContent) {
      saveFeedback.textContent = 'AIサービスのページで使えます';
      saveFeedback.style.color = '#888';
    }
  } catch (e) {
    saveBtn.disabled = true;
  }
}

saveBtn.addEventListener('click', async () => {
  saveBtn.disabled = true;
  saveFeedback.textContent = '保存中...';
  saveFeedback.style.color = '#888';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await chrome.tabs.sendMessage(tab.id, { action: 'captureConversation' });

    if (response.status === 'streaming') {
      showFeedback('会話の完了後に保存してください', '#f59e0b');
      return;
    }
    if (response.status === 'empty') {
      showFeedback('保存する会話がありません', '#888');
      return;
    }
    if (response.status !== 'ok') {
      showFeedback('保存に失敗しました', '#ef4444');
      return;
    }

    const saved = (await chrome.storage.local.get('drift_saved')).drift_saved || {};
    const convId = response.conversationId;

    saved[convId] = {
      id: convId,
      service: response.service,
      url: response.url,
      savedAt: new Date().toISOString(),
      messages: response.messages.map(m => ({
        ...m,
        timestamp: new Date().toISOString()
      }))
    };

    await chrome.storage.local.set({ drift_saved: saved });

    const msgCount = response.messages.length;
    showFeedback(msgCount + '件のメッセージを保存しました', '#10b981');
  } catch (e) {
    console.error('[drift] 保存エラー:', e);
    showFeedback('AIサービスのページを開いてください', '#ef4444');
  } finally {
    checkSaveButtonState();
  }
});

// --- タブ切り替え時に保存ボタン状態を更新 ---
chrome.tabs.onActivated.addListener(() => {
  checkSaveButtonState();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    checkSaveButtonState();
  }
});

// --- 初期読み込み ---
updateRiver();
checkSaveButtonState();

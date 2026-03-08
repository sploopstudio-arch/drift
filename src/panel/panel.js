import { DriftEngine } from '../engine/engine.js';
import { RiverRenderer } from './river.js';
import { TfIdf } from '../engine/tfidf.js';

const STORAGE_KEY = 'drift_conversations';
const RETENTION_DAYS = 90;

// --- DOM要素 ---
const periodSelect = document.getElementById('period-select');
const tabs = document.querySelectorAll('.tab');
const tabContents = {
  river: document.getElementById('tab-river'),
  keywords: document.getElementById('tab-keywords'),
  fingerprint: document.getElementById('tab-fingerprint'),
  debug: document.getElementById('tab-debug'),
};
const riverCanvas = document.getElementById('river-canvas');
const riverEmpty = document.getElementById('river-empty');
const keywordsContainer = document.getElementById('keywords-container');
const keywordsEmpty = document.getElementById('keywords-empty');
const fingerprintContent = document.getElementById('fingerprint-content');
const fingerprintEmpty = document.getElementById('fingerprint-empty');
const refreshBtn = document.getElementById('refresh-btn');
const saveBtn = document.getElementById('save-btn');
const saveFeedback = document.getElementById('save-feedback');

// --- 初期化 ---
const renderer = new RiverRenderer(riverCanvas);
let activeTab = 'river';

// --- ドロップダウン生成 ---

/**
 * 期間ドロップダウンの選択肢を構築する
 */
async function buildPeriodOptions() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  const conversations = result[STORAGE_KEY];

  // 既存の選択値を保持
  const currentValue = periodSelect.value || null;

  // 子要素をクリア
  while (periodSelect.firstChild) {
    periodSelect.removeChild(periodSelect.firstChild);
  }

  // 「全期間」オプション
  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = '全期間';
  periodSelect.appendChild(allOption);

  if (!conversations || Object.keys(conversations).length === 0) {
    return;
  }

  const activeDates = DriftEngine.getActiveDates(conversations);
  if (activeDates.size === 0) {
    return;
  }

  // 日付を降順ソート
  const sortedDates = Array.from(activeDates).sort((a, b) => b.localeCompare(a));

  // 月ごとにグルーピング
  const monthGroups = new Map();
  for (const dateStr of sortedDates) {
    const monthStr = dateStr.substring(0, 7); // YYYY-MM
    if (!monthGroups.has(monthStr)) {
      monthGroups.set(monthStr, []);
    }
    monthGroups.get(monthStr).push(dateStr);
  }

  // 今日の日付
  const now = new Date();
  const todayStr = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

  // 月ごとのoptgroupを生成（降順）
  for (const [monthStr, dates] of monthGroups) {
    const [yyyy, mm] = monthStr.split('-');
    const monthNum = parseInt(mm, 10);

    const optgroup = document.createElement('optgroup');
    optgroup.label = `${monthNum}月`;

    // 「X月すべて」
    const monthOption = document.createElement('option');
    monthOption.value = `month:${monthStr}`;
    monthOption.textContent = `${monthNum}月すべて`;
    optgroup.appendChild(monthOption);

    // 個別の日付
    for (const dateStr of dates) {
      const [, , dd] = dateStr.split('-');
      const dayNum = parseInt(dd, 10);
      const option = document.createElement('option');
      option.value = `date:${dateStr}`;
      option.textContent = `${monthNum}月${dayNum}日`;
      optgroup.appendChild(option);
    }

    periodSelect.appendChild(optgroup);
  }

  // 選択値の復元 or デフォルト設定
  if (currentValue) {
    // 以前の選択値が選択肢に存在すれば復元
    const exists = Array.from(periodSelect.options).some(o => o.value === currentValue);
    if (exists) {
      periodSelect.value = currentValue;
      return;
    }
  }

  // 今日にデータがあれば今日を選択、なければ全期間
  if (activeDates.has(todayStr)) {
    periodSelect.value = `date:${todayStr}`;
  } else {
    periodSelect.value = 'all';
  }
}

/**
 * 期間選択の値からscaleを判定する
 */
function getScaleFromPeriod(periodValue) {
  if (periodValue === 'all') return 'all';
  if (periodValue.startsWith('month:')) return 'month';
  return 'day';
}

/**
 * ドロップダウン変更ハンドラ
 */
function onPeriodChange() {
  if (activeTab === 'river') updateRiver();
  if (activeTab === 'keywords') loadAndDisplayKeywords();
  if (activeTab === 'fingerprint') loadAndDisplayFingerprint();
}

periodSelect.addEventListener('change', onPeriodChange);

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
    if (target === 'fingerprint') loadAndDisplayFingerprint();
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

    const periodValue = periodSelect.value || 'all';
    const scale = getScaleFromPeriod(periodValue);
    let segments;

    if (periodValue === 'all') {
      segments = DriftEngine.processAll(conversations);
    } else if (periodValue.startsWith('month:')) {
      const monthStr = periodValue.substring(6);
      segments = DriftEngine.processMonth(conversations, monthStr);
    } else if (periodValue.startsWith('date:')) {
      const dateStr = periodValue.substring(5);
      segments = DriftEngine.processDate(conversations, dateStr);
    } else {
      segments = DriftEngine.processToday(conversations);
    }

    if (segments.length === 0) {
      // データはあるが該当期間なし
      riverCanvas.style.display = 'none';
      riverEmpty.style.display = 'block';
      riverEmpty.textContent = 'この期間にはまだ川が流れていません';
      return;
    }

    riverCanvas.style.display = 'block';
    riverEmpty.style.display = 'none';
    renderer.render(segments, scale);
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

// --- Fingerprint表示 ---

/**
 * 数値を短縮表記にフォーマット
 */
function formatNumber(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return String(n);
}

/**
 * 横棒グラフ付きの行を生成する
 * @param {string} label - ラベルテキスト
 * @param {number} value - 表示する値
 * @param {number} maxValue - 最大値（100%基準）
 * @param {string} color - バーの色
 * @param {string} [detail] - 追加情報（オプション）
 * @returns {DocumentFragment}
 */
function createBarRow(label, value, maxValue, color, detail) {
  const fragment = document.createDocumentFragment();

  const row = document.createElement('div');
  row.className = 'fp-row';

  const labelEl = document.createElement('span');
  labelEl.className = 'fp-label';
  labelEl.textContent = label;

  const valueWrap = document.createElement('span');
  valueWrap.className = 'fp-value';
  valueWrap.textContent = formatNumber(value);

  if (detail) {
    const detailEl = document.createElement('span');
    detailEl.className = 'fp-detail';
    detailEl.textContent = detail;
    valueWrap.appendChild(detailEl);
  }

  row.appendChild(labelEl);
  row.appendChild(valueWrap);
  fragment.appendChild(row);

  const bar = document.createElement('div');
  bar.className = 'fp-bar';

  const fill = document.createElement('div');
  fill.className = 'fp-bar-fill';
  const pct = maxValue > 0 ? Math.round((value / maxValue) * 100) : 0;
  fill.style.width = pct + '%';
  fill.style.backgroundColor = color;

  bar.appendChild(fill);
  fragment.appendChild(bar);

  return fragment;
}

/**
 * Fingerprintタブのデータ読み込みと表示
 */
async function loadAndDisplayFingerprint() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const conversations = result[STORAGE_KEY];
    const stats = DriftEngine.computeStats(conversations);

    if (stats.total.msgCount === 0) {
      fingerprintContent.style.display = 'none';
      fingerprintEmpty.style.display = 'block';
      return;
    }

    fingerprintContent.style.display = 'block';
    fingerprintEmpty.style.display = 'none';

    // 既存の子要素をクリア
    while (fingerprintContent.firstChild) {
      fingerprintContent.removeChild(fingerprintContent.firstChild);
    }

    const mainColor = '#2563EB';

    // --- セクション1: サービス別利用量 ---
    const svcSection = document.createElement('div');
    svcSection.className = 'fp-section stats';

    const svcTitle = document.createElement('div');
    svcTitle.className = 'fp-section-title';
    svcTitle.textContent = 'サービス別利用量';
    svcSection.appendChild(svcTitle);

    const svcTable = document.createElement('div');
    svcTable.className = 'fp-table';

    // メッセージ数の最大値（横棒グラフ基準）
    const svcEntries = Object.entries(stats.services);
    const maxSvcMsg = Math.max(...svcEntries.map(([, s]) => s.msgCount), 1);

    for (const [service, data] of svcEntries) {
      const color = SERVICE_COLORS[service] || '#6b7280';
      const label = SERVICE_LABELS[service] || service;
      const detail = ' (' + formatNumber(data.convCount) + '会話 / ' + formatNumber(data.charCount) + '文字)';
      svcTable.appendChild(createBarRow(label, data.msgCount, maxSvcMsg, color, detail));
    }

    svcSection.appendChild(svcTable);
    fingerprintContent.appendChild(svcSection);

    // --- セクション2: 曜日パターン ---
    const wdSection = document.createElement('div');
    wdSection.className = 'fp-section stats';

    const wdTitle = document.createElement('div');
    wdTitle.className = 'fp-section-title';
    wdTitle.textContent = '曜日パターン';
    wdSection.appendChild(wdTitle);

    const wdTable = document.createElement('div');
    wdTable.className = 'fp-table';

    const weekdayLabels = ['日', '月', '火', '水', '木', '金', '土'];
    // 月曜始まりで表示: 1,2,3,4,5,6,0
    const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
    const maxWd = Math.max(...Object.values(stats.weekdays), 1);

    for (const dayIndex of weekdayOrder) {
      const count = stats.weekdays[dayIndex] || 0;
      wdTable.appendChild(createBarRow(weekdayLabels[dayIndex], count, maxWd, mainColor));
    }

    wdSection.appendChild(wdTable);
    fingerprintContent.appendChild(wdSection);

    // --- セクション3: 時間帯パターン ---
    const tsSection = document.createElement('div');
    tsSection.className = 'fp-section stats';

    const tsTitle = document.createElement('div');
    tsTitle.className = 'fp-section-title';
    tsTitle.textContent = '時間帯パターン';
    tsSection.appendChild(tsTitle);

    const tsTable = document.createElement('div');
    tsTable.className = 'fp-table';

    const timeSlotLabels = {
      morning: '朝 (6-12)',
      afternoon: '昼 (12-18)',
      evening: '夜 (18-24)',
      night: '深夜 (0-6)',
    };
    const timeSlotOrder = ['morning', 'afternoon', 'evening', 'night'];
    const maxTs = Math.max(...Object.values(stats.timeSlots), 1);

    for (const slot of timeSlotOrder) {
      const count = stats.timeSlots[slot] || 0;
      tsTable.appendChild(createBarRow(timeSlotLabels[slot], count, maxTs, mainColor));
    }

    tsSection.appendChild(tsTable);
    fingerprintContent.appendChild(tsSection);

    // --- セクション4: 月別トレンド ---
    const monthKeys = Object.keys(stats.monthly).sort((a, b) => b.localeCompare(a));

    if (monthKeys.length > 0) {
      const moSection = document.createElement('div');
      moSection.className = 'fp-section stats';

      const moTitle = document.createElement('div');
      moTitle.className = 'fp-section-title';
      moTitle.textContent = '月別トレンド';
      moSection.appendChild(moTitle);

      const moTable = document.createElement('div');
      moTable.className = 'fp-table';

      const maxMo = Math.max(...Object.values(stats.monthly), 1);

      for (const monthKey of monthKeys) {
        const [yyyy, mm] = monthKey.split('-');
        const label = parseInt(yyyy, 10) + '年' + parseInt(mm, 10) + '月';
        const count = stats.monthly[monthKey];
        moTable.appendChild(createBarRow(label, count, maxMo, mainColor));
      }

      moSection.appendChild(moTable);
      fingerprintContent.appendChild(moSection);
    }
  } catch (err) {
    console.error('[drift] Fingerprint読み込みエラー:', err);
  }
}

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

    // 選択期間でフィルタ
    const periodValue = periodSelect.value || 'all';
    const filteredConversations = filterSavedByPeriod(saved, periodValue);

    if (filteredConversations.length === 0) {
      keywordsContainer.style.display = 'none';
      keywordsEmpty.style.display = 'block';
      keywordsEmpty.textContent = 'この期間に保存された会話はありません';
      return;
    }

    // 全期間・月別: サービスごとにまとめる / 日別: 会話ごと
    const isGroupByService = periodValue === 'all' || periodValue.startsWith('month:');
    const inputConversations = isGroupByService
      ? mergeByService(filteredConversations)
      : filteredConversations;

    const keywordResults = TfIdf.extractKeywords(inputConversations);

    if (keywordResults.length === 0) {
      keywordsContainer.style.display = 'none';
      keywordsEmpty.style.display = 'block';
      keywordsEmpty.textContent = '会話を保存すると、ここにキーワードが表示されます';
      return;
    }

    // サービスごとの場合はサービス名順、日別は保存日時降順
    if (isGroupByService) {
      const serviceOrder = ['claude', 'chatgpt', 'gemini', 'perplexity'];
      keywordResults.sort((a, b) => {
        const ai = serviceOrder.indexOf(a.service);
        const bi = serviceOrder.indexOf(b.service);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
    } else {
      keywordResults.sort((a, b) => {
        const dateA = a.savedAt ? new Date(a.savedAt).getTime() : 0;
        const dateB = b.savedAt ? new Date(b.savedAt).getTime() : 0;
        return dateB - dateA;
      });
    }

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
      if (item.convCount) {
        info.textContent = item.convCount + '件の会話';
      } else {
        info.textContent = item.savedAt ? formatDateTime(item.savedAt) : '';
      }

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

          const countEl = document.createElement('span');
          countEl.className = 'keyword-count';
          countEl.textContent = '\u00D7' + kw.count;

          kwItem.appendChild(wordEl);
          kwItem.appendChild(countEl);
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

/**
 * 会話をサービスごとにまとめる（全期間・月別表示用）
 */
function mergeByService(conversations) {
  const groups = {};
  for (const conv of conversations) {
    const svc = conv.service || 'unknown';
    if (!groups[svc]) {
      groups[svc] = { id: 'merged_' + svc, service: svc, messages: [], convCount: 0 };
    }
    groups[svc].messages.push(...(conv.messages || []));
    groups[svc].convCount++;
  }
  return Object.values(groups);
}

/**
 * drift_savedデータを期間でフィルタリングする
 */
function filterSavedByPeriod(saved, periodValue) {
  const conversations = Object.values(saved);

  if (periodValue === 'all') {
    return conversations;
  }

  if (periodValue.startsWith('month:')) {
    const monthStr = periodValue.substring(6); // YYYY-MM
    return conversations.filter(conv => {
      if (!conv.savedAt) return false;
      const d = new Date(conv.savedAt);
      const convMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      return convMonth === monthStr;
    });
  }

  if (periodValue.startsWith('date:')) {
    const dateStr = periodValue.substring(5); // YYYY-MM-DD
    return conversations.filter(conv => {
      if (!conv.savedAt) return false;
      const d = new Date(conv.savedAt);
      const convDate = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      return convDate === dateStr;
    });
  }

  return conversations;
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
    // ドロップダウン再構築（新しいデータで選択肢が増える場合）
    buildPeriodOptions().then(() => {
      if (activeTab === 'river') updateRiver();
      if (activeTab === 'fingerprint') loadAndDisplayFingerprint();
      if (activeTab === 'debug') loadAndDisplayDebug();
    });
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
    if (isSupported) {
      // 「AIサービスのページで使えます」の案内のみクリア（保存結果は残す）
      if (saveFeedback.textContent === 'AIサービスのページで使えます') {
        saveFeedback.textContent = '';
      }
    } else {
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
    showFeedback(msgCount + '件保存しました', '#10b981');

    // 保存後にデータを自動リフレッシュ
    await buildPeriodOptions();
    if (activeTab === 'river') updateRiver();
    if (activeTab === 'keywords') loadAndDisplayKeywords();
    if (activeTab === 'fingerprint') loadAndDisplayFingerprint();
  } catch (e) {
    console.error('[drift] 保存エラー:', e);
    if (e.message && e.message.includes('Receiving end does not exist')) {
      showFeedback('ページを再読み込みしてください', '#ef4444');
    } else {
      showFeedback('AIサービスのページを開いてください', '#ef4444');
    }
  } finally {
    checkSaveButtonState();
  }
});

// --- タブ切り替え時に保存ボタン状態を更新 ---
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkSaveButtonState();
});
chrome.tabs.onActivated.addListener(() => {
  checkSaveButtonState();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    checkSaveButtonState();
  }
});

// --- 3ヶ月保持ポリシー ---

/**
 * 90日以上古いデータをdrift_conversationsとdrift_savedから削除する
 */
async function cleanupOldData() {
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;

  try {
    // drift_conversations のクリーンアップ
    const convResult = await chrome.storage.local.get(STORAGE_KEY);
    const conversations = convResult[STORAGE_KEY];

    if (conversations && typeof conversations === 'object') {
      let convChanged = false;

      for (const [convKey, conv] of Object.entries(conversations)) {
        let latestTs = null;

        if (conv.messages && Array.isArray(conv.messages) && conv.messages.length > 0) {
          // messages配列の最新timestampで判定
          for (const msg of conv.messages) {
            const ts = new Date(msg.timestamp).getTime();
            if (isNaN(ts)) {
              console.warn('[drift] 不正なtimestamp:', msg.timestamp, 'convId:', convKey);
              continue;
            }
            if (latestTs === null || ts > latestTs) {
              latestTs = ts;
            }
          }
        }

        // messagesが空ならcreatedAtで判定
        if (latestTs === null && conv.createdAt) {
          latestTs = new Date(conv.createdAt).getTime();
          if (isNaN(latestTs)) {
            console.warn('[drift] 不正なcreatedAt:', conv.createdAt, 'convId:', convKey);
            latestTs = null;
          }
        }

        // timestamp不正の場合は削除対象
        if (latestTs === null || latestTs < cutoff) {
          console.log('[drift] 古いデータを削除:', convKey);
          delete conversations[convKey];
          convChanged = true;
        }
      }

      if (convChanged) {
        await chrome.storage.local.set({ [STORAGE_KEY]: conversations });
      }
    }

    // drift_saved のクリーンアップ
    const savedResult = await chrome.storage.local.get('drift_saved');
    const saved = savedResult.drift_saved;

    if (saved && typeof saved === 'object') {
      let savedChanged = false;

      for (const [savedKey, entry] of Object.entries(saved)) {
        let savedTs = null;

        if (entry.savedAt) {
          savedTs = new Date(entry.savedAt).getTime();
          if (isNaN(savedTs)) {
            console.warn('[drift] 不正なsavedAt:', entry.savedAt, 'savedKey:', savedKey);
            savedTs = null;
          }
        }

        if (savedTs === null || savedTs < cutoff) {
          console.log('[drift] 古いデータを削除:', savedKey);
          delete saved[savedKey];
          savedChanged = true;
        }
      }

      if (savedChanged) {
        await chrome.storage.local.set({ drift_saved: saved });
      }
    }
  } catch (err) {
    console.error('[drift] データクリーンアップエラー:', err);
  }
}

// --- 初期読み込み ---
cleanupOldData();
buildPeriodOptions().then(() => {
  updateRiver();
});
checkSaveButtonState();

// --- 定数 ---
const SEGMENT_GAP_MS = 5 * 60 * 1000;       // 5分
const RAPID_INTERVAL_THRESHOLD = 30;          // 秒
const RAPID_TURN_THRESHOLD = 3;
const DEEP_CHAR_THRESHOLD = 1500;
const DEEP_PAUSE_THRESHOLD = 120;             // 秒
const DENSITY_DIVISOR = 5000;

// --- ヘルパー ---

/**
 * 今日の日付文字列を返す（例: '3月7日'）— 表示用
 */
export const getTodayDateString = () => {
  const now = new Date();
  return `${now.getMonth() + 1}月${now.getDate()}日`;
};

/**
 * timestampからYYYY-MM-DD形式の文字列を返す（ローカルタイム）
 */
const toDateString = (timestamp) => {
  const d = new Date(timestamp);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

/**
 * timestampからYYYY-MM形式の文字列を返す（ローカルタイム）
 */
const toMonthString = (timestamp) => {
  const d = new Date(timestamp);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
};

/**
 * メッセージが指定日（YYYY-MM-DD）のものかを判定
 */
const isDateMatch = (timestamp, dateStr) => {
  return toDateString(timestamp) === dateStr;
};

/**
 * メッセージが指定月（YYYY-MM）のものかを判定
 */
const isMonthMatch = (timestamp, monthStr) => {
  return toMonthString(timestamp) === monthStr;
};

/**
 * セグメントのtypeを判定する
 */
const classifySegment = (messages, metrics) => {
  // rapid: avgInterval < 30秒 かつ turnCount >= 3
  if (metrics.avgInterval < RAPID_INTERVAL_THRESHOLD && metrics.turnCount >= RAPID_TURN_THRESHOLD) {
    return 'rapid';
  }

  // deep: assistant charCount >= 1500 のメッセージが存在し、
  //       次のメッセージまで >= 120秒、または最後のメッセージである
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role !== 'assistant' || msg.charCount < DEEP_CHAR_THRESHOLD) {
      continue;
    }
    // 最後のメッセージ
    if (i === messages.length - 1) {
      return 'deep';
    }
    // 次のメッセージとの間隔
    const current = new Date(msg.timestamp).getTime();
    const next = new Date(messages[i + 1].timestamp).getTime();
    const pauseSec = (next - current) / 1000;
    if (pauseSec >= DEEP_PAUSE_THRESHOLD) {
      return 'deep';
    }
  }

  return 'normal';
};

/**
 * メッセージ配列からmetricsを計算する
 */
const computeMetrics = (messages) => {
  const messageCount = messages.length;
  let totalChars = 0;
  let userChars = 0;
  let assistantChars = 0;
  let turnCount = 0;

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    totalChars += msg.charCount;
    if (msg.role === 'user') {
      userChars += msg.charCount;
    } else if (msg.role === 'assistant') {
      assistantChars += msg.charCount;
      // user→assistant を1往復とカウント
      if (i > 0 && messages[i - 1].role === 'user') {
        turnCount++;
      }
    }
  }

  // メッセージ間の平均間隔（秒）
  let avgInterval = 0;
  if (messages.length >= 2) {
    const intervals = [];
    for (let i = 1; i < messages.length; i++) {
      const prev = new Date(messages[i - 1].timestamp).getTime();
      const curr = new Date(messages[i].timestamp).getTime();
      intervals.push((curr - prev) / 1000);
    }
    avgInterval = Math.round(intervals.reduce((sum, v) => sum + v, 0) / intervals.length);
  }

  // セグメント全体の時間（秒）
  const startMs = new Date(messages[0].timestamp).getTime();
  const endMs = new Date(messages[messages.length - 1].timestamp).getTime();
  const duration = Math.round((endMs - startMs) / 1000);

  const type = classifySegment(messages, { avgInterval, turnCount });

  return {
    messageCount,
    totalChars,
    userChars,
    assistantChars,
    avgInterval,
    duration,
    turnCount,
    type,
  };
};

// --- セグメント分割共通ロジック ---

/**
 * メッセージ配列をセグメントに分割して構造化する
 * @param {Array} allMessages - conversationId, service付きのソート済みメッセージ配列
 * @param {boolean} splitOnDateBoundary - 日付境界でもセグメント分割するか
 * @returns {Array} セグメント配列
 */
const segmentize = (allMessages, splitOnDateBoundary = false) => {
  if (allMessages.length === 0) {
    return [];
  }

  const segments = [];
  let currentSegment = [allMessages[0]];

  for (let i = 1; i < allMessages.length; i++) {
    const prev = allMessages[i - 1];
    const curr = allMessages[i];

    const timeDiff = new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime();
    const convChanged = curr.conversationId !== prev.conversationId;
    const dateBoundary = splitOnDateBoundary && toDateString(prev.timestamp) !== toDateString(curr.timestamp);

    if (convChanged || timeDiff >= SEGMENT_GAP_MS || dateBoundary) {
      segments.push(currentSegment);
      currentSegment = [curr];
    } else {
      currentSegment.push(curr);
    }
  }
  segments.push(currentSegment);

  // 各セグメントの構造化とmetrics計算
  return segments.map((messages, index) => {
    const metrics = computeMetrics(messages);

    return {
      id: `seg_${index}`,
      conversationId: messages[0].conversationId,
      service: messages[0].service || 'claude',
      startTime: messages[0].timestamp,
      endTime: messages[messages.length - 1].timestamp,
      messages,
      metrics,
    };
  });
};

/**
 * 全会話からフィルタ条件に一致するメッセージを抽出し、フラット化・ソートする
 * @param {Object} conversations - 会話オブジェクト
 * @param {Function} filterFn - メッセージのtimestampを受け取りboolを返す
 * @returns {Array} ソート済みメッセージ配列
 */
const extractMessages = (conversations, filterFn) => {
  if (!conversations || typeof conversations !== 'object') {
    return [];
  }

  const allMessages = [];

  for (const [convKey, conv] of Object.entries(conversations)) {
    if (!conv.messages || !Array.isArray(conv.messages)) {
      continue;
    }
    for (const msg of conv.messages) {
      if (filterFn(msg.timestamp)) {
        allMessages.push({
          ...msg,
          conversationId: conv.id || convKey,
          service: conv.service || 'claude',
        });
      }
    }
  }

  // 時系列順にソート
  allMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  return allMessages;
};

// --- メインロジック ---

/**
 * 指定日（YYYY-MM-DD）のメッセージを抽出してセグメント分割
 */
const processDate = (conversations, dateStr) => {
  const allMessages = extractMessages(conversations, (ts) => isDateMatch(ts, dateStr));
  return segmentize(allMessages, false);
};

/**
 * 指定月（YYYY-MM）のメッセージを抽出してセグメント分割
 * 日をまたぐ場合は常にセグメント分割
 */
const processMonth = (conversations, monthStr) => {
  const allMessages = extractMessages(conversations, (ts) => isMonthMatch(ts, monthStr));
  return segmentize(allMessages, true);
};

/**
 * 全期間のメッセージをセグメント分割
 * 日をまたぐ場合は常にセグメント分割
 */
const processAll = (conversations) => {
  const allMessages = extractMessages(conversations, () => true);
  return segmentize(allMessages, true);
};

/**
 * 全会話から今日のメッセージを抽出し、セグメントに分割して返す
 * processDateの今日版ラッパー（既存コードとの互換性）
 */
const processToday = (conversations) => {
  const todayStr = toDateString(Date.now());
  return processDate(conversations, todayStr);
};

/**
 * データがある日付のSet（YYYY-MM-DD形式）を返す
 */
const getActiveDates = (conversations) => {
  if (!conversations || typeof conversations !== 'object') {
    return new Set();
  }

  const dates = new Set();

  for (const conv of Object.values(conversations)) {
    if (!conv.messages || !Array.isArray(conv.messages)) {
      continue;
    }
    for (const msg of conv.messages) {
      dates.add(toDateString(msg.timestamp));
    }
  }

  return dates;
};

/**
 * 全会話データから統計情報を計算する純粋関数
 * @param {Object|null} conversations - drift_conversationsの全会話オブジェクト
 * @returns {Object} 統計情報
 */
const computeStats = (conversations) => {
  const emptyResult = {
    services: {},
    weekdays: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
    timeSlots: { morning: 0, afternoon: 0, evening: 0, night: 0 },
    monthly: {},
    total: { convCount: 0, msgCount: 0, charCount: 0 },
  };

  if (!conversations || typeof conversations !== 'object' || Object.keys(conversations).length === 0) {
    return emptyResult;
  }

  const services = {};
  const weekdays = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const timeSlots = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  const monthly = {};
  let totalMsgCount = 0;
  let totalCharCount = 0;

  for (const conv of Object.values(conversations)) {
    const service = conv.service || 'claude';

    if (!services[service]) {
      services[service] = { convCount: 0, msgCount: 0, charCount: 0 };
    }
    services[service].convCount++;

    if (!conv.messages || !Array.isArray(conv.messages)) {
      continue;
    }

    for (const msg of conv.messages) {
      const chars = msg.charCount || 0;

      // サービス別
      services[service].msgCount++;
      services[service].charCount += chars;

      // 合計
      totalMsgCount++;
      totalCharCount += chars;

      // 日時ベースの統計
      const d = new Date(msg.timestamp);
      if (isNaN(d.getTime())) continue;

      // 曜日別
      weekdays[d.getDay()]++;

      // 時間帯別
      const hour = d.getHours();
      if (hour >= 6 && hour < 12) timeSlots.morning++;
      else if (hour >= 12 && hour < 18) timeSlots.afternoon++;
      else if (hour >= 18 && hour < 24) timeSlots.evening++;
      else timeSlots.night++;

      // 月別
      const monthKey = toMonthString(msg.timestamp);
      monthly[monthKey] = (monthly[monthKey] || 0) + 1;
    }
  }

  return {
    services,
    weekdays,
    timeSlots,
    monthly,
    total: {
      convCount: Object.keys(conversations).length,
      msgCount: totalMsgCount,
      charCount: totalCharCount,
    },
  };
};

export const DriftEngine = {
  processToday,
  processDate,
  processMonth,
  processAll,
  getActiveDates,
  computeStats,
};

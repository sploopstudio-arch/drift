// --- 定数 ---
const SEGMENT_GAP_MS = 5 * 60 * 1000;       // 5分
const RAPID_INTERVAL_THRESHOLD = 30;          // 秒
const RAPID_TURN_THRESHOLD = 3;
const DEEP_CHAR_THRESHOLD = 1500;
const DEEP_PAUSE_THRESHOLD = 120;             // 秒
const DENSITY_DIVISOR = 5000;

// --- ヘルパー ---

/**
 * 今日の日付文字列を返す（例: '3月7日'）
 */
export const getTodayDateString = () => {
  const now = new Date();
  return `${now.getMonth() + 1}月${now.getDate()}日`;
};

/**
 * ローカルタイムゾーンで今日の日付文字列を取得（比較用）
 */
const todayLocal = () => new Date().toLocaleDateString();

/**
 * メッセージが今日のものかを判定
 */
const isToday = (timestamp) => {
  return new Date(timestamp).toLocaleDateString() === todayLocal();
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

// --- メインロジック ---

/**
 * 全会話から今日のメッセージを抽出し、セグメントに分割して返す
 */
const processToday = (conversations) => {
  if (!conversations || typeof conversations !== 'object') {
    return [];
  }

  // 1. 全会話から今日のメッセージを抽出し、conversationIdを付与してフラット化
  const allMessages = [];

  for (const [convKey, conv] of Object.entries(conversations)) {
    if (!conv.messages || !Array.isArray(conv.messages)) {
      continue;
    }
    for (const msg of conv.messages) {
      if (isToday(msg.timestamp)) {
        allMessages.push({
          ...msg,
          conversationId: conv.id || convKey,
          service: conv.service || 'claude',
        });
      }
    }
  }

  // 2. 時系列順にソート
  allMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  if (allMessages.length === 0) {
    return [];
  }

  // 3. セグメント分割
  const segments = [];
  let currentSegment = [allMessages[0]];

  for (let i = 1; i < allMessages.length; i++) {
    const prev = allMessages[i - 1];
    const curr = allMessages[i];

    const timeDiff = new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime();
    const convChanged = curr.conversationId !== prev.conversationId;

    if (convChanged || timeDiff >= SEGMENT_GAP_MS) {
      segments.push(currentSegment);
      currentSegment = [curr];
    } else {
      currentSegment.push(curr);
    }
  }
  segments.push(currentSegment);

  // 4. 各セグメントの構造化とmetrics計算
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

export const DriftEngine = {
  processToday,
};

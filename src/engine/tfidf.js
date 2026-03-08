// --- TF-IDF キーワード抽出エンジン ---

// 日本語ストップワード（助詞・助動詞・一般的すぎる語）
const STOP_WORDS = new Set([
  // 助詞
  'の', 'に', 'は', 'を', 'た', 'が', 'で', 'て', 'と', 'し', 'れ', 'さ',
  'ある', 'いる', 'する', 'なる', 'れる', 'られ', 'ない', 'から', 'まで',
  'より', 'ため', 'など', 'こと', 'もの', 'それ', 'これ', 'あれ', 'ここ',
  'そこ', 'どこ', 'この', 'その', 'あの', 'どの', 'だけ', 'でも', 'けど',
  'けれど', 'ても', 'ので', 'のに', 'ばかり', 'まで', 'くらい', 'ほど',
  // 助動詞・接続
  'です', 'ます', 'ました', 'でした', 'ません', 'ください', 'という',
  'として', 'について', 'に対して', 'において', 'に関して',
  // 一般的すぎる語
  'とき', 'ところ', 'ため', 'うえ', 'なか', 'ほう', 'あと',
  'よう', 'そう', 'どう', 'ちょっと', 'すべて', 'すごく',
  'とても', 'かなり', 'やはり', 'やっぱり', 'たぶん', 'おそらく',
  'つまり', 'ただし', 'しかし', 'また', 'さらに', 'そして',
  'ただ', 'もし', 'では', 'なお', 'あるいは', 'および',
  // 英語ストップワード
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'but',
  'in', 'with', 'to', 'for', 'of', 'it', 'be', 'as', 'by', 'that',
  'this', 'from', 'are', 'was', 'were', 'been', 'has', 'have', 'had',
  'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may',
  'might', 'can', 'not', 'no', 'if', 'so', 'than', 'too', 'very',
  'just', 'about', 'up', 'out', 'how', 'what', 'when', 'where',
  'who', 'all', 'each', 'every', 'both', 'few', 'more', 'most',
  'other', 'some', 'such', 'only', 'own', 'same', 'then', 'there',
  'these', 'those', 'you', 'your', 'we', 'our', 'he', 'she', 'they',
  'his', 'her', 'its', 'my', 'me', 'us', 'them',
]);

/**
 * テキストからトークン（単語）を抽出する
 * - 漢字チャンク: 連続する漢字2文字以上（例: 検討、実装、機械学習）
 * - カタカナチャンク: 連続するカタカナ2文字以上（例: ユーザー、コンテンツ）
 * - 英単語: 連続する英数字2文字以上
 * - マークダウン記号等のノイズは除外
 */
const tokenize = (text) => {
  if (!text || typeof text !== 'string') return [];

  const tokens = [];

  // マークダウン記号を除去
  const cleaned = text.replace(/[*#`~_|>]+/g, ' ');

  // 漢字の連続（2文字以上）
  const kanjiChunks = cleaned.match(/[\u4E00-\u9FFF]{2,}/g);
  if (kanjiChunks) {
    for (const chunk of kanjiChunks) {
      if (!STOP_WORDS.has(chunk)) {
        tokens.push(chunk);
      }
    }
  }

  // カタカナの連続（2文字以上、長音符ーを含む）
  const katakanaChunks = cleaned.match(/[\u30A1-\u30F6\u30FC]{2,}/g);
  if (katakanaChunks) {
    for (const chunk of katakanaChunks) {
      if (!STOP_WORDS.has(chunk)) {
        tokens.push(chunk);
      }
    }
  }

  // 英単語（2文字以上）
  const englishWords = cleaned.match(/[a-zA-Z][a-zA-Z0-9]{1,}/g);
  if (englishWords) {
    for (const w of englishWords) {
      const lower = w.toLowerCase();
      if (!STOP_WORDS.has(lower)) {
        tokens.push(lower);
      }
    }
  }

  return tokens;
};

/**
 * ドキュメント（会話）のTF（Term Frequency）を計算
 */
const computeTF = (tokens) => {
  const freq = {};
  for (const token of tokens) {
    freq[token] = (freq[token] || 0) + 1;
  }
  const total = tokens.length;
  if (total === 0) return {};

  const tf = {};
  for (const [term, count] of Object.entries(freq)) {
    tf[term] = count / total;
  }
  return tf;
};

/**
 * IDF（Inverse Document Frequency）を計算
 */
const computeIDF = (documentTokenSets) => {
  const docCount = documentTokenSets.length;
  if (docCount === 0) return {};

  const idf = {};
  const termDocCount = {};

  for (const tokenSet of documentTokenSets) {
    for (const term of tokenSet) {
      termDocCount[term] = (termDocCount[term] || 0) + 1;
    }
  }

  for (const [term, count] of Object.entries(termDocCount)) {
    idf[term] = Math.log(docCount / count) + 1;
  }

  return idf;
};

/**
 * 会話データ配列からキーワードを抽出する
 * @param {Array} conversations - drift_savedの会話データ配列
 * @returns {Array} - [{ conversationId, service, savedAt, keywords: [{ word, score }] }]
 */
const extractKeywords = (conversations) => {
  if (!Array.isArray(conversations) || conversations.length === 0) {
    return [];
  }

  // 各会話のテキストを結合してトークン化
  const docTokens = conversations.map(conv => {
    const texts = (conv.messages || [])
      .map(m => m.text || '')
      .join(' ');
    return tokenize(texts);
  });

  // 各ドキュメントのユニーク単語集合（IDF計算用）
  const docTokenSets = docTokens.map(tokens => new Set(tokens));

  // IDF計算
  const idf = computeIDF(docTokenSets);

  const isSingleDoc = conversations.length === 1;

  // 各会話のスコアを算出してTOP 10を返す
  return conversations.map((conv, idx) => {
    const tokens = docTokens[idx];
    const tf = computeTF(tokens);

    // スコア計算: 1件のみの場合はTF（出現頻度）、複数の場合はTF-IDF
    const scores = {};
    for (const [term, tfVal] of Object.entries(tf)) {
      scores[term] = isSingleDoc ? tfVal : tfVal * (idf[term] || 0);
    }

    // スコア降順でTOP 10
    const keywords = Object.entries(scores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([word, score]) => ({ word, score }));

    return {
      conversationId: conv.id,
      service: conv.service,
      savedAt: conv.savedAt,
      keywords,
    };
  });
};

export const TfIdf = {
  extractKeywords,
};

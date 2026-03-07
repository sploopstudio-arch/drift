// Content ScriptではES Modulesが使えないため、グローバル変数パターンを使用
const SELECTORS = {
  claude: {
    // AI返答コンテナ
    assistantMessage: '.font-claude-response',
    // ユーザーメッセージコンテナ
    userMessage: '.font-user-message',
    // ストリーミング中の属性
    streaming: '[data-is-streaming="true"]',
    // フォールバックセレクタ
    assistantFallback: '[data-testid="assistant-message"]',
    userFallback: '[data-testid="user-message"]',
  }
};

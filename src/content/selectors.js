// Content ScriptではES Modulesが使えないため、グローバル変数パターンを使用
const SELECTORS = {
  // Claude (claude.ai)
  claude: {
    assistantMessage: '.font-claude-response',
    userMessage: '.font-user-message',
    streaming: '[data-is-streaming="true"]',
    assistantFallback: '[data-testid="assistant-message"]',
    userFallback: '[data-testid="user-message"]',
  },
  // ChatGPT (chatgpt.com)
  chatgpt: {
    assistantMessage: '[data-message-author-role="assistant"]',
    userMessage: '[data-message-author-role="user"]',
    streaming: '.result-streaming',
    assistantFallback: 'article[data-testid^="conversation-turn-"] .markdown',
    userFallback: 'article[data-testid^="conversation-turn-"] .whitespace-pre-wrap',
  },
  // Gemini (gemini.google.com)
  gemini: {
    assistantMessage: 'model-response',
    userMessage: 'user-query',
    streaming: '.streaming',
    assistantFallback: '.model-response-text',
    userFallback: '.query-text',
  },
  // Perplexity (perplexity.ai)
  perplexity: {
    assistantMessage: '.prose',
    userMessage: '[data-testid="user-message"]',
    streaming: '.animate-pulse',
    assistantFallback: '.markdown-body',
    userFallback: '.whitespace-pre-wrap',
  }
};

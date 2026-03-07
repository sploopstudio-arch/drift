# drift - TODO

## Phase 0: 会話保存検証
- [x] manifest.json 作成（Manifest V3）
- [x] content.js: ClaudeのDOM監視・会話テキスト抽出
- [x] selectors.js: サービス別DOMセレクタ定義
- [x] background.js: Side Panel有効化
- [x] panel.html + panel.js: Side Panel UI（検証用）
- [x] アイコン（プレースホルダー）
- [x] CLAUDE.md: Content Script例外ルール追記
- [ ] 統合検証（Chromeに読み込み → claude.aiで動作確認）

## Phase 1: Riverビュー
- [x] engine.js: セグメント分割エンジン新規作成
- [x] river.js: Canvas描画エンジン新規作成
- [x] content.js: メッセージ重複チェック追加
- [x] panel.html: タブUI + Canvas要素 + ES Modules化
- [x] panel.js: タブ切り替え + engine/river統合 + 自動更新 + リサイズ対応
- [x] 統合検証（Chromeに読み込み → Riverビュー動作確認）
